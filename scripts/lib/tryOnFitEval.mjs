// 입어 보기 평가(설계 3-5절) 중 사람 없이 잴 수 있는 것: 합성 그림에서 옷 영역을 찾아
// 밑단·어깨선 폭·소매 끝을 재고, 사이즈표가 말하는 윤곽(fitGeometry)과 비교해요. 순수 함수예요.
// 옷 영역 찾기(1단계, 새 의존성 없음): 입력 사진과 결과의 색 차이 + 옷 사진 대표색과 가까운 색 + 몸통에서 이어진 덩어리.
// 한계: 옷 색이 지금 입은 옷·바지·배경과 비슷하면 틀려요. 무늬 옷, 그림자 진 부분, 모델이 마스크 안에 그린 다른 옷(속옷·바지)은
// 색으로만 구분해요. 정확도를 주장하는 숫자가 아니라 사이즈별 차이가 그림에 나타나는지 보는 숫자예요.

export const EVAL = Object.freeze({
  DIFF_MIN: 30, // 입력 사진과 결과의 색 차이(RGB 거리)가 이보다 커야 바뀐 픽셀
  COLOR_MAX: 95, // 옷 대표색과의 RGB 거리가 이보다 작아야 옷 픽셀
  HEM_BAND: 0.4, // 밑단은 몸 가운데 ± (가슴 반폭 × 이 값) 띠에서 재요
  HEM_GAP_PX: 6, // 밑단을 찾을 때 이만큼 끊겨도 이어진 것으로 봐요
  SHOULDER_BELOW_CM: 4, // 어깨선 폭은 어깨 솔기보다 이만큼 아래 줄에서 재요
  SLEEVE_BAND_CM: 4, // 팔 관절선에서 바깥쪽으로 이만큼 안에 옷이 있으면 소매로 봐요
  SLEEVE_GAP_CM: 3, // 소매가 이만큼 끊기면 거기서 끝난 것으로 봐요
  SLEEVE_EXTEND_CM: 40, // 손목 너머까지 이만큼 더 찾아요
  ORDER_TOL_CM: 0.5, // 큰 사이즈가 이만큼 넘게 커야 순서가 맞는 것으로 봐요
  FOUND_MIN: 0.2, // 찾은 옷 영역이 기대 윤곽 넓이의 이 비율보다 작으면 '옷이 그려지지 않음'으로 보고 재지 않아요
})

const dist3 = (d, i, c) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2])
const okPt = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)

/** 그림 크기가 다르면 가장 가까운 픽셀로 맞춰요 (RGBA) */
export function resampleRgba(img, w, h) {
  if (img.width === w && img.height === h) return img.data
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor(((y + 0.5) * img.height) / h))
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor(((x + 0.5) * img.width) / w))
      out.set(img.data.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4), (y * w + x) * 4)
    }
  }
  return out
}

/** 옷 사진 가운데 40% 상자의 흰 배경이 아닌 픽셀의 색 중앙값 → 대표색 [r,g,b] */
export function dominantColor(img) {
  const ch = [[], [], []]
  const { width: w, height: h, data } = img
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y++) {
    for (let x = Math.floor(w * 0.3); x < w * 0.7; x++) {
      const i = (y * w + x) * 4
      if (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235) continue
      for (let k = 0; k < 3; k++) ch[k].push(data[i + k])
    }
  }
  if (!ch[0].length) return null
  return ch.map((a) => a.sort((p, q) => p - q)[a.length >> 1])
}

/**
 * 합성 결과에서 옷 영역 찾기. result·person: RGBA(같은 크기), color: 옷 대표색(없으면 색 차이만),
 * search: { x0, x1, y0, y1 } 찾을 범위, seed: { x, y, r } 이 근처에 닿는 가장 큰 덩어리만 남겨요.
 */
export function garmentRegion({ result, person, width: w, height: h, color = null, search, seed, diffMin = EVAL.DIFF_MIN, colorMax = EVAL.COLOR_MAX }) {
  const cand = new Uint8Array(w * h)
  const x0 = Math.max(0, Math.floor(search.x0))
  const x1 = Math.min(w - 1, Math.ceil(search.x1))
  const y0 = Math.max(0, Math.floor(search.y0))
  const y1 = Math.min(h - 1, Math.ceil(search.y1))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 4
      const changed = Math.hypot(result[i] - person[i], result[i + 1] - person[i + 1], result[i + 2] - person[i + 2]) > diffMin
      if (changed && (!color || dist3(result, i, color) < colorMax)) cand[y * w + x] = 1
    }
  }
  // 4방향 연결 덩어리 중 seed 상자에 닿는 것 가운데 가장 큰 것
  const label = new Int32Array(w * h)
  let best = 0
  let bestSize = 0
  let next = 0
  const stack = []
  for (let s = 0; s < w * h; s++) {
    if (!cand[s] || label[s]) continue
    next++
    let size = 0
    let touches = false
    stack.push(s)
    label[s] = next
    while (stack.length) {
      const p = stack.pop()
      size++
      const px = p % w
      const py = (p - px) / w
      if (seed && Math.abs(px - seed.x) <= seed.r && Math.abs(py - seed.y) <= seed.r) touches = true
      for (const q of [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, py > 0 ? p - w : -1, py < h - 1 ? p + w : -1]) {
        if (q >= 0 && cand[q] && !label[q]) {
          label[q] = next
          stack.push(q)
        }
      }
    }
    if ((touches || !seed) && size > bestSize) {
      best = next
      bestSize = size
    }
  }
  const out = new Uint8Array(w * h)
  if (best) for (let i = 0; i < out.length; i++) if (label[i] === best) out[i] = 1
  return out
}

export function iou(a, b) {
  let inter = 0
  let uni = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) inter++
    if (a[i] || b[i]) uni++
  }
  return uni ? inter / uni : 0
}

function rowExtent(mask, w, y) {
  let l = -1
  let r = -1
  for (let x = 0; x < w; x++) {
    if (mask[y * w + x]) {
      if (l < 0) l = x
      r = x
    }
  }
  return l < 0 ? 0 : r - l + 1
}

// 관절선(꺾은선)을 따라 1px씩 가며 바깥쪽(몸 반대편) band 안에 옷이 있는지 봐요. 처음부터 이어진 마지막 지점까지의 거리(px).
// 안쪽은 보지 않아요: 팔을 내린 자세에서는 몸판 옆선이 팔 안쪽에 붙어 있어 소매가 끝나도 계속 이어진 것처럼 보여요.
function sleeveReach(mask, w, h, chain, { band, gap, extend, centerX }) {
  const pts = chain.filter(okPt)
  if (pts.length < 2) return null
  const segs = []
  for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1]])
  const [a, b] = segs[segs.length - 1]
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  segs.push([b, { x: b.x + ((b.x - a.x) / len) * extend, y: b.y + ((b.y - a.y) / len) * extend }])
  let walked = 0
  let last = 0
  for (const [p, q] of segs) {
    const L = Math.hypot(q.x - p.x, q.y - p.y)
    if (!(L > 0)) continue
    const d = { x: (q.x - p.x) / L, y: (q.y - p.y) / L }
    let n = { x: -d.y, y: d.x }
    if (n.x * (p.x - centerX) < 0) n = { x: -n.x, y: -n.y } // 몸 바깥쪽
    for (let t = 0; t <= L; t += 1) {
      const c = { x: p.x + d.x * t, y: p.y + d.y * t }
      let hit = false
      for (let s = 0; s <= band && !hit; s += 1) {
        const x = Math.round(c.x + n.x * s)
        const y = Math.round(c.y + n.y * s)
        if (x >= 0 && x < w && y >= 0 && y < h && mask[y * w + x]) hit = true
      }
      const at = walked + t
      if (hit) last = at
      else if (at - last > gap) return last
    }
    walked += L
  }
  return last
}

/**
 * 옷 영역(0/1)에서 밑단 높이·어깨선 폭·소매 끝(관절선을 따라 간 거리)을 재요. 단위는 px.
 * ref: fitOutline 결과(parts)와 관절. 기대 윤곽과 생성 결과를 같은 방법으로 재서 비교해요.
 */
export function measureRegion(mask, w, h, { fit, joints, cmPerPx }) {
  const P = fit.parts
  const px = (cm) => cm / cmPerPx
  const shC = { x: (joints.shoulderL.x + joints.shoulderR.x) / 2, y: (joints.shoulderL.y + joints.shoulderR.y) / 2 }
  const hipC = { x: (joints.hipL.x + joints.hipR.x) / 2, y: (joints.hipL.y + joints.hipR.y) / 2 }
  const cx = (y) => shC.x + ((hipC.x - shC.x) * (y - shC.y)) / (hipC.y - shC.y || 1)
  // 밑단: 겨드랑이 높이부터 아래로, 몸 가운데 띠가 반 넘게 덮인 마지막 줄
  const half = P.chestHalfW * EVAL.HEM_BAND
  let hem = null
  let gapRows = 0
  for (let y = Math.max(0, Math.round((P.armpitL.y + P.armpitR.y) / 2)); y < h; y++) {
    const l = Math.max(0, Math.round(cx(y) - half))
    const r = Math.min(w - 1, Math.round(cx(y) + half))
    let on = 0
    for (let x = l; x <= r; x++) on += mask[y * w + x]
    if (on >= (r - l + 1) / 2) {
      hem = y
      gapRows = 0
    } else if (hem != null && ++gapRows > EVAL.HEM_GAP_PX) break
  }
  const shoulderRow = Math.min(h - 1, Math.round((P.seamL.y + P.seamR.y) / 2 + px(EVAL.SHOULDER_BELOW_CM)))
  const opt = { band: px(EVAL.SLEEVE_BAND_CM), gap: px(EVAL.SLEEVE_GAP_CM), extend: px(EVAL.SLEEVE_EXTEND_CM), centerX: shC.x }
  const sleeves = [
    sleeveReach(mask, w, h, [joints.shoulderL, joints.elbowL, joints.wristL], opt),
    sleeveReach(mask, w, h, [joints.shoulderR, joints.elbowR, joints.wristR], opt),
  ]
  return { hemY: hem, hemAtEdge: hem != null && hem >= h - 2, shoulderW: rowExtent(mask, w, shoulderRow), shoulderRow, sleeves }
}

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null)
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10)

/** 기대 윤곽(expected)과 찾은 옷 영역(detected)을 같은 방법으로 재서 cm 오차와 IoU를 내요. */
export function compareRun({ expected, detected, width: w, height: h, fit, joints, cmPerPx }) {
  const area = (m) => m.reduce((s, v) => s + v, 0)
  if (area(detected) < area(expected) * EVAL.FOUND_MIN) {
    return { found: false, iou: Math.round(iou(expected, detected) * 1000) / 1000, detectedArea: area(detected), errCm: { hem: null, shoulder: null, sleeve: null }, valueCm: null }
  }
  const e = measureRegion(expected, w, h, { fit, joints, cmPerPx })
  const d = measureRegion(detected, w, h, { fit, joints, cmPerPx })
  const cm = (v) => (v == null ? null : v * cmPerPx)
  // 밑단이 사진 밖(또는 끝)이면 잴 수 없어요
  const hemOk = e.hemY != null && d.hemY != null && !e.hemAtEdge && !d.hemAtEdge
  const sl = [0, 1].filter((i) => e.sleeves[i] != null && d.sleeves[i] != null)
  return {
    found: true,
    iou: Math.round(iou(expected, detected) * 1000) / 1000,
    detectedArea: area(detected),
    expected: { hemY: e.hemY, hemAtEdge: e.hemAtEdge, shoulderW: e.shoulderW, sleeves: e.sleeves.map(r1) },
    detected: { hemY: d.hemY, hemAtEdge: d.hemAtEdge, shoulderW: d.shoulderW, sleeves: d.sleeves.map(r1) },
    // cm: 생성 − 기대 (양수 = 그림이 더 길다/넓다)
    errCm: {
      hem: hemOk ? r1(cm(d.hemY - e.hemY)) : null,
      shoulder: r1(cm(d.shoulderW - e.shoulderW)),
      sleeve: sl.length ? r1(mean(sl.map((i) => cm(d.sleeves[i] - e.sleeves[i])))) : null,
    },
    // 사이즈 순서 비교용 값(cm, 생성 결과): 밑단 높이(목 옆점 기준 아래로), 어깨선 폭, 소매 끝까지 거리
    valueCm: orderValues(d, sl),
    // 같은 값을 사이즈표 윤곽에서 잰 것: 윤곽 자체가 커지지 않는 사이즈 쌍(같은 치수, 몸 폭에 맞춘 값)은 순서에서 빼요
    expectedCm: orderValues(e, sl),
  }
  function orderValues(r, idx) {
    return {
      hem: r.hemY != null && !r.hemAtEdge ? r1(cm(r.hemY - (fit.parts.neckL.y + fit.parts.neckR.y) / 2)) : null,
      shoulder: r1(cm(r.shoulderW)),
      sleeve: idx.length ? r1(mean(idx.map((i) => cm(r.sleeves[i])))) : null,
    }
  }
}

/**
 * 사이즈 순서 일치율: order(작은 것부터)대로 이웃한 두 사이즈의 값이 ORDER_TOL_CM 넘게 커지면 맞음.
 * values: { 사이즈: { hem, shoulder, sleeve } }. 값이 없는 쌍은 세지 않아요.
 * expected(같은 모양, 사이즈표 윤곽에서 잰 값)를 주면 윤곽 자체가 ORDER_TOL_CM 넘게 커지지 않는 쌍은 세지 않아요.
 */
export function sizeOrder(order, values, { expected = null, tol = EVAL.ORDER_TOL_CM } = {}) {
  const per = {}
  let ok = 0
  let n = 0
  for (const metric of ['hem', 'shoulder', 'sleeve']) {
    const pairs = []
    for (let i = 0; i + 1 < order.length; i++) {
      const a = values[order[i]]?.[metric]
      const b = values[order[i + 1]]?.[metric]
      if (a == null || b == null) continue
      if (expected) {
        const ea = expected[order[i]]?.[metric]
        const eb = expected[order[i + 1]]?.[metric]
        if (ea == null || eb == null || eb - ea <= tol) continue
      }
      const good = b - a > tol
      pairs.push({ from: order[i], to: order[i + 1], diff: r1(b - a), ok: good })
      n++
      if (good) ok++
    }
    per[metric] = pairs
  }
  return { rate: n ? Math.round((ok / n) * 1000) / 1000 : null, ok, n, per }
}
