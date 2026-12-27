// 결과 화면에서 입어 보기 탭으로 넘긴 옷. 넘긴 뒤에 몸 치수를 고칠 수 있어서, 몸에 따라 달라지는 값은 보여줄 때 다시 계산해요.
import { bodyValuesForProfile, chartKeyOf, generateFitComment, partVerdicts } from './fitEngine.js'
import { shownVerdicts } from './wardrobe.js'

/** current: { product, size, ... }. 몸 값(비슷한 체형 후기로 어림한 값 포함)과 부위별 판정을 지금 체형으로 바꿔 돌려줘요. */
export function refreshTryOn(current, { profile, calibration = {}, learningModel = null } = {}) {
  if (!current?.product || !profile) return current
  const result = generateFitComment(profile, current.product, calibration, learningModel)
  return {
    ...current,
    sizeChart: current.product.sizeChart || null,
    verdicts: result.perSize.find((p) => p.size === current.size)?.verdicts || [],
    bodyValues: result.bodyValues || null,
    result, // 결과 화면과 같은 계산. tryOnFit이 모든 사이즈의 판정을 여기서 가져와요
  }
}

/**
 * 입어 보기 한 화면(핏 표·핏 윤곽·부위별 칩)이 함께 쓰는 숫자. 세 곳 모두 여기서 나온 판정만 보여줘요.
 * 결과 화면에서 바로 넘어온 옷(option.result)은 결과 화면의 판정 그대로,
 * 옷장에서 연 옷은 후기가 저장돼 있지 않아 지금 '내 정보'로 모든 사이즈를 다시 계산해요.
 * 비교할 실측이나 내 정보가 없으면 담을 때의 판정(verdicts)만 남아요.
 * @returns {{ size, measures: {사이즈: 실측}|null, body, bySize: {사이즈: 판정[]}, verdicts, source: {부위: 'measured'|'review'|'photo'}, fromResult }}
 */
export function tryOnFit(option, profile) {
  const { product, result = null } = option
  const own = option.measures && option.size ? { [option.size]: option.measures } : null
  const chart = option.sizeChart?.measures || {}
  const inChart = chartKeyOf(Object.keys(chart), option.size)
  // 담은 사이즈가 사이즈표에 없으면 담은 실측을 한 줄 더해요(다른 사이즈의 숫자를 대신 보여주지 않게).
  const all = !Object.keys(chart).length ? own : inChart || !own ? chart : { ...chart, ...own }
  const size = all ? chartKeyOf(Object.keys(all), option.size) : null
  const saved = { size: size || option.size || null, measures: all, body: null, bySize: {}, verdicts: shownVerdicts(option), source: {}, fromResult: false }
  if (!all || !profile || !product?.category) return saved
  const base = result ? null : bodyValuesForProfile(profile, product)
  const body = result ? result.bodyValues : base.values
  const bySize = {}
  for (const [key, m] of Object.entries(all)) {
    // 결과 화면의 사이즈 이름은 대문자예요
    bySize[key] = result ? result.perSize.find((p) => p.size === key.toUpperCase())?.verdicts || [] : partVerdicts(body, m, product.category)
  }
  const source = {}
  for (const part of result ? result.photoParts : base.photo) source[part] = 'photo'
  for (const part of Object.keys(result?.reviewParts || {})) source[part] = 'review'
  for (const part of (result || base).measured) source[part] = 'measured'
  return { ...saved, body, bySize, verdicts: size && bySize[size].length ? bySize[size] : saved.verdicts, source, fromResult: !!result }
}

/**
 * tryOnFit 결과에서 지금 보는 사이즈의 숫자. rows는 지금 치수로 비교한 판정, verdicts는 화면에 보여줄 판정이에요.
 * 비교할 실측이 없을 때 담을 때의 판정은 담은 사이즈에서만 보여줘요(다른 사이즈의 판정처럼 보이지 않게).
 */
export function fitAt(fit, viewSize) {
  if (!fit) return { size: null, rows: [], verdicts: [] }
  const size = fit.bySize[viewSize] ? viewSize : fit.size
  const rows = fit.bySize[size] || []
  return { size, rows, verdicts: rows.length || size !== fit.size ? rows : fit.verdicts }
}
