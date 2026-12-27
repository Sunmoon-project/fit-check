// 입어 보기 1단계-B: 옷 윤곽(fitGeometry) → IDM-VTON이 받는 마스크(흰색 = 다시 그릴 자리, 검정 = 그대로 둘 자리).
// 마스크 = 고른 사이즈의 옷 윤곽 ∪ 사람 윤곽 중 지금 입은 상의 자리(목 옆점 높이 ~ 골반 관절선, 어깨선 폭 안, 목은 빼요).
// - 몸보다 작은 사이즈도 몸통은 덮어요(몸을 깎지 않음). 윤곽 자체도 fitGeometry가 몸 폭 밑으로 줄이지 않아요.
// - 범위: 상의·아우터, 정면 사진. 총장을 모르면 밑단을 정할 수 없어 마스크를 만들지 않아요(호출하는 쪽은 마스크 없이 합성).
// - IDM-VTON Space는 마스크를 768×1024로 늘린 뒤 0보다 밝은 픽셀을 모두 칠할 자리로 봐요(app.py pil_to_binary_mask).
// 픽셀 계산(fitMaskPixels·fillPolygon·fitMaskNote)은 순수 함수이고, 그림(PNG)으로 바꾸는 fitMaskDataUrl만 브라우저 캔버스를 써요.
// 정확도는 검증 전이에요. MASK 상수는 휴리스틱이고 시험 세트로 보정할 예정이에요.
import { FIT_CATEGORIES } from './fitGeometry.js'

export const MASK = Object.freeze({
  // 사람 윤곽(MediaPipe 분할 마스크)에서 사람으로 볼 값
  PERSON_THRESHOLD: 0.5,
  // 지금 입은 상의 가장자리(분할 마스크가 놓친 옷 주름·그림자)를 덮으려고 사람 쪽 영역만 넓히는 폭 (cm)
  MARGIN_CM: 1.5,
  // 소매를 못 그렸을 때(소매 정보 없음) 팔 관절선 둘레로 덮는 폭의 절반 (cm). 이 경우 소매 길이는 반영하지 않아요
  ARM_BAND_CM: 7,
})

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const okPt = (p) => !!p && isNum(p.x) && isNum(p.y)
const fail = (reason) => ({ ok: false, reason })

/**
 * 다각형 안의 픽셀(픽셀 가운데 기준, 짝홀 규칙)을 value로 칠해요. out: Uint8Array(w*h)
 */
export function fillPolygon(out, w, h, points, value = 1) {
  const pts = (points || []).filter(okPt)
  if (pts.length < 3) return out
  const ys = pts.map((p) => p.y)
  const y0 = Math.max(0, Math.floor(Math.min(...ys)))
  const y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)))
  const xs = []
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5
    xs.length = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      if ((a.y <= cy && b.y > cy) || (b.y <= cy && a.y > cy)) xs.push(a.x + ((cy - a.y) * (b.x - a.x)) / (b.y - a.y))
    }
    xs.sort((p, q) => p - q)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - 0.5))
      const to = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5))
      for (let x = from; x <= to; x++) out[y * w + x] = value
    }
  }
  return out
}

// 0/1 그림을 r픽셀만큼 넓혀요(정사각형 이웃, 가로·세로 두 번).
function dilate(src, w, h, r) {
  if (!(r >= 1)) return src
  const tmp = new Uint8Array(w * h)
  // 한 줄(i0부터 step 간격으로 n개)에서 켜진 칸으로부터 r칸 안을 모두 켜요(앞→뒤, 뒤→앞 두 번 훑기).
  const spread = (from, to, i0, step, n) => {
    let last = -Infinity
    for (let k = 0; k < n; k++) {
      const i = i0 + k * step
      if (from[i]) last = k
      if (k - last <= r) to[i] = 1
    }
    let next = Infinity
    for (let k = n - 1; k >= 0; k--) {
      const i = i0 + k * step
      if (from[i]) next = k
      if (next - k <= r) to[i] = 1
    }
  }
  for (let y = 0; y < h; y++) spread(src, tmp, y * w, 1, w)
  const out = new Uint8Array(w * h)
  for (let x = 0; x < w; x++) spread(tmp, out, x, w, h)
  return out
}

// 선분 ab에서 점 p까지 거리
function segDist(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/**
 * fit: fitOutline 결과, joints·cmPerPx: photoBody.measureFromPose 결과, width·height: 사진 크기(px)
 * person: { mask: Float32Array(maskW*maskH, 0~1), maskW, maskH } (MediaPipe 분할 마스크) 또는 null
 * @returns {{ ok: true, data: Uint8Array, width, height, area, applied: string[], parts: { garment, person, arm } } | { ok: false, reason }}
 */
export function fitMaskPixels({ fit, joints, cmPerPx, width, height, person = null, marginCm = MASK.MARGIN_CM, category = 'top' } = {}) {
  if (!FIT_CATEGORIES.includes(category)) return fail('치수 반영 합성은 상의·아우터만 해요.')
  if (!fit?.ok) return fail(fit?.reason || '옷 윤곽을 그리지 못해 치수를 반영하지 못했어요.')
  if (!(width > 0 && height > 0) || !(isNum(cmPerPx) && cmPerPx > 0)) return fail('사진 크기·축척을 몰라 치수를 반영하지 못했어요.')
  if (fit.missing?.includes('length')) return fail('사이즈표에 총장이 없어 치수를 반영하지 못했어요.')
  const w = Math.round(width)
  const h = Math.round(height)
  const j = joints || {}
  const px = (cm) => cm / cmPerPx

  // 1) 고른 사이즈의 옷 윤곽
  const garment = fillPolygon(new Uint8Array(w * h), w, h, fit.outline)

  // 2) 사람 윤곽 중 지금 입은 상의 자리: 앞 목선 아래 ~ 골반 관절선, 어깨선·겨드랑이 폭 안(팔은 빼요)
  const P = fit.parts
  let personPart = new Uint8Array(w * h)
  const pm = person?.mask
  const usePerson = pm && person.maskW > 0 && person.maskH > 0 && pm.length >= person.maskW * person.maskH
  const hipY = [j.hipL, j.hipR].filter(okPt).reduce((s, p, _, a) => s + p.y / a.length, 0)
  if (usePerson && hipY > 0) {
    // 목 옆점 높이부터 덮어 지금 입은 옷의 어깨 윗부분이 남지 않게 해요. 목(두 목 옆점 사이, 앞 목선 위)은 빼요.
    const neckFront = fit.outline[fit.outline.length - 1]
    const neckY = Math.min(P.neckL.y, P.neckR.y)
    const frontY = okPt(neckFront) ? neckFront.y : neckY
    const top = Math.max(0, Math.ceil(neckY))
    const bottom = Math.min(h - 1, Math.floor(hipY))
    const left = Math.max(0, Math.floor(Math.min(P.seamL.x, P.armpitL.x)))
    const right = Math.min(w - 1, Math.ceil(Math.max(P.seamR.x, P.armpitR.x)))
    const sx = person.maskW / w
    const sy = person.maskH / h
    for (let y = top; y <= bottom; y++) {
      const my = Math.min(person.maskH - 1, Math.floor((y + 0.5) * sy))
      for (let x = left; x <= right; x++) {
        if (y < frontY && x + 0.5 > P.neckL.x && x + 0.5 < P.neckR.x) continue
        const mx = Math.min(person.maskW - 1, Math.floor((x + 0.5) * sx))
        if (pm[my * person.maskW + mx] >= MASK.PERSON_THRESHOLD) personPart[y * w + x] = 1
      }
    }
    personPart = dilate(personPart, w, h, Math.round(px(marginCm)))
  }

  // 3) 소매를 못 그렸으면(소매 정보 없음) 팔 관절선 둘레를 덮어 팔이 맨살로 그려지지 않게 해요(소매 길이는 반영 안 함).
  //    반팔은 팔꿈치까지, 긴팔은 손목까지. 팔 관절이 안 보이면 마스크를 만들지 않아요.
  const arm = new Uint8Array(w * h)
  const sleeveless = !!fit.kind?.sleeveless
  const drewSleeves = !!(P.sleeveEndL && P.sleeveEndR)
  if (!sleeveless && !drewSleeves) {
    if (fit.approx?.includes('armJoints')) return fail('팔이 사진에 다 보이지 않아 소매 자리를 정하지 못했어요.')
    // 반팔 여부는 윤곽과 같은 규칙(fitGeometry의 shortSleeve: '1/2 집업' 같은 긴팔을 반팔로 보지 않아요)
    const shortSleeve = fit.shortSleeve ?? !!fit.kind?.short
    const r = px(MASK.ARM_BAND_CM)
    for (const side of [['shoulderL', 'elbowL', 'wristL'], ['shoulderR', 'elbowR', 'wristR']]) {
      const [sh, el, wr] = side.map((k) => j[k])
      if (!okPt(sh) || !okPt(el)) return fail('팔이 사진에 다 보이지 않아 소매 자리를 정하지 못했어요.')
      // 손목만 사진 밖이면 어깨→팔꿈치 방향으로 같은 길이만큼 이어요(fitGeometry와 같은 어림).
      const pts = shortSleeve ? [sh, el] : [sh, el, okPt(wr) ? wr : { x: 2 * el.x - sh.x, y: 2 * el.y - sh.y }]
      const xs = pts.map((p) => p.x)
      const ys = pts.map((p) => p.y)
      const x0 = Math.max(0, Math.floor(Math.min(...xs) - r))
      const x1 = Math.min(w - 1, Math.ceil(Math.max(...xs) + r))
      const y0 = Math.max(0, Math.floor(Math.min(...ys) - r))
      const y1 = Math.min(h - 1, Math.ceil(Math.max(...ys) + r))
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const q = { x: x + 0.5, y: y + 0.5 }
          for (let i = 0; i + 1 < pts.length; i++) {
            if (segDist(q, pts[i], pts[i + 1]) <= r) {
              arm[y * w + x] = 1
              break
            }
          }
        }
      }
    }
  }

  const data = new Uint8Array(w * h)
  let area = 0
  for (let i = 0; i < data.length; i++) {
    if (garment[i] || personPart[i] || arm[i]) {
      data[i] = 1
      area++
    }
  }
  if (!area) return fail('마스크가 비어 있어 치수를 반영하지 못했어요.')
  // 그림에 실제로 반영된 치수: 사이즈표에 있고 윤곽에 그린 부위
  const applied = ['length', 'shoulder', 'chest', 'arm'].filter((part) => {
    if (fit.missing?.includes(part)) return false
    if (part === 'arm') return !sleeveless && drewSleeves
    return true
  })
  return { ok: true, data, width: w, height: h, area, applied, parts: { garment, person: personPart, arm } }
}

const NOTE_NAME = { length: '총장', shoulder: '어깨', arm: '소매' }

/**
 * 결과 아래 문구. '이 그림은 M 사이즈 실측(총장 70cm·어깨 46cm·소매 60cm)을 반영했어요'
 * measures: 그 사이즈 실측(cm), applied: fitMaskPixels의 applied
 */
export function fitMaskNote({ size, measures, category = 'top', applied = [] } = {}) {
  const m = measures || {}
  const lengthCm = category === 'outer' ? m.outerLength || m.topLength : m.topLength || m.outerLength
  const vals = { length: lengthCm, shoulder: m.shoulder, arm: m.arm ?? m.sleeveLength }
  const parts = ['length', 'shoulder', 'arm']
    .filter((p) => applied.includes(p) && isNum(vals[p]) && vals[p] > 0)
    .map((p) => `${NOTE_NAME[p]} ${Math.round(vals[p] * 10) / 10}cm`)
  if (!size || !parts.length) return ''
  return `이 그림은 ${size} 사이즈 실측(${parts.join('·')})을 반영했어요`
}

export const NO_FIT_NOTE = '치수 반영 없이 합성했어요'

// 입어 보기에 사이즈 마스크를 보낼지 정하는 개발·시험용 스위치(웹·모바일이 같이 써요).
// 공개 IDM-VTON 실험(2026-12-21, PR #15)에서 마스크가 Space까지 가도 사이즈별 길이를 따르지 않아
// (사이즈 순서 일치 2/9, V넥·속옷 채우기) 기본은 꺼 둬요. 시험할 때만 true로 바꿔 빌드해요.
// 꺼져 있으면 요청·화면이 마스크 도입 전과 같아요(maskImage 없음, 결과 아래 치수 문구 없음).
export const SEND_FIT_MASK = false

/** 사이즈 마스크를 보내지 않는 동안 보여줄 안내. 마스크를 보내면 ''(결과 아래 치수 문구가 대신 나와요) */
export const sizeNotice = (enabled = SEND_FIT_MASK) => (enabled ? '' : 'AI 그림은 아직 사이즈를 반영하지 않아요. 사이즈 차이는 핏 윤곽에서 확인하세요.')

// 웹 입어 보기에 「크기 비교용 그림」(SizeCompare: 옷 사진을 사이즈표 치수대로 내 사진에 붙인 그림, AI 없음)을 보여줄지 정하는 시험용 스위치.
// 실제로 입은 모습처럼 보이지 않아(2026-12-22 붙이기 실험) 기본은 꺼 둬요. 시험할 때만 true로 바꿔 빌드해요.
// 꺼져 있으면 화면·요청이 도입 전과 같고, 붙이기 코드도 웹 묶음에 들어가지 않아요. 모바일은 아직 쓰지 않아요.
export const SHOW_SIZE_COMPARE = false

// 「크기 비교용 그림」에서 사이즈가 커져도 원단 무늬의 cm 크기를 지킬지 정하는 시험용 스위치(fabricSheet). SHOW_SIZE_COMPARE도 켜야 보여요.
// 큰 사이즈에서 원단을 접어 채운 자국이 보이고 실제 옷으로는 2벌만 확인해서(2026-12-22 6차 실험) 기본은 꺼 둬요.
// 꺼져 있으면 옷 그림을 통째로 늘리는 기존 그림과 픽셀까지 같아요.
export const KEEP_FABRIC_SCALE = false

/** 스위치가 켜져 있을 때만 make()로 마스크를 만들어요. 꺼져 있으면 계산도 하지 않아요. */
export function tryOnMask(make, enabled = SEND_FIT_MASK) {
  return enabled ? make() : { maskImage: null, size: null, note: '' }
}

/** 0/1 픽셀 → 불투명 흰색·검정 RGBA (ImageData용) */
export function maskRgba(data) {
  const rgba = new Uint8ClampedArray(data.length * 4)
  for (let i = 0; i < data.length; i++) {
    const v = data[i] ? 255 : 0
    rgba[i * 4] = v
    rgba[i * 4 + 1] = v
    rgba[i * 4 + 2] = v
    rgba[i * 4 + 3] = 255
  }
  return rgba
}

/**
 * 마스크 픽셀 → PNG data URI (브라우저). 사진에 여백을 넣어 보낼 때(padToAspect)는 rect(0~1 비율)와 out 크기를 주면
 * 같은 자리에 맞춰 그려요(여백은 검정 = 그대로 둠).
 */
export function fitMaskDataUrl(px, { rect = null, outW = null, outH = null } = {}) {
  if (!px?.ok) return null
  const src = document.createElement('canvas')
  src.width = px.width
  src.height = px.height
  src.getContext('2d').putImageData(new ImageData(maskRgba(px.data), px.width, px.height), 0, 0)
  if (!rect) return src.toDataURL('image/png')
  const W = Math.round(outW || px.width / rect.w)
  const H = Math.round(outH || px.height / rect.h)
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(src, Math.round(rect.x * W), Math.round(rect.y * H), Math.round(rect.w * W), Math.round(rect.h * H))
  return c.toDataURL('image/png')
}
