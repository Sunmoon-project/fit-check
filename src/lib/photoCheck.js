// 입어 보기 사진 검사: 사진 속 관절(MediaPipe Pose 33점)·밝기·선명도를 보고 합성해도 되는 사진인지 정해요 (순수 함수, 웹·모바일 공용).
// 결과는 통과(pass)·주의(warn: 합성은 할 수 있음)·막음(block: 합성 요청을 보내지 않음)이고, 이유마다 안내 문구가 있어요.
// 기준값은 공개 사진으로 정한 어림값이에요. 모델이 사람을 놓치거나 관절을 잘못 찾으면 검사도 틀릴 수 있어요.
export const PHOTO_RULES = Object.freeze({
  MIN_VIS: 0.5,
  // 합성 모델은 사진을 세로 1024(3:4)로 맞춰 써요. 그 크기에서 몸통(어깨~골반)이 이보다 짧으면 너무 작은 사람이에요 (px)
  MIN_TORSO: 100,
  // 긴 변이 이보다 짧으면 사람이 화면을 채워도 해상도가 모자라요 (px)
  LOW_SIDE: 400,
  // 어깨선이 카메라에서 돌아간 각도 (도)
  YAW: { slight: 17, turned: 30, side: 60, back: 120 },
  // 몸통이 세로에서 기운 각도 (도)
  TILT: 35,
  // 허벅지가 아래를 향한 정도(1 = 똑바로 섬). 무릎이 사진 안에 보일 때만 봐요. 한쪽이라도 sat보다, 또는 모두 bent보다 작으면 앉은 자세예요
  THIGH_DOWN: { sat: 0.5, bent: 0.7 },
  // 손목이 몸 가운데 선을 넘어 반대쪽 어깨 폭의 이 비율보다 더 가면 팔이 몸을 가로지른 거예요(휴대폰을 든 한 손은 가운데 근처)
  CROSS: 0.25,
  // 몸통(어깨~골반) 가운데 사진에 들어온 비율이 이보다 작으면 상의가 잘린 거예요
  TORSO_IN: 0.7,
  // 두 번째 사람의 몸통이 가장 큰 사람의 이 비율보다 크면 누구에게 입힐지 알 수 없어요
  OTHER_SIZE: 0.5,
  // 사진의 밝은 쪽(상위 10%) 밝기 0~255: 이보다 어두우면 주의 / 사람을 못 찾은 까닭이 어둠이라고 볼 밝기(가운데 값)
  DIM: 70,
  DARK_MEDIAN: 40,
  // 얼굴 둘레와 사진 전체의 가장 뚜렷한 경계(상위 1%)가 모두 이보다 약하면 흐린 사진이에요
  SHARP: 40,
})

const FRONT = '정면으로 찍은 사진을 올려 주세요.'
/** 이유 코드 → 이유 한 문장(why) + 할 일 한 문장(todo). outline: false면 핏 윤곽을 그리지 않아요(막음은 모두 그리지 않아요). */
export const PHOTO_ISSUES = Object.freeze({
  broken: { level: 'block', why: '사진 파일이 아니거나 손상됐어요(일부만 저장됐을 수도 있어요).', todo: '사진을 다시 받거나 다른 사진을 올려 주세요.' },
  lowres: { level: 'block', why: '사진의 해상도가 너무 낮아요.', todo: '줄이지 않은 원본 사진을 올려 주세요.' },
  none: { level: 'block', why: '사진에서 사람을 찾지 못했어요.', todo: '한 사람이 머리부터 골반까지 나온 밝은 정면 사진을 올려 주세요.' },
  noneDark: { level: 'block', why: '사진이 어두워서 사람을 찾지 못했어요.', todo: `밝은 곳에서 ${FRONT}` },
  multi: { level: 'block', why: '여러 사람이 나와서 누구에게 입힐지 알 수 없어요.', todo: '혼자 나온 사진을 올려 주세요.' },
  small: { level: 'block', why: '사람이 너무 작게 나왔어요.', todo: '더 가까이에서 찍거나 사람만 크게 잘라 올려 주세요.' },
  tilted: { level: 'block', why: '사진이 돌아가 있거나 몸이 똑바로 서 있지 않아요.', todo: '머리가 위로 오게 똑바로 선 정면 사진을 올려 주세요.' },
  back: { level: 'block', why: '뒤로 돌아선 사진이에요.', todo: FRONT },
  side: { level: 'block', why: '몸이 옆으로 서 있어요.', todo: `카메라를 마주 보고 ${FRONT}` },
  turned: { level: 'block', why: '몸이 비스듬히 돌아가 있어요.', todo: `어깨가 카메라를 똑바로 향하게 서서 ${FRONT}` },
  sitting: { level: 'block', why: '앉아 있는 사진이에요.', todo: `똑바로 서서 ${FRONT}` },
  arms: { level: 'block', why: '팔이 몸을 가리고 있어요.', todo: `팔을 내리고 ${FRONT}` },
  crop: { level: 'block', why: '상의가 들어갈 자리가 사진 밖으로 잘렸어요.', todo: '어깨부터 골반까지 다 나온 사진을 올려 주세요.' },
  legs: { level: 'block', why: '하의가 들어갈 자리가 사진 밖으로 잘렸어요.', todo: '골반부터 발까지 다 나온 사진을 올려 주세요.' },
  slight: { level: 'warn', why: '몸이 조금 비스듬해서 윤곽과 그림이 어긋날 수 있어요.', todo: '더 정확하게 보려면 정면 사진을 올려 주세요.' },
  hand: { level: 'warn', outline: false, why: '손이 옷 앞을 가려서 그림이 어색할 수 있고 핏 윤곽은 그리지 않아요.', todo: '더 정확하게 보려면 팔을 내린 사진을 올려 주세요.' },
  hem: { level: 'warn', outline: false, why: '골반이 보이지 않아 옷 밑단을 확인할 수 없고 핏 윤곽은 그리지 않아요.', todo: '밑단까지 보려면 허벅지까지 나온 사진을 올려 주세요.' },
  dim: { level: 'warn', why: '사진이 어두워서 그림이 어색할 수 있어요.', todo: '더 정확하게 보려면 밝은 곳에서 찍은 사진을 올려 주세요.' },
  blur: { level: 'warn', why: '사진이 흐려서 그림도 흐릴 수 있어요.', todo: '더 정확하게 보려면 초점이 맞은 사진을 올려 주세요.' },
  unavailable: { level: 'warn', outline: false, why: '사진이 알맞은지 확인하지 못했어요.', todo: '사진 문제가 아니니 그대로 입어 볼 수 있어요.' },
})

const J = { nose: 0, shL: 11, shR: 12, wrL: 15, wrR: 16, hipL: 23, hipR: 24, knL: 25, knR: 26 }
const DEG = 180 / Math.PI
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

// 한 사람의 몸통: 사진 픽셀 좌표의 어깨 가운데(s)·골반 가운데(h)·몸통 길이(len)
function torsoOf({ landmarks }, width, height) {
  const at = (i) => ({ x: landmarks[i].x * width, y: landmarks[i].y * height, v: landmarks[i].visibility ?? 1 })
  const s = mid(at(J.shL), at(J.shR))
  const h = mid(at(J.hipL), at(J.hipR))
  return { at, s, h, len: Math.hypot(h.x - s.x, h.y - s.y), half: Math.hypot(at(J.shL).x - at(J.shR).x, at(J.shL).y - at(J.shR).y) / 2 }
}

// 어깨선이 돌아간 각도. 0 = 정면, ±90 = 옆, ±180 = 뒤. 3D 관절이 없으면 어깨 폭과 몸통 길이의 비율로 어림해요(정면에서 약 0.68).
function yawOf({ world }, t) {
  if (world) return Math.atan2(world[J.shR].z - world[J.shL].z, world[J.shL].x - world[J.shR].x) * DEG
  const facing = t.at(J.shL).x >= t.at(J.shR).x ? 1 : -1
  const yaw = Math.acos(Math.min(1, (t.half * 2) / t.len / 0.6)) * DEG
  return facing > 0 ? yaw : 180 - yaw
}

// 관절이 하나도 보이지 않으면 사람이 아니라 헛잡힌 것이에요(옷걸이·마네킹 등)
const isSeen = ({ landmarks }) => landmarks.some((p) => (p.visibility ?? 1) >= PHOTO_RULES.MIN_VIS)

// 가장 큰 사람(main)과, 그 사람과 비슷하게 큰 다른 사람이 있는지. 같은 사람을 두 번 찾은 것과 뒤집힌 엉뚱한 관절은 세지 않아요.
function pickPerson(people, width, height) {
  const list = people.map((p, i) => ({ i, t: torsoOf(p, width, height) })).filter(({ i }) => isSeen(people[i]))
  const upright = list.filter(({ t }) => t.h.y > t.s.y)
  const from = (upright.length ? upright : list).sort((a, b) => b.t.len - a.t.len)
  const [main, ...rest] = from
  const apart = ({ t }) => Math.hypot(t.s.x - main.t.s.x, t.s.y - main.t.s.y) > Math.max(main.t.half, t.half)
  return { main, others: rest.some((o) => o.t.len > main.t.len * PHOTO_RULES.OTHER_SIZE && apart(o)) }
}

const inFrame = (p, width, height) => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height

// 앉은 자세: 한쪽 허벅지라도 거의 수평이면 'sat', 보이는 허벅지가 모두 굽었으면 'bent', 아니면 ''
// 한 다리에 힘을 빼고 선 사람은 막지 않아요. 무릎이 사진 밖이면 알 수 없어요.
function sitting({ world }, t, height, seen) {
  if (!world) return ''
  const down = [[J.hipL, J.knL], [J.hipR, J.knR]].filter(([, knee]) => seen(knee) && t.at(knee).y <= height).map(([hip, knee]) => {
    const [a, b] = [world[hip], world[knee]]
    return (b.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  })
  if (down.some((d) => d < PHOTO_RULES.THIGH_DOWN.sat)) return 'sat'
  return down.length && down.every((d) => d < PHOTO_RULES.THIGH_DOWN.bent) ? 'bent' : ''
}

// 손목이 몸통 앞에 있는지. u = 몸 가운데 선에서 그 팔의 어깨 쪽으로 간 비율(반대쪽으로 넘어가면 -), v = 어깨(0)~골반(1) 높이
// crossed: 팔이 반대쪽으로 넘어갔거나 두 손이 모두 몸통 앞, front: 한 손만 몸통 앞
function handsOf(t, axis, seen) {
  const hands = [[J.wrL, J.shL], [J.wrR, J.shR]].filter(([w]) => seen(w)).map(([w, s]) => {
    const p = t.at(w)
    const v = ((p.x - t.s.x) * axis.x + (p.y - t.s.y) * axis.y) / t.len
    const side = Math.sign(t.at(s).x - t.s.x) || 1
    return { u: ((p.x - (t.s.x + (t.h.x - t.s.x) * v)) * side) / t.half, v }
  }).filter(({ v }) => v > 0.1 && v < 0.9)
  const front = hands.filter(({ u }) => Math.abs(u) < 0.6)
  return { crossed: front.length > 1 || hands.some(({ u }) => u < -PHOTO_RULES.CROSS), front: front.length > 0 }
}

const result = (codes, main = -1) => {
  const issues = codes.map((code) => ({ code, ...PHOTO_ISSUES[code] }))
  const level = issues.some((x) => x.level === 'block') ? 'block' : issues.length ? 'warn' : 'pass'
  return { level, issues, main, outline: level !== 'block' && issues.every((x) => x.outline !== false) }
}

/**
 * people: [{ landmarks: [{x,y,visibility}] 33개(0~1), world: [{x,y,z}] 33개(m) 또는 null }], width·height: 사진 크기(px)
 * stats: imageStats 결과 또는 null, broken: 파일이 손상됨, unavailable: 사람 찾기 기능을 못 불러옴(사진 탓이 아님)
 * category: 옷 종류. 하의는 상체 기준(팔·밑단) 대신 골반이 보이는지만 봐요
 * @returns {{ level: 'pass'|'warn'|'block', issues: {code, level, why, todo}[], main: number, outline: boolean }}
 *   main: people에서 입힐 사람의 자리(없으면 -1), outline: 핏 윤곽을 그려도 되는지. 막음이면 가장 먼저 고칠 이유 하나만 줘요
 */
export function checkPhoto({ broken = false, unavailable = false, width = 0, height = 0, people = [], stats = null, category = 'top' } = {}) {
  const R = PHOTO_RULES
  if (broken) return result(['broken'])
  if (unavailable) return result(['unavailable'])
  if (Math.max(width, height) < R.LOW_SIDE) return result(['lowres'])
  if (!people.some(isSeen)) return result([stats && stats.median < R.DARK_MEDIAN ? 'noneDark' : 'none'])

  const { main, others } = pickPerson(people, width, height)
  const { t, i } = main
  const block = (code) => result([code], i)
  if (others) return block('multi')
  if (t.len * (1024 / Math.max(height, (width * 4) / 3)) < R.MIN_TORSO) return block('small')
  const axis = { x: (t.h.x - t.s.x) / t.len, y: (t.h.y - t.s.y) / t.len }
  if (Math.acos(Math.max(-1, Math.min(1, axis.y))) * DEG > R.TILT) return block('tilted')
  const yaw = Math.abs(yawOf(people[i], t))
  if (yaw > R.YAW.back) return block('back')
  if (yaw > R.YAW.side) return block('side')
  if (yaw > R.YAW.turned) return block('turned')

  const seen = (k) => t.at(k).v >= R.MIN_VIS
  const warn = []
  if (yaw > R.YAW.slight) warn.push('slight')
  const torso = category === 'bottom' ? null : { ...handsOf(t, axis, seen), shoulders: [J.shL, J.shR].every((k) => seen(k) && inFrame(t.at(k), width, height)) }
  if (torso && !torso.shoulders) return block('crop')
  const sit = sitting(people[i], t, height, seen)
  if (sit === 'sat') return block('sitting')
  if (torso?.crossed) return block('arms')
  if (sit) return block('sitting')
  if (!torso && (![J.hipL, J.hipR].every(seen) || t.h.y > height)) return block('legs')
  if (torso) {
    if ((height - t.s.y) / (t.h.y - t.s.y) < R.TORSO_IN) return block('crop')
    if (torso.front) warn.push('hand')
    if (![J.hipL, J.hipR].every(seen) || t.h.y > height) warn.push('hem')
  }
  if (stats && stats.bright < R.DIM) warn.push('dim')
  if (stats?.sharp != null && Math.max(stats.sharp, stats.detail) < R.SHARP) warn.push('blur')
  return result(warn, i)
}

/** 화면에 보여줄 문장(이유 + 할 일). 문제가 없으면 '' */
export const photoMessage = (check) => (check?.issues || []).map((x) => `${x.why} ${x.todo}`).join(' ')

/**
 * 밝기와 선명도 (0~255). rgba: 긴 변 512px 안팎으로 줄인 사진의 픽셀, landmarks: 입힐 사람의 관절(0~1) 또는 null
 * sharp: 얼굴 둘레의 선명도(배경만 흐린 사진에 속지 않게), 얼굴이 사진 밖이면 null. detail: 사진 전체의 선명도
 */
export function imageStats(rgba, w, h, landmarks = null) {
  const luma = new Float32Array(w * h)
  for (let i = 0; i < luma.length; i++) luma[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
  const sorted = Float32Array.from(luma).sort()
  // 네모 안 밝기 변화의 상위 1%
  const edge = (x0, y0, x1, y1) => {
    const grad = []
    for (let y = Math.max(1, Math.floor(y0)); y < Math.min(h - 1, y1); y++) {
      for (let x = Math.max(1, Math.floor(x0)); x < Math.min(w - 1, x1); x++) {
        const i = y * w + x
        grad.push(Math.abs(luma[i + 1] - luma[i - 1]) + Math.abs(luma[i + w] - luma[i - w]))
      }
    }
    return grad.length ? Float32Array.from(grad).sort()[Math.floor(grad.length * 0.99)] : null
  }
  const stats = { median: sorted[Math.floor(sorted.length * 0.5)], bright: sorted[Math.floor(sorted.length * 0.9)], detail: edge(0, 0, w, h), sharp: null }
  if (landmarks) {
    const r = torsoOf({ landmarks }, w, h).len * 0.35
    const [cx, cy] = [landmarks[J.nose].x * w, landmarks[J.nose].y * h]
    stats.sharp = edge(cx - r, cy - r, cx + r, cy + r)
  }
  return stats
}

/**
 * 파일이 끝까지 있는지 (JPEG·PNG·WebP). 브라우저는 일부만 남은 사진도 빈 자리를 채워 열어 버려서 따로 확인해요.
 * 모르는 형식은 true: 브라우저가 열 수 있는지로 정해요.
 */
export function isWholeImage(bytes) {
  const n = bytes.length
  if (!n) return false
  const u16 = (i) => bytes[i] * 256 + bytes[i + 1]
  const text = (i) => String.fromCharCode(...bytes.subarray(i, i + 4))
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    // 머리말 칸(길이가 적힌 칸)을 건너 사진 데이터(SOS)까지 간 뒤, 그 뒤에서 끝 표시(FFD9)를 찾아요.
    let i = 2
    while (i + 3 < n && bytes[i] === 0xff && bytes[i + 1] !== 0xda) i += bytes[i + 1] === 0xff ? 1 : 2 + u16(i + 2)
    for (; i + 1 < n; i++) if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) return true
    return false
  }
  if (bytes[0] === 0x89 && text(1).startsWith('PNG')) {
    for (let i = 8; i + 12 <= n; i += 12 + u16(i) * 65536 + u16(i + 2)) if (text(i + 4) === 'IEND') return true
    return false
  }
  if (n >= 12 && text(0) === 'RIFF' && text(8) === 'WEBP') return n >= 8 + bytes[4] + bytes[5] * 256 + bytes[6] * 65536 + bytes[7] * 16777216
  return true
}
