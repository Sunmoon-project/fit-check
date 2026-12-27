// 입어 보기 사진 검사 스모크 테스트: node scripts/smokePhotoCheck.mjs (npm run smoke가 마지막에 같이 실행해요)
// 사진 분석(poseRuntime)은 가짜 관절로 바꿔 끼우고, 외부로는 아무것도 보내지 않아요.
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import * as PC from '../src/lib/photoCheck.js'
import { hemNote } from '../src/lib/fitGeometry.js'
import { sizeNotice, SEND_FIT_MASK } from '../src/lib/fitMask.js'
import { runHfTryOn, clearTryOnCache } from '../server/hfTryOn.js'

let passed = 0
async function test(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`ok - ${name}`)
  } catch (e) {
    console.error(`not ok - ${name}`)
    throw e
  }
}
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

const W = 768
const H = 1024
/** 정면으로 선 사람. yaw: 몸을 돌린 각도, scale: 크기, at: 가운데 x, set: { 관절번호: [x, y] px 또는 { v } } */
function person({ yaw = 0, scale = 1, at = 384, top = 250, set = {}, thigh = 0, rot = 0 } = {}) {
  const c = Math.cos((yaw * Math.PI) / 180)
  const s = Math.sin((yaw * Math.PI) / 180)
  // [좌우, 세로] px (어깨 가운데가 원점, 몸통 300px), 사람의 왼쪽 관절(홀수)이 사진 오른쪽
  const base = {
    0: [0, -120], 2: [15, -135], 5: [-15, -135], 7: [35, -125], 8: [-35, -125], 11: [100, 0], 12: [-100, 0], 13: [125, 165], 14: [-125, 165], 15: [130, 310], 16: [-130, 310],
    23: [58, 300], 24: [-58, 300], 25: [60, 510], 26: [-60, 510], 27: [60, 700], 28: [-60, 700], 29: [60, 715], 30: [-60, 715],
  }
  const landmarks = []
  const world = []
  const r = (rot * Math.PI) / 180
  for (let i = 0; i < 33; i++) {
    let [x, y] = base[i] || [0, -120]
    let z = -x * s
    if (thigh && (i === 25 || i === 26)) { const a = (thigh * Math.PI) / 180; y = 300 + 210 * Math.cos(a); z -= 210 * Math.sin(a) }
    x *= c
    ;[x, y] = [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]
    let px = at + x * scale
    let py = top + y * scale
    let v = 1
    if (Array.isArray(set[i])) [px, py] = set[i]
    else if (set[i]) v = set[i].v
    landmarks.push({ x: px / W, y: py / H, z: 0, visibility: py > H ? Math.min(v, 0.1) : v })
    world.push({ x: x / 600, y: y / 600, z: z / 600 })
  }
  return { landmarks, world, mask: null, maskW: 0, maskH: 0 }
}
const check = (people, extra = {}) => PC.checkPhoto({ width: W, height: H, people: [people].flat(), ...extra })
const codes = (r) => r.issues.map((i) => i.code)

await test('사진 검사: 정면 전신·상체 사진은 통과하고, 손을 내리거나 주머니에 넣거나 든 사진도 막지 않는다', () => {
  assert.deepEqual(check(person()), { level: 'pass', issues: [], main: 0, outline: true })
  assert.equal(check(person({ yaw: 12 })).level, 'pass')
  assert.equal(check(person({ yaw: -12 })).level, 'pass')
  assert.equal(check(person({ scale: 1.7, top: 420 })).level, 'pass', '상체만')
  assert.notEqual(check(person({ set: { 15: [440, 560], 16: [330, 560] } })).level, 'block', '손을 앞으로 모아 내림')
  assert.notEqual(check(person({ set: { 13: [540, 200], 15: [560, 90] } })).level, 'block', '손을 듦')
  const relaxed = person({ scale: 0.8, thigh: 50 })
  relaxed.world[25] = person({ scale: 0.8 }).world[25]
  assert.equal(check(relaxed).level, 'pass', '한 다리에 힘을 빼고 섬')
  assert.notEqual(check(person({ set: { 15: [400, 240] } })).level, 'block', '거울 셀카: 휴대폰을 얼굴 앞에')
})

await test('사진 검사: 한 손에 든 휴대폰이 몸 가운데를 조금 넘어도 막지 않고 주의만 준다', () => {
  for (const x of [389, 372]) assert.deepEqual(codes(check(person({ set: { 15: [x, 400] } }))), ['hand'])
  assert.deepEqual(codes(check(person({ set: { 15: [330, 400] } }))), ['arms'])
})

await test('밑단 안내: 총장을 모르면 밑단이 사진 밖이라고 말하지 않는다', () => {
  assert.match(hemNote({ parts: { hemY: 760 }, missing: [] }, 740), /사진 밖/)
  assert.equal(hemNote({ parts: { hemY: 760 }, missing: ['length'] }, 740), '')
  assert.equal(hemNote({ parts: { hemY: 700 }, missing: [] }, 740), '')
})

await test('사진 검사: 막아야 하는 사진은 이유 코드로 막는다', () => {
  const blocked = (r, code) => {
    assert.equal(r.level, 'block', code)
    assert.deepEqual(codes(r), [code])
    assert.equal(r.outline, false, '틀린 자리에 윤곽을 그리지 않아요')
  }
  blocked(check([]), 'none')
  blocked(check([], { stats: { median: 15, bright: 30, sharp: null } }), 'noneDark')
  blocked(PC.checkPhoto({ broken: true }), 'broken')
  blocked(check(person({ scale: 0.25 })), 'small')
  blocked(PC.checkPhoto({ width: 160, height: 213, people: [person()] }), 'lowres')
  blocked(PC.checkPhoto({ width: 60, height: 80, people: [] }), 'lowres')
  blocked(check(person({ yaw: 85 })), 'side')
  blocked(check(person({ yaw: -85 })), 'side')
  blocked(check(person({ yaw: 40 })), 'turned')
  blocked(check(person({ yaw: 175 })), 'back')
  blocked(check(person({ yaw: -175 })), 'back')
  blocked(check(person({ rot: 90, at: 600, top: 500 })), 'tilted')
  blocked(check(person({ scale: 0.8, thigh: 80 })), 'sitting')
  blocked(check(person({ scale: 0.8, thigh: 80, set: { 15: [340, 380], 16: [430, 380] } })), 'sitting')
  blocked(check(person({ set: { 15: [340, 430], 16: [430, 430] } })), 'arms')
  blocked(check(person({ set: { 15: [330, 420], 16: { v: 0.1 } } })), 'arms')
  blocked(check(person({ scale: 1.7, top: 780 })), 'crop')
  blocked(check(person({ set: { 11: { v: 0.2 } } })), 'crop')
})

await test('사진 검사: 여러 사람은 비슷한 크기면 막고, 멀리 작게 있는 사람과 같은 사람을 두 번 찾은 것은 세지 않는다', () => {
  const two = check([person({ scale: 0.7, at: 200 }), person({ scale: 0.6, at: 560 })])
  assert.deepEqual([two.level, codes(two)], ['block', ['multi']])
  const far = check([person({ scale: 0.25, at: 700 }), person({ at: 300 })])
  assert.equal(far.level, 'pass')
  assert.equal(far.main, 1, '가장 큰 사람을 써요')
  assert.equal(check([person(), person({ at: 392, scale: 0.95 })]).level, 'pass')
  const hidden = person({ at: 560, scale: 1.1, set: { 11: { v: 0.2 }, 12: { v: 0.2 } } })
  assert.equal(check([hidden, person({ at: 200 })]).level, 'block', '어깨만 가려진 큰 사람은 사람으로 세요')
  const behind = person({ at: 560, scale: 1.1, set: Object.fromEntries([11, 12, 23, 24].map((i) => [i, { v: 0.2 }])) })
  assert.equal(check([behind, person({ at: 200 })]).level, 'block', '얼굴만 보이는 큰 사람도 사람으로 세요')
  const ghost = person({ at: 640, scale: 1.1 })
  for (const p of ghost.landmarks) p.visibility = 0.1
  const g = check([ghost, person({ at: 250 })])
  assert.deepEqual([g.level, g.main], ['pass', 1], '옷걸이처럼 보이지 않는 관절은 사람으로 세지 않아요')
  assert.deepEqual(codes(check([ghost, person({ rot: 180, top: 700 })])), ['tilted'])
  assert.deepEqual(codes(check([ghost, ghost])), ['none'])
})

await test('사진 검사: 확실하지 않은 것은 막지 않고 주의로 알린다', () => {
  const warn = (r, code, outline) => assert.deepEqual([r.level, codes(r), r.outline], ['warn', [code], outline], code)
  warn(check(person({ yaw: 22 })), 'slight', true)
  warn(check(person({ set: { 15: [420, 420] } })), 'hand', false)
  warn(check(person({ scale: 1.7, top: 560 })), 'hem', false)
  warn(check(person(), { stats: { bright: 55, sharp: 150, detail: 90 } }), 'dim', true)
  warn(check(person(), { stats: { bright: 200, sharp: 18, detail: 26 } }), 'blur', true)
  assert.equal(check(person(), { stats: { bright: 200, sharp: 9, detail: 84 } }).level, 'pass', '얼굴 자리를 잘못 찾아도 선명한 사진을 흐리다고 하지 않아요')
  const two = check(person({ yaw: 22 }), { stats: { bright: 200, sharp: 18, detail: 26 } })
  assert.deepEqual(codes(two), ['slight', 'blur'])
})

await test('사진 검사: 분석 기능을 못 불러오면 사진 탓을 하지 않고 합성은 허용한다', () => {
  const r = PC.checkPhoto({ unavailable: true })
  assert.deepEqual([r.level, codes(r), r.outline], ['warn', ['unavailable'], false])
  assert.match(PC.photoMessage(r), /사진 문제가 아니/)
})

await test('사진 검사: 하의는 상체 기준(팔·밑단)으로 막지 않는다', () => {
  assert.equal(check(person({ set: { 15: [340, 430], 16: [430, 430] } }), { category: 'bottom' }).level, 'pass')
  assert.equal(check(person({ yaw: 85 }), { category: 'bottom' }).level, 'block')
  assert.deepEqual(codes(check(person({ scale: 2, top: 460 }), { category: 'bottom' })), ['legs'], '골반이 사진 밖이면 하의를 입힐 자리가 없어요')
})

await test('안내 문구: 모든 이유가 이유 한 문장 + 할 일 한 문장이고, 관절 3D 값이 없어도 판단한다', () => {
  for (const [code, t] of Object.entries(PC.PHOTO_ISSUES)) {
    for (const s of [t.why, t.todo]) assert.ok(/[^.]\.$/.test(s) && !/\. /.test(s), `${code}: ${s}`)
  }
  assert.equal(PC.photoMessage(check(person({ set: { 15: [340, 430], 16: [430, 430] } }))), '팔이 몸을 가리고 있어요. 팔을 내리고 정면으로 찍은 사진을 올려 주세요.')
  assert.equal(PC.photoMessage(check(person())), '')
  const flat = (yaw) => ({ ...person({ yaw }), world: null })
  assert.equal(check(flat(0)).level, 'pass')
  assert.deepEqual(codes(check(flat(85))), ['side'])
})

await test('손상 파일: 끝이 잘린 JPEG·PNG·WebP를 알아보고, 온전한 파일과 뒤에 덧붙은 정보는 통과한다', () => {
  const u8 = (...a) => Uint8Array.from(a.flat())
  // 머리말(APP1) 안의 작은 미리보기에도 끝 표시(FFD9)가 있어요: 그걸 사진의 끝으로 보면 안 돼요
  const head = [0xff, 0xd8, 0xff, 0xe1, 0, 6, 0xff, 0xd9, 1, 2, 0xff, 0xda, 0, 4, 1, 2]
  assert.equal(PC.isWholeImage(u8(head, 9, 9, 0xff, 0, 9)), false)
  assert.equal(PC.isWholeImage(u8(head, 9, 9, 0xff, 0, 9, 0xff, 0xd9)), true)
  assert.equal(PC.isWholeImage(u8(head, 9, 0xff, 0xd9, 1, 2, 3, 4)), true, '일부 휴대폰은 끝 표시 뒤에 정보를 더 붙여요')
  assert.equal(PC.isWholeImage(u8(0xff, 0xd8, 0xff, 0xe1, 0, 200, 1)), false)
  const png = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]
  const iend = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 1, 2, 3, 4]
  const idat = [0, 0, 0, 2, 0x49, 0x44, 0x41, 0x54, 7, 7, 1, 2, 3, 4]
  assert.equal(PC.isWholeImage(u8(png, idat, iend)), true)
  assert.equal(PC.isWholeImage(u8(png, idat)), false)
  assert.equal(PC.isWholeImage(u8(png, idat.slice(0, 9))), false)
  const riff = (n) => [0x52, 0x49, 0x46, 0x46, n, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]
  assert.equal(PC.isWholeImage(u8(riff(8), 1, 2, 3, 4)), true)
  assert.equal(PC.isWholeImage(u8(riff(200), 1, 2, 3, 4)), false)
  assert.equal(PC.isWholeImage(u8()), false)
  assert.equal(PC.isWholeImage(u8(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)), true, '모르는 형식(HEIC 등)은 브라우저가 읽는지로 정해요')
})

await test('밝기·선명도: 전체가 어두우면 bright가, 얼굴 둘레가 뭉개지면 sharp가 작다', () => {
  const img = (f) => { const d = new Uint8ClampedArray(100 * 100 * 4); for (let i = 0; i < 1e4; i++) d.fill(f(i % 100, (i / 100) | 0), i * 4, i * 4 + 3); return d }
  const lm = person().landmarks.map((p) => ({ ...p, x: 0.5, y: p.y }))
  const sharp = PC.imageStats(img((x) => (x % 10 < 5 ? 40 : 220)), 100, 100, lm)
  const soft = PC.imageStats(img((x) => 100 + x / 2), 100, 100, lm)
  assert.ok(sharp.sharp > 100 && soft.sharp < 10)
  assert.ok(PC.imageStats(img(() => 20), 100, 100, null).bright < 30)
})

await test('사이즈 안내: 사이즈 마스크를 보내지 않을 때만 나온다', () => {
  assert.match(sizeNotice(false), /AI 그림은 아직 사이즈를 반영하지 않아요\. 사이즈 차이는 핏 윤곽에서 확인하세요\./)
  assert.equal(sizeNotice(true), '')
  assert.equal(sizeNotice(), SEND_FIT_MASK ? '' : sizeNotice(false))
  assert.ok(src('src/components/TryOnPanel.jsx').includes('sizeNotice()') && src('mobile/tryon.js').includes('sizeNotice()'))
})

await test('AI 오류 문구: 이유 없는 오류는 모른다고 하고, 멀쩡한 사진을 바꾸라고 하지 않는다', async () => {
  clearTryOnCache()
  const png = 'data:image/png;base64,iVBORw0KGgo='
  const fetchImpl = async (url) => {
    const u = String(url)
    if (u.endsWith('/config')) return Response.json({ api_prefix: '' })
    if (u.endsWith('/upload')) return Response.json(['/tmp/a'])
    if (u.endsWith('/call/tryon')) return Response.json({ event_id: 'e1' })
    return new Response('event: error\ndata: null\n\n')
  }
  const log = console.error
  console.error = () => {}
  try {
    await assert.rejects(runHfTryOn({ personImage: png, garmentImage: png, category: 'top', fetchImpl }), (e) => e.code === 'TRYON_FAILED' && /이유/.test(e.message) && /잠시 뒤/.test(e.message) && !/다른 사진/.test(e.message))
  } finally {
    console.error = log
  }
  assert.ok(!/다른 사진으로 시도|정면으로 나온 사진으로 다시 해/.test(src('server/hfTryOn.js') + src('mobile/tryon.js')))
})

// mobile/tryon.js를 가짜 화면에서 그대로 실행해요.
async function openSheet({ detect, bad = false, profile = null, sizes = null, run = async () => ({ image: 'data:image/png;base64,AA' }) }) {
  const out = await build({
    entryPoints: [resolve(import.meta.dirname, '../mobile/tryon.js')], bundle: true, write: false, format: 'iife', logLevel: 'silent',
    plugins: [{ name: 'fakes', setup(b) {
      b.onLoad({ filter: /poseRuntime\.js$/ }, () => ({ contents: 'export const loadImage = async (s) => { if (globalThis.__bad) throw new Error(\'img\'); return s }; export const detectPeople = (i) => globalThis.__detect(i)' }))
      b.onLoad({ filter: /hfTryOn\.js$/ }, () => ({ contents: 'export const runHfTryOn = (a) => globalThis.__run(a)' }))
    } }],
  })
  const el = () => {
    const on = {}
    return { on, attrs: {}, children: [], textContent: '', hidden: false, disabled: false, classList: { toggle() {} }, setAttribute(k, v) { this.attrs[k] = v }, append(c) { this.children.push(c) }, replaceChildren() { this.children = [] }, addEventListener(t, f) { on[t] = f }, click() { return this.disabled ? undefined : on.click?.() }, scrollIntoView() {} }
  }
  const nodes = new Map()
  const $ = (s) => nodes.get(s) || nodes.set(s, el()).get(s)
  const saved = { fitcheckPhoto: 'data:image/jpeg;base64,AA', fitcheckProfile: profile }
  let sent = 0
  const winOn = {}
  const ctx = {
    console, URL, setTimeout, clearTimeout, __detect: detect, __bad: bad, __run: (a) => { sent += 1; return run(a) },
    document: { querySelector: $, createElement: el, createElementNS: el },
    addEventListener: (t, f) => { winOn[t] = f },
    chrome: { storage: { local: { get: (_, cb) => cb(saved), set() {} } } },
    __fcTryOn: { category: 'top', name: '긴팔 티셔츠', size: 'M', sizes, garment: 'https://img.example/a.jpg' },
  }
  ctx.window = ctx
  ctx.globalThis = ctx
  $('.out').hidden = true
  vm.runInNewContext(out.outputFiles[0].text, ctx)
  const settle = () => new Promise((r) => setTimeout(r, 20))
  await settle()
  return { $, sent: () => sent, settle, online: async () => { winOn.online?.(); await settle() } }
}
const found = (...people) => ({ width: W, height: H, people, stats: null })
const PROFILE = { gender: 'male', height: 175, weight: 70 }
const SIZES = { M: { shoulder: 46, chest: 106, topLength: 69, arm: 60 } }

await test('모바일: 막는 사진이면 버튼이 꺼지고 요청이 없으며 이유가 나온다. 사이즈표나 체형이 없어도 검사한다', async () => {
  for (const extra of [{}, { profile: PROFILE, sizes: SIZES }]) {
    const s = await openSheet({ detect: async () => found(person({ yaw: 85 })), ...extra })
    assert.equal(s.$('.go').disabled, true)
    assert.match(s.$('.photomsg').textContent, /옆으로 서 있어요/)
    await s.$('.go').on.click()
    assert.equal(s.sent(), 0, '버튼을 억지로 눌러도 보내지 않아요')
    assert.equal(s.$('.fitfig svg').children.length, 0)
    assert.equal(s.$('.pick').disabled, false, '사진은 언제나 바꿀 수 있어요')
  }
})

await test('모바일: 좋은 사진은 확인이 끝나면 버튼이 켜지고, 확인하는 동안에는 보내지 않는다', async () => {
  let done
  const s = await openSheet({ detect: () => new Promise((r) => { done = () => r(found(person())) }), profile: PROFILE, sizes: SIZES })
  assert.equal(s.$('.go').disabled, true)
  await s.$('.go').on.click()
  assert.equal(s.sent(), 0)
  done()
  await s.settle()
  assert.equal(s.$('.go').disabled, false)
  assert.equal(s.$('.photomsg').textContent, '')
  assert.ok(s.$('.fitfig svg').children.length > 0)
  await s.$('.go').on.click()
  assert.equal(s.sent(), 1)
})

await test('모바일: 분석 기능을 못 불러오면 합성은 되고, 다시 연결되면 다시 검사해 막는다', async () => {
  let offline = true
  const s = await openSheet({ detect: async () => { if (offline) throw new TypeError('offline'); return found(person({ yaw: 85 })) } })
  assert.equal(s.$('.go').disabled, false)
  assert.match(s.$('.photomsg').textContent, /사진 문제가 아니/)
  offline = false
  await s.online()
  assert.equal(s.$('.go').disabled, true)
})

await test('모바일: 저장된 사진이 깨져 열리지 않으면 인터넷 탓을 하지 않고 막는다', async () => {
  const s = await openSheet({ bad: true, detect: async () => found(person()) })
  assert.match(s.$('.photomsg').textContent, /손상/)
  assert.equal(s.$('.go').disabled, true)
})

await test('모바일: 이유를 모르는 오류는 사진 탓을 하지 않는다', async () => {
  const s = await openSheet({ detect: async () => found(person()), run: async () => { throw Object.assign(new Error('x'), { code: 'TRYON_FAILED' }) } })
  await s.$('.go').on.click()
  assert.match(s.$('.msg').textContent, /이유를 알 수 없/)
  assert.ok(!/정면/.test(s.$('.msg').textContent))
})

await test('웹: 검사 결과가 막음이면 버튼과 요청을 모두 막고, 안내를 보여준다 (코드 연결)', () => {
  const panel = src('src/components/TryOnPanel.jsx')
  assert.match(panel, /if \(!photoOk\) return/)
  assert.match(panel, /const ready = photo && photoOk &&/)
  assert.ok(panel.includes('photoMessage('))
})

console.log(`\n${passed}개 통과 (사진 검사)`)
