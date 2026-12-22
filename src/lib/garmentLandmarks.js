// 평평하게 펼친 상의 상품 사진에서 옷 영역과 기준점(목 옆점 높이·어깨 솔기·겨드랑이·밑단·소매 끝)을 찾는 순수 함수예요.
// 브랜치 feat/tryon-garment-scale의 garmentScale.js에서 '찾기' 부분만 가져왔어요(투명 바탕의 흰옷 처리만 더함, 늘여서 보내는 부분은 효과가 없어 뺐어요).
// 범위: 단색 바탕에 옷 한 벌. 모델 착용 사진·잘린 사진·앞이 열린 아우터는 이유를 돌려주고 멈춰요. 상수는 휴리스틱이에요.
export const GARMENT = Object.freeze({
  // 바탕색(그림 가장자리 색의 중앙값)과 RGB 거리가 이보다 크면 옷으로 봐요
  BG_TOL: 40,
  // 옷 색이 바탕과 비슷하면(흰옷·밝은 줄무늬) 옷 안까지 바탕으로 번져요 → 못 찾으면 이 값으로 좁혀 다시 찾아요
  BG_TOL_RETRY: [24, 12],
  // 가장 큰 덩어리의 이 비율을 넘는 덩어리가 또 있으면 옷이 여러 벌인 사진이에요(그보다 작은 로고·글자는 지워요)
  OTHER_PIECE: 0.15,
  // 펼친 옷 한 벌인지 확인(실제 상품 사진 9장으로 정함: 제대로 찾으면 좌우 겹침 0.95 이상·겨드랑이 0.31~0.55, 잘못 찾으면 0.7 이하·0.9 이상)
  MIRROR_MIN: 0.9, // 가운데로 접었을 때 겹치는 비율(IoU). 접은 옷·겹친 옷·비스듬한 사진은 작아요
  ARMPIT_MIN: 0.15, // 겨드랑이 높이 (맨 위 0 ~ 밑단 1)
  ARMPIT_MAX: 0.7,
  BODY_MIN: 0.3, // 몸판 폭 ÷ 옷 전체 폭
  // 밑단은 옷 가운데 ± (옷 폭 × 이 값) 기둥에서 가장 아래 줄로 찾아요
  CENTER_BAND: 0.1,
  // 몸판 옆선은 밑단보다 (옷 높이 × 이 값)만큼 위 줄에서 재요(밑단 시보리·둥근 모서리를 피해서)
  HEM_PROBE: 0.04,
  // 겨드랑이: 위로 올라가다 몸판 줄이 옆선보다 (옷 폭 × 이 값) 넘게 넓어지면 소매와 붙은 곳으로 봐요
  ARMPIT_JUMP: 0.03,
  // 소매 끝(소매단 가운데): 어깨 솔기에서 가장 먼 점부터 (옷 높이 × 이 값) 안의 소매 픽셀 평균
  CUFF_BAND: 0.03,
})

const fail = (reason) => ({ ok: false, reason })
const r3 = (v) => Math.round(v * 1000) / 1000

/**
 * 옷 영역 찾기: 그림 가장자리와 이어진 바탕색 픽셀이 아닌 곳(옷 안의 흰 무늬는 옷으로 쳐요).
 * data: RGBA. 투명 픽셀은 바탕이에요. @returns {{ mask: Uint8Array, bg: [r,g,b], area }}
 */
export function garmentMask(data, w, h, { tol = GARMENT.BG_TOL } = {}) {
  const border = [[], [], []]
  const take = (i) => {
    if (data[i + 3] < 128) return
    for (let k = 0; k < 3; k++) border[k].push(data[i + k])
  }
  for (let x = 0; x < w; x++) {
    take(x * 4)
    take(((h - 1) * w + x) * 4)
  }
  for (let y = 0; y < h; y++) {
    take(y * w * 4)
    take((y * w + w - 1) * 4)
  }
  const bg = border[0].length ? border.map((c) => c.sort((p, q) => p - q)[c.length >> 1]) : [255, 255, 255]
  const isBg = (p) => {
    const i = p * 4
    if (!border[0].length) return data[i + 3] < 128 // 바탕이 투명하면 색으로는 가르지 않아요(흰옷)
    return data[i + 3] < 128 || Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]) <= tol
  }
  // 가장자리에서 바탕색으로 이어진 곳만 바탕(4방향)
  const outside = new Uint8Array(w * h)
  const stack = []
  const push = (p) => {
    if (!outside[p] && isBg(p)) {
      outside[p] = 1
      stack.push(p)
    }
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + w - 1)
  }
  while (stack.length) {
    const p = stack.pop()
    const x = p % w
    if (x > 0) push(p - 1)
    if (x < w - 1) push(p + 1)
    if (p >= w) push(p - w)
    if (p < w * (h - 1)) push(p + w)
  }
  const mask = new Uint8Array(w * h)
  let area = 0
  for (let p = 0; p < w * h; p++) {
    if (!outside[p]) {
      mask[p] = 1
      area++
    }
  }
  return { mask, bg, area }
}

/**
 * 가장 큰 덩어리만 남겨요. 큰 덩어리가 또 있으면(옷 여러 벌) 실패예요.
 * @returns {{ ok: true, mask } | { ok: false, reason, pieces?: Uint8Array[] }} pieces: 여러 벌일 때 큰 덩어리들
 */
export function singleGarment(mask, w, h) {
  const id = new Int32Array(w * h)
  const sizes = [0]
  const stack = []
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || id[s]) continue
    const n = sizes.length
    let area = 0
    id[s] = n
    stack.push(s)
    while (stack.length) {
      const p = stack.pop()
      const x = p % w
      area++
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w < w * h ? p + w : -1]) {
        if (q >= 0 && mask[q] && !id[q]) {
          id[q] = n
          stack.push(q)
        }
      }
    }
    sizes.push(area)
  }
  if (sizes.length < 2) return fail('옷 사진에서 옷을 찾지 못했어요.')
  let best = 1
  for (let n = 2; n < sizes.length; n++) if (sizes[n] > sizes[best]) best = n
  const only = (n) => Uint8Array.from(id, (v) => (v === n ? 1 : 0))
  const big = sizes.map((_, n) => n).filter((n) => n && (n === best || sizes[n] > sizes[best] * GARMENT.OTHER_PIECE))
  if (big.length > 1) return { ...fail('옷이 여러 벌 있는 사진이에요. 한 벌만 펼쳐 찍은 사진이 필요해요.'), pieces: big.slice(0, 6).map(only) }
  return { ok: true, mask: only(best) }
}

/** 찾은 기준점이 펼친 옷 한 벌로 말이 되는지. 아니면 이유를 돌려줘요(괜찮으면 null). 망가진 그림을 보여주지 않으려고 확인해요. */
export function shapeReason(lm, mask, w) {
  const { x0, x1, y0, y1 } = lm.bbox
  const pits = [lm.armpitL, lm.armpitR].map((p) => (p.y - lm.top) / (lm.hemY - lm.top))
  if (Math.max(...pits) > GARMENT.ARMPIT_MAX) return '소매가 몸판에 붙어 있어 나누지 못했어요. 소매를 벌려 펼쳐 찍은 사진이 필요해요.'
  if (Math.min(...pits) < GARMENT.ARMPIT_MIN || lm.bodyR - lm.bodyL < (x1 - x0) * GARMENT.BODY_MIN) return '옷 사진에서 몸판과 소매를 제대로 나누지 못했어요.'
  let both = 0
  let any = 0
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < w; x++) {
      const m = Math.round(2 * lm.cx - x)
      const a = mask[y * w + x]
      const b = m >= 0 && m < w ? mask[y * w + m] : 0
      if (a && b) both++
      if (a || b) any++
    }
  }
  return both / any < GARMENT.MIRROR_MIN ? '옷의 왼쪽과 오른쪽 모양이 많이 달라요. 접거나 겹치지 않고 한 벌만 펼쳐 찍은 사진이 필요해요.' : null
}

// 줄 y에서 x0를 품은(없으면 가장 가까운) 이어진 옷 구간 [l, r]
export function runAt(mask, w, y, x0) {
  const row = y * w
  let x = Math.round(x0)
  if (!mask[row + x]) {
    let d = 1
    while (d < w && !(x - d >= 0 && mask[row + x - d]) && !(x + d < w && mask[row + x + d])) d++
    if (d >= w) return null
    x = x - d >= 0 && mask[row + x - d] ? x - d : x + d
  }
  let l = x
  let r = x
  while (l > 0 && mask[row + l - 1]) l--
  while (r < w - 1 && mask[row + r + 1]) r++
  return [l, r]
}

/**
 * 평평한 상의 사진의 기준점. mask: garmentMask의 mask.
 * top: 옷 맨 위(목 옆점 높이, 총장의 시작), hemY: 밑단, cx: 몸 가운데, bodyL/bodyR: 겨드랑이 바로 아래 몸판 옆선,
 * armpitL/R: 소매와 몸판이 붙는 높이, seamL/R: 어깨 솔기 끝(몸판 옆선 위의 옷 윗선), sleeveL/R: { end, u, a0, len } 소매 끝·방향·겨드랑이까지 거리·길이(px)
 * 좌우(L/R)는 그림 왼쪽/오른쪽이에요. 소매가 몸판에서 떨어져 보이지 않으면(민소매·조끼) sleeve는 null이에요.
 */
export function garmentLandmarks(mask, w, h) {
  let x0 = w
  let x1 = -1
  let y0 = h
  let y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  if (x1 < 0) return fail('옷 사진에서 옷을 찾지 못했어요.')
  const bw = x1 - x0 + 1
  const bh = y1 - y0 + 1
  if (bw < w * 0.2 || bh < h * 0.2) return fail('옷이 너무 작게 찍혀 기준점을 찾지 못했어요.')
  if (x0 <= 0 || y0 <= 0 || x1 >= w - 1 || y1 >= h - 1) return fail('옷이 사진 끝에 닿아 있어(잘린 사진·모델 착용 사진) 기준점을 찾지 못했어요.')
  const cx0 = (x0 + x1) / 2
  // 밑단: 가운데 기둥에서 가장 아래 줄
  const band = Math.max(1, Math.round(bw * GARMENT.CENTER_BAND))
  let hemY = -1
  for (let y = y1; y >= y0 && hemY < 0; y--) {
    for (let x = Math.round(cx0 - band); x <= Math.round(cx0 + band); x++) {
      if (mask[y * w + x]) {
        hemY = y
        break
      }
    }
  }
  if (hemY < 0) return fail('옷 사진에서 밑단을 찾지 못했어요.')
  const top = y0
  // 몸판 옆선(밑단 조금 위)
  const probeY = Math.round(hemY - bh * GARMENT.HEM_PROBE)
  // 몸판 줄은 옷 가운데를 지나야 해요. 앞이 열린 아우터는 가운데가 바탕이라 한쪽 앞판만 몸판으로 잡게 돼요.
  if (!mask[probeY * w + Math.round(cx0)]) return fail('앞이 열린 옷(가운데가 비어 있는 사진)은 기준점을 찾지 못했어요.')
  const body = runAt(mask, w, probeY, cx0)
  if (!body) return fail('옷 사진에서 몸판을 찾지 못했어요.')
  const cx = (body[0] + body[1]) / 2
  // 겨드랑이: 위로 올라가며 몸판 줄이 옆선보다 갑자기 넓어지는 곳(소매와 붙은 곳)
  const jump = Math.max(2, bw * GARMENT.ARMPIT_JUMP)
  const side = (dir) => {
    let edge = dir < 0 ? body[0] : body[1]
    for (let y = probeY; y > top; y--) {
      const run = runAt(mask, w, y, cx)
      if (!run) return null
      const e = dir < 0 ? run[0] : run[1]
      if ((e - edge) * dir > jump) return { armpitY: y + 1, edge }
      edge = e
    }
    return null
  }
  const L = side(-1)
  const R = side(1)
  if (!L || !R) return fail('옷 사진에서 겨드랑이(소매가 붙는 곳)를 찾지 못했어요.')
  const seamOf = (x) => {
    const xi = Math.round(x)
    for (let y = top; y <= hemY; y++) if (mask[y * w + xi]) return { x: xi, y }
    return { x: xi, y: top }
  }
  const seamL = seamOf(L.edge)
  const seamR = seamOf(R.edge)
  // 소매 영역: 옆선 바깥의 옷 픽셀 중 겨드랑이 높이 위에서 이어진 것(1 = 왼쪽, 2 = 오른쪽).
  // 밑단이 몸판보다 넓은 옷(A라인)의 밑단 모서리는 옆선 바깥이어도 겨드랑이 위와 이어지지 않아 몸판으로 남아요.
  const sleeveMask = new Uint8Array(w * h)
  for (const [id, dir, edge, pitY] of [[1, -1, L.edge, L.armpitY], [2, 1, R.edge, R.armpitY]]) {
    const out = (p) => mask[p] && ((p % w) - edge) * dir > 1 && !sleeveMask[p]
    const stack = []
    for (let y = top; y <= pitY; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = y * w + x
        if (out(p)) {
          sleeveMask[p] = id
          stack.push(p)
        }
      }
    }
    while (stack.length) {
      const p = stack.pop()
      const x = p % w
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < w * (h - 1) ? p + w : -1]) {
        if (q >= 0 && out(q)) {
          sleeveMask[q] = id
          stack.push(q)
        }
      }
    }
  }
  const sleeveOf = (seam, armpit, id) => {
    let far = -1
    const pts = []
    for (let y = top; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (sleeveMask[y * w + x] !== id) continue
        const d = Math.hypot(x - seam.x, y - seam.y)
        pts.push(x, y, d)
        if (d > far) far = d
      }
    }
    if (far < bh * 0.05) return null
    const cuffBand = Math.max(2, bh * GARMENT.CUFF_BAND)
    let sx = 0
    let sy = 0
    let n = 0
    for (let i = 0; i < pts.length; i += 3) {
      if (pts[i + 2] >= far - cuffBand) {
        sx += pts[i]
        sy += pts[i + 1]
        n++
      }
    }
    const end = { x: sx / n, y: sy / n }
    const dl = Math.hypot(end.x - seam.x, end.y - seam.y)
    if (!(dl > 0)) return null
    const u = { x: (end.x - seam.x) / dl, y: (end.y - seam.y) / dl }
    let len = 0
    for (let i = 0; i < pts.length; i += 3) len = Math.max(len, (pts[i] - seam.x) * u.x + (pts[i + 1] - seam.y) * u.y)
    const a0 = (armpit.x - seam.x) * u.x + (armpit.y - seam.y) * u.y
    return { end: { x: Math.round(end.x * 10) / 10, y: Math.round(end.y * 10) / 10 }, u: { x: r3(u.x), y: r3(u.y) }, a0: Math.round(a0 * 10) / 10, len: Math.round(len * 10) / 10 }
  }
  const armpitL = { x: L.edge, y: L.armpitY }
  const armpitR = { x: R.edge, y: R.armpitY }
  return {
    ok: true,
    width: w,
    sleeveMask,
    bbox: { x0, y0, x1, y1 },
    top,
    hemY,
    cx,
    bodyL: L.edge,
    bodyR: R.edge,
    armpitL,
    armpitR,
    seamL,
    seamR,
    sleeveL: sleeveOf(seamL, armpitL, 1),
    sleeveR: sleeveOf(seamR, armpitR, 2),
  }
}
