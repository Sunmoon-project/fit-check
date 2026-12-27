import { shoeWardrobeFields } from './shoeFit.js'
import { bodyValuesForProfile, partVerdicts } from './fitEngine.js'
import { PHOTO_PARTS } from './bodyEstimate.js'
import { noLongSleeve } from './garmentKind.js'

// 옷장 순수 로직 (저장은 storage.js). 프로토타입의 "내 옷장 속 비슷한 옷과 비교"를 옮겼어요.

// 비교 항목: 상의류(상의·아우터·원피스)와 하의는 따로 비교합니다. 단위는 cm(둘레는 단면×2).
const COMPARE_KEYS = {
  upper: [['shoulder', '어깨'], ['chest', '가슴'], ['topLength', '총장'], ['outerLength', '총장'], ['dressLength', '총장'], ['arm', '소매']],
  bottom: [['waist', '허리'], ['hip', '엉덩이'], ['thigh', '허벅지'], ['inseam', '총장']],
  shoes: [['footLength', '발길이']],
}

export function categoryGroup(category) {
  if (category === 'bottom') return 'bottom'
  if (category === 'shoes') return 'shoes'
  return 'upper'
}

function measuresFor(sizeChart, size) {
  const m = sizeChart?.measures || {}
  const key = Object.keys(m).find((k) => String(k).toUpperCase() === String(size).toUpperCase())
  return key == null ? null : m[key]
}

// 옷장에 저장할 항목. 이미지(data URL)는 용량이 커서 하나만 둡니다.
// 신발은 판정이 비면 이유를 verdictStatus/verdictNote로 남겨요 (US/UK/EU는 mm로 환산, S/M/L·FREE는 '판정 없음(사이즈 체계 미지원)').
// 신발이 아니거나 판정이 있으면 예전 항목과 같은 모양이라 저장 형식은 그대로 호환돼요.
export function makeWardrobeItem({ product, size, verdicts = [], image = null, imageKind = null, profile = null, now = Date.now() }) {
  let measures = size ? measuresFor(product.sizeChart, size) : null
  let shoe = null
  if (product.category === 'shoes') {
    shoe = shoeWardrobeFields({ product, size, verdicts, profile })
    verdicts = shoe.verdicts
    if (shoe.measures && typeof measures?.footLength !== 'number') measures = { ...(measures || {}), ...shoe.measures }
  }
  return {
    id: `w${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    savedAt: now,
    product: {
      name: product.name,
      mall: product.mall,
      brand: product.chartBrand || product.pageBrand || product.brand || '',
      category: product.category,
      image: product.image || null,
      emoji: product.emoji || null,
      url: product.url,
    },
    size,
    measures,
    verdicts: verdicts.map((v) => ({ part: v.part, label: v.label, verdict: v.verdict, key: v.key, ease: v.ease })),
    image,
    imageKind, // 'ai' | 'preview' | null
    ...(product.sizeChart?.rows?.length ? { sizeChart: product.sizeChart } : {}),
    ...(shoe?.status || shoe?.note ? { verdictStatus: shoe.status, verdictNote: shoe.note } : {}),
  }
}

/**
 * 화면에 보여줄 저장된 판정. 예전에 담은 반팔·민소매 옷에는 팔길이 판정이 남아 있어서 보여줄 때만 걸러요(저장된 값은 그대로).
 * item: 옷장 항목 { product: { name, category }, verdicts }
 */
export function shownVerdicts(item) {
  const list = item?.verdicts || []
  return noLongSleeve(item?.product?.name, item?.product?.category) ? list.filter((v) => v.part !== 'arm') : list
}

// target: { id?, category, measures } → 같은 그룹에서 치수 차이가 가장 작은 옷과 부위별 차이
export function findSimilar(target, wardrobe = []) {
  if (!target?.measures) return null
  const group = categoryGroup(target.category || target.product?.category)
  const keys = COMPARE_KEYS[group]
  let best = null
  for (const w of wardrobe) {
    if (w.id === target.id || !w.measures || categoryGroup(w.product?.category) !== group) continue
    const diffs = []
    for (const [k, label] of keys) {
      const a = target.measures[k]
      const b = w.measures[k]
      if (typeof a === 'number' && typeof b === 'number') diffs.push({ part: k, label, diff: Math.round((a - b) * 10) / 10 })
    }
    if (!diffs.length) continue
    const score = diffs.reduce((s, d) => s + Math.abs(d.diff), 0) / diffs.length
    if (!best || score < best.score) best = { item: w, diffs, score }
  }
  return best
}

// "가슴 +4cm 큼" 같은 짧은 설명
export function describeDiff(d) {
  if (Math.abs(d.diff) < 1) return `${d.label} 비슷`
  const unit = d.part === 'footLength' ? 'mm' : 'cm'
  const sign = d.diff > 0 ? '+' : ''
  const word = d.part === 'topLength' || d.part === 'inseam' || d.part === 'outerLength' || d.part === 'dressLength' || d.part === 'arm'
    ? (d.diff > 0 ? '김' : '짧음')
    : (d.diff > 0 ? '큼' : '작음')
  return `${d.label} ${sign}${d.diff}${unit} ${word}`
}

// 베스트 옷 기반 추천: 옷장에서 '내게 잘 맞는 옷'(best)으로 표시한 옷의 실측과 가장 비슷한 사이즈를 이 상품 사이즈표에서 골라요.
// 같은 종류(상의류/하의)끼리, 공통 부위가 2개 이상일 때만. 부위별 차이(cm)의 평균이 가장 작은 (옷, 사이즈)를 써요.
export function bestFitPick(product, wardrobe = []) {
  const measures = product?.sizeChart?.measures
  if (!measures) return null
  const group = categoryGroup(product.category)
  if (group === 'shoes') return null
  const keys = COMPARE_KEYS[group].map(([k]) => k)
  let pick = null
  for (const w of wardrobe) {
    if (!w.best || !w.measures || categoryGroup(w.product?.category) !== group) continue
    for (const [size, m] of Object.entries(measures)) {
      const diffs = []
      for (const k of keys) {
        const a = m?.[k]
        const b = w.measures[k]
        if (typeof a === 'number' && typeof b === 'number') diffs.push({ part: k, diff: Math.round((a - b) * 10) / 10 })
      }
      if (diffs.length < 2) continue
      const score = diffs.reduce((acc, d) => acc + Math.abs(d.diff), 0) / diffs.length
      if (!pick || score < pick.score) pick = { size, item: w, diffs, score: Math.round(score * 10) / 10 }
    }
  }
  return pick
}

// 비교표용 '내 치수': 사진 추정이 있으면 그 값, 없으면 처음 체형을 입력할 때 나온 값(직접 입력·키·몸무게 추정).
// 돌려주는 source: 부위별 'photo' | 'measured' | null(추정)
export function compareRowsFor(profile, product, measures) {
  if (!profile || !measures || !product?.category) return null
  const { values, measured, photo } = bodyValuesForProfile(profile, product)
  const source = {}
  for (const k of PHOTO_PARTS) {
    const v = Number(profile.photoBody?.[k])
    if (Number.isFinite(v) && v > 0) values[k] = v
  }
  const rows = partVerdicts(values, measures, product.category)
  for (const r of rows) {
    const hasPhoto = PHOTO_PARTS.includes(r.part) && Number(profile.photoBody?.[r.part]) > 0
    source[r.part] = hasPhoto ? 'photo' : measured.has(r.part) ? 'measured' : null
  }
  return rows.length ? { rows, source } : null
}
