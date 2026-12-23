// 입어 보기 실험(2026-12-22): 평평한 옷 그림을 고른 사이즈의 윤곽(fitGeometry)대로 변형해 사람 사진 위에 붙여요.
// AI도 외부 호출도 없는 순수 함수예요. 웹 입어 보기의 「크기 비교용 그림」(SizeCompare, 기본 꺼짐)이 써요. 모바일은 아직이에요.
// - 몸판: 가로는 옆선·목 옆점, 세로는 어깨선·겨드랑이·밑단을 기준으로 조각별로 늘여요.
// - 소매: 어깨→팔꿈치→소매 끝을 따라 띠로 잘라 삼각형마다 아핀 변형해요(팔이 굽어도 따라가요).
// - 겹치는 순서: 사진 → 몸판 → 맨팔·머리카락(사진에서 되살림) → 소매. 뒷목 안쪽은 목에 가려지므로 붙이지 않아요.
// - 치수(밑단·소매 끝·옆선)는 윤곽 그대로 두고, 어깨 윗선과 소매 바깥선만 몸이 비어져 나오지 않게 몸 윤곽까지 넓혀요(상한 있음).
// 한계: 지금 입은 옷이 새 옷보다 크면 밖으로 보여요(지우려면 뒤를 새로 그려야 해요). 상수는 휴리스틱이에요.
import { garmentMask, garmentLandmarks, singleGarment, shapeReason, runAt, GARMENT } from './garmentLandmarks.js'
import { fillPolygon } from './fitMask.js'
import { buildFabric, layFabric, armAxis, flexTable, FABRIC } from './fabricSheet.js'

export const PASTE = Object.freeze({
  HEM_ROOM_CM: 1, // 밑단 아래로 사진이 이만큼은 남아야 그려요(흐린 경계와 밑단 그림자 0.8cm가 들어갈 자리)
  STATIONS: 24, // 소매를 나누는 띠 수
  FEATHER_PX: 1, // 경계를 부드럽게 하는 반지름(두 번 흐려요)
  COVER_CM: 3, // 어깨 윗선·소매 바깥선을 몸 윤곽까지 넓히는 상한
  COVER_MARGIN_CM: 0.4, // 몸 윤곽보다 이만큼 더 덮어요
  ROUND_CM: 3, // 어깨선~소매 바깥선을 둥글게 하는 세기(가우시안 표준편차)
  ROUND_HULL_CM: 26, // 어깨 솔기에서 소매를 따라 이만큼(팔꿈치쯤)까지는 파인 곳(뿔)을 펴요
  ROUND_COVER_CM: 1.5, // 둥글게 깎아 몸이 드러난 곳을 다시 넓히는 상한
  ROUND_MIN_SLOPE: 0.5, // 소매가 이 기울기(세로/가로)보다 덜 내려가면 어깨를 둥글게 하지 않아요
  SEAM_NEAR_CM: 5, // 둥근 선에서 몸판과 소매를 나누는 점을 어깨 솔기에서 이만큼 안에서만 찾아요
  ARMHOLE_BOW: 0.07, // 진동 둘레(소매가 붙는 선)가 몸판 쪽으로 휜 정도 (길이 대비)
  NECK_COLOR_TOL: 15, // 뒷목 안쪽 색을 가르는 RGB 거리
  NECK_MIN: 0.12, // 목 폭이 어깨 폭의 이 비율보다 좁으면 목 옆점을 잘못 찾은 것으로 봐요
  NECK_TOP_BAND: 0.02, // 그때 목으로 볼 높이 범위 (옷 길이 대비, 맨 위부터)
  NECK_MAX: 0.2, // 앞 목선 깊이 상한 (옷 길이 대비)
  ARM_BAND_CM: 6.5, // 팔 관절선에서 이 안쪽만 맨팔로 봐요
  HAND_CM: 22, // 손목 너머 손까지
  CHROMA_MAX: 0.09, // 맨팔 색과의 색도 거리 상한
  NECK_CLEAR_CM: 3, // 목 옆점에서 이만큼 안쪽의 어두운 픽셀은 머리카락이 아니라 목으로 봐요
  HOLE_CM: 4, // 소매와 몸판 사이에 갇힌 구멍이 (이 값)² cm²보다 작으면 옷으로 메워요
  OPEN_COLOR_TOL: 45, // 아우터 앞이 열렸는지 볼 때 가운데와 앞판의 RGB 거리
  HEM_CLEAR_CM: 2, // 옛 옷의 밑단·소매 끝에서 이만큼은 주름을 옮기지 않아요
  HEM_FADE_CM: 8, // 그 위로 이만큼에 걸쳐 주름을 되살려요 (몸판)
  CUFF_FADE_CM: 3, // 같은 값 (소매)
  LOW_SIDE_CM: 15, // 옛 옷의 맨 아래가 이만큼 넘게 위면 몸판이 아니라 소매로 봐요
  HAIR_BELOW_CM: 14, // 목 옆점 아래 이만큼까지 옷 앞으로 내려온 머리카락을 찾아요
})

const okPt = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)
const fail = (reason) => ({ ok: false, reason })
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const mix = (a, b, t) => a + (b - a) * t
const mixP = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) })
const midP = (a, b) => mixP(a, b, 0.5)
const unit = (a, b) => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
}
const median = (a) => (a.length ? a.sort((p, q) => p - q)[a.length >> 1] : null)

// 꺾은 구간 대응(from[i] → to[i], from은 커지는 순서)
function piecewise(v, from, to) {
  let i = 0
  while (i < from.length - 2 && v > from[i + 1]) i++
  const d = from[i + 1] - from[i]
  return d > 0 ? mix(to[i], to[i + 1], (v - from[i]) / d) : to[i]
}

// 0/1 그림을 1픽셀 줄여요(상하좌우 이웃이 하나라도 꺼져 있으면 끔)
function erode(src, w, h) {
  const out = Uint8Array.from(src)
  for (let p = 0; p < w * h; p++) {
    const x = p % w
    if (src[p] && !(x > 0 && x < w - 1 && src[p - 1] && src[p + 1] && src[p - w] && src[p + w])) out[p] = 0
  }
  return out
}

// 옷 가장자리의 바탕색이 섞인 픽셀을 안쪽 색으로 바꾸고, 바깥으로도 조금 번지게 해요(변형 뒤 흰 테두리가 생기지 않게).
// pits: 겨드랑이. 바탕이 가늘게 파고든 끝이라 색이 섞여 있어, 둘레를 통째로 옆 색으로 바꿔요.
function bleedColors(img, mask, pits, inset = 2, spread = 8) {
  const { width: w, height: h } = img
  const data = new Uint8ClampedArray(img.data)
  let known = Uint8Array.from(mask)
  const sides = (p, x) => [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < w * (h - 1) ? p + w : -1]
  for (let k = 0; k < inset; k++) known = erode(known, w, h)
  const r = Math.round(h * 0.012)
  for (const c of pits) {
    for (let y = Math.max(0, c.y - r); y <= Math.min(h - 1, c.y + r); y++) for (let x = Math.max(0, c.x - 2); x <= Math.min(w - 1, c.x + 2); x++) known[y * w + x] = 0
  }
  for (let k = 0; k < inset + spread; k++) {
    const next = Uint8Array.from(known)
    for (let p = 0; p < w * h; p++) {
      if (known[p]) continue
      const from = sides(p, p % w).filter((q) => q >= 0 && known[q])
      if (!from.length) continue
      for (let c = 0; c < 3; c++) data[p * 4 + c] = from.reduce((s, q) => s + data[q * 4 + c], 0) / from.length
      next[p] = 1
    }
    known = next
  }
  return data
}

// 앞이 열린 아우터: 가운데로 안감이나 안에 입은 옷이 보여요. 여러 높이에서 가운데 띠와 좌우 앞판의 색을 비교해요.
// 지퍼·단추 선(가운데 ±2%)은 건너뛰어요. 안감이 겉과 같은 색이면 알아채지 못해요.
function openFront(img, lm) {
  const { width: w, data } = img
  const bw = lm.bodyR - lm.bodyL
  const at = (y, f) => {
    const v = [[], [], []]
    for (const s of [-1, 1]) {
      const x0 = Math.round(lm.cx + s * f * bw)
      for (let x = x0 - 2; x <= x0 + 2; x++) for (let c = 0; c < 3; c++) v[c].push(data[(y * w + x) * 4 + c])
    }
    return v.map(median)
  }
  let open = 0
  const rows = 20
  for (let k = 0; k < rows; k++) {
    const y = Math.round(mix(lm.top, lm.hemY, 0.4 + (0.5 * k) / rows))
    const [mid, l] = [at(y, 0.035), at(y, 0.25)]
    if (Math.hypot(...mid.map((v, c) => v - l[c])) > PASTE.OPEN_COLOR_TOL) open++
  }
  return open >= rows * 0.7
}

/**
 * 옷 그림에서 붙이기에 쓸 기준점: 목 옆점, 앞 목선(줄마다), 옷 윗선, 옆선, 소매 띠.
 * 바탕과 비슷한 색의 옷은 한 번에 못 찾을 수 있어 바탕색 허용값을 좁혀 가며 다시 찾아요. 끝내 못 찾으면 첫 번째 이유를 돌려줘요.
 * 확실한 이유(정말 여러 벌, 앞이 열림)면 다시 찾지 않아요: 허용값을 좁히면 그림자가 두 옷을 이어 한 벌처럼 보일 수 있어요.
 */
export function garmentFeatures(img, { category = 'top' } = {}) {
  let first = null
  for (const tol of [GARMENT.BG_TOL, ...GARMENT.BG_TOL_RETRY]) {
    const r = featuresAt(img, tol, category)
    if (r.ok || r.sure) return r
    first = first || r
  }
  return first
}

function featuresAt(img, tol, category) {
  const { width: w, height: h, data } = img
  const one = singleGarment(garmentMask(data, w, h, { tol }).mask, w, h)
  if (!one.ok) {
    // 덩어리 하나가 그대로 온전한 옷이면 정말 여러 벌이에요. 아니면 한 벌이 바탕색 때문에 조각난 것일 수 있어요
    const whole = (m) => {
      const l = garmentLandmarks(m, w, h)
      return l.ok && !shapeReason(l, m, w)
    }
    return { ok: false, reason: one.reason, sure: (one.pieces || []).some(whole) }
  }
  const { mask } = one
  const lm = garmentLandmarks(mask, w, h)
  if (!lm.ok) return lm
  const odd = shapeReason(lm, mask, w)
  if (odd) return fail(odd)
  if (category === 'outer' && openFront(img, lm)) return { ...fail('앞이 열린 아우터 사진은 아직 그리지 못해요.'), sure: true }
  if (!lm.sleeveL || !lm.sleeveR) return fail('옷 사진에서 소매를 찾지 못했어요.')
  const pitY = (lm.armpitL.y + lm.armpitR.y) / 2
  const topOf = new Float32Array(w)
  for (let x = 0; x < w; x++) {
    let y = lm.top
    while (y < pitY && !mask[y * w + x]) y++
    topOf[x] = y
  }
  // 목 옆점: 가운데에서 좌우로 가며 윗선이 가장 높은 곳
  const peak = (dir, end) => {
    let best = Math.round(lm.cx)
    for (let x = best; (end - x) * dir >= 0; x += dir) if (topOf[x] <= topOf[best]) best = x
    return { x: best, y: topOf[best] }
  }
  let neckL = peak(-1, lm.seamL.x)
  let neckR = peak(1, lm.seamR.x)
  const narrow = () => neckR.x - neckL.x < (lm.seamR.x - lm.seamL.x) * PASTE.NECK_MIN
  if (narrow()) {
    // 뒷목 가운데가 가장 높은 옷(둥근 시보리·셔츠 깃): 맨 위에서 조금 내려온 높이까지를 목으로 봐요
    const edge = (dir, end) => {
      let x = Math.round(lm.cx)
      while ((end - x) * dir > 0 && topOf[x + dir] <= lm.top + (lm.hemY - lm.top) * PASTE.NECK_TOP_BAND) x += dir
      return { x, y: topOf[x] }
    }
    neckL = edge(-1, lm.seamL.x)
    neckR = edge(1, lm.seamR.x)
  }
  if (narrow()) return fail('옷 사진에서 목 자리를 찾지 못했어요.')
  // 앞 목선: 가운데 맨 위 색이 옷 전체 색과 다르면 뒷목 안쪽이 보이는 것으로 보고, 그 색이 끝나는 곳을 앞 목선으로 봐요.
  // 같은 색이면(뒷목이 안 보이거나 구분이 안 됨) 윗선 그대로예요. 다른 색 시보리만 보이는 옷은 시보리를 뒷목으로 잘못 볼 수 있어요.
  const colorOf = (x0, x1, y0, y1, step) => [0, 1, 2].map((c) => {
    const v = []
    for (let y = Math.round(y0); y <= y1; y += step) for (let x = Math.round(x0); x <= x1; x += step) if (mask[y * w + x]) v.push(data[(y * w + x) * 4 + c])
    return median(v) ?? 0
  })
  const far = (i, c) => Math.hypot(data[i] - c[0], data[i + 1] - c[1], data[i + 2] - c[2]) > PASTE.NECK_COLOR_TOL
  const main = colorOf(lm.bodyL, lm.bodyR, lm.top, lm.hemY, 4)
  const topC = topOf[Math.round(lm.cx)]
  const lining = colorOf(lm.cx - 3, lm.cx + 3, topC + 2, topC + 5, 1)
  const front = Float32Array.from(topOf)
  const maxY = lm.top + (lm.hemY - lm.top) * PASTE.NECK_MAX
  if (Math.hypot(...lining.map((v, c) => v - main[c])) > PASTE.NECK_COLOR_TOL) {
    for (let x = neckL.x; x <= neckR.x; x++) {
      let y = topOf[x] + 2 // 가장자리 2px은 바탕과 섞인 색이라 건너뛰어요
      while (y <= maxY && !far((y * w + x) * 4, lining)) y++
      if (y <= maxY && y > topOf[x] + 3) front[x] = y + 1 // 두 색이 섞인 1px도 넘겨요
    }
  }
  const sleeve = (id, s, seam, pit, side) => {
    const n = s.u.y * side >= 0 ? { x: s.u.y, y: -s.u.x } : { x: -s.u.y, y: s.u.x } // 몸 바깥쪽
    // 소매 끝 모서리: 소매 방향 + 바깥(안)쪽으로 가장 먼 픽셀
    let outer = null
    let inner = null
    let bo = -Infinity
    let bi = -Infinity
    for (let y = lm.top; y <= lm.bbox.y1; y++) {
      for (let x = lm.bbox.x0; x <= lm.bbox.x1; x++) {
        if (lm.sleeveMask[y * w + x] !== id) continue
        const u = (x - seam.x) * s.u.x + (y - seam.y) * s.u.y
        const v = (x - seam.x) * n.x + (y - seam.y) * n.y
        if (u + v > bo) [bo, outer] = [u + v, { x, y }]
        if (u - v > bi) [bi, inner] = [u - v, { x, y }]
      }
    }
    const strips = []
    const d0 = unit(pit, seam)
    const d1 = unit(inner, outer)
    for (let k = 0; k <= PASTE.STATIONS; k++) {
      const t = k / PASTE.STATIONS
      const base = mixP(midP(seam, pit), midP(outer, inner), t)
      const d = unit({ x: 0, y: 0 }, mixP(d0, d1, t))
      const cast = (sign, limit) => {
        let r = 0
        for (; r < limit; r++) {
          const x = Math.round(base.x + d.x * sign * (r + 1))
          const y = Math.round(base.y + d.y * sign * (r + 1))
          if (x < 0 || y < 0 || x >= w || y >= h || !mask[y * w + x]) break
        }
        return { x: base.x + d.x * sign * r, y: base.y + d.y * sign * r }
      }
      const wide = Math.hypot(seam.x - pit.x, seam.y - pit.y)
      // 안쪽은 몸판으로 이어지므로 겨드랑이~소매 끝 안쪽 모서리 폭에서 멈춰요
      const innerLimit = mix(wide / 2, Math.hypot(outer.x - inner.x, outer.y - inner.y) / 2, t) * 1.1
      strips.push(k === 0 ? { outer: seam, inner: pit } : k === PASTE.STATIONS ? { outer, inner } : { outer: cast(1, wide), inner: cast(-1, innerLimit) })
    }
    return strips
  }
  return {
    ok: true, mask, lm, pitY, topOf, front, neckL, neckR,
    sleeves: [sleeve(1, lm.sleeveL, lm.seamL, lm.armpitL, -1), sleeve(2, lm.sleeveR, lm.seamR, lm.armpitR, 1)],
  }
}

function boxBlur(src, w, h, r) {
  if (!(r >= 1)) return src
  let a = src
  for (const [step, n, lines, stride] of [[1, w, h, w], [w, h, w, 1]]) {
    const out = new Float32Array(w * h)
    for (let l = 0; l < lines; l++) {
      const i0 = l * stride
      let sum = 0
      for (let k = -r; k <= r; k++) sum += a[i0 + clamp(k, 0, n - 1) * step]
      for (let k = 0; k < n; k++) {
        out[i0 + k * step] = sum / (2 * r + 1)
        sum += a[i0 + clamp(k + r + 1, 0, n - 1) * step] - a[i0 + clamp(k - r, 0, n - 1) * step]
      }
    }
    a = out
  }
  return a
}

// 옷으로 둘러싸인 작은 구멍(겨드랑이 틈)을 메워요
function fillHoles(on, w, h, maxArea) {
  const seen = new Uint8Array(w * h)
  for (let s = 0; s < w * h; s++) {
    if (on[s] || seen[s]) continue
    const part = [s]
    seen[s] = 1
    let edge = false
    for (let i = 0; i < part.length; i++) {
      const p = part[i]
      const x = p % w
      if (x === 0 || x === w - 1 || p < w || p >= w * (h - 1)) edge = true
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w < w * h ? p + w : -1]) {
        if (q >= 0 && !on[q] && !seen[q]) {
          seen[q] = 1
          part.push(q)
        }
      }
    }
    if (!edge && part.length <= maxArea) for (const p of part) on[p] = 1
  }
}

function sampler(data, w, h) {
  return (x, y, out, o) => {
    const fx = clamp(x, 0, w - 1.001)
    const fy = clamp(y, 0, h - 1.001)
    const x0 = Math.floor(fx)
    const y0 = Math.floor(fy)
    const i = (y0 * w + x0) * 4
    for (let c = 0; c < 3; c++) out[o + c] = mix(mix(data[i + c], data[i + 4 + c], fx - x0), mix(data[i + w * 4 + c], data[i + w * 4 + 4 + c], fx - x0), fy - y0)
  }
}

// 삼각형 하나를 아핀 변형으로 옮겨요: 사진 쪽 t0..t2 안의 픽셀 → 옷 그림 쪽 s0..s2
function drawTriangle(layer, w, h, [t0, t1, t2], [s0, s1, s2], sample) {
  const det = (t1.x - t0.x) * (t2.y - t0.y) - (t2.x - t0.x) * (t1.y - t0.y)
  if (Math.abs(det) < 1e-6) return
  const xs = [t0.x, t1.x, t2.x]
  const ys = [t0.y, t1.y, t2.y]
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(h - 1, Math.ceil(Math.max(...ys))); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(w - 1, Math.ceil(Math.max(...xs))); x++) {
      const dx = x + 0.5 - t0.x
      const dy = y + 0.5 - t0.y
      const a = (dx * (t2.y - t0.y) - (t2.x - t0.x) * dy) / det
      const b = ((t1.x - t0.x) * dy - dx * (t1.y - t0.y)) / det
      if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue
      const p = y * w + x
      layer.on[p] = 1
      sample(s0.x + a * (s1.x - s0.x) + b * (s2.x - s0.x), s0.y + a * (s1.y - s0.y) + b * (s2.y - s0.y), layer.rgb, p * 3)
    }
  }
}

const newLayer = (n) => ({ on: new Float32Array(n), rgb: new Float32Array(n * 3) })

// sample 없이 부르면 모양(on)만 만들어요.
// lims: 둥근 어깨선에서 소매가 시작하는 점(왼쪽, 오른쪽, 둥글게 하지 않았으면 null). 솔기보다 바깥이면 소매와 벌어지지 않게 거기까지 몸판을 이어요
function drawBody(F, fit, top, w, h, sample = null, lims = null) {
  const layer = newLayer(w * h)
  const P = fit.parts
  const S = F.lm
  const pit = (P.armpitL.y + P.armpitR.y) / 2
  const neckY = (P.neckL.y + P.neckR.y) / 2
  // 앞 목선 깊이는 옷 그림의 비율을 따라요(총장이 길어지면 같은 비율로)
  const yScale = (P.hemY - neckY) / (S.hemY - S.top)
  const mx = (y) => piecewise(y, [neckY, P.hemY], [(P.neckL.x + P.neckR.x) / 2, (P.hemL.x + P.hemR.x) / 2])
  const x0 = Math.max(0, Math.floor(Math.min(P.seamL.x, P.armpitL.x, P.hemL.x, lims?.[0]?.x ?? Infinity)))
  const x1 = Math.min(w - 1, Math.ceil(Math.max(P.seamR.x, P.armpitR.x, P.hemR.x, lims?.[1]?.x ?? -Infinity)))
  const y0 = Math.max(0, Math.floor(Math.min(...top.filter(Number.isFinite))))
  for (let y = y0; y < Math.min(h, P.hemY); y++) {
    const cy = y + 0.5
    const above = cy < pit
    const edge = (seam, armpit, hem) => (above ? piecewise(Math.max(cy, seam.y), [seam.y, pit], [seam.x, armpit.x]) : piecewise(cy, [pit, P.hemY], [armpit.x, hem.x]))
    const L = edge(P.seamL, P.armpitL, P.hemL)
    const R = edge(P.seamR, P.armpitR, P.hemR)
    const ysRow = above ? null : piecewise(cy, [pit, P.hemY], [F.pitY, S.hemY + 1])
    const run = above ? null : runAt(F.mask, F.lm.width, clamp(Math.floor(ysRow), 0, S.hemY), S.cx)
    // 두 겨드랑이 높이가 다르면 낮은 쪽은 아직 소매가 붙어 있어요 → 몸판 옆선에서 끊어요
    if (run && ysRow < S.armpitL.y) run[0] = Math.max(run[0], S.bodyL)
    if (run && ysRow < S.armpitR.y) run[1] = Math.min(run[1], S.bodyR)
    const reach = (lim, armpit) => piecewise(Math.max(cy, lim.y), [lim.y, pit], [lim.x, armpit.x])
    const from = above && lims?.[0] ? Math.min(L, reach(lims[0], P.armpitL)) : L
    const to = above && lims?.[1] ? Math.max(R, reach(lims[1], P.armpitR)) : R
    for (let x = Math.max(x0, Math.ceil(from - 0.5)); x <= Math.min(x1, Math.floor(to - 0.5)); x++) {
      const cxp = x + 0.5
      const knots = [L, P.neckL.x, mx(cy), P.neckR.x, R]
      const sKnots = (l, r) => [l, F.neckL.x, S.cx, F.neckR.x, r]
      let xs
      let ys
      if (above) {
        const t = clamp((cy - Math.min(P.seamL.y, P.seamR.y)) / (pit - Math.min(P.seamL.y, P.seamR.y)), 0, 1)
        xs = piecewise(cxp, knots, sKnots(mix(S.seamL.x, S.armpitL.x, t), mix(S.seamR.x, S.armpitR.x, t)))
        const xi = clamp(Math.round(xs), 0, F.lm.width - 1)
        const inNeck = cxp > P.neckL.x && cxp < P.neckR.x
        const sTop = inNeck ? F.front[xi] : F.topOf[xi]
        const tTop = top[x] + (inNeck ? (F.front[xi] - S.top) * yScale : 0)
        if (cy < tTop) continue
        ys = mix(sTop, F.pitY, (cy - tTop) / (pit - tTop))
      } else {
        xs = piecewise(cxp, knots, sKnots(run ? run[0] : S.bodyL, (run ? run[1] : S.bodyR) + 1))
        ys = ysRow
      }
      const p = y * w + x
      layer.on[p] = 1
      if (sample) sample(xs, ys, layer.rgb, p * 3)
    }
  }
  return layer
}

// 어깨 윗선(열마다): 목 옆점 → 어깨 솔기 직선. 몸이 더 높으면 몸까지(상한 COVER_CM) 올리고 천이 걸친 것처럼 팽팽하게(위쪽 볼록 껍질) 이어요.
function shoulderTop(fit, isPerson, w, px) {
  const P = fit.parts
  const cap = px(PASTE.COVER_CM)
  const top = new Float32Array(w).fill(NaN)
  const side = (neck, seam) => {
    const dir = Math.sign(seam.x - neck.x) || 1
    const width = Math.abs(seam.x - neck.x)
    const pts = []
    for (let k = 0; k <= Math.ceil(width); k++) {
      const at = Math.min(k, width)
      const x = neck.x + dir * at
      const line = mix(neck.y, seam.y, width ? at / width : 0)
      let up = 0
      while (up <= cap && isPerson(x, line - up)) up++
      // 상한을 넘으면 몸이 아니라 목·머리카락이에요(null). 솔기 끝은 소매와 이어지게 올리지 않아요.
      pts.push({ k: at, line, up: k >= width ? 0 : up > cap ? null : up && up + px(PASTE.COVER_MARGIN_CM) })
    }
    // 목 옆점이 목·머리카락에 걸리면 가장 가까운 어깨만큼 올려요
    if (pts[0].up == null) pts[0].up = pts.find((q) => q.up != null).up
    const hull = []
    for (const { k, line, up } of pts) {
      if (up == null) continue
      const q = { k, y: line - up }
      while (hull.length > 1) {
        const [a, b] = hull.slice(-2)
        if ((b.k - a.k) * (q.y - a.y) - (b.y - a.y) * (q.k - a.k) <= 0) hull.pop()
        else break
      }
      hull.push(q)
    }
    for (let x = Math.max(0, Math.floor(Math.min(neck.x, seam.x))); x <= Math.min(w - 1, Math.ceil(Math.max(neck.x, seam.x))); x++) {
      top[x] = piecewise(clamp((x + 0.5 - neck.x) * dir, 0, width), hull.map((q) => q.k), hull.map((q) => q.y))
    }
    return hull[0].y
  }
  const yl = side(P.neckL, P.seamL)
  const yr = side(P.neckR, P.seamR)
  // 몸판이 어깨 솔기보다 넓으면(겨드랑이 쪽) 솔기 높이를 이어 써요
  for (let x = 0; x < w; x++) if (!Number.isFinite(top[x])) top[x] = x < P.neckL.x ? P.seamL.y : P.seamR.y
  // 목 안쪽 열은 양 목 옆점의 (올린) 높이를 이어요
  for (let x = Math.max(0, Math.ceil(P.neckL.x)); x <= Math.min(w - 1, Math.floor(P.neckR.x)); x++) top[x] = mix(yl, yr, clamp((x + 0.5 - P.neckL.x) / (P.neckR.x - P.neckL.x), 0, 1))
  return top
}

// 소매 가운데 선: 어깨 → (소매가 팔꿈치를 넘으면 거기서 꺾어) → 소매 끝
function armChain([shoulder, elbow], end) {
  if (!okPt(elbow)) return [shoulder, end]
  const u = unit(shoulder, elbow)
  const bent = Math.hypot(elbow.x - shoulder.x, elbow.y - shoulder.y) < (end.x - shoulder.x) * u.x + (end.y - shoulder.y) * u.y
  return bent ? [shoulder, elbow, end] : [shoulder, end]
}

// 사진 쪽 소매 띠: 팔 관절선(어깨→팔꿈치→소매 끝)을 가운데로, 바깥선은 어깨 솔기에서 안쪽선은 겨드랑이에서 부드럽게 이어져요.
// widthAt(t): 소매 폭(px). covered(x, y): 이미 몸판이 덮은 곳(안쪽선을 넓힐 때 거기서 멈춰요)
function sleeveStrips({ seam, pit, end, arm: [shoulder, elbow], widthAt, isPerson, covered, px }) {
  const E = midP(end.outer, end.inner)
  const ue = okPt(elbow) ? unit(shoulder, elbow) : unit(shoulder, E)
  const chain = armChain([shoulder, elbow], E)
  const bent = chain.length === 3
  const lens = chain.slice(1).map((q, i) => Math.hypot(q.x - chain[i].x, q.y - chain[i].y))
  const total = lens.reduce((a, b) => a + b, 0)
  const at = (d) => {
    const i = bent && d > lens[0] ? 1 : 0
    return mixP(chain[i], chain[i + 1], (d - (i ? lens[0] : 0)) / (lens[i] || 1))
  }
  const start = (q) => clamp((q.x - shoulder.x) * ue.x + (q.y - shoulder.y) * ue.y, 0, total * 0.8)
  const d1 = unit(end.inner, end.outer)
  // 바깥 방향: 앞뒤 2cm의 진행 방향에 직각(꺾이는 곳도 부드럽게), 끝에서는 소매 끝 방향
  const normal = (d) => {
    const u = unit(at(Math.max(0, d - px(4))), at(Math.min(total, d + px(4))))
    const n = { x: -u.y, y: u.x }
    return n.x * d1.x + n.y * d1.y < 0 ? { x: -n.x, y: -n.y } : n
  }
  const smooth = (v) => {
    const c = clamp(v, 0, 1)
    return c * c * (3 - 2 * c)
  }
  const edge = (from, sign, blendCm) => {
    const d0 = start(from)
    const pts = []
    for (let k = 0; k <= PASTE.STATIONS; k++) {
      const d = mix(d0, total, k / PASTE.STATIONS)
      const n = normal(d)
      const c = at(d)
      const r = (widthAt(d / total) / 2) * sign
      // 시작점의 축 방향 차이를 유지한 채 옆으로만 옮겨 가요
      const t = smooth((d - d0) / Math.min(px(blendCm), (total - d0) * 0.8))
      const base = at(d0)
      const p0 = { x: from.x + c.x - base.x, y: from.y + c.y - base.y }
      pts.push({ p: mixP(p0, { x: c.x + n.x * r, y: c.y + n.y * r }, t), n: { x: n.x * sign, y: n.y * sign } })
    }
    return pts
  }
  // 팔(과 지금 입은 소매)이 비어져 나오면 넓혀요(상한 COVER_CM). 이웃 띠와 평균 내 울퉁불퉁하지 않게 해요.
  const cover = (pts, stop) => {
    const cap = px(PASTE.COVER_CM)
    const push = pts.map(({ p, n }) => {
      let r = 0
      while (r < cap && isPerson(p.x + n.x * r, p.y + n.y * r) && !stop(p.x + n.x * r, p.y + n.y * r)) r++
      return r ? Math.min(cap, r + px(PASTE.COVER_MARGIN_CM)) : 0
    })
    return pts.map(({ p, n }, k) => {
      const near = push.slice(Math.max(0, k - 2), k + 3)
      const r = k === 0 ? 0 : near.reduce((a, b) => a + b, 0) / near.length
      return { x: p.x + n.x * r, y: p.y + n.y * r }
    })
  }
  const outer = cover(edge(seam, 1, 8), () => false)
  const inner = cover(edge(pit, -1, 12), covered)
  return outer.map((o, k) => ({ outer: o, inner: inner[k] }))
}

// 사진에서 옷 앞에 남길 부분(0~1): 맨팔·손(팔 관절선 둘레의 살색)과 어깨로 내려온 머리카락
function frontOfGarment(photo, isPerson, joints, fit, cuffs, px) {
  const { width: w, height: h, data } = photo
  const out = new Float32Array(w * h)
  const chroma = (i) => {
    const s = data[i] + data[i + 1] + data[i + 2] + 1
    return [data[i] / s, data[i + 1] / s]
  }
  const medianAt = (pts, r) => {
    const v = [[], [], []]
    for (const p of pts) {
      for (let y = Math.max(0, Math.round(p.y - r)); y <= Math.min(h - 1, p.y + r); y++) {
        for (let x = Math.max(0, Math.round(p.x - r)); x <= Math.min(w - 1, p.x + r); x++) if (isPerson(x, y)) for (let c = 0; c < 3; c++) v[c].push(data[(y * w + x) * 4 + c])
      }
    }
    return v[0].length ? v.map(median) : null
  }
  const toChroma = (c) => [c[0] / (c[0] + c[1] + c[2] + 1), c[1] / (c[0] + c[1] + c[2] + 1)]
  const shC = midP(joints.shoulderL, joints.shoulderR)
  const hipC = midP(joints.hipL, joints.hipR)
  const worn = medianAt([mixP(shC, hipC, 0.35), mixP(shC, hipC, 0.5), mixP(shC, hipC, 0.65)], px(4)) // 지금 입은 옷 색
  if (!worn) return out
  const wornC = toChroma(worn)
  const arms = [[joints.shoulderL, joints.elbowL, joints.wristL], [joints.shoulderR, joints.elbowR, joints.wristR]].sort((a, b) => a[0].x - b[0].x)
  for (const [side, [sh, el, wr]] of arms.entries()) {
    if (!okPt(el)) continue
    const wrist = okPt(wr) ? wr : { x: 2 * el.x - sh.x, y: 2 * el.y - sh.y }
    const skin = medianAt([mixP(el, wrist, 0.35), mixP(el, wrist, 0.6), mixP(el, wrist, 0.85)], px(1.5))
    if (!skin) continue
    const skinC = toChroma(skin)
    if (Math.hypot(skinC[0] - wornC[0], skinC[1] - wornC[1]) < 0.03) continue // 긴팔을 입어 맨팔이 안 보여요
    const d = unit(el, wrist)
    const chain = [sh, el, wrist, { x: wrist.x + d.x * px(PASTE.HAND_CM), y: wrist.y + d.y * px(PASTE.HAND_CM) }]
    const r = px(PASTE.ARM_BAND_CM)
    // 소매 안의 팔은 보이지 않아요: 소매 끝이 놓인 자리(관절선에서 가장 가까운 마디와 위치)부터만 맨팔로 봐요
    const onSegment = (p, i) => {
      const [a, b] = [chain[i], chain[i + 1]]
      const t = clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1), 0, 1)
      return { at: i + t, gap: Math.hypot(p.x - mix(a.x, b.x, t), p.y - mix(a.y, b.y, t)) }
    }
    const cuffAt = [0, 1, 2].map((i) => onSegment(cuffs[side], i)).reduce((a, b) => (b.gap < a.gap ? b : a)).at
    for (let i = 0; i + 1 < chain.length; i++) {
      const [a, b] = [chain[i], chain[i + 1]]
      for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)); y <= Math.min(h - 1, Math.max(a.y, b.y) + r); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)); x <= Math.min(w - 1, Math.max(a.x, b.x) + r); x++) {
          const { at, gap } = onSegment({ x, y }, i)
          if (gap > r || at < cuffAt || !isPerson(x, y)) continue
          const c = chroma((y * w + x) * 4)
          const ds = Math.hypot(c[0] - skinC[0], c[1] - skinC[1])
          if (ds < PASTE.CHROMA_MAX && ds < Math.hypot(c[0] - wornC[0], c[1] - wornC[1])) out[y * w + x] = 1
        }
      }
    }
  }
  // 옛 옷과 섞인 팔 가장자리 1px은 빼요(밝은 선이 남지 않게)
  // 얼룩은 먼저 5×5 다수결로 정리해요
  const arm = erode(Uint8Array.from(boxBlur(out, w, h, 2), (v) => (v >= 0.5 ? 1 : 0)), w, h)
  for (let p = 0; p < w * h; p++) out[p] = arm[p]
  // 머리카락: 목 옆점 바로 위(목에서 NECK_CLEAR_CM 넘게 바깥)의 어두운 사람 픽셀에서 이어진, 지금 옷보다 훨씬 어두운 픽셀
  const lum = (i) => 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]
  const wornL = 0.3 * worn[0] + 0.59 * worn[1] + 0.11 * worn[2]
  if (wornL > 120) {
    const P = fit.parts
    const neckY = (P.neckL.y + P.neckR.y) / 2
    const y0 = Math.max(0, Math.round(neckY - px(6)))
    const y1 = Math.min(h - 1, Math.round(neckY + px(PASTE.HAIR_BELOW_CM)))
    const dark = (p) => lum(p * 4) < wornL * 0.45
    const seen = new Uint8Array(w * h)
    const stack = []
    for (let x = Math.max(0, Math.round(P.seamL.x)); x <= Math.min(w - 1, P.seamR.x); x++) {
      if ((x < P.neckL.x - px(PASTE.NECK_CLEAR_CM) || x > P.neckR.x + px(PASTE.NECK_CLEAR_CM)) && isPerson(x, y0) && dark(y0 * w + x)) stack.push(y0 * w + x)
    }
    for (const p of stack) seen[p] = 1
    while (stack.length) {
      const p = stack.pop()
      const x = p % w
      const y = (p - x) / w
      out[p] = Math.max(out[p], clamp((wornL * 0.7 - lum(p * 4)) / (wornL * 0.25), 0, 1))
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > y0 ? p - w : -1, y < y1 ? p + w : -1]) {
        if (q >= 0 && !seen[q] && dark(q) && isPerson(q % w, Math.floor(q / w))) {
          seen[q] = 1
          stack.push(q)
        }
      }
    }
  }
  return out
}

// 지금 입은 (밝은 단색) 옷의 밝기 변화 = 주름·그늘. 넓게 흐린 밝기 대비 비율(1 = 그대로)
// hipY: 골반 높이. 옛 밑단은 여기 위에서 이어진 옷에서만 찾아요
function wornShading(photo, isPerson, front, w, h, px, hipY) {
  const lum = new Float32Array(w * h)
  const on = new Float32Array(w * h)
  for (let p = 0; p < w * h; p++) {
    const i = p * 4
    const l = 0.3 * photo.data[i] + 0.59 * photo.data[i + 1] + 0.11 * photo.data[i + 2]
    const sat = Math.max(photo.data[i], photo.data[i + 1], photo.data[i + 2]) - Math.min(photo.data[i], photo.data[i + 1], photo.data[i + 2])
    if (l > 110 && sat < 45 && front[p] < 0.5 && isPerson(p % w, (p - (p % w)) / w)) {
      on[p] = 1
      lum[p] = l
    }
  }
  // 옛 옷의 가장자리(목·소매 끝·밑단 선)는 빼요: 0.8cm 안쪽만 써요
  const inside = boxBlur(on, w, h, Math.round(px(0.8)))
  for (let p = 0; p < w * h; p++) {
    if (inside[p] > 0.99) continue
    on[p] = 0
    lum[p] = 0
  }
  const r = Math.round(px(9))
  const wide = boxBlur(boxBlur(lum, w, h, r), w, h, r)
  const cnt = boxBlur(boxBlur(on, w, h, r), w, h, r)
  const ratio = new Float32Array(w * h).fill(1)
  for (let p = 0; p < w * h; p++) if (on[p] && cnt[p] > 0.05) ratio[p] = clamp(lum[p] / (wide[p] / cnt[p]), 0.6, 1.25)
  // 옛 옷의 밑단·소매 끝 선이 새 옷에 비치지 않게, 열마다 옛 옷의 맨 아래를 찾아 그 위에서 주름을 서서히 없애요
  const low = new Float32Array(w).fill(-1)
  // 흰 신발처럼 옷과 떨어진 밝은 곳을 밑단으로 보지 않게, 골반 위에서 이어진 픽셀만 봐요
  const cloth = new Uint8Array(w * h)
  const stack = []
  for (let p = 0; p < w * clamp(Math.round(hipY), 0, h); p++) if (on[p]) stack.push(p)
  for (const p of stack) cloth[p] = 1
  while (stack.length) {
    const p = stack.pop()
    const x = p % w
    const y = (p - x) / w
    low[x] = Math.max(low[x], y)
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, y < h - 1 ? p + w : -1]) {
      if (q >= 0 && on[q] && !cloth[q]) {
        cloth[q] = 1
        stack.push(q)
      }
    }
  }
  const lowest = low.reduce((a, b) => Math.max(a, b), -1)
  for (let x = 0; x < w; x++) {
    if (low[x] < 0) continue
    // 이웃 열의 중앙값으로 골라요. 맨 아래가 LOW_SIDE_CM 넘게 다르면 몸판과 소매라 섞지 않아요
    const side = px(PASTE.LOW_SIDE_CM)
    const v = []
    for (let q = Math.max(0, x - 6); q <= Math.min(w - 1, x + 6); q++) if (low[q] >= 0 && Math.abs(low[q] - low[x]) < side) v.push(low[q])
    const end = median(v)
    const fade = low[x] > lowest - side ? PASTE.HEM_FADE_CM : PASTE.CUFF_FADE_CM
    for (let y = 0; y < h; y++) {
      const t = clamp((end - px(PASTE.HEM_CLEAR_CM) - y) / px(fade), 0, 1)
      const p = y * w + x
      ratio[p] = mix(1, ratio[p], t * t * (3 - 2 * t))
    }
  }
  return boxBlur(boxBlur(ratio, w, h, 2), w, h, 2)
}

// 어깨 윗선(top)과 소매 바깥선(T의 outer)을 한 곡선으로 이어 둥글게 해요. 치수점(목 옆점·소매 끝)은 그대로예요.
// top을 새 곡선 높이로 고치고(그 뒤에 몸판을 그려야 해요), 새 소매 띠(strips)와 진동 둘레 곡선(armhole)을 돌려줘요.
function roundShoulder({ top, T, neck, seam, pit, isPerson, px, w }) {
  const dir = Math.sign(seam.x - neck.x) || 1
  // 팔을 옆이나 위로 들면 어깨가 원래 꺾여 있어요. 볼록하게 펴면 소매가 눌리므로 그대로 둬요
  const cuff = midP(T[T.length - 1].outer, T[T.length - 1].inner)
  if (cuff.y - seam.y < Math.abs(cuff.x - seam.x) * PASTE.ROUND_MIN_SLOPE) return { strips: T, armhole: [], lim: null }
  // 1px 간격 꺾은선: 목 옆점 → 어깨 솔기(top) → 소매 바깥선 → 소매 끝
  const raw = []
  for (let k = 0; k < Math.abs(seam.x - neck.x); k++) {
    const x = neck.x + dir * k
    raw.push({ x, y: top[clamp(Math.floor(x), 0, w - 1)] })
  }
  const nSeam = raw.length
  raw.push(...T.map((q) => q.outer))
  // 소매 쪽은 어깨에서 ROUND_HULL_CM(팔꿈치쯤)까지만 볼록하게 펴요. 굽은 팔의 오목한 곳은 남겨요
  let run = 0
  let cut = raw.length
  for (let i = nSeam + 1; i < raw.length; i++) {
    run += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y)
    if (run > px(PASTE.ROUND_HULL_CM)) {
      cut = i
      break
    }
  }
  const hull = []
  for (const q of raw.slice(0, cut)) {
    while (hull.length > 1) {
      const [a, b] = hull.slice(-2)
      if (((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) * dir <= 0) hull.pop()
      else break
    }
    hull.push(q)
  }
  const resample = (poly) => {
    const out = [poly[0]]
    let left = 1
    for (let i = 1; i < poly.length; i++) {
      const [a, b] = [poly[i - 1], poly[i]]
      const l = Math.hypot(b.x - a.x, b.y - a.y)
      let d = left
      for (; d <= l; d++) out.push(mixP(a, b, d / l))
      left = d - l
    }
    out.push(poly[poly.length - 1])
    return out
  }
  // 호를 따라 가우시안으로 둥글게. 양 끝에서는 폭을 0으로 줄여 목 옆점과 소매 끝을 지켜요
  const smooth = (c) => c.map((q, i) => {
    const sig = Math.min(px(PASTE.ROUND_CM), i / 2.5, (c.length - 1 - i) / 2.5)
    if (sig < 0.5) return q
    let sx = 0
    let sy = 0
    let sw = 0
    const r = Math.floor(sig * 2.5)
    for (let k = -r; k <= r; k++) {
      const g = Math.exp(-0.5 * (k / sig) ** 2)
      sx += c[i + k].x * g
      sy += c[i + k].y * g
      sw += g
    }
    return { x: sx / sw, y: sy / sw }
  })
  let c = smooth(resample([...hull, ...raw.slice(cut)]))
  // 둥글게 깎다가 몸(어깨·위팔)이 드러나면 그만큼만 다시 넓혀요(목·머리카락 쪽은 빼고, 이웃과 평균)
  const from = Math.round(nSeam * 0.6)
  const cap = px(PASTE.ROUND_COVER_CM)
  const nrm = (i) => {
    const u = unit(c[Math.max(0, i - 6)], c[Math.min(c.length - 1, i + 6)])
    return { x: u.y * dir, y: -u.x * dir }
  }
  const push = c.map((q, i) => {
    if (i < from || i > c.length - px(2)) return 0
    const n = nrm(i)
    let r = 0
    while (r <= cap && isPerson(q.x + n.x * r, q.y + n.y * r)) r++
    if (r > cap) return i < nSeam ? 0 : cap // 어깨 쪽에서 상한을 넘으면 몸이 아니라 목·머리카락이에요
    return r && r + px(0.2)
  })
  const half = Math.round(px(1.5))
  const wide = push.map((_, i) => Math.max(...push.slice(Math.max(0, i - half), i + half + 1)))
  c = c.map((q, i) => {
    const near = wide.slice(Math.max(0, i - half), i + half + 1)
    const r = near.reduce((a, b) => a + b, 0) / near.length
    const n = nrm(i)
    return { x: q.x + n.x * r, y: q.y + n.y * r }
  })
  // 진동선(솔기→겨드랑이)과 만나는 곳: 여기까지 몸판, 여기부터 소매
  const sideOf = (q) => ((pit.x - seam.x) * (q.y - seam.y) - (pit.y - seam.y) * (q.x - seam.x)) * dir
  const s0 = sideOf(neck)
  const gap = c.map((q) => Math.hypot(q.x - seam.x, q.y - seam.y))
  const nearest = gap.indexOf(Math.min(...gap))
  // 팔을 들면 소매가 진동선과 나란해 엉뚱한 곳에서 만나요 → 솔기 둘레에서만 찾고, 없으면 솔기에서 가장 가까운 곳
  let m = c.findIndex((q, i) => Math.abs(i - nearest) <= px(PASTE.SEAM_NEAR_CM) && i > nSeam * 0.5 && sideOf(q) * s0 <= 0)
  m = clamp(m < 0 ? nearest : m, 1, c.length - 2)
  // 몸판 윗선: 열마다 곡선 높이. 곡선 바깥 열은 비워요
  const lim = c[m]
  const lo = Math.min(neck.x, lim.x)
  const hi = Math.max(neck.x, lim.x)
  let i = 0
  for (let k = 0; k <= Math.ceil(Math.abs(lim.x - neck.x)); k++) {
    const x = neck.x + dir * k
    while (i < m && (c[i].x - x) * dir < 0) i++
    const col = Math.floor(x)
    if (col >= 0 && col < w && x >= lo && x <= hi) top[col] = c[i].y
  }
  for (let x = dir > 0 ? Math.floor(lim.x) : 0; x <= (dir > 0 ? w - 1 : Math.floor(lim.x)); x++) top[x] = lim.y
  // 소매 바깥점: 남은 곡선을 띠 수만큼 나눠요
  const rest = c.slice(m)
  const old = [0]
  for (let k = 1; k < T.length; k++) old.push(old[k - 1] + Math.hypot(T[k].outer.x - T[k - 1].outer.x, T[k].outer.y - T[k - 1].outer.y))
  const strips = T.map((q, k) => ({ inner: q.inner, outer: rest[Math.round((old[k] / (old[old.length - 1] || 1)) * (rest.length - 1))] }))
  // 진동 둘레: 몸판 쪽으로 휜 2차 곡선
  const L = Math.hypot(pit.x - lim.x, pit.y - lim.y)
  const u = unit(lim, pit)
  let n = { x: -u.y, y: u.x }
  if (n.x * dir > 0) n = { x: -n.x, y: -n.y }
  const ctl = { x: (lim.x + pit.x) / 2 + n.x * L * PASTE.ARMHOLE_BOW * 2, y: (lim.y + pit.y) / 2 + n.y * L * PASTE.ARMHOLE_BOW * 2 }
  const armhole = Array.from({ length: 41 }, (_, k) => mixP(mixP(lim, ctl, k / 40), mixP(ctl, pit, k / 40), k / 40))
  return { strips, armhole, lim }
}

// 바탕색을 뺀 옷 색
const garmentColors = (garment, F) => bleedColors(garment, F.mask, [F.lm.armpitL, F.lm.armpitR])

/**
 * 무늬 크기 지키기에 쓸 원단. pasteGarment의 fabric으로 넘겨요. 옷과 기준 총장이 같으면 사이즈를 바꿔도 다시 만들지 않아요.
 * lengthCm: 옷 사진 속 옷의 총장(fabricSheet.referenceLengthCm). 모르거나 말이 안 되는 값이면 null = 기존 방식(통째로 늘리기)
 */
export function garmentFabric({ garment, features, lengthCm } = {}) {
  if (!features?.ok || !(lengthCm >= FABRIC.LENGTH_CM[0] && lengthCm <= FABRIC.LENGTH_CM[1])) return null
  const colors = garmentColors(garment, features)
  return { ...buildFabric(garment, features, lengthCm, colors), colors }
}

// 원단을 깔 때 좌표와 함께 적는 조각 번호. 두 소매는 한 층에 그리고 팔이 몸 앞을 지나면 가운데를 넘어가서, 픽셀마다 어느 소매인지 적어요
const PART = Object.freeze({ body: -1, sleeves: [-2, -3] })

// 거의 민무늬인 몸판: 목·가운데에서 잰 원단 자리 m을, 그림의 크기와 옷 끝까지의 거리를 지키도록 옮겨요. 나눌 빈 줄이 없으면 null, 옆으로만 있으면(sides) 세로는 그대로예요
function flexBody(fabric, F, fit, k) {
  const { sides, flex = sides, x0, y0 } = fabric.sheets.body
  if (!flex) return null
  const P = fit.parts
  const S = F.lm
  const [neckY, pit, cx] = [(P.neckL.y + P.neckR.y) / 2, (P.armpitL.y + P.armpitR.y) / 2, S.cx + 0.5]
  // 밑단 띠는 기존 변형으로 그리므로(drawBody의 겨드랑이~밑단 배율), 원단은 그 띠가 시작하는 곳에서 끝나요
  const top = S.top - y0
  const tall = (P.hemY - neckY) * k
  const band = (S.hemY + 1 - y0 - flex.bottom) * (((P.hemY - pit) * k) / (S.hemY + 1 - F.pitY))
  const rows = flex.rows && flexTable(flex.rows.subarray(top).map((v) => v - flex.rows[top]), flex.bottom - top, tall - band, FABRIC.FLEX_MIN_CM[0] / fabric.srcCm, new Float64Array(Math.ceil(tall) + 2), true)
  const at = (table, v) => {
    const i = clamp(Math.floor(v), 0, table.length - 2)
    return table[i] + (table[i + 1] - table[i]) * (v - i)
  }
  const cols = [0, 1].map(() => new Float64Array(Math.ceil(Math.max(P.hemR.x - P.hemL.x, P.armpitR.x - P.armpitL.x, P.seamR.x - P.seamL.x) * k) + 2))
  let row = NaN
  return (y, m) => {
    const v = m[1] - S.top
    if (rows && v > 0) m[1] = S.top + at(rows, v)
    if (y !== row) {
      row = y
      const sy = clamp(Math.floor(m[1] - y0), 0, flex.edge[0].length - 1)
      const mid = piecewise(y, [neckY, P.hemY], [(P.neckL.x + P.neckR.x) / 2, (P.hemL.x + P.hemR.x) / 2])
      ;[[P.seamL, P.armpitL, P.hemL], [P.seamR, P.armpitR, P.hemR]].forEach(([seam, armpit, hem], i) => {
        const x = y < pit ? piecewise(Math.max(y, seam.y), [seam.y, pit], [seam.x, armpit.x]) : piecewise(y, [pit, P.hemY], [armpit.x, hem.x])
        const from = flex.edge[i][sy]
        flexTable(flex.cols[i], from, from ? Math.abs(x - mid) * k : 0, from ? FABRIC.FLEX_MIN_CM[1] / fabric.srcCm : Infinity, cols[i])
      })
    }
    const d = m[0] - cx
    m[0] = cx + Math.sign(d) * at(cols[d < 0 ? 0 : 1], Math.abs(d))
  }
}

// 기존 변형 좌표가 적힌 몸판·소매에 원단을 깔아요. 원단 1cm는 어느 사이즈에서나 사진의 1cm예요. ends: 소매 윤곽, arms: 어깨·팔꿈치 관절(왼쪽부터)
function dressInFabric({ fabric, F, fit, body, sleeves, ends, arms, w, h, cmPerPx, colors }) {
  const k = cmPerPx / fabric.srcCm // 사진 1px이 옷 그림 몇 px인지
  const P = fit.parts
  const neckY = (P.neckL.y + P.neckR.y) / 2
  const neckX = (P.neckL.x + P.neckR.x) / 2
  const hemX = (P.hemL.x + P.hemR.x) / 2
  const lean = (hemX - neckX) / (P.hemY - neckY)
  const flex = flexBody(fabric, F, fit, k)
  layFabric(body, w, h, fabric, fabric.sheets.body, (x, y, m) => {
    const inside = y > neckY && y < P.hemY
    m[0] = F.lm.cx + 0.5 + (x - neckX - lean * (clamp(y, neckY, P.hemY) - neckY)) * k
    m[1] = F.lm.top + (y - neckY) * k
    m[2] = k
    m[3] = 0
    m[4] = inside ? -lean * k : 0
    m[5] = k
    if (flex) flex(y, m)
  }, colors, PART.body)
  for (const i of [0, 1]) {
    const [seam, outer, inner] = ends[i].points
    const at = armAxis(armChain(arms[i], midP(outer, inner)), { x: outer.x - inner.x, y: outer.y - inner.y }, (cm) => cm / cmPerPx)
    const A = fabric.axis[i]
    const q = new Float64Array(5)
    const s0 = at(seam.x, seam.y, q)[0]
    layFabric(sleeves, w, h, fabric, fabric.sheets.sleeves[i], (x, y, m) => {
      at(x, y, q)
      const s = A.s0 + (q[0] - s0) * k
      const t = q[1] * k
      m[0] = A.o.x + A.u.x * s + A.n.x * t + 0.5
      m[1] = A.o.y + A.u.y * s + A.n.y * t + 0.5
      const [ux, uy, side] = [q[2] * k, q[3] * k, q[4]]
      m[2] = A.u.x * ux - A.n.x * uy * side
      m[3] = A.u.y * ux - A.n.y * uy * side
      m[4] = A.u.x * uy + A.n.x * ux * side
      m[5] = A.u.y * uy + A.n.y * ux * side
    }, colors, PART.sleeves[i])
  }
}

/**
 * 옷 그림을 사이즈 윤곽대로 사진에 붙여요.
 * photo·garment: { width, height, data: RGBA }, fit: fitOutline 결과, joints·cmPerPx: measureFromPose 결과(사진 픽셀),
 * person: { mask(0~1), maskW, maskH } 사람 윤곽(없으면 몸에 맞춘 넓히기와 팔·머리카락 가림을 하지 않아요),
 * features: garmentFeatures 결과(같은 옷을 사이즈만 바꿔 여러 번 붙일 때 다시 찾지 않게. 없으면 여기서 category로 찾아요),
 * shade: 0~1. 지금 입은 밝은 옷의 주름과 소매·밑단 그림자를 옮기는 세기(기본 0 = 옷 그림 색 그대로),
 * fabric: garmentFabric 결과. 있으면 사이즈가 커져도 무늬의 cm 크기를 지켜요(기본 null = 옷 그림을 통째로 늘려요. 옷 모양은 어느 쪽이든 같아요)
 * @returns {{ ok: true, width, height, data: RGBA, alpha: Float32Array(붙인 옷이 보이는 정도 0~1) } | { ok: false, reason }}
 */
export function pasteGarment({ photo, garment, fit, joints, cmPerPx, person = null, features = null, category = 'top', shade = 0, fabric = null } = {}) {
  if (!fit?.ok) return fail(fit?.reason || '옷 윤곽을 그리지 못했어요.')
  if (!(cmPerPx > 0)) return fail('사진 축척을 몰라 옷을 붙이지 못했어요.')
  if (fit.missing?.includes('length')) return fail('사이즈표에 총장이 없어 옷을 붙이지 못했어요.')
  // 밑단이 사진 밖이면 사이즈가 달라도 길이가 같아 보여요 → 틀린 길이를 보여주지 않고 멈춰요
  if (fit.parts.hemY + PASTE.HEM_ROOM_CM / cmPerPx > photo.height) return fail('이 사이즈는 밑단이 사진 밖으로 나가서 길이를 보여줄 수 없어요. 허벅지 아래까지 나온, 전신에 가까운 사진이 필요해요.')
  const ends = fit.paths.filter((p) => p.part === 'sleeve')
  if (ends.length !== 2) return fail(fit.missing?.includes('arm') ? '사이즈표에 소매 길이가 없어 옷을 붙이지 못했어요.' : '팔이 사진에 다 보이지 않아 소매를 붙이지 못했어요.')
  const F = features || garmentFeatures(garment, { category })
  if (!F.ok) return F
  const { width: w, height: h } = photo
  const n = w * h
  const px = (cm) => cm / cmPerPx
  const isPerson = (x, y) => {
    if (!person || x < 0 || y < 0 || x >= w || y >= h) return false
    return person.mask[Math.floor((Math.floor(y) * person.maskH) / h) * person.maskW + Math.floor((Math.floor(x) * person.maskW) / w)] >= 0.5
  }
  const colors = sampler(fabric?.colors || garmentColors(garment, F), garment.width, garment.height)
  // 무늬 크기를 지킬 때는 옷 그림 좌표만 적어 두고, 색은 모양을 다 그린 뒤 원단에서 가져와요
  const sampleFor = (part) => (fabric ? (x, y, out, o) => { out[o] = x; out[o + 1] = y; out[o + 2] = part } : colors)

  const top = shoulderTop(fit, isPerson, w, px)
  const rough = drawBody(F, fit, top, w, h) // 소매 안쪽선을 넓힐 때 멈출 곳. 몸판은 어깨를 둥글게 한 뒤에 그려요
  const arms = [[joints.shoulderL, joints.elbowL], [joints.shoulderR, joints.elbowR]].sort((a, b) => a[0].x - b[0].x)
  const sleeves = newLayer(n)
  const armholes = []
  const lims = []
  const lengthScale = (fit.parts.hemY - (fit.parts.neckL.y + fit.parts.neckR.y) / 2) / (F.lm.hemY - F.lm.top)
  const covered = (x, y) => x >= 0 && y >= 0 && x < w && y < h && rough.on[Math.floor(y) * w + Math.floor(x)] > 0
  for (const i of [0, 1]) {
    const [seam, outer, inner, pit] = ends[i].points
    const S = F.sleeves[i]
    // 소매 폭: 사이즈표에 소매통이 없으면 윤곽의 폭은 어림값이에요 → 옷 그림의 폭(총장 비율로 환산)과 윤곽 중 좁은 쪽
    const endW = Math.hypot(outer.x - inner.x, outer.y - inner.y)
    const widthAt = (t) => {
      const q = S[Math.round(clamp(t, 0, 1) * PASTE.STATIONS)]
      return Math.min(Math.hypot(q.outer.x - q.inner.x, q.outer.y - q.inner.y) * lengthScale, endW * mix(1.25, 1, t))
    }
    const straight = sleeveStrips({ seam, pit, end: { outer, inner }, arm: arms[i], widthAt, isPerson, covered, px })
    const { strips: T, armhole, lim } = roundShoulder({ top, T: straight, neck: i ? fit.parts.neckR : fit.parts.neckL, seam, pit, isPerson, px, w })
    armholes.push(armhole)
    lims.push(lim)
    const sample = sampleFor(PART.sleeves[i])
    for (let k = 0; k < PASTE.STATIONS; k++) {
      drawTriangle(sleeves, w, h, [T[k].outer, T[k + 1].outer, T[k].inner], [S[k].outer, S[k + 1].outer, S[k].inner], sample)
      drawTriangle(sleeves, w, h, [T[k + 1].outer, T[k + 1].inner, T[k].inner], [S[k + 1].outer, S[k + 1].inner, S[k].inner], sample)
    }
  }
  const body = drawBody(F, fit, top, w, h, sampleFor(PART.body), lims)
  if (fabric) dressInFabric({ fabric, F, fit, body, sleeves, ends, arms, w, h, cmPerPx, colors })

  const soft = (m) => boxBlur(boxBlur(m, w, h, PASTE.FEATHER_PX), w, h, PASTE.FEATHER_PX)
  const front = person ? soft(frontOfGarment(photo, isPerson, joints, fit, ends.map(({ points }) => midP(points[1], points[2])), px)) : new Float32Array(n)
  // 경계는 몸판·소매를 합친 모양에서 부드럽게 해요(둘이 만나는 선이 비치지 않게)
  const union = new Float32Array(n)
  const visibleBody = new Float32Array(n)
  for (let p = 0; p < n; p++) union[p] = body.on[p] || sleeves.on[p] ? 1 : 0
  // 몸판과 소매 사이의 1px 틈을 메워요(넓혔다가 다시 줄이기)
  const grown = Uint8Array.from(boxBlur(union, w, h, 1), (v) => (v > 1e-6 ? 1 : 0))
  const closed = erode(grown, w, h)
  for (let p = 0; p < n; p++) if (closed[p]) union[p] = 1
  fillHoles(union, w, h, px(PASTE.HOLE_CM) ** 2)
  const edge = soft(union)
  const sleeveA = soft(sleeves.on)
  for (let p = 0; p < n; p++) visibleBody[p] = edge[p] * (1 - front[p] * (1 - sleeveA[p]))

  // 흐려진 바깥 1~2px과 메운 구멍에는 옷 색이 없어요 → 가까운 옷 색을 번지게 해요
  const rgb = new Float32Array(n * 3)
  let known = new Uint8Array(n)
  for (let p = 0; p < n; p++) {
    const src = sleeves.on[p] ? sleeves : body.on[p] ? body : null
    if (!src) continue
    known[p] = 1
    for (let c = 0; c < 3; c++) rgb[p * 3 + c] = src.rgb[p * 3 + c]
  }
  let todo = []
  for (let p = 0; p < n; p++) if (!known[p] && edge[p] > 0) todo.push(p)
  while (todo.length) {
    const next = Uint8Array.from(known)
    const left = []
    for (const p of todo) {
      const x = p % w
      const from = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w < n ? p + w : -1].find((q) => q >= 0 && known[q])
      if (from === undefined) {
        left.push(p)
        continue
      }
      for (let c = 0; c < 3; c++) rgb[p * 3 + c] = rgb[from * 3 + c]
      next[p] = 1
    }
    known = next
    if (left.length === todo.length) break
    todo = left
  }

  const data = new Uint8ClampedArray(photo.data)
  const shading = shade > 0 ? wornShading(photo, isPerson, front, w, h, px, (joints.hipL.y + joints.hipR.y) / 2) : null
  // 소매 옆 그늘은 진동 둘레 곡선을 따라요: 소매 = 소매 띠 + 곡선 안쪽
  const sleeveSide = shade > 0 ? Float32Array.from(sleeves.on) : null
  if (sleeveSide) for (const a of armholes) fillPolygon(sleeveSide, w, h, a)
  const near = shade > 0 ? boxBlur(boxBlur(sleeveSide, w, h, Math.round(px(1))), w, h, Math.round(px(1))) : null
  const under = shade > 0 ? boxBlur(boxBlur(union, w, h, Math.round(px(0.8))), w, h, Math.round(px(0.8))) : null
  for (let p = 0; p < n; p++) {
    const a = known[p] ? visibleBody[p] : 0
    let k = 1
    let bg = 1
    if (shade > 0) {
      k = mix(1, shading[p], shade) * (body.on[p] && !sleeveSide[p] ? 1 - 0.45 * shade * near[p] : 1)
      if (isPerson(p % w, (p - (p % w)) / w)) bg = 1 - 0.5 * shade * under[p] * (1 - front[p]) // 옷 밖 몸·바지에(옷 앞의 팔·머리카락은 빼고) 지는 그림자
    }
    for (let c = 0; c < 3; c++) data[p * 4 + c] = mix(photo.data[p * 4 + c] * bg, rgb[p * 3 + c] * k, a)
  }
  const alpha = Float32Array.from(visibleBody, (v, p) => (known[p] ? v : 0))
  return { ok: true, width: w, height: h, data, alpha }
}
