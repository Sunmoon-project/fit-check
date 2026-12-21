// 입어 보기 실험(2026-12-21): 옷 그림을 고른 사이즈의 cm 비율대로 늘이거나 줄여서 IDM-VTON에 보내요.
// 1단계-B 실험에서 IDM-VTON은 마스크 크기가 아니라 '옷 사진에 있는 길이대로' 옷을 그렸어요. 그래서 옷 사진 자체를
// 기준 사이즈(옷 사진이 보여 주는 사이즈로 가정) 대비 고른 사이즈의 비율로 바꿔 보내면 결과가 달라지는지 보려는 거예요.
// 범위: 상의·아우터, 흰(단색) 바탕에 평평하게 펼쳐 찍은 상품 사진. 모델이 입은 사진·잘린 사진은 기준점을 못 찾아 그대로 보내요.
// 늘이는 곳: 세로(총장: 목 옆점 높이 ~ 밑단), 가로(어깨선 높이는 어깨 비율, 겨드랑이 아래는 가슴 비율), 소매(겨드랑이 너머만 소매 방향으로).
// 픽셀 계산(garmentMask·garmentLandmarks·scaleFactors·scaleGarmentPixels 등)은 순수 함수이고,
// 그림 파일로 만드는 scaledGarmentDataUrl만 브라우저 캔버스를 써요. 정확도는 검증 전이에요(상수는 휴리스틱).
import { FIT_CATEGORIES } from './fitGeometry.js'

export const GARMENT_SCALE = Object.freeze({
  // 바탕색(그림 가장자리 색의 중앙값)과 RGB 거리가 이보다 크면 옷으로 봐요
  BG_TOL: 40,
  // 밑단은 옷 가운데 ± (옷 폭 × 이 값) 기둥에서 가장 아래 줄로 찾아요
  CENTER_BAND: 0.1,
  // 몸판 옆선은 밑단보다 (옷 높이 × 이 값)만큼 위 줄에서 재요(밑단 시보리·둥근 모서리를 피해서)
  HEM_PROBE: 0.04,
  // 겨드랑이: 위로 올라가다 몸판 줄이 옆선보다 (옷 폭 × 이 값) 넘게 넓어지면 소매와 붙은 곳으로 봐요
  ARMPIT_JUMP: 0.03,
  // 소매 끝(소매단 가운데): 어깨 솔기에서 가장 먼 점부터 (옷 높이 × 이 값) 안의 소매 픽셀 평균
  CUFF_BAND: 0.03,
  // 비율이 이 밖이면(사이즈표를 잘못 읽었을 수 있어요) 늘이지 않아요
  MIN_FACTOR: 0.7,
  MAX_FACTOR: 1.45,
  // 늘린 옷이 그림 끝에 닿지 않게 남길 여백(그림 폭·높이 대비)
  MARGIN: 0.02,
})

// 입어 보기에 늘인 옷 그림을 보낼지 정하는 개발·시험용 스위치(웹·모바일이 같이 써요). 기본은 꺼 둬요.
// 꺼져 있으면 요청·화면이 지금과 같아요(옷 사진을 그대로 보내고 결과 아래 문구도 없어요). 시험할 때만 true로 바꿔 빌드해요.
export const SCALE_GARMENT = false
// 늘이는 방식: 'ratio' = 옷 사진의 축척은 그대로 두고 기준 사이즈 대비 비율만 바꿔요.
//              'person' = 옷 그림의 축척(cm/px)을 내 사진의 축척에 맞춘 뒤 비율을 바꿔요.
export const SCALE_MODE = 'ratio'

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const num = (v) => (isNum(v) && v > 0 ? v : null)
const fail = (reason) => ({ ok: false, reason })
const r3 = (v) => Math.round(v * 1000) / 1000

/**
 * 옷 사진이 보여 주는 사이즈(기준 사이즈)를 몰라서 사이즈표 가운데 사이즈로 가정해요(짝수 개면 작은 쪽 가운데).
 * 근거: 상품 사진은 보통 표본 한 벌(흔히 가운데 사이즈)을 찍고, 가운데를 고르면 양 끝 사이즈와의 비율 오차가 가장 작아요.
 */
export function referenceSize(sizes) {
  const list = (Array.isArray(sizes) ? sizes : Object.keys(sizes || {})).filter((s) => s != null && s !== '')
  return list.length ? list[(list.length - 1) >> 1] : null
}

/**
 * 기준 사이즈 실측(ref) 대비 고른 사이즈 실측(target)의 비율. 둘 다 있는 부위만 바꾸고 나머지는 1이에요.
 * @returns {{ ok: true, length, shoulder, chest, sleeve, applied: string[] } | { ok: false, reason }}
 */
export function scaleFactors({ ref, target, category = 'top' } = {}) {
  if (!FIT_CATEGORIES.includes(category)) return fail('옷 그림 늘이기는 상의·아우터만 해요.')
  const a = ref || {}
  const b = target || {}
  const lengthKey = category === 'outer' && num(a.outerLength) && num(b.outerLength) ? 'outerLength' : 'topLength'
  const pairs = { length: [a[lengthKey], b[lengthKey]], shoulder: [a.shoulder, b.shoulder], chest: [a.chest, b.chest], sleeve: [a.arm, b.arm] }
  const out = { ok: true, length: 1, shoulder: 1, chest: 1, sleeve: 1, applied: [] }
  for (const [part, [x, y]] of Object.entries(pairs)) {
    if (!num(x) || !num(y)) continue
    const f = y / x
    if (f < GARMENT_SCALE.MIN_FACTOR || f > GARMENT_SCALE.MAX_FACTOR) return fail('사이즈표 값 차이가 너무 커서 옷 그림을 늘이지 않았어요.')
    out[part] = r3(f)
    out.applied.push(part)
  }
  // 가슴만 있거나 어깨만 있으면 그 비율을 가로 전체에 써요
  if (!out.applied.includes('chest') && out.applied.includes('shoulder')) out.chest = out.shoulder
  if (!out.applied.includes('shoulder') && out.applied.includes('chest')) out.shoulder = out.chest
  if (!out.applied.length) return fail('기준 사이즈와 비교할 실측(총장·어깨·가슴·소매)이 없어요.')
  return out
}

/**
 * 옷 영역 찾기: 그림 가장자리와 이어진 바탕색 픽셀이 아닌 곳(옷 안의 흰 무늬는 옷으로 쳐요).
 * data: RGBA. 투명 픽셀은 바탕이에요. @returns {{ mask: Uint8Array, bg: [r,g,b], area }}
 */
export function garmentMask(data, w, h, { tol = GARMENT_SCALE.BG_TOL } = {}) {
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

// 줄 y에서 x0를 품은(없으면 가장 가까운) 이어진 옷 구간 [l, r]
function runAt(mask, w, y, x0) {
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
  const band = Math.max(1, Math.round(bw * GARMENT_SCALE.CENTER_BAND))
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
  const probeY = Math.round(hemY - bh * GARMENT_SCALE.HEM_PROBE)
  // 몸판 줄은 옷 가운데를 지나야 해요. 앞이 열린 아우터는 가운데가 바탕이라 한쪽 앞판만 몸판으로 잡게 돼요.
  if (!mask[probeY * w + Math.round(cx0)]) return fail('앞이 열린 옷(가운데가 비어 있는 사진)은 기준점을 찾지 못했어요.')
  const body = runAt(mask, w, probeY, cx0)
  if (!body) return fail('옷 사진에서 몸판을 찾지 못했어요.')
  const cx = (body[0] + body[1]) / 2
  // 겨드랑이: 위로 올라가며 몸판 줄이 옆선보다 갑자기 넓어지는 곳(소매와 붙은 곳)
  const jump = Math.max(2, bw * GARMENT_SCALE.ARMPIT_JUMP)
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
    const cuffBand = Math.max(2, bh * GARMENT_SCALE.CUFF_BAND)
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

/**
 * 내 사진 축척에 맞추는 배율('person' 방식): 옷 그림의 cm/px(기준 사이즈 총장 ÷ 그림 속 길이)을 사람 사진의 cm/px로 맞춰요.
 * 두 그림 모두 IDM-VTON이 768×1024로 바꾸므로 같은 크기(3:4)로 보낼 때만 뜻이 있어요.
 */
export function personScaleK({ landmarks, refLengthCm, personCmPerPx, garmentHeight = null, personHeight = null }) {
  const lenPx = landmarks?.ok ? landmarks.hemY - landmarks.top : 0
  if (!(lenPx > 0) || !num(refLengthCm) || !num(personCmPerPx)) return null
  // 그림 높이가 서로 다르면 IDM-VTON이 둘 다 같은 높이로 늘리는 것을 계산에 넣어요
  const hk = num(garmentHeight) && num(personHeight) ? personHeight / garmentHeight : 1
  return r3(refLengthCm / lenPx / hk / personCmPerPx)
}

// 변환 만들기: 몸판 T(아래로 sy, 가로는 높이에 따라 어깨 비율 → 가슴 비율), 소매 S = T∘(겨드랑이 너머만 소매 방향으로 늘이기)
function makeWarp(lm, factors, k) {
  const { top, cx } = lm
  const sy = k * factors.length
  const seamY = (lm.seamL.y + lm.seamR.y) / 2
  const pitY = (lm.armpitL.y + lm.armpitR.y) / 2
  const sxAt = (y) => {
    const t = pitY > seamY ? Math.max(0, Math.min(1, (y - seamY) / (pitY - seamY))) : 1
    return k * (factors.shoulder + (factors.chest - factors.shoulder) * t)
  }
  const T = (p) => ({ x: cx + sxAt(p.y) * (p.x - cx), y: top + sy * (p.y - top) })
  const Tinv = (q) => {
    const y = top + (q.y - top) / sy
    return { x: cx + (q.x - cx) / sxAt(y), y }
  }
  const sleeves = []
  for (const [s, seam, id] of [[lm.sleeveL, lm.seamL, 1], [lm.sleeveR, lm.seamR, 2]]) {
    if (!s || !(s.len > s.a0 + 2)) {
      sleeves.push({ id, f: 1, seam, u: s?.u || { x: 0, y: 1 }, a0: 0 })
      continue
    }
    // f: 늘인 뒤 소매 길이(그림 속 px) = k × 소매 비율 × 원래 길이 가 되게 (이분법)
    const want = k * factors.sleeve * s.len
    const lenAt = (f) => {
      const a = T(seam)
      const t = s.a0 + f * (s.len - s.a0)
      const b = T({ x: seam.x + s.u.x * t, y: seam.y + s.u.y * t })
      return Math.hypot(b.x - a.x, b.y - a.y)
    }
    let lo = 0.2
    let hi = 4
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2
      if (lenAt(m) < want) lo = m
      else hi = m
    }
    sleeves.push({ id, f: (lo + hi) / 2, seam, u: s.u, a0: s.a0 })
  }
  // 소매 쪽 점의 원래 자리: T⁻¹ 뒤 소매 방향 좌표를 겨드랑이 너머에서만 되돌려요
  const Sinv = (sl, q) => {
    const r = Tinv(q)
    const dx = r.x - sl.seam.x
    const dy = r.y - sl.seam.y
    const t2 = dx * sl.u.x + dy * sl.u.y
    const t = t2 <= sl.a0 ? t2 : sl.a0 + (t2 - sl.a0) / sl.f
    return { x: sl.seam.x + sl.u.x * t + (dx - sl.u.x * t2), y: sl.seam.y + sl.u.y * t + (dy - sl.u.y * t2) }
  }
  const S = (sl, p) => {
    const dx = p.x - sl.seam.x
    const dy = p.y - sl.seam.y
    const t = dx * sl.u.x + dy * sl.u.y
    const t2 = t <= sl.a0 ? t : sl.a0 + (t - sl.a0) * sl.f
    return T({ x: sl.seam.x + sl.u.x * t2 + (dx - sl.u.x * t), y: sl.seam.y + sl.u.y * t2 + (dy - sl.u.y * t) })
  }
  // 소매 영역(garmentLandmarks의 sleeveMask)에 든 원래 픽셀인지
  const inSleeve = (sl, p) => {
    const x = Math.floor(p.x)
    const y = Math.floor(p.y)
    return x >= 0 && y >= 0 && x < lm.width && lm.sleeveMask[y * lm.width + x] === sl.id
  }
  return { T, Tinv, S, Sinv, sleeves, inSleeve }
}

/** 늘인 옷이 차지할 상자(픽셀). 그림 밖으로 나가는지 보려고 옷 픽셀을 성기게 앞으로 옮겨 봐요. */
export function scaledBox({ mask, width: w, height: h, landmarks: lm, factors, k = 1, step = 3 }) {
  const warp = makeWarp(lm, factors, k)
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (!mask[y * w + x]) continue
      const p = { x, y }
      const sl = warp.sleeves.find((s) => warp.inSleeve(s, p))
      const q = sl ? warp.S(sl, p) : warp.T(p)
      if (q.x < x0) x0 = q.x
      if (q.x > x1) x1 = q.x
      if (q.y < y0) y0 = q.y
      if (q.y > y1) y1 = q.y
    }
  }
  return { x0, y0, x1, y1 }
}

/**
 * 모든 사이즈가 그림 안에 들어가는 공통 배율(1 이하). 사이즈마다 축척이 달라지지 않게 같은 값을 써요.
 * factorsList: scaleFactors 결과 목록, k: 처음 배율(ratio는 1, person은 personScaleK)
 */
export function fitCanvasK({ mask, width: w, height: h, landmarks, factorsList, k = 1, margin = GARMENT_SCALE.MARGIN }) {
  let out = k
  const mx = w * margin
  const my = h * margin
  for (const factors of factorsList) {
    if (!factors?.ok) continue
    const b = scaledBox({ mask, width: w, height: h, landmarks, factors, k: out })
    // 몸 가운데(cx)·맨 위(top)를 기준으로 줄어드니, 넘친 쪽의 비율만큼 줄여요
    const { cx, top } = landmarks
    const need = Math.max(
      1,
      (cx - b.x0) / Math.max(1, cx - mx),
      (b.x1 - cx) / Math.max(1, w - mx - cx),
      (b.y1 - top) / Math.max(1, h - my - top),
    )
    out = out / need
  }
  return r3(out)
}

function sampleBilinear(data, w, h, x, y, out, o) {
  const fx = Math.max(0, Math.min(w - 1, x - 0.5))
  const fy = Math.max(0, Math.min(h - 1, y - 0.5))
  const xa = Math.floor(fx)
  const ya = Math.floor(fy)
  const xb = Math.min(w - 1, xa + 1)
  const yb = Math.min(h - 1, ya + 1)
  const tx = fx - xa
  const ty = fy - ya
  for (let c = 0; c < 4; c++) {
    const v00 = data[(ya * w + xa) * 4 + c]
    const v10 = data[(ya * w + xb) * 4 + c]
    const v01 = data[(yb * w + xa) * 4 + c]
    const v11 = data[(yb * w + xb) * 4 + c]
    out[o + c] = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty
  }
}

/**
 * 옷 그림(RGBA)을 사이즈 비율대로 늘이거나 줄인 새 그림(같은 크기). 바탕은 원래 바탕색으로 채워요.
 * factors: scaleFactors 결과, k: 전체 배율(ratio 방식은 1, person 방식은 personScaleK, 그림 밖으로 나가면 fitCanvasK로 줄인 값)
 * 비율이 모두 1이고 k도 1이면 원래 그림을 그대로 돌려줘요(same: true).
 * @returns {{ ok: true, data, width, height, k, factors, landmarks, same } | { ok: false, reason }}
 */
export function scaleGarmentPixels({ data, width: w, height: h, factors, k = 1, landmarks = null, mask = null, bg = null }) {
  if (!factors?.ok) return fail(factors?.reason || '사이즈 비율을 몰라 옷 그림을 늘이지 않았어요.')
  if (!(w > 0 && h > 0) || !data || data.length < w * h * 4) return fail('옷 사진을 읽지 못했어요.')
  if (!(isNum(k) && k > 0)) return fail('배율이 올바르지 않아요.')
  let m = mask
  let bgc = bg
  if (!m || !bgc) {
    const g = garmentMask(data, w, h)
    m = g.mask
    bgc = g.bg
  }
  const lm = landmarks || garmentLandmarks(m, w, h)
  if (!lm.ok) return lm
  const same = k === 1 && ['length', 'shoulder', 'chest', 'sleeve'].every((p) => factors[p] === 1)
  if (same) return { ok: true, data, width: w, height: h, k, factors, landmarks: lm, same: true }
  const warp = makeWarp(lm, factors, k)
  const out = new Uint8ClampedArray(w * h * 4)
  const at = (p) => {
    const x = Math.floor(p.x)
    const y = Math.floor(p.y)
    return x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] ? 1 : 0
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4
      const q = { x: x + 0.5, y: y + 0.5 }
      let src = null
      for (const sl of warp.sleeves) {
        const p = warp.Sinv(sl, q)
        if (warp.inSleeve(sl, p) && at(p)) {
          src = p
          break
        }
      }
      if (!src) {
        const p = warp.Tinv(q)
        if (at(p) && !warp.sleeves.some((sl) => warp.inSleeve(sl, p))) src = p
      }
      if (src) sampleBilinear(data, w, h, src.x, src.y, out, o)
      else {
        out[o] = bgc[0]
        out[o + 1] = bgc[1]
        out[o + 2] = bgc[2]
        out[o + 3] = 255
      }
    }
  }
  return { ok: true, data: out, width: w, height: h, k, factors, landmarks: lm, same: false }
}

/**
 * 한 번에: 옷 그림 + 사이즈표 + 고른 사이즈 → 늘인 그림. 기준 사이즈는 referenceSize(사이즈표 가운데)로 가정해요.
 * mode: 'ratio' | 'person'(personCmPerPx 필요). 모든 사이즈가 그림 안에 들어가게 공통 배율로 줄여요.
 * @returns {{ ok: true, data, width, height, k, ref, size, factors, same, landmarks } | { ok: false, reason }}
 */
export function scaleGarmentForSize({ data, width, height, sizes, size, category = 'top', mode = SCALE_MODE, personCmPerPx = null, personHeight = null, ref = null } = {}) {
  const chart = sizes || {}
  const order = Object.keys(chart)
  if (!order.length || !chart[size]) return fail('고른 사이즈의 실측이 사이즈표에 없어요.')
  const refSize = ref && chart[ref] ? ref : referenceSize(order)
  const factors = scaleFactors({ ref: chart[refSize], target: chart[size], category })
  if (!factors.ok) return factors
  const g = garmentMask(data, width, height)
  const lm = garmentLandmarks(g.mask, width, height)
  if (!lm.ok) return lm
  let k = 1
  if (mode === 'person') {
    const lengthKey = category === 'outer' && num(chart[refSize].outerLength) ? 'outerLength' : 'topLength'
    k = personScaleK({ landmarks: lm, refLengthCm: chart[refSize][lengthKey], personCmPerPx, garmentHeight: height, personHeight })
    if (!k) return fail('사람 사진 축척이나 기준 사이즈 총장을 몰라 옷 그림을 내 사진 축척에 맞추지 못했어요.')
  }
  const all = order.map((s) => scaleFactors({ ref: chart[refSize], target: chart[s], category }))
  k = Math.min(k, fitCanvasK({ mask: g.mask, width, height, landmarks: lm, factorsList: all, k }))
  const r = scaleGarmentPixels({ data, width, height, factors, k, landmarks: lm, mask: g.mask, bg: g.bg })
  return r.ok ? { ...r, ref: refSize, size, mode: mode === 'person' ? 'person' : 'ratio' } : r
}

const MAX_SIDE = 1024
const NOTE_NAME = { length: '총장', shoulder: '어깨', chest: '가슴', sleeve: '소매' }
export const GARMENT_KEEP_NOTE = '옷 사진은 그대로 보냈어요'
/** 결과 아래 문구: '옷 사진을 L 사이즈로 보고 S 사이즈 비율(총장 ×0.914·…)로 바꿔 보냈어요' (scaleGarmentForSize 결과를 받아요) */
export function garmentScaleNote({ size, ref, factors, mode = 'ratio', same = false } = {}) {
  if (!factors?.ok || !size || !ref) return ''
  const how = mode === 'person' ? '내 사진 축척에 맞추고 ' : ''
  if (size === ref) return same ? `옷 사진을 ${ref} 사이즈로 보고 그대로 보냈어요` : `옷 사진을 ${ref} 사이즈로 보고 ${how}보냈어요`
  const parts = factors.applied.map((p) => `${NOTE_NAME[p]} ×${factors[p]}`)
  return `옷 사진을 ${ref} 사이즈로 보고 ${how}${size} 사이즈 비율(${parts.join('·')})로 바꿔 보냈어요`
}

/** 스위치가 켜져 있을 때만 make()로 늘인 옷 그림을 만들어요. 꺼져 있으면 계산도 하지 않아요. */
export function tryOnGarment(make, enabled = SCALE_GARMENT) {
  return enabled ? make() : Promise.resolve({ garmentImage: null, note: '' })
}

/**
 * (브라우저) 옷 사진 주소 → 늘인 그림 JPEG data URI(긴 변 MAX_SIDE 이하). 다른 출처 사진이 CORS를 허용하지 않으면 픽셀을 읽지 못해 실패해요.
 * @returns {Promise<{ ok: true, dataUrl, note, size, ref } | { ok: false, reason }>}
 */
export async function scaledGarmentDataUrl(src, { sizes, size, category = 'top', mode = SCALE_MODE, personCmPerPx = null, personHeight = null } = {}) {
  const img = await new Promise((resolve, reject) => {
    const i = new Image()
    if (!/^data:/i.test(src)) i.crossOrigin = 'anonymous'
    i.referrerPolicy = 'no-referrer'
    i.onload = () => resolve(i)
    i.onerror = () => reject(new Error('load'))
    i.src = src
  }).catch(() => null)
  if (!img) return fail('옷 사진을 불러오지 못했어요.')
  // 큰 쇼핑몰 사진은 긴 변 MAX_SIDE로 줄여서 계산해요(픽셀마다 계산하니 원본 크기면 화면이 멈춰요). IDM-VTON도 768×1024로 줄여 써요.
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const width = Math.max(1, Math.round(img.naturalWidth * k))
  const height = Math.max(1, Math.round(img.naturalHeight * k))
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ctx = c.getContext('2d')
  // 투명 바탕 PNG는 흰 바탕 위에 그려요(가장자리가 검게 섞이지 않게)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)
  let pixels
  try {
    pixels = ctx.getImageData(0, 0, width, height).data
  } catch {
    return fail('쇼핑몰 사진을 읽을 수 없어(다른 출처) 옷 그림을 바꾸지 못했어요.')
  }
  const r = scaleGarmentForSize({ data: pixels, width, height, sizes, size, category, mode, personCmPerPx, personHeight })
  if (!r.ok) return r
  const note = garmentScaleNote(r)
  if (r.same) return { ok: true, dataUrl: null, note, size, ref: r.ref, same: true }
  ctx.putImageData(new ImageData(r.data, width, height), 0, 0)
  // 바탕이 불투명하니 JPEG로 보내요(요청 크기·캐시 키를 작게)
  return { ok: true, dataUrl: c.toDataURL('image/jpeg', 0.92), note, size, ref: r.ref, same: false }
}
