// 아이폰 앱의 '내 체형' 시트에만 들어가요(확장에는 넣지 않아요): 전신 사진 한 장으로 어깨·가슴·허리를 재서 칸을 채워요.
// 웹의 BodyScan과 같은 계산(MediaPipe Pose + 내 키)을 써요. 사진은 휴대폰 안에서만 분석하고 어디로도 보내지 않아요.
// 처음 한 번 MediaPipe(JS·WASM·모델 약 9MB)를 jsDelivr·Google 저장소에서 내려받아요(웹 앱과 같은 버전).
import { detectPose, loadImage } from '../src/lib/poseRuntime.js'
import { measureFromPose, BAND } from '../src/lib/photoBody.js'
import { estimateBody } from '../src/lib/bodyEstimate.js'

// 엉덩이는 사진(옷·자세)로는 오차가 커서 재지 않아요.
const PARTS = [['shoulder', '어깨'], ['chest', '가슴'], ['waist', '허리']]
const COLOR = { shoulder: '#3182f6', chest: '#12b886', waist: '#f59f00' }
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]
const NS = 'http://www.w3.org/2000/svg'
const node = (tag, attrs = {}, text) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  if (text != null) n.textContent = text
  return n
}
const svgNode = (tag, attrs) => {
  const n = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  return n
}

// 결과: 사진 위에 관절선과 잰 위치(어깨너비 선, 가슴·허리 높이 선)를 그리고, 부위별 값을 표로 보여줘요.
function showResult(img, pose, r, formula) {
  const W = img.naturalWidth
  const H = img.naturalHeight
  const a = r.anchors
  const sh = { y: ((a.shoulderL.y + a.shoulderR.y) / 2) * H, l: Math.min(a.shoulderL.x, a.shoulderR.x) * W, r: Math.max(a.shoulderL.x, a.shoulderR.x) * W }
  const hipY = ((a.hipL.y + a.hipR.y) / 2) * H
  const stroke = W / 110
  const fig = node('div', { class: 'scan-fig' })
  const photo = node('img', { src: img.src, alt: '치수를 잰 사진' })
  const svg = svgNode('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' })
  const lm = pose.landmarks
  for (const [i, j] of BONES) svg.append(svgNode('line', { x1: lm[i].x * W, y1: lm[i].y * H, x2: lm[j].x * W, y2: lm[j].y * H, stroke: 'rgba(255,255,255,.85)', 'stroke-width': stroke * 0.7, 'stroke-linecap': 'round' }))
  const pad = (sh.r - sh.l) * 0.12
  const lines = [['shoulder', sh.y, sh.l, sh.r]]
  for (const k of ['chest', 'waist']) lines.push([k, sh.y + (hipY - sh.y) * BAND[k], sh.l + pad, sh.r - pad])
  for (const [k, y, x1, x2] of lines) {
    if (!Number.isFinite(r.values[k])) continue
    svg.append(svgNode('line', { x1, y1: y, x2, y2: y, stroke: COLOR[k], 'stroke-width': stroke, 'stroke-linecap': 'round' }))
    for (const x of [x1, x2]) svg.append(svgNode('circle', { cx: x, cy: y, r: stroke * 1.3, fill: COLOR[k] }))
  }
  fig.append(photo, svg)

  const table = node('table', { class: 'scan-table' })
  const head = node('tr')
  for (const t of ['부위', '사진에서', '키·몸무게', '채운 값']) head.append(node('th', {}, t))
  table.append(head)
  const cm = (v) => (Number.isFinite(v) ? `${v}` : '-')
  for (const [k, name] of PARTS) {
    const tr = node('tr')
    const th = node('th')
    th.append(node('i', { style: `background:${COLOR[k]}` }), document.createTextNode(name))
    tr.append(th, node('td', {}, cm(r.raw[k])), node('td', {}, cm(formula[k])), node('td', { class: 'v' }, cm(r.values[k])))
    table.append(tr)
  }
  const unit = node('p', { class: 'scan-unit' }, '단위 cm · 사진 값과 키·몸무게 공식을 섞어 채웠어요.')
  result.replaceChildren(fig, table, unit)
  result.hidden = false
}
const form = document.getElementById('form')
const box = document.createElement('div')
box.className = 'scan'
box.innerHTML = `<button type="button" class="scan-btn">사진으로 치수 재기</button>
<p class="scan-tip">머리부터 발끝까지 정면으로 나온 사진을 찍거나 골라 주세요. 몸에 붙는 옷, 팔은 살짝 벌리면 더 정확해요.</p>
<input type="file" accept="image/*" hidden />
<p class="scan-msg" role="status" aria-live="polite"></p>
<div class="scan-result" hidden></div>`
form.querySelector('details').before(box)
const btn = box.querySelector('.scan-btn')
const input = box.querySelector('input')
const msg = box.querySelector('.scan-msg')
const result = box.querySelector('.scan-result')
const say = (t, err = false) => {
  msg.textContent = t
  msg.className = `scan-msg${err ? ' err' : ''}`
}

// 큰 사진은 1024px로 줄여요(분석 속도·메모리).
const shrink = (file) =>
  loadImage(URL.createObjectURL(file)).then((img) => {
    const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k)
    c.height = Math.round(img.naturalHeight * k)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    URL.revokeObjectURL(img.src)
    return loadImage(c.toDataURL('image/jpeg', 0.9))
  })

btn.addEventListener('click', () => {
  const height = Number(form.elements.height.value)
  if (!(height >= 130 && height <= 220)) return say('키를 먼저 입력해 주세요. 사진 속 길이를 키로 cm로 바꿔요.', true)
  input.click()
})

input.addEventListener('change', async () => {
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  btn.disabled = true
  try {
    say('사진을 읽는 중이에요…')
    const img = await shrink(file)
    say('체형 분석 모델을 불러오는 중이에요 (처음 한 번 약 9MB)…')
    const pose = await detectPose(img)
    const f = form.elements
    const profile = { gender: f.gender.value || 'male', height: Number(f.height.value), weight: Number(f.weight.value) || 0 }
    const formula = profile.weight ? estimateBody(profile).values : {}
    const r = measureFromPose({ ...pose, heightCm: profile.height, formula })
    if (!r.ok) {
      result.hidden = true
      return say(r.reason, true)
    }
    const got = PARTS.filter(([k]) => Number.isFinite(r.values[k]))
    for (const [k] of got) f[`m-${k}`].value = r.values[k]
    showResult(img, pose, r, formula)
    say(`직접 잰 치수 칸에 채웠어요. 확인하고 저장하기를 눌러 주세요.${r.warnings.length ? ` ${r.warnings.join(' ')}` : ''}`)
  } catch {
    say('체형 분석 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', true)
  } finally {
    btn.disabled = false
  }
})
