// 체형 매칭 + 핏 예측 로직 (규칙 기반)
// 1) 사이즈표 실측 ↔ 내 신체 치수(직접 입력 또는 추정)의 여유분(ease)으로 부위별 판정
// 2) 나와 키·몸무게가 비슷한 사람의 후기 투표
// 두 근거를 합쳐 사이즈를 추천합니다. 결과는 참고용이에요.
import { PART_LABEL, CATEGORY_PARTS, toSection } from '../data/measurements.js'
import { estimateBody } from './bodyEstimate.js'
import { detectReviewOutliers } from './reviewOutliers.js'
import { resolveLearned, learningStatus, brandKeyOf } from './learnedModel.js'
import { classifyBrandRegion, regionInputOf, regionLine } from './brandRegion.js'
import { sizeSystemHint, estimateLetterSize } from './sizeSystems.js'
import { reviewBodyEstimate } from './reviewBodyEstimate.js'
import { outerKindOf } from './outerKind.js'
import { noLongSleeve } from './garmentKind.js'

// ---------- 신발 허용 구간 (휴리스틱) ----------
// d = 신발 사이즈(mm) - 발길이(mm). 브랜드/라스트마다 달라서 정확한 값이 아니라 일반적인 착용감을 바탕으로 한 기준이에요.
// -5 <= d < 0 애매, 0 <= d <= 5 딱 맞음, 5 < d <= 10 여유, 그 밖(d < -5 또는 d > 10)은 부적합.
// 발 270이면 265 애매, 270/275 딱 맞음, 280 여유, 260 이하 / 285 이상 부적합.
// 신발 판정은 이 상수와 classifyShoeEase 한 곳만 쓰고, 옷장·추천·사이즈 비교가 모두 같은 기준을 써요.
export const SHOE_WINDOW = Object.freeze({ minEase: -5, fitMaxEase: 5, maxEase: 10 })
export const SHOE_VERDICTS = [
  { key: 'unfit', label: '부적합', lengthLabel: '부적합', side: 'small' },
  { key: 'iffy', label: '애매', lengthLabel: '애매' },
  { key: 'fit', label: '딱 맞음', lengthLabel: '딱 맞음' },
  { key: 'roomy', label: '여유', lengthLabel: '여유' },
  { key: 'unfit', label: '부적합', lengthLabel: '부적합', side: 'large' },
]

/** ease(mm) → 신발 판정. level: 너무 작음 부적합 0, 애매 1, 딱 맞음 2, 여유 3, 너무 큼 부적합 4 */
export function classifyShoeEase(ease) {
  const w = SHOE_WINDOW
  const i = ease < w.minEase ? 0 : ease < 0 ? 1 : ease <= w.fitMaxEase ? 2 : ease <= w.maxEase ? 3 : 4
  return { ...SHOE_VERDICTS[i], level: i }
}

// ---------- 여유분 기준 ----------
// ease = 옷 치수 - 신체 치수. 둘레 항목은 옷 단면×2 기준 (cm).
// shoulder~thigh는 프로토타입(AI 옷장)의 기준을 그대로 씁니다.
// arm, footLength(mm), 기장 항목은 일반적인 착용감을 바탕으로 정한 휴리스틱이에요.
export const EASE_RULES = {
  // 너비·둘레 판정(단면 기준): -1 미만 작을 수 있음 · -1~2 타이트 · 2~4 적당(2~3) · 4~6 넉넉(4~5) · 6 이상 매우 넉넉.
  // 선호 핏 범위(FIT_BANDS: 슬림 +0~1, 레귤러 +3~4, 오버핏 +5 이상)와 맞췄어요. 어깨는 너비라 그대로, 둘레 부위는 2배예요.
  shoulder: { tight: -1, snug: 2, regular: 4, relaxed: 6 },
  chest: { tight: -2, snug: 4, regular: 8, relaxed: 12 },
  waist: { tight: -2, snug: 4, regular: 8, relaxed: 12 },
  hip: { tight: -2, snug: 4, regular: 8, relaxed: 12 },
  thigh: { tight: -2, snug: 4, regular: 8, relaxed: 12 },
  // 휴리스틱: 소매는 손목뼈 근처(+0~2.5cm)가 보통
  arm: { tight: -3, snug: -1, regular: 2.5, relaxed: 5 },
  // 휴리스틱(mm): 신발은 SHOE_WINDOW 한 곳에서 파생해요 (아래 classifyShoeEase 참고).
  footLength: { tight: SHOE_WINDOW.minEase, snug: 0, regular: SHOE_WINDOW.fitMaxEase, relaxed: SHOE_WINDOW.maxEase },
  // 휴리스틱: 기장은 키로 추정한 표준 기장과의 차이
  topLength: { tight: -6, snug: -3, regular: 3, relaxed: 7 },
  outerLength: { tight: -6, snug: -3, regular: 4, relaxed: 9 },
  inseam: { tight: -6, snug: -3, regular: 3, relaxed: 7 },
  dressLength: { tight: -8, snug: -4, regular: 5, relaxed: 10 },
}

// 기장 항목의 표준값 = 키 × 비율 (휴리스틱)
const LENGTH_RATIO = { topLength: 0.39, outerLength: 0.41, inseam: 0.58, dressLength: 0.68 }
const LENGTH_PARTS = Object.keys(LENGTH_RATIO)
const LEG_RATIO = 0.45

export const VERDICTS = [
  { key: 'tooTight', label: '작을 수 있음', lengthLabel: '짧을 수 있음' },
  { key: 'tight', label: '타이트', lengthLabel: '짧은 편' },
  { key: 'regular', label: '적당', lengthLabel: '적당' },
  { key: 'relaxed', label: '넉넉', lengthLabel: '긴 편' },
  { key: 'oversize', label: '매우 넉넉', lengthLabel: '매우 긺' },
]

const PART_NAME = { ...PART_LABEL, topLength: '총장', outerLength: '총장', inseam: '총장', dressLength: '총장' }

export const FIT_PREF_LABEL = { slim: '슬림', regular: '레귤러', relaxed: '오버핏' }

const round1 = (v) => Math.round(v * 10) / 10
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

// 신체 치수(추정 + 직접 입력) + 기장 표준값
// product를 주면 아우터 세부 종류(코트·패딩 등)에 맞춘 표준 총장을 써요.
export function bodyValuesForProfile(profile, product = null) {
  const { values, measured, photo } = estimateBody(profile)
  const out = { ...values }
  for (const [k, r] of Object.entries(LENGTH_RATIO)) out[k] = round1(profile.height * r)
  const outer = product ? outerKindOf(product.name, product.category) : null
  if (outer) out.outerLength = round1(profile.height * outer.ratio)
  if (product?.category === 'outer') out.layer = LAYER_ALLOWANCE[LAYER_GROUP[outer?.kind]] || LAYER_ALLOWANCE.jacket
  // 반팔·민소매는 소매가 팔을 덮지 않아서 팔길이와 비교하지 않아요 (partVerdicts가 소매 판정을 건너뛰어요).
  if (product && noLongSleeve(product.name, product.category)) out.noSleeve = true
  // 다리길이를 직접 쟀으면 바지 총장 기준을 키 대신 다리길이 비율로 잡아요 (평균 다리길이 = 키 × LEG_RATIO).
  if (measured.has('leg') || photo.has('leg')) out.inseam = round1(values.leg * (LENGTH_RATIO.inseam / LEG_RATIO))
  return { values: out, measured, photo }
}

// 보정 오프셋만큼 기준을 평행이동해서 판정
// rule을 주면(학습값으로 보정된 기준) EASE_RULES 대신 그 기준을 써요. 없으면 기존 동작 그대로예요.
export function classifyEase(part, ease, offset = 0, rule = null) {
  const r = rule || EASE_RULES[part]
  if (!r) return null
  if (part === 'footLength') return classifyShoeEase(ease - offset)
  if (ease < r.tight + offset) return { ...VERDICTS[0], level: 0 }
  if (ease < r.snug + offset) return { ...VERDICTS[1], level: 1 }
  if (ease < r.regular + offset) return { ...VERDICTS[2], level: 2 }
  if (ease < r.relaxed + offset) return { ...VERDICTS[3], level: 3 }
  return { ...VERDICTS[4], level: 4 }
}

// 한 사이즈의 부위별 판정
// 반환: [{ part, label, body, garment, ease, verdict, level, key, unit, isLength }]
// 학습값(resolveLearned 결과)이 있으면 부위별 기준과 브랜드 오프셋(cm)을 더해 써요. 신발(mm)에는 브랜드 오프셋을 쓰지 않아요.
const ruleOf = (part, learned) => learned?.rules?.[part] || EASE_RULES[part]
// 브랜드·지역 오프셋은 가슴·어깨 같은 '폭' 후기에서 모은 값이라 폭 부위에만 써요. 기장·소매·신발에 섞으면 짧음/김 판정이 엉뚱하게 밀려요.
// 라벨에 반영하는 보정 한도(둘레 cm 기준, 단면으로는 절반)
const MAX_LABEL_ADJUST = 0
const WIDTH_PARTS = ['shoulder', 'chest', 'waist', 'hip', 'thigh']
const offsetOf = (part, calibration, learned) => (calibration[part]?.offset || 0) + (WIDTH_PARTS.includes(part) ? learned?.offset || 0 : 0)
// 아우터는 안에 옷(니트·후드 등)을 입고 걸쳐요: 그 두께만큼 기준을 올려요(가슴은 둘레 cm, 단면으로는 절반).
// 패딩은 충전재가 안쪽 공간을 차지해서 더 올려요. 설계상 값이고 실측으로 검증하지 않았어요.
export const LAYER_ALLOWANCE = {
  padding: { chest: 12, shoulder: 2 },
  coat: { chest: 8, shoulder: 1 },
  jacket: { chest: 6, shoulder: 1 },
  vest: { chest: 6 },
  cardigan: { chest: 2 },
}
const LAYER_GROUP = { longPadding: 'padding', padding: 'padding', longCoat: 'coat', halfCoat: 'coat', coat: 'coat', jacket: 'jacket', vest: 'vest', cardigan: 'cardigan' }
// bodyValues.layer(bodyValuesForProfile이 상품 이름으로 정한 값)가 있으면 그걸, 없으면 아우터 기본(자켓)값을 써요.
const layerOf = (bodyValues, category, part) => (category === 'outer' ? (bodyValues?.layer || LAYER_ALLOWANCE.jacket)[part] || 0 : 0)

// 종류에 맞지 않는 부위는 판정하지 않아요(아우터·상의의 허리·엉덩이 실측은 옷 모양일 뿐, 몸과 비교하지 않아요).
const SKIP_PARTS = { top: ['waist', 'hip', 'thigh'], outer: ['waist', 'hip', 'thigh'], bottom: ['shoulder', 'chest', 'arm'] }

export function partVerdicts(bodyValues, measuresForSize, category, calibration = {}, learned = null) {
  if (!measuresForSize) return []
  const skip = [...(SKIP_PARTS[category] || []), ...(bodyValues?.noSleeve ? ['arm'] : [])]
  const order = [...new Set([...(CATEGORY_PARTS[category] || []), ...Object.keys(measuresForSize)])].filter((p) => !skip.includes(p))
  const out = []
  for (const part of order) {
    const garment = measuresForSize[part]
    const body = bodyValues[part]
    if (!EASE_RULES[part] || !isNum(garment) || !isNum(body)) continue
    const ease = round1(garment - body)
    const shift = layerOf(bodyValues, category, part)
    // 판정 라벨은 화면에 보이는 '여유' 그대로 구간(EASE_RULES)에 넣어요. 보정(내 피드백·브랜드 경향)은 최대 ±MAX_LABEL_ADJUST만 반영하고,
    // 겹쳐 입을 옷(shift)은 라벨이 아니라 추천 사이즈 점수에만 써요. 그래야 '여유 +5cm'인데 '작을 수 있음'이 나오지 않아요.
    const adjust = Math.max(-MAX_LABEL_ADJUST, Math.min(MAX_LABEL_ADJUST, offsetOf(part, calibration, learned)))
    const v = classifyEase(part, ease, part === 'footLength' ? offsetOf(part, calibration, learned) : adjust, learned?.rules?.[part] || null)
    const isLength = LENGTH_PARTS.includes(part)
    out.push({
      part,
      label: PART_NAME[part] || part,
      body,
      garment,
      ease,
      verdict: isLength ? v.lengthLabel : v.label,
      level: v.level,
      key: v.key,
      unit: part === 'footLength' ? 'mm' : 'cm',
      isLength,
      ...(shift ? { shift } : {}),
      // 판정 기준을 얼마나 옮겼는지(겹쳐 입을 옷 + 내 피드백 + 브랜드 경향). 화면에서 '여유'와 판정이 달라 보이는 이유를 알려줘요.
      adjust: part === 'footLength' ? 0 : adjust,
    })
  }
  return out
}

// 선호 핏 허용 범위: 단면(어깨는 너비) 기준 몸보다 큰 cm. 슬림 -1~+1, 레귤러 +2~+3, 오버핏 +5 이상.
// 가슴·허리·엉덩이·허벅지는 둘레로 비교하니 2배(슬림 -2~+2, 레귤러 +4~+6, 오버핏 +10 이상)로 써요.
export const FIT_BANDS = { slim: [0, 1], regular: [3, 4], relaxed: [5, Infinity] }
const BAND_SCALE = { shoulder: 1, chest: 2, waist: 2, hip: 2, thigh: 2 }
const BAND_PARTS = new Set(Object.keys(BAND_SCALE))

// 부위별 허용 범위 [lo, hi] (보정 오프셋 포함). 너비·둘레가 아니면 null. 허리는 오버핏이어도 레귤러 범위예요.
export function partBand(part, preferredFit = 'regular', calibration = {}, learned = null, shift = 0) {
  if (!BAND_PARTS.has(part)) return null
  const pref = part === 'waist' && preferredFit === 'relaxed' ? 'regular' : preferredFit
  const [lo, hi] = FIT_BANDS[pref] || FIT_BANDS.regular
  const off = offsetOf(part, calibration, learned) // 겹쳐 입기(shift)는 목표에 더하지 않아요: 레귤러 +3~4cm가 그대로 보이게
  const k = BAND_SCALE[part]
  return [round1(lo * k + off), hi === Infinity ? Infinity : round1(hi * k + off)]
}

// 범위 밖으로 벗어난 만큼(cm). 범위 안이면 0, 작으면 음수.
const bandGap = (ease, [lo, hi]) => (ease < lo ? round1(ease - lo) : ease > hi ? round1(ease - hi) : 0)

// 선호 핏에 따른 목표 여유분
function targetEase(rule, preferredFit) {
  if (preferredFit === 'slim') return rule.snug
  if (preferredFit === 'relaxed') return (rule.regular + rule.relaxed) / 2
  return (rule.snug + rule.regular) / 2
}

// 은/는: 마지막 글자 받침 기준. 영문·숫자 사이즈 이름은 읽는 소리로 봐요 (M=엠, L=엘, S=에스, 2=이 …).
const NO_BATCHIM = new Set('AEFHIJKOSUVWXYZ2459'.split(''))
export function eunNeun(word) {
  const w = String(word ?? '').replace(/[^0-9A-Za-z가-힣]+$/, '')
  const c = w.slice(-1)
  if (!c) return '는'
  const code = c.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? '은' : '는'
  return NO_BATCHIM.has(c.toUpperCase()) ? '는' : '은'
}

// 부위별 목표 여유분(cm, 신발은 mm). 허리는 오버핏이어도 흘러내리지 않게 레귤러 기준으로 맞춰요 (바지 오버핏은 통이 넓은 것).
export function partTarget(part, preferredFit = 'regular', calibration = {}, learned = null, shift = 0) {
  const band = partBand(part, preferredFit, calibration, learned, shift)
  if (band) return band[1] === Infinity ? band[0] : round1((band[0] + band[1]) / 2)
  const rule = ruleOf(part, learned)
  const pref = part === 'waist' && preferredFit === 'relaxed' ? 'regular' : preferredFit
  return round1(targetEase(rule, pref) + offsetOf(part, calibration, learned))
}

// 사이즈 추천 근거: 선호 핏 목표 여유분과 추천 사이즈의 실제 여유분을 부위별로 비교하고, 바로 옆 사이즈와도 비교해요.
// perSize는 generateFitComment 결과의 perSize(사이즈표 순서), label(size)은 화면 이름이에요.
export function fitRationale({ perSize = [], size, preferredFit = 'regular', calibration = {}, learned = null, label = (x) => x }) {
  const i = perSize.findIndex((p) => p.size === size)
  if (i < 0) return null
  const fitName = preferredFit === 'relaxed' ? '오버핏' : `${FIT_PREF_LABEL[preferredFit] || '레귤러'} 핏`
  // 판정은 둘레로 하고, 돌려주는 값(내 치수·옷·여유·목표·범위)은 가슴·허리·엉덩이·허벅지를 단면으로 바꿔요. 둘레 원본은 calc에 둬요(그림용).
  const shown = (p) => {
    const h = (x) => toSection(p.part, x)
    return {
      ...p,
      calc: { body: p.body, garment: p.garment, ease: p.ease },
      body: h(p.body), garment: h(p.garment), ease: h(p.ease), target: h(p.target), diff: h(p.diff),
      ...(p.range ? { range: [h(p.range[0]), p.range[1] === Infinity ? Infinity : h(p.range[1])] } : {}),
    }
  }
  const partsOf = (entry) =>
    entry.verdicts.map((v) => {
      const rule = ruleOf(v.part, learned)
      const target = partTarget(v.part, preferredFit, calibration, learned, v.shift)
      const range = partBand(v.part, preferredFit, calibration, learned, v.shift)
      if (range) {
        const gap = bandGap(v.ease, range)
        return shown({ ...v, target, range, diff: round1(v.ease - target), status: gap === 0 ? 'good' : gap < 0 ? 'tighter' : 'looser' })
      }
      const band = Math.max(1, (rule.regular - rule.snug) / 2) // 목표에서 이만큼까지는 '원하는 핏'으로 봐요
      const diff = round1(v.ease - target)
      return shown({ ...v, target, diff, status: Math.abs(diff) <= band ? 'good' : diff < 0 ? 'tighter' : 'looser' })
    })
  const parts = partsOf(perSize[i])
  const sign = (n) => `${n > 0 ? '+' : ''}${n}`
  const rangeText = (p) =>
    !p.range ? `${sign(p.target)}${p.unit}` : p.range[1] === Infinity ? `${sign(p.range[0])}${p.unit} 이상` : `${sign(p.range[0])}~${sign(p.range[1])}${p.unit}`
  const ease = (v) => `${sign(v.ease)}${v.unit}`
  const good = parts.filter((p) => p.status === 'good')
  const main = parts.filter((p) => !p.isLength)
  // 옆 사이즈: 부위 판정이 달라지는 곳만 짧게
  const neighbor = (j, dir) => {
    const e = perSize[j]
    if (!e) return null
    const changed = partsOf(e).filter((p) => {
      const cur = parts.find((c) => c.part === p.part)
      return cur && cur.verdict !== p.verdict
    })
    const shown = (changed.length ? changed : partsOf(e).filter((p) => !p.isLength)).slice(0, 2)
    return { size: e.size, label: label(e.size), dir, text: shown.map((p) => `${p.label} ${ease(p)} ${p.verdict}`).join(', ') }
  }
  const neighbors = [neighbor(i - 1, 'smaller'), neighbor(i + 1, 'larger')].filter(Boolean)
  const off = parts.filter((p) => p.status !== 'good' && !p.isLength)
  const tighter = main.filter((p) => p.status === 'tighter').length
  const looser = main.filter((p) => p.status === 'looser').length
  const name = label(size)
  const lines = [
    `${fitName}을 원하셔서 부위마다 몸보다 이만큼 여유가 있는 사이즈를 찾았어요: ${main.map((p) => `${p.label} ${rangeText(p)}`).join(', ')}.`,
    good.length === 0
      ? `${name}${eunNeun(name)} 원하는 핏보다 전체적으로 ${tighter >= looser ? '몸에 붙어요' : '여유가 남아요'}.`
      : `${name}${eunNeun(name)} ${parts.length}개 부위 중 ${good.length}개가 원하는 핏 범위 안이에요.` +
        (off.length ? ` ${off.map((p) => `${p.label}${eunNeun(p.label)} ${p.status === 'tighter' ? '조금 더 붙어요' : '조금 더 남아요'}`).join(', ')}.` : ''),
  ]
  // 더 맞는 사이즈가 표에 없거나, 후기 때문에 실측과 다른 사이즈를 고른 경우 그 이유도 밝혀요.
  const goodMain = main.length - tighter - looser
  if (i === perSize.length - 1 && tighter > goodMain) lines.push(`사이즈표에서 가장 큰 사이즈라, 이보다 여유 있는 선택지가 없어요.`)
  else if (i === 0 && looser > goodMain) lines.push(`사이즈표에서 가장 작은 사이즈라, 이보다 붙는 선택지가 없어요.`)
  const best = perSize.reduce((a, b) => ((b.raw ?? b.score) > (a.raw ?? a.score) ? b : a))
  if (best.size !== size) {
    const other = label(best.size)
    const iGa = eunNeun(other) === '은' ? '이' : '가'
    const eulReul = eunNeun(name) === '은' ? '을' : '를'
    lines.push(`사이즈표 실측만 보면 ${other}${iGa} 더 가깝지만, 비슷한 체형의 후기를 함께 반영해 ${name}${eulReul} 골랐어요.`)
  }
  return { size, label: label(size), fitName, parts, neighbors, lines }
}

// 사이즈표의 사이즈 순서 (행 순서 우선)
function chartSizes(sizeChart) {
  if (!sizeChart) return []
  const fromRows = (sizeChart.rows || []).map((r) => String(r[0]).toUpperCase())
  const fromMeasures = Object.keys(sizeChart.measures || {}).map((s) => String(s).toUpperCase())
  return [...new Set([...fromRows, ...fromMeasures])]
}

const normKey = (s) => String(s ?? '').replace(/\s/g, '').toUpperCase()
const tokenOf = (k) => (k.match(/^\d{1,3}\(([^)]+)\)$/) || [])[1] || null

// 후기에 적힌 'M'을 사이즈표의 '1(M)'로 잇는 등, 사이즈 이름을 표/옵션에 있는 이름으로 맞춰요. 못 맞추면 그대로.
function canonicalSize(size, keys) {
  if (size == null) return size
  const k = normKey(size)
  if (keys.includes(k)) return k
  const hit = keys.find((c) => tokenOf(c) === k)
  return hit || size
}

/**
 * 화면에 보인 사이즈 이름('1 (M)')이나 줄 이름('M')을 사이즈표의 키로 바꿔요. 똑같은 이름이 먼저고, 없으면 괄호 안 글자끼리 비교해요.
 * 옷장에 담은 옷은 화면 이름만 있고 사이즈표의 display가 없을 수 있어요. 못 찾으면 null.
 */
export function chartKeyOf(keys, size) {
  const k = normKey(size)
  if (!k) return null
  const t = tokenOf(k)
  const find = (f) => keys.find((c) => f(normKey(c)))
  return find((c) => c === k) ?? find((c) => c === t || tokenOf(c) === k) ?? null
}

// 화면에 보여줄 이름: 사이즈표의 display → 구매 옵션 원문 → 키 그대로 ('1(M)' → '1 (M)')
function makeDisplay(product) {
  const map = product.sizeChart?.display || {}
  const opts = product.optionLabels || []
  return (size) => {
    if (size == null) return size
    const k = normKey(size)
    if (map[k]) return map[k]
    const o = opts.find((x) => normKey(x) === k) ?? opts.find((x) => tokenOf(normKey(x)) === k)
    return o || k
  }
}

function measuresOf(sizeChart, size) {
  const m = sizeChart?.measures || {}
  const key = Object.keys(m).find((k) => String(k).toUpperCase() === size)
  return key == null ? null : m[key]
}

// 사이즈별 점수(0~100). 목표 여유분에서 멀수록 감점, 작을 수 있는 부위는 크게 감점.
export function recommendSize(bodyValues, sizeChart, category, preferredFit = 'regular', calibration = {}, learned = null) {
  if (!sizeChart?.measures) return null
  const perSize = []
  for (const size of chartSizes(sizeChart)) {
    const verdicts = partVerdicts(bodyValues, measuresOf(sizeChart, size), category, calibration, learned)
    if (verdicts.length === 0) continue
    let sum = 0
    let wsum = 0
    // 드롭숄더: 어깨가 가슴보다 3cm(단면) 넘게 더 남으면 어깨선이 원래 내려온 디자인이에요. 어깨가 큰 건 감점하지 않아요.
    // (이걸 안 하면 어깨 감점 때문에 늘 가장 작은 사이즈가 뽑혀요.)
    const chestV = verdicts.find((v) => v.part === 'chest')
    const drop = chestV && verdicts.some((v) => v.part === 'shoulder' && v.ease - chestV.ease / 2 >= 3)
    for (const v of verdicts) {
      const rule = ruleOf(v.part, learned)
      const span = rule.relaxed - rule.tight
      // 너비·둘레는 선호 핏 범위 안이면 감점 없이, 벗어난 만큼만 감점해요(범위가 좁아 1cm 벗어남도 크게 봐요).
      const range = partBand(v.part, preferredFit, calibration, learned)
      const gap = range ? bandGap(v.ease, range) : 0
      let p = range
        ? drop && v.part === 'shoulder' && gap > 0 ? 0 : (Math.abs(gap) / 10) * 100
        : (Math.abs(v.ease - partTarget(v.part, preferredFit, calibration, learned)) / span) * 100
      if (v.level === 0) p += 40
      // 허리는 크면 흘러내려요: 넉넉 이상이면 감점하고, 하의에서는 다른 부위보다 무겁게 봐요.
      if (v.part === 'waist' && v.level >= 3) p += v.level === 4 ? 40 : 15
      const w = v.isLength ? 0.5 : v.part === 'waist' ? 2 : 1
      sum += p * w
      wsum += w
    }
    const raw = 100 - sum / wsum
    const score = Math.max(0, Math.min(100, Math.round(raw)))
    perSize.push({ size, score, raw, verdicts })
  }
  if (perSize.length === 0) return null
  const best = perSize.reduce((a, b) => (b.raw > a.raw ? b : a))
  return { bestSize: best.size, best, perSize }
}

// ---------- 후기 매칭 ----------
// 체형 유사도 기준. 아래 숫자는 설계상의 판단이고, 실제 후기 데이터로 정확도를 재서 정한 값이 아니에요.
// 웹 앱, 확장, 테스트가 모두 이 한 곳의 값을 씁니다.
export const BODY_SIM = Object.freeze({
  heightWeight: 0.8, // 키 1cm 차이당 거리
  weightWeight: 1.6, // 몸무게 1kg 차이당 거리 (체형 핏에는 몸무게 영향이 더 커요)
  slope: 2.5, // 거리 1당 깎는 점수
  threshold: 65, // 이 점수 이상이면 비슷한 체형 후기
  unknownGenderPenalty: 10, // 후기 성별을 못 읽었을 때 깎는 점수
})

// 두 체형(키/몸무게) 사이의 유사도(0~100). 키·몸무게가 없는 후기는 null.
// 내 성별과 후기 성별이 둘 다 알려져 있고 다르면 0, 후기 성별을 못 읽었으면 감점해요.
// 내 프로필에 성별이 없으면 성별은 따지지 않아요.
export function bodySimilarity(profile, review) {
  if (!isNum(review.height) || !isNum(review.weight)) return null
  const mine = profile.gender === 'male' || profile.gender === 'female' ? profile.gender : null
  const theirs = review.gender === 'male' || review.gender === 'female' ? review.gender : null
  if (mine && theirs && mine !== theirs) return 0
  const dh = Math.abs(profile.height - review.height)
  const dw = Math.abs(profile.weight - review.weight)
  const distance = dh * BODY_SIM.heightWeight + dw * BODY_SIM.weightWeight
  const penalty = mine && !theirs ? BODY_SIM.unknownGenderPenalty : 0
  return Math.max(0, Math.round(100 - distance * BODY_SIM.slope - penalty))
}

// 후기 이상치 거르기: 웹·확장·진단이 모두 이 함수를 써요. 제외된 후기는 지우지 않고 excluded에 표시와 함께 담아요.
export function screenReviews(reviews, product = {}) {
  return detectReviewOutliers(reviews, {
    sizeChart: product.sizeChart,
    optionLabels: [...(product.optionLabels || []), ...(product.shoeOptionLabels || [])],
    category: product.category,
    similarity: bodySimilarity,
    threshold: BODY_SIM.threshold,
  })
}

// 비슷한 체형 후기(matched)와 나머지 후기(others)로 나눕니다.
export function splitReviews(profile, reviews = [], threshold = BODY_SIM.threshold) {
  const matched = []
  const others = []
  for (const r of reviews) {
    const similarity = bodySimilarity(profile, r)
    if (similarity != null && similarity > 0 && similarity >= threshold) matched.push({ ...r, similarity })
    else others.push({ ...r, similarity })
  }
  matched.sort((a, b) => b.similarity - a.similarity)
  return { matched, others }
}

export function matchReviews(profile, reviews, threshold = BODY_SIM.threshold) {
  return splitReviews(profile, reviews, threshold).matched
}

// 비슷한 체형 후기의 핏 투표를 사이즈별로 집계 (사이즈·핏을 모르는 후기는 제외)
export function aggregateFit(matched) {
  const bySize = {}
  for (const r of matched) {
    if (r.size == null || !r.fit) continue
    const size = String(r.size).toUpperCase()
    if (!bySize[size]) bySize[size] = { small: 0, true: 0, large: 0, count: 0, weight: 0 }
    // 라벨 이상치(비슷한 체형 다수와 반대 평가)는 제외하지 않고 가중치만 줄여요.
    const w = ((r.similarity ?? 50) / 100) * (r.labelWeight ?? 1)
    bySize[size][r.fit] += w
    bySize[size].count += 1
    bySize[size].weight += w
  }
  return bySize
}

// 후기 투표로 사이즈 고르기
// 후기 평가(작아요/정사이즈/커요) + 선호 핏 → 비슷한 체형이 고른 사이즈에서 몇 치수 옮길지
// 슬림·레귤러: 작다 +1, 정사이즈 0, 크다 −1 / 오버핏: 작다 +2, 정사이즈 +1, 크다 0
const PREF_SHIFT = {
  slim: { small: 1, true: 0, large: -1 },
  regular: { small: 1, true: 0, large: -1 },
  relaxed: { small: 2, true: 1, large: 0 },
}

function pickFromReviews(matched, sizeList, preferredFit = 'regular') {
  const bySize = aggregateFit(matched)
  const entries = Object.entries(bySize).sort((a, b) => b[1].weight - a[1].weight)
  if (entries.length === 0) return null
  const [baseSize, stat] = entries[0]
  const total = stat.small + stat.true + stat.large || 1

  let tendency = 'true'
  if (stat.small > stat.true && stat.small >= stat.large) tendency = 'small'
  else if (stat.large > stat.true && stat.large >= stat.small) tendency = 'large'

  const idx = sizeList.indexOf(baseSize)
  const want = (PREF_SHIFT[preferredFit] || PREF_SHIFT.regular)[tendency]
  // 사이즈표에 있는 범위 안에서만 옮겨요 (표가 없으면 그대로)
  const to = idx < 0 ? idx : Math.max(0, Math.min(sizeList.length - 1, idx + want))
  const size = idx < 0 ? baseSize : sizeList[to]
  const step = idx < 0 ? 0 : to - idx
  let adjust = ''
  const over = preferredFit === 'relaxed'
  if (step > 0) adjust = over ? `${baseSize}가 ${tendency === 'small' ? '작다는' : '정사이즈라는'} 후기가 많아, 오버핏으로 입으려면 ${size}를 추천해요.` : `${baseSize}가 작다는 후기가 많아 한 치수 큰 ${size}를 추천해요.`
  else if (step < 0) adjust = `${baseSize}가 크다는 후기가 있어, 딱 맞게 입으려면 ${size}도 좋아요.`
  else if (over && tendency === 'large') adjust = `${baseSize}가 크다는 후기가 많아 오버핏으로 입기 좋아요.`
  const pct = Math.round((Math.max(stat.small, stat.true, stat.large) / total) * 100)
  const votes = entries.reduce((n, [, s]) => n + s.count, 0)
  return { size, baseSize, tendency, pct, adjust, votes }
}

// 사이즈표 점수와 비슷한 체형 후기를 섞어 사이즈를 골라요.
// 후기 비중 r = W / (W + 0.6) (최대 0.75), W = Σ(유사도²) — 아주 비슷한 사람(95%) 한 명이면 r≈0.6, 비슷한 후기가 많을수록 커져요.
// 직접 잰 치수가 있으면 추정보다 믿을 만해서 후기 비중을 0.6배로 줄여요.
// 후기 점수는 후기가 가리키는 사이즈(선호 핏으로 옮긴 것)에서 한 치수 멀어질 때마다 35점씩 깎아요.
// 후기의 '정사이즈'는 보통(레귤러) 핏 기준이라, 슬림이면 후기가 가리키는 자리를 반 치수 작게 봐요(두 사이즈 사이는 사이즈표가 정해요).
export function blendSizePick(perSize, sizeList, reviewSize, matched, detailed = false, preferredFit = 'regular') {
  const at = sizeList.indexOf(reviewSize)
  if (at < 0 || !perSize?.length) return null
  const ri = at - (preferredFit === 'slim' ? 0.5 : 0)
  const W = matched.filter((m) => m.size && m.fit).reduce((n, m) => n + ((m.similarity ?? 50) / 100) ** 2 * (m.labelWeight ?? 1), 0)
  const r = Math.min(0.75, W / (W + 0.6)) * (detailed ? 0.6 : 1)
  let best = null
  for (const p of perSize) {
    const i = sizeList.indexOf(p.size)
    if (i < 0) continue
    // 실측상 '작을 수 있음'(둘레·너비)인 사이즈는 후기가 가리켜도 고르지 않아요.
    const tooSmall = p.verdicts.some((v) => v.level === 0 && !v.isLength)
    const score = (1 - r) * (p.raw ?? p.score) + r * Math.max(0, 100 - 35 * Math.abs(i - ri)) - (tooSmall ? 100 : 0)
    if (!best || score > best.score) best = { size: p.size, score, r }
  }
  return best
}

const TENDENCY_TEXT = { small: '작게 나온다고', large: '크게 나온다고', true: '정사이즈라고' }

function usualSizeFor(profile, category) {
  const u = profile.usual || {}
  if (category === 'bottom') return u.bottom
  if (category === 'shoes') return u.shoes
  return u.top
}

// 전체 후기의 사이즈 감(product.sizeFeel: { small, true, large, total })으로 고르기. 체형 정보 있는 후기·사이즈표가 없을 때만 써요.
// 기준: 평소 사이즈 → 없으면 키·몸무게로 본 글자 사이즈(근사). 후기 40% 이상이 한쪽(크게/작게)이면 한 치수 옮기고, 오버핏이면 한 치수 올려요.
const FEEL_PCT = 0.4
function sizeFeelPick(profile, product, values, allowedKeys, preferredFit) {
  const f = product.sizeFeel
  if (!f || !(f.total >= 3) || product.category === 'shoes') return null
  const est = estimateLetterSize({ gender: profile.gender, category: product.category, values })
  if (!est) return null
  const letters = est.letters
  const list = (allowedKeys.length ? allowedKeys : letters).filter((k) => letters.includes(k)).sort((a, b) => letters.indexOf(a) - letters.indexOf(b))
  if (!list.length) return null
  const usual = usualSizeFor(profile, product.category)
  const usualKey = usual ? String(usual).toUpperCase().trim() : ''
  const fromUsual = letters.includes(usualKey)
  const baseKey = fromUsual ? usualKey : est.size
  // 목록에 없으면 가장 가까운 사이즈
  const near = (k) => list.reduce((b, x) => (Math.abs(letters.indexOf(x) - letters.indexOf(k)) < Math.abs(letters.indexOf(b) - letters.indexOf(k)) ? x : b), list[0])
  const base = near(baseKey)
  const big = f.large / f.total
  const small = f.small / f.total
  const feelShift = big >= FEEL_PCT && big > small ? -1 : small >= FEEL_PCT && small > big ? 1 : 0
  const prefShift = preferredFit === 'relaxed' ? 1 : 0
  const i = Math.max(0, Math.min(list.length - 1, list.indexOf(base) + feelShift + prefShift))
  const pct = (n) => Math.round((n / f.total) * 100)
  const top = [['정사이즈', f.true], ['크게 나온다', f.large], ['작게 나온다', f.small]].sort((a, b) => b[1] - a[1])[0]
  const partWord = est.part === 'waist' ? '허리' : '가슴'
  const lines = [
    fromUsual ? `평소 사이즈 ${base}를 기준으로 봤어요.` : `키·몸무게로 본 ${partWord}단면 약 ${Math.round(est.value / 2)}cm는 보통 ${base} 사이즈예요(근사).`,
    `구매 후기 ${f.total}건 중 ${pct(top[1])}%가 ${top[0]}고 했어요.`,
    feelShift < 0 ? '크게 나온다는 의견이 많아 한 치수 작게 골랐어요.' : feelShift > 0 ? '작게 나온다는 의견이 많아 한 치수 크게 골랐어요.' : '',
    prefShift ? '오버핏을 원해서 한 치수 크게 골랐어요.' : '',
  ].filter(Boolean)
  return { size: list[i], lines }
}

function describeVerdicts(verdicts) {
  if (!verdicts.length) return ''
  return verdicts.map((v) => `${v.label} ${v.verdict}`).join(', ') + '.'
}

// AI 핏 코멘트: 후기 투표 + 실측 비교를 합친 추천
// model: 학습값 묶음(learnedModel.js). 없거나 버전이 다르면 기존 동작 그대로예요. 출처가 브라우저든 서버든 같은 코드로 읽어요.
export function generateFitComment(profile, product, calibration = {}, model = null) {
  // 브랜드 지역(추정): 같은 지역 브랜드들로 모은 학습 오프셋을 고를 때만 판정에 영향을 줘요. 근거가 없으면 unknown이고 보정은 0이에요.
  const regionInfo = classifyBrandRegion(regionInputOf(product))
  const regionKey = regionInfo.region === 'unknown' ? null : regionInfo.region
  const learned = model ? resolveLearned(model, product.category, brandKeyOf(product), regionKey) : null
  const formula = bodyValuesForProfile(profile, product)
  const measured = formula.measured
  const preferredFit = profile.preferredFit || 'regular'
  const sizeList = chartSizes(product.sizeChart)
  const optionKeys = (product.optionLabels || []).map(normKey)
  // 추천은 사이즈표의 이름, 표가 없으면 구매 옵션의 이름 안에서만 해요.
  const allowedKeys = sizeList.length ? sizeList : optionKeys
  const screened = screenReviews(product.reviews || [], product)
  const reviewList = screened.kept.map((r) => (r.size ? { ...r, size: canonicalSize(r.size, allowedKeys) } : r))
  const { matched, others } = splitReviews(profile, reviewList)
  // 직접 잰 둘레 치수가 하나라도 있으면 '상세 입력'으로 보고 실측 비교를 우선해요. 없으면 비슷한 체형 후기를 우선해요.
  const detailed = ['chest', 'waist', 'hip', 'thigh'].some((p) => measured.has(p)) // 둘레를 직접 쟀을 때만 '상세' 입력으로 봐요
  // 직접 재지 않은 둘레는 비슷한 체형 후기(산 사이즈 + 핏 평가)로 공식 추정값을 보정해요. 신발은 신발 전용 로직을 써요.
  const est = product.category === 'shoes' || !product.sizeChart?.measures
    ? { values: formula.values, reviewParts: {} }
    : reviewBodyEstimate({ values: formula.values, measured, reviews: matched, measuresOf: (size) => measuresOf(product.sizeChart, normKey(size)), rules: { ...EASE_RULES, ...(learned?.rules || {}) } })
  const values = est.values
  const reviewParts = est.reviewParts
  const measureResult = recommendSize(values, product.sizeChart, product.category, preferredFit, calibration, learned)
  const disp = makeDisplay(product)
  // 하의는 허리가 맞아야 해서 후기 기반으로도 오버핏 때문에 사이즈를 올리지 않아요.
  const reviewPick = pickFromReviews(matched, sizeList, product.category === 'bottom' && preferredFit === 'relaxed' ? 'regular' : preferredFit)
  // 오버핏으로 한 치수 올렸는데 사이즈표상 그 사이즈가 이미 '매우 넉넉'(어깨·가슴 등)이면 올리지 않아요 (원래 크게 나온 옷).
  if (reviewPick && preferredFit === 'relaxed' && reviewPick.size !== reviewPick.baseSize) {
    const up = measureResult?.perSize.find((p) => p.size === reviewPick.size)
    if (up?.verdicts.some((v) => !v.isLength && v.level === 4)) {
      reviewPick.size = reviewPick.baseSize
      reviewPick.adjust = `${reviewPick.baseSize}도 사이즈표상 이미 넉넉해서 오버핏으로 입기 좋아요.`
    }
  }
  const topSim = matched[0]?.similarity ?? 0
  const measureSize = measureResult?.bestSize ?? null
  const calibrated = Object.keys(calibration).length > 0

  let recommendedSize = null
  let feelPick = null
  let confidence = 'low'
  let headline = '아직 추천이 어려워요'
  const body = []
  const notes = []

  const reviewSentence = reviewPick
    ? `나와 비슷한 체형의 후기 ${reviewPick.votes}건 중 ${reviewPick.pct}%가 ${TENDENCY_TEXT[reviewPick.tendency]} 느꼈어요. ` +
      (reviewPick.adjust || `비슷한 체형은 ${disp(reviewPick.size)}를 가장 많이 골랐어요.`)
    : ''
  const fitName = preferredFit === 'relaxed' ? '오버핏' : `${FIT_PREF_LABEL[preferredFit] || '레귤러'} 핏`

  if (measureSize && reviewPick) {
    const blend = blendSizePick(measureResult.perSize, sizeList, reviewPick.size, matched, detailed, preferredFit)
    const pick = blend?.size ?? measureSize
    recommendedSize = pick
    if (pick === measureSize && (reviewPick.size === measureSize || reviewPick.baseSize === measureSize)) {
      confidence = reviewPick.votes >= 2 && reviewPick.size === measureSize ? 'high' : 'medium'
      body.push(reviewSentence, `사이즈표 실측으로 보면 ${fitName} 기준 ${disp(measureSize)}가 가장 잘 맞아요.`)
    } else if (pick === measureSize) {
      confidence = measureResult.best.score >= 70 ? 'medium' : 'low'
      body.push(`사이즈표 실측으로 보면 ${fitName} 기준 ${disp(measureSize)}가 가장 잘 맞아요.`, reviewSentence)
    } else if (pick === reviewPick.size) {
      confidence = 'medium'
      body.push(reviewSentence, `사이즈표 실측만 보면 ${disp(measureSize)}가 ${fitName}에 더 가깝지만, 비슷한 체형의 실제 선택을 더 믿었어요.`)
    } else {
      confidence = 'medium'
      body.push(reviewSentence, `사이즈표 실측은 ${disp(measureSize)}, 비슷한 체형은 ${disp(reviewPick.size)}를 가리켜서 둘을 함께 보고 ${disp(pick)}를 추천해요.`)
    }
  } else if (measureSize) {
    recommendedSize = measureSize
    const compared = measureResult.best.verdicts.filter((v) => !v.isLength)
    const allMeasured = compared.length > 0 && compared.every((v) => measured.has(v.part))
    confidence = measureResult.best.score >= 70 ? (allMeasured ? 'high' : 'medium') : 'low'
    body.push(`사이즈표 실측으로 보면 ${fitName} 기준 ${disp(measureSize)}가 가장 잘 맞아요.`)
    if (matched.length === 0) notes.push('비슷한 체형의 후기가 없어 실측 비교로만 판단했어요.')
  } else if (reviewPick) {
    recommendedSize = reviewPick.size
    if (reviewPick.votes >= 3 && topSim >= 75) confidence = 'high'
    else if (reviewPick.votes >= 2 && topSim >= 65) confidence = 'medium'
    body.push(reviewSentence)
    notes.push('사이즈표 실측이 없어 후기 위주로 판단했어요.')
  } else if ((feelPick = sizeFeelPick(profile, product, formula.values, allowedKeys, preferredFit))) {
    // 사이즈표도 체형 정보 있는 후기도 없지만, 전체 후기의 사이즈 감 집계가 있는 경우(KREAM)
    recommendedSize = feelPick.size
    body.push(...feelPick.lines)
    notes.push('후기에 리뷰어 체형이 없어, 기준 사이즈에서 전체 후기의 사이즈 감만큼만 옮겼어요. 브랜드마다 달라 참고용이에요.')
  } else {
    const usual = usualSizeFor(profile, product.category)
    const usualKey = usual != null ? String(usual).toUpperCase() : null
    const usualHit = usualKey ? canonicalSize(usualKey, allowedKeys) : null
    if (usualKey && (allowedKeys.length === 0 || allowedKeys.includes(normKey(usualHit)))) {
      recommendedSize = allowedKeys.length ? normKey(usualHit) : usualKey
      headline = `평소 사이즈 ${disp(recommendedSize)}를 기준으로 보세요`
      body.push('이 페이지에서는 실측 사이즈표와 체형 정보가 있는 후기를 찾지 못해, 평소 입는 사이즈를 기준으로 안내해요.')
    } else {
      body.push('비교할 사이즈표와 비슷한 체형의 후기가 부족해요. 상품 상세의 사이즈표를 확인하고 평소 사이즈로 골라보세요.')
    }
    // KREAM 후기의 사이즈 감은 있는데 숫자 사이즈(바지 28·30 등)라 쓰지 못했어요. 추천은 위 기존 규칙 그대로 두고 이유만 알려요.
    if (product.sizeFeel?.total >= 3 && product.category !== 'shoes' && allowedKeys.length > 0 && allowedKeys.every((k) => /^\d+$/.test(String(k)))) body.push('이 상품은 숫자 사이즈라 후기의 사이즈 감으로는 고르지 못했어요.')
  }

  // 마지막 확인: 추천 사이즈가 사이즈표(없으면 구매 옵션)에 실제로 있는 이름이 아니면 추천하지 않아요.
  if (recommendedSize && allowedKeys.length && !allowedKeys.includes(normKey(recommendedSize))) {
    recommendedSize = null
    confidence = 'low'
    headline = '아직 추천이 어려워요'
    body.length = 0
    body.push('후기에서 나온 사이즈가 이 상품의 사이즈표·구매 옵션에 없어 추천하지 않아요. 상품 상세의 사이즈표를 확인해 주세요.')
  }

  if (recommendedSize && headline === '아직 추천이 어려워요') {
    headline = confidence === 'high' ? `${disp(recommendedSize)} 사이즈를 추천해요` : `${disp(recommendedSize)} 사이즈가 무난해요`
  }

  const perSize = measureResult?.perSize || []
  const verdicts = perSize.find((p) => p.size === recommendedSize)?.verdicts || []
  if (verdicts.length) body.push(`${disp(recommendedSize)} 기준: ${describeVerdicts(verdicts)}`)
  // 실측으로 봐도 고른 사이즈가 몸보다 작으면(예: 실제 치수가 작게 나오는 가게) 후기가 뒷받침해도 확신하지 않아요.
  // 가장 큰 사이즈인데도 작다면 '이 상품은 작게 나온다'고 알려 줘서 사이즈 이름만 믿고 사지 않게 해요.
  const stillSmall = verdicts.filter((v) => v.level === 0 && !v.isLength)
  if (recommendedSize && stillSmall.length) {
    confidence = 'low'
    const largest = sizeList.length > 0 && sizeList.indexOf(normKey(recommendedSize)) === sizeList.length - 1
    headline = largest ? `${disp(recommendedSize)}도 작을 수 있어요` : `${disp(recommendedSize)}가 가장 가깝지만 작을 수 있어요`
    notes.push(largest
      ? `실측으로는 가장 큰 사이즈도 ${stillSmall.map((v) => v.label).join('·')}이(가) 내 몸보다 작아요. 사이즈 이름은 평소와 같아도 실제 치수가 작게 나오는 상품이라 다른 상품도 같이 보세요.`
      : `실측으로는 ${stillSmall.map((v) => v.label).join('·')}이(가) 내 몸보다 작게 나와요. 한 치수 위가 있는지 사이즈표를 확인하세요.`)
  }
  if (verdicts.some((v) => !v.isLength && !measured.has(v.part))) {
    const fromReviews = verdicts.filter((v) => reviewParts[v.part]).map((v) => v.label)
    notes.push(fromReviews.length
      ? `직접 잰 치수가 없는 부위는 키·몸무게로 추정하고, ${fromReviews.join('·')}는 비슷한 체형 후기(산 사이즈·핏 평가)로 보정했어요(단면 기준 ±2cm 안팎).`
      : '직접 잰 치수가 없는 부위는 키·몸무게·체형으로 추정했어요(단면 기준 ±2cm 안팎).')
  }
  // 1단계(키·몸무게만) 안내: 다음 단계(직접 잰 치수)로 더 자세해진다는 것을 알려요. 신발은 발길이를 따로 써요.
  if (!detailed && recommendedSize && product.category !== 'shoes' && (reviewPick || Object.keys(reviewParts).length)) {
    notes.push('키·몸무게만 입력해서 비슷한 체형 후기를 우선했어요. 어깨·가슴 등을 직접 재서 넣으면 실측 비교로 더 자세히 추천해요.')
  }
  if (calibrated) notes.push('내 착용 기록으로 판정 기준을 보정했어요.')
  const learning = model ? learningStatus(model, product.category, brandKeyOf(product), regionKey) : null
  if (learning?.used) notes.push('이 브라우저에 모은 후기로 기준을 조금 옮겼어요(정확도를 잰 값은 아니에요).')
  notes.push('후기와 사이즈표를 종합한 참고용 추천이에요. 소재와 신축성에 따라 다를 수 있어요.')

  const compared = verdicts.filter((v) => !v.isLength)
  const evidence = {
    reviewTotal: (product.reviews || []).length,
    reviewMatched: matched.length,
    reviewExcluded: screened.excludedTotal,
    reviewVotes: reviewPick?.votes ?? 0,
    sizeChart: measureResult != null,
    measuredParts: compared.filter((v) => measured.has(v.part)).length,
    estimatedParts: compared.filter((v) => !measured.has(v.part)).length,
    calibrated,
    sizeFeelTotal: feelPick ? product.sizeFeel.total : 0,
    // 자세한 근거 줄(describeEvidence)에 쓰는 값. 모두 이 분석에서 센 값이고 정확도를 잰 값은 아니에요.
    learnedState: !model ? 'none' : learning?.used ? 'used' : learning ? 'collecting' : 'none',
    learnedCategorySamples: learned?.categorySamples ?? 0,
    learnedTotalSamples: learned?.total ?? 0,
    offsetSource: learned?.offsetSource ?? null,
    offsetValue: learned?.offset ?? 0,
    brandSamples: learned?.brandSamples ?? 0,
    regionSamples: learned?.regionSamples ?? 0,
    regionLine: regionLine(regionInfo),
    partEase: compared.map((v) => ({ label: v.label, ease: toSection(v.part, v.ease), verdict: v.verdict, measured: measured.has(v.part) })), // 화면용: 단면
    ...('reviewTotalOnPage' in product ? { reviewTotalOnPage: product.reviewTotalOnPage ?? null } : {}),
  }

  return {
    headline,
    body: body.filter(Boolean).join(' '),
    note: notes.join(' '),
    confidence,
    evidence,
    recommendedSize,
    recommendedLabel: recommendedSize == null ? null : disp(recommendedSize),
    tendency: reviewPick?.tendency ?? null,
    matched,
    otherReviews: others,
    excludedReviews: screened.excluded,
    outliers: { excluded: screened.excludedTotal, counts: screened.counts, labelReduced: screened.labelReduced, statApplied: screened.statApplied },
    perSize,
    verdicts,
    measured,
    // 판정에 쓴 내 치수(공식 추정 + 후기 보정 + 직접 입력)와 후기로 보정한 부위. 비교 표가 같은 값을 보여주도록 넘겨요.
    bodyValues: values,
    reviewParts,
    photoParts: [...(formula.photo || [])],
    detailed,
    regionInfo,
    // 아우터 세부 종류(코트·패딩 등). 표준 총장을 이 종류 기준으로 잡았어요.
    outerKind: outerKindOf(product.name, product.category),
    // 사이즈표를 못 읽었을 때만: 사이즈 표기의 뜻(근사/출처 확인 필요). 추천 계산에는 쓰지 않아요.
    sizeSystem: product.sizeChart ? null : sizeSystemHint({ category: product.category, gender: product.targetGender?.gender === 'male' ? 'male' : null, optionLabels: product.optionLabels || [] }),
    ...(learning ? { learning } : {}),
  }
}

// ---------- 착용 기록으로 개인화 보정 ----------
// feedback: { productName, category, size, result: 'small'|'true'|'large', returned, parts: { 부위: ease } }
// "작았음"인데 여유분이 기준보다 컸다면 이 사람은 더 큰 여유분이 필요하다는 뜻이라 기준을 올립니다.
const MAX_OFFSET = 6

export function computeCalibration(feedbackList = []) {
  const acc = {}
  for (const fb of feedbackList) {
    for (const [part, ease] of Object.entries(fb.parts || {})) {
      const rule = EASE_RULES[part]
      if (!rule || !isNum(ease)) continue
      let desired = null
      // 방향이 반대인 기록(이미 타이트 판정인데 작았음 등)은 기준을 느슨하게 만들지 않도록 0으로 둡니다.
      if (fb.result === 'small') desired = Math.max(0, ease - rule.snug)
      else if (fb.result === 'large') desired = Math.min(0, ease - rule.relaxed)
      else if (fb.result === 'true') desired = ease - (rule.snug + rule.regular) / 2
      if (desired == null) continue
      // 반품까지 했다면 더 확실한 신호라 가중치를 높입니다.
      const w = fb.returned ? 1.5 : 1
      if (!acc[part]) acc[part] = { sum: 0, w: 0, n: 0 }
      acc[part].sum += desired * w
      acc[part].w += w
      acc[part].n += 1
    }
  }
  const out = {}
  for (const [part, a] of Object.entries(acc)) {
    const v = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, a.sum / a.w))
    // 표본이 1건이면 절반만 반영
    const weight = Math.min(1, a.n / 2)
    out[part] = { offset: round1(v * weight), samples: a.n }
  }
  return out
}

export function calibrationSummary(calibration, count) {
  const parts = Object.entries(calibration || {})
    .filter(([, c]) => c.offset !== 0)
    .map(([k, c]) => `${PART_NAME[k] || k} ${c.offset > 0 ? '+' : ''}${c.offset}${k === 'footLength' ? 'mm' : 'cm'}`)
  if (!count) return null
  return `착용 기록 ${count}건 반영` + (parts.length ? ` · 기준 보정: ${parts.join(' · ')}` : ' · 아직 보정할 차이가 없어요')
}

export const CONFIDENCE_LABEL = {
  high: { text: '확신도 높음', color: '#2f7a53' },
  medium: { text: '확신도 보통', color: '#c27a1e' },
  low: { text: '확신도 낮음(참고용)', color: '#8a877f' },
}

// 추천의 근거를 사람이 읽는 문장으로. 숫자는 모두 evidence에서만 가져옵니다.
// 확신도는 규칙 기반 구분이며 보정된 확률이 아닙니다.
export function describeEvidence(evidence, confidence) {
  const e = evidence || {}
  const word = CONFIDENCE_LABEL[confidence]?.text ?? CONFIDENCE_LABEL.low.text
  const parts = []
  if (e.sizeFeelTotal > 0) parts.push(`구매 후기 ${e.sizeFeelTotal}건의 사이즈 감 기준(리뷰어 체형 정보 없음)`)
  else if ('reviewTotalOnPage' in e) {
    // 확장: 페이지에 불러온 리뷰만 읽었다는 점을 숨기지 않아요.
    const scope = e.reviewTotalOnPage > e.reviewTotal ? `(전체 약 ${e.reviewTotalOnPage}건 중 일부)` : ''
    if (e.reviewTotal > 0) parts.push(`페이지에 불러온 리뷰 ${e.reviewTotal}건 기준${scope}, 비슷한 체형 ${e.reviewMatched}건`)
    else parts.push(e.reviewTotalOnPage > 0 ? `리뷰 없음(페이지에 불러온 리뷰 0건, 전체 약 ${e.reviewTotalOnPage}건)` : '리뷰 없음')
  } else if (e.reviewTotal > 0) parts.push(`리뷰 ${e.reviewTotal}건 중 비슷한 체형 ${e.reviewMatched}건`)
  else parts.push('리뷰 없음')
  if (e.reviewExcluded > 0) parts.push(`이상치로 보여 제외한 후기 ${e.reviewExcluded}건`)
  if (e.sizeChart) {
    parts.push(e.estimatedParts > 0 ? '사이즈표 비교(일부 부위는 추정)' : e.measuredParts > 0 ? '사이즈표 실측 비교' : '사이즈표 비교')
  } else parts.push('사이즈표 없음')
  parts.push(word)

  const reasons = []
  if (confidence !== 'high') {
    if (e.sizeFeelTotal > 0) reasons.push('리뷰어 체형 정보가 없어, 전체 후기의 사이즈 감과 내 키·몸무게로만 판단했어요.')
    else if (!e.reviewTotal) reasons.push('참고할 리뷰가 없어요.')
    else if (!e.reviewMatched) reasons.push(`리뷰 ${e.reviewTotal}건 중 비슷한 체형의 후기가 없어요.`)
    else if (e.reviewVotes < 2) reasons.push(`비슷한 체형 후기 ${e.reviewMatched}건 중 사이즈와 핏을 밝힌 후기가 ${e.reviewVotes}건뿐이에요.`)
    if (!e.sizeChart) reasons.push('사이즈표를 읽지 못해 실측 비교를 하지 못했어요.')
    else if (e.estimatedParts > 0) reasons.push(`직접 잰 치수가 없어 ${e.estimatedParts}개 부위는 추정값으로 비교했어요.`)
    if (!reasons.length) reasons.push('후기와 사이즈표의 결과가 완전히 일치하지는 않아요.')
  }
  return { summary: parts.join(' · '), reasons, details: evidenceDetails(e) }
}

const signed = (v) => `${v > 0 ? '+' : ''}${v}`

// 추천 사이즈 결과에 붙이는 자세한 근거 줄. 센 값(건수, 샘플 수, cm)만 보여주고, 정확도처럼 보이는 숫자는 만들지 않아요.
// evidence에 해당 값이 없으면(예전 모양, 신발 등) 그 줄은 건너뛰어요.
export function evidenceDetails(evidence) {
  const e = evidence || {}
  const lines = []
  if (e.sizeFeelTotal > 0) lines.push(`후기 근거: 구매 후기 ${e.sizeFeelTotal}건의 사이즈 감 집계(리뷰어 키·몸무게 없음)`)
  else if (isNum(e.reviewTotal)) {
    lines.push(
      e.reviewTotal > 0
        ? `후기 근거: 불러온 후기 ${e.reviewTotal}건 중 이상치 제외 ${e.reviewExcluded || 0}건, 비슷한 체형 ${e.reviewMatched}건, 그중 사이즈·핏을 밝힌 후기 ${e.reviewVotes}건`
        : '후기 근거: 쓸 수 있는 후기가 없어요',
    )
  }
  if (e.learnedState === 'used') lines.push(`학습값: 사용(이 종류 샘플 ${e.learnedCategorySamples}건, 이 브라우저에 모은 후기 기준)`)
  else if (e.learnedState === 'collecting') lines.push(`학습값: 모으는 중(전체 샘플 ${e.learnedTotalSamples}건, 이 종류는 아직 적용할 차이가 없어요)`)
  if (e.offsetSource === 'brand') lines.push(`브랜드 보정: ${signed(e.offsetValue)}cm (이 브랜드 샘플 ${e.brandSamples}건, 표본이 적을수록 0에 가깝게 줄여요)`)
  else if (e.offsetSource === 'region') lines.push(`지역 보정: ${signed(e.offsetValue)}cm (같은 지역 브랜드 샘플 ${e.regionSamples}건, 검증 전 가설이라 모은 후기에서 확인된 만큼만 반영해요)`)
  else if (e.learnedState === 'used' || e.learnedState === 'collecting') lines.push('브랜드·지역 보정: 없음(0cm, 모은 표본이 부족하거나 지역을 알 수 없어요)')
  if (e.regionLine) lines.push(e.regionLine)
  if (Array.isArray(e.partEase) && e.partEase.length) {
    lines.push(`부위별 여유분 판정: ${e.partEase.map((p) => `${p.label} ${signed(p.ease)}cm ${p.verdict}${p.measured ? '' : '(추정)'}`).join(', ')}`)
  }
  return lines
}

export const FIT_LABEL = {
  small: '작아요',
  true: '잘 맞아요',
  large: '커요',
}
