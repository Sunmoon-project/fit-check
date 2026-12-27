// 정면 전신 사진의 관절 위치(MediaPipe Pose, 33점)와 사람 윤곽(분할 마스크)으로 체형을 대략 추정해요 (순수 함수).
// - 축척: 내 키(cm) ÷ 사진 속 키(px). 사진 속 키는 눈~발뒤꿈치 길이를 성인 평균 비율로 나눠 구해요.
// - 어깨너비: 두 어깨 관절 사이 거리 × SHOULDER_K (관절은 어깨 끝보다 안쪽이라 넓혀요).
// - 가슴·허리·엉덩이: 그 높이의 윤곽 너비를 앞뒤 두께 비율을 가정한 타원 둘레로 바꿔요.
// - 결과는 키·몸무게 공식값과 섞고 공식값의 ±MAX_DEV 안으로 묶어요. 옷 두께·자세·렌즈 왜곡 때문에 오차가 커서 '사진 추정'으로만 써요.
// 상수는 앱의 공식 추정값과 평균 체형에서 맞도록 정한 휴리스틱이고, 실제 줄자 측정으로 검증하지 않았어요.

const L = { nose: 0, eyeL: 2, eyeR: 5, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, hipL: 23, hipR: 24, knL: 25, knR: 26, ankL: 27, ankR: 28, heelL: 29, heelR: 30 }
const EYE_RATIO = 0.935 // 눈높이 ≈ 키의 93.5%
const ANKLE_RATIO = 0.045 // 발목 높이 ≈ 키의 4.5%
export const SHOULDER_K = 1.27 // 어깨 관절 거리 → 어깨너비(어깨 끝~끝)
const DEPTH = { chest: 0.72, waist: 0.75, hip: 0.8, thigh: 0.95 } // 앞뒤 두께 ÷ 좌우 너비 (가정)
// 가슴 단면은 타원보다 각져 있어 타원 둘레가 실제보다 8% 안팎 작게 나와요 (평균 체형 폭·두께로 비교한 값).
const GIRTH_K = { chest: 1.08, waist: 1, hip: 1 }
export const BAND = { chest: 0.33, waist: 0.62, hip: 1.08 } // 어깨선(0)~골반 관절선(1) 사이 상대 높이
const ARM_W = 0.055 // 팔 두께 ≈ 키의 5.5% (팔 중심선에서 몸통 쪽으로 이만큼의 절반을 빼요)
const PHOTO_WEIGHT = 0.6
const MAX_DEV = 0.12
const MIN_VIS = 0.5
// 일부만 보일 때의 축척 기준: 키 대비 각 높이의 평균 비율 (눈 93.5%, 어깨 81.8%, 골반 관절 53%, 발목 4.3%)
const SHOULDER_H = 0.818
const HIP_H = 0.53
const ANKLE_H = 0.043
// 다리길이(안쪽 길이: 가랑이~바닥)는 골반 관절~발목 거리의 약 0.92배 (평균 체형에서 맞춘 값)
const LEG_K = 0.924
// 목 옆점(HPS): 사이즈표 총장은 보통 여기서 재는데 관절에는 없어요. 어깨 관절에서 위·안쪽으로 키 대비 평균 비율만큼 옮겨 어림해요.
// 휴리스틱(평균 체형 어림), 시험 세트로 보정 예정.
const NECK_RISE = 0.037 // 어깨 관절 → 목 옆점 높이 ≈ 키의 3.7% (175cm면 약 6.5cm 위)
const NECK_HALF = 0.04 // 목 밑 너비의 절반 ≈ 키의 4% (175cm면 가운데에서 좌우 7cm)

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const half = (v) => Math.round(v * 2) / 2
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// 거리 보정: 카메라 화각을 몰라 긴 변 65도로 가정해요 (ponytail: 기기별 초점거리를 알 수 있으면 FOCAL만 바꾸면 돼요).
const FOCAL = 0.785 // 초점거리(px) ÷ 사진 긴 변(px)
// 가까이서 찍으면 몸의 앞뒤 두께(반두께 b) 때문에 윤곽이 실제보다 넓게 보여요: 실제 너비 = 보이는 너비 × √(1 − (b/거리)²)
export const perspectiveWidth = (wCm, depthRatio, distCm) => wCm * Math.sqrt(1 - Math.min(0.5, (wCm * depthRatio) / 2 / distCm) ** 2)

// 타원 둘레 (라마누잔 근사)
export function ellipseCircumference(width, depthRatio) {
  const a = width / 2
  const b = (width * depthRatio) / 2
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

// 마스크 한 줄에서 cx를 포함하는 연속 구간의 너비(px). cx가 사람 밖이면 null.
export function rowWidth(mask, mw, mh, y, cx, threshold = 0.5) {
  const row = Math.round(y)
  const x0 = Math.round(cx)
  if (row < 0 || row >= mh || x0 < 0 || x0 >= mw) return null
  const at = (x) => mask[row * mw + x] >= threshold
  if (!at(x0)) return null
  let l = x0
  let r = x0
  while (l > 0 && at(l - 1)) l--
  while (r < mw - 1 && at(r + 1)) r++
  return r - l + 1
}

// 어깨→팔꿈치→손목 선에서 높이 y의 팔 중심 x. 그 높이에 팔이 없거나 관절이 안 보이면 null.
function armXAt(pts, y) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    if (!a || !b) return null
    if (a.y === b.y || y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y)) continue
    return a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)
  }
  return null
}

/**
 * landmarks: [{x,y,visibility}] 정규화 좌표(0~1) 33개, width/height: 사진 크기(px)
 * mask: Float32Array(maskW*maskH, 0~1) 또는 null, heightCm: 내 키, formula: 키·몸무게 공식 추정값 { shoulder, chest, waist, hip }
 * @returns {{ ok: true, values, raw, anchors, warnings } | { ok: false, reason }}
 */
export function measureFromPose({ landmarks, width, height, mask = null, maskW = 0, maskH = 0, heightCm, formula = {}, want = 'full' }) {
  if (!Array.isArray(landmarks) || landmarks.length < 31) return { ok: false, reason: '사람을 찾지 못했어요. 정면 전신이 나온 밝은 사진으로 다시 해 주세요.' }
  if (!(heightCm >= 130 && heightCm <= 220) || !(width > 0 && height > 0)) return { ok: false, reason: '내 정보의 키를 먼저 입력해 주세요.' }
  const P = (i) => ({ x: landmarks[i].x * width, y: landmarks[i].y * height, v: landmarks[i].visibility ?? 1 })
  const seen = (i) => landmarks[i] && (landmarks[i].visibility ?? 1) >= MIN_VIS
  // up/lo: 상체(어깨·골반)·하체(골반·발목)가 보이는지. want('upper'|'lower')를 고르면 그쪽이 꼭 보여야 하고 그쪽만 재요.
  // 'full'(기본)은 보이는 만큼 재요.
  const up = [L.shL, L.shR, L.hipL, L.hipR].every(seen)
  const lo = [L.hipL, L.hipR, L.ankL, L.ankR].every(seen)
  const upper = up && want !== 'lower'
  const lower = lo && want !== 'upper'
  if (!upper && !lower) {
    const reason = want === 'upper' ? '상체는 머리부터 골반까지 나와야 해요.' : want === 'lower' ? '하체는 골반부터 발끝까지 나와야 해요.' : '상체(어깨·골반)나 하체(골반·발목) 중 한쪽은 다 보여야 해요. 몸이 화면 안에 들어오게 조금 멀리서 찍어 주세요.'
    return { ok: false, reason }
  }
  const scope = upper && lower ? 'full' : upper ? 'upper' : 'lower'
  const eyesOk = seen(L.eyeL) && seen(L.eyeR)
  const heelsOk = seen(L.heelL) && seen(L.heelR)
  const hipC = mid(P(L.hipL), P(L.hipR))
  // 사진 속 키(px): 눈~발이 다 보이면 기존 방식, 아니면 보이는 구간을 평균 비율로 키로 환산해요.
  let statPx
  if (eyesOk && lo) {
    const eye = mid(P(L.eyeL), P(L.eyeR))
    const foot = heelsOk ? Math.max(P(L.heelL).y, P(L.heelR).y) : Math.max(P(L.ankL).y, P(L.ankR).y)
    statPx = (foot - eye.y) / (heelsOk ? EYE_RATIO : EYE_RATIO - ANKLE_RATIO)
  } else if (lo) {
    const ank = Math.max(P(L.ankL).y, P(L.ankR).y)
    statPx = (ank - hipC.y) / (HIP_H - ANKLE_H)
  } else if (eyesOk) {
    statPx = (hipC.y - mid(P(L.eyeL), P(L.eyeR)).y) / (EYE_RATIO - HIP_H)
  } else {
    statPx = (hipC.y - mid(P(L.shL), P(L.shR)).y) / (SHOULDER_H - HIP_H)
  }
  if (!(statPx > height * (up && lo ? 0.3 : 0.2))) return { ok: false, reason: '사람이 너무 작게 나왔어요. 화면을 거의 채우도록 찍어 주세요.' }
  const cmPerPx = heightCm / statPx

  // 카메라까지 추정 거리(cm): 1px가 몇 cm인지 × 초점거리(px)
  const distanceCm = cmPerPx * FOCAL * Math.max(width, height)
  const warnings = []
  const raw = {}
  const marks = {} // 부위별로 잰 위치 (사진 대비 0~1 점들): 화면에 선과 cm를 그려요
  const mark = (k, ...pts) => { marks[k] = pts.map((p) => ({ x: p.x / width, y: p.y / height })) }
  const girth = (wPx, depth) => ellipseCircumference(perspectiveWidth(wPx * cmPerPx, depth, distanceCm), depth)
  const shL = P(L.shL)
  const shR = P(L.shR)
  const shC = mid(shL, shR)
  const shPx = dist(shL, shR)
  if (upper) {
    const tilt = (Math.abs(Math.atan2(shR.y - shL.y, shR.x - shL.x)) * 180) / Math.PI
    if (Math.min(tilt, 180 - tilt) > 8) warnings.push('어깨가 기울어짐 → 똑바로 서기')
    if (shPx < dist(P(L.hipL), P(L.hipR)) * 1.1) warnings.push('몸이 옆으로 돌아감 → 정면 보기')
    raw.shoulder = shPx * cmPerPx * SHOULDER_K
    const wide = (p) => ({ x: shC.x + (p.x - shC.x) * SHOULDER_K, y: p.y })
    mark('shoulder', wide(shL), wide(shR))
    const side = [[L.shL, L.elL, L.wrL], [L.shR, L.elR, L.wrR]].find((a) => a.every(seen))
    if (side) mark('arm', ...side.map(P))
    // 팔길이: 어깨 관절~팔꿈치~손목 길이. 팔꿈치·손목이 한쪽이라도 보여야 하고, 양쪽이 보이면 평균이에요.
    const armLen = (s, e, w) => (seen(s) && seen(e) && seen(w) ? (dist(P(s), P(e)) + dist(P(e), P(w))) * cmPerPx : null)
    const arms = [armLen(L.shL, L.elL, L.wrL), armLen(L.shR, L.elR, L.wrR)].filter(isNum)
    if (arms.length) raw.arm = arms.reduce((x, y) => x + y, 0) / arms.length
    else warnings.push('팔길이 못 잼 → 팔꿈치·손목까지 나오게 찍기')
  }
  if (lower) {
    // 다리길이: 골반 관절~발목 거리에서 가랑이~바닥 길이로 환산
    const ank = mid(P(L.ankL), P(L.ankR))
    raw.leg = dist(hipC, ank) * cmPerPx * LEG_K
    mark('leg', P(L.hipL), mid(P(L.hipL), P(L.ankL)), P(L.ankL))
  }
  if (scope === 'upper') warnings.push('상체만 측정 (어깨·가슴·팔길이)')
  if (scope === 'lower') warnings.push('하체만 측정 (허리·엉덩이·허벅지·다리길이)')

  if (mask && maskW > 0 && maskH > 0) {
    const sx = maskW / width
    const sy = maskH / height
    // 위쪽 기준선: 어깨가 보이면 어깨선, 아니면 골반 관절 위쪽으로 평균 몸통 길이만큼 올려 잡아요.
    const torso = up ? hipC.y - shC.y : (SHOULDER_H - HIP_H) * statPx
    const topY = up ? shC.y : hipC.y - torso
    const topX = up ? shC.x : hipC.x
    const arm = (s, e, w) => [P(s), seen(e) ? P(e) : null, seen(w) ? P(w) : null]
    const armL = up ? arm(L.shL, L.elL, L.wrL) : [null]
    const armR = up ? arm(L.shR, L.elR, L.wrR) : [null]
    const armHalf = (ARM_W * statPx) / 2
    // 상체만 보이면 어깨·가슴·팔길이만, 하체만 보이면 허리·엉덩이·허벅지·다리길이만 재요 (전신이면 모두).
    const parts = [...(upper ? ['chest'] : []), ...(lower ? ['waist', 'hip'] : [])]
    for (const part of parts) {
      // 얇은 띠 몇 줄을 재서 가슴은 가운데값, 허리는 가장 좁은 값, 엉덩이는 가장 넓은 값을 써요.
      const ws = []
      let cutMax = 0 // 팔 때문에 잘라낸 비율 중 가장 큰 값
      for (const d of [-0.03, -0.015, 0, 0.015, 0.03]) {
        const y = topY + torso * (BAND[part] + d)
        const cx = topX + (hipC.x - topX) * (BAND[part] + d)
        let w = rowWidth(mask, maskW, maskH, y * sy, cx * sx)
        if (!w) continue
        w /= sx
        // 팔이 몸통 옆에 붙어 있으면 윤곽에 팔까지 잡혀요: 두 팔 중심선 안쪽(팔 두께 절반씩 뺀 폭)까지만 몸통으로 봐요.
        const xl = up ? armXAt(armL, y) : null
        const xr = up ? armXAt(armR, y) : null
        if (xl != null && xr != null) {
          const inner = Math.abs(xr - xl) - 2 * armHalf
          if (inner < w) {
            cutMax = Math.max(cutMax, (w - inner) / w)
            w = inner
          }
        }
        if (w > 0) ws.push({ w, cx, y })
      }
      if (!ws.length) continue
      ws.sort((a, b) => a.w - b.w)
      const row = part === 'waist' ? ws[0] : part === 'hip' ? ws[ws.length - 1] : ws[Math.floor(ws.length / 2)]
      let wPx = row.w
      // 팔이 몸통에 붙어 윤곽의 20% 넘게 잘라냈거나 너비가 어깨 관절 거리의 1.45배를 넘으면 그 높이 윤곽은 믿기 어려워요.
      const armBlocked = cutMax > 0.2 || (up && part !== 'hip' && wPx > shPx * 1.45)
      if (armBlocked) {
        if (part === 'chest') {
          // 가슴은 비워 두지 않고 어깨 관절 거리 기준으로 짐작해요 (평균 체형에서 가슴 너비 ≈ 어깨 관절 거리의 0.95배).
          wPx = shPx * 0.95
          warnings.push('가슴은 어깨너비로 짐작 (정확도 낮음) → 팔을 몸에서 떼기')
        } else {
          if (!warnings.some((w) => w.includes('팔을 몸에서'))) warnings.push('팔에 가려 일부 둘레 못 잼 → 팔을 몸에서 떼기')
          continue
        }
      }
      raw[part] = girth(wPx, DEPTH[part]) * GIRTH_K[part]
      mark(part, { x: row.cx - wPx / 2, y: row.y }, { x: row.cx + wPx / 2, y: row.y })
    }
    if (lower) {
      if (!raw.hip) warnings.push('엉덩이 제외 (윤곽을 못 읽음)')
      // 허벅지: 골반~무릎 사이 여러 높이에서 다리 한쪽의 너비를 재요. 다리를 벌리면 다리 중심이 골반 아래가 아니라
      // 골반~무릎 선 위에 있어요. 두 다리가 붙어 하나로 잡힌 줄은 절반을 써요(떨어진 줄이 하나라도 있으면 그것만).
      const legs = [[L.hipL, L.knL], [L.hipR, L.knR]].map(([h, k]) => [P(h), seen(k) ? P(k) : { x: P(h).x, y: P(h).y + 0.245 * statPx }])
      const one = []
      const both = []
      for (const t of [0.3, 0.4, 0.5, 0.6]) {
        const at = legs.map(([h, k]) => ({ x: h.x + (k.x - h.x) * t, y: h.y + (k.y - h.y) * t }))
        for (const [n, c] of at.entries()) {
          const px = rowWidth(mask, maskW, maskH, c.y * sy, c.x * sx)
          if (!px) continue
          const w = px / sx
          const o = at[1 - n]
          const joined = Array.from({ length: 21 }, (_, i) => c.x + ((o.x - c.x) * i) / 20)
            .every((x) => mask[Math.round(c.y * sy) * maskW + Math.round(x * sx)] >= 0.5)
          const leg = joined ? w / 2 : w
          // 키의 4~15%를 벗어나면 다리가 아니라 손·배경이 섞인 것으로 보고 버려요.
          if (leg > 0.04 * statPx && leg < 0.15 * statPx) (joined ? both : one).push({ w: leg, ...c })
        }
      }
      const found = (one.length ? one : both).sort((a, b) => a.w - b.w)
      if (found.length) {
        const row = found[Math.floor(found.length / 2)]
        raw.thigh = girth(row.w, DEPTH.thigh)
        mark('thigh', { x: row.x - row.w / 2, y: row.y }, { x: row.x + row.w / 2, y: row.y })
        if (!one.length) warnings.push('허벅지는 두 다리 폭의 절반으로 짐작 (정확도 낮음) → 다리 벌리기')
      } else warnings.push('허벅지 못 잼 → 몸에 붙는 하의 입고 다리 벌리기')
    }
  } else {
    warnings.push('둘레 못 잼 (사람 윤곽을 못 찾음)')
  }

  // 허리가 가슴·엉덩이보다 넓게 나오면 헐렁한 옷이 잡힌 것으로 보고 허리는 쓰지 않아요.
  const wider = [raw.chest, raw.hip].filter(isNum)
  if (isNum(raw.waist) && wider.length && raw.waist > Math.max(...wider) * 1.05) {
    delete raw.waist
    warnings.push('허리 제외 (헐렁한 옷) → 몸에 붙는 옷 입기')
  }

  const values = {}
  for (const [k, v] of Object.entries(raw)) {
    const f = formula[k]
    if (!isNum(v)) continue
    if (!isNum(f)) { values[k] = half(v); continue }
    const blended = PHOTO_WEIGHT * v + (1 - PHOTO_WEIGHT) * f
    values[k] = half(Math.min(f * (1 + MAX_DEV), Math.max(f * (1 - MAX_DEV), blended)))
  }
  const norm = (p) => ({ x: p.x / width, y: p.y / height })
  // 사진 픽셀 좌표의 기준점: 옷 윤곽(fitGeometry)을 그릴 때 써요. 안 보이는 관절은 null이에요.
  const px = (p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })
  const at = (i) => (seen(i) ? px(P(i)) : null)
  let neckL = null
  let neckR = null
  if (up && shPx > 0) {
    // 어깨 관절 쪽으로 가운데에서 NECK_HALF만큼, 그 자리에서 NECK_RISE만큼 위
    const ux = (shL.x - shC.x) / (shPx / 2)
    const uy = (shL.y - shC.y) / (shPx / 2)
    const h = NECK_HALF * statPx
    const rise = NECK_RISE * statPx
    neckL = px({ x: shC.x + ux * h, y: shC.y + uy * h - rise })
    neckR = px({ x: shC.x - ux * h, y: shC.y - uy * h - rise })
  }
  const joints = {
    shoulderL: at(L.shL), shoulderR: at(L.shR), elbowL: at(L.elL), elbowR: at(L.elR), wristL: at(L.wrL), wristR: at(L.wrR),
    hipL: at(L.hipL), hipR: at(L.hipR), neckL, neckR,
  }
  return {
    ok: true,
    values,
    raw: Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, half(v)])),
    // 합성 미리보기가 옷을 얹을 위치 (사진 대비 0~1)
    scope, // 'full' | 'upper' | 'lower'
    anchors: { shoulderL: norm(shL), shoulderR: norm(shR), hipL: norm(P(L.hipL)), hipR: norm(P(L.hipR)), ankle: norm(mid(P(L.ankL), P(L.ankR))) },
    warnings,
    marks,
    distanceCm: Math.round(distanceCm),
    cmPerPx, // 사진 1px이 몇 cm인지 (키 ÷ 사진 속 키)
    joints, // 사진 픽셀 좌표: 어깨·팔꿈치·손목·골반 관절 + 목 옆점(어림)
  }
}

/** 둘레(cm) → 정면 사진에서 보이는 몸 폭(cm). measureFromPose가 폭을 둘레로 바꾼 것의 반대예요(원근 보정은 빼요). */
export function visibleWidthCm(girthCm, part = 'chest') {
  return girthCm / (ellipseCircumference(1, DEPTH[part] ?? DEPTH.chest) * (GIRTH_K[part] ?? 1))
}

/** 미리보기 배치: 관절 위치로 옷 너비·위치를 정해요 (사진 대비 %). 관절이 없으면 null. */
export function anchorLayout(anchors, category, scale = 1) {
  if (!anchors) return null
  const sh = (anchors.shoulderR.x + anchors.shoulderL.x) / 2
  const shW = Math.abs(anchors.shoulderR.x - anchors.shoulderL.x)
  const hipY = (anchors.hipL.y + anchors.hipR.y) / 2
  const shY = (anchors.shoulderL.y + anchors.shoulderR.y) / 2
  if (category === 'bottom') {
    const w = Math.abs(anchors.hipR.x - anchors.hipL.x) * 2.1 * scale
    const cx = (anchors.hipL.x + anchors.hipR.x) / 2
    return { widthPct: w * 100, leftPct: (cx - w / 2) * 100, topPct: (hipY - (hipY - shY) * 0.15) * 100 }
  }
  const w = shW * (category === 'outer' ? 1.75 : 1.6) * scale
  return { widthPct: w * 100, leftPct: (sh - w / 2) * 100, topPct: (shY - (hipY - shY) * 0.12) * 100 }
}
