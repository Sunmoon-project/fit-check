// 크롬 확장의 체형 입력 → 핏 엔진이 읽는 프로필. 순수 함수라 테스트할 수 있어요.
export const EXT_PROFILE_KEY = 'fitcheckProfile'

// 체형 선택지 (bodyEstimate의 SHAPE_ADJUST와 같아요)
const SHAPE_VALUES = { shoulder: ['narrow', 'normal', 'wide'], belly: ['none', 'some', 'much'], lower: ['slim', 'normal', 'thick'] }
const MEASURE_KEYS = ['shoulder', 'chest', 'waist', 'hip', 'thigh', 'arm', 'leg', 'footLength']

/** 폼 값(문자열) → 프로필. 잘못된 값이면 { error }. */
export function buildProfile(form) {
  const gender = form.gender === 'female' ? 'female' : form.gender === 'male' ? 'male' : ''
  if (!gender) return { error: '성별을 골라주세요.' }
  const height = Number(form.height)
  const weight = Number(form.weight)
  if (!(height >= 130 && height <= 220)) return { error: '키는 130~220cm 사이로 입력해주세요.' }
  if (!(weight >= 30 && weight <= 200)) return { error: '몸무게는 30~200kg 사이로 입력해주세요.' }
  const preferredFit = ['slim', 'regular', 'relaxed'].includes(form.preferredFit) ? form.preferredFit : 'regular'
  const measurements = {}
  for (const k of MEASURE_KEYS) {
    const raw = form.measurements?.[k]
    if (raw === '' || raw == null) continue
    const v = Number(raw)
    if (Number.isFinite(v) && v > 0) measurements[k] = v
  }
  // 발볼은 선택 항목이에요. 없거나 알 수 없는 값이면 저장하지 않아요(예전 프로필과 호환).
  const footWidth = ['narrow', 'normal', 'wide'].includes(form.footWidth) ? form.footWidth : ''
  // 웹에서 입력한 체형(shape)·평소 사이즈(usual)·예전 사진 추정값(photoBody)도 그대로 넘어가야 확장과 웹의 추정 치수가 같아요.
  const usual = {
    top: typeof form.usual?.top === 'string' ? form.usual.top.slice(0, 8) : '',
    bottom: Number.isFinite(Number(form.usual?.bottom)) && Number(form.usual?.bottom) > 0 ? Number(form.usual.bottom) : '',
  }
  const shape = {}
  for (const [axis, allowed] of Object.entries(SHAPE_VALUES)) if (allowed.includes(form.shape?.[axis])) shape[axis] = form.shape[axis]
  const photoBody = {}
  for (const k of MEASURE_KEYS) {
    const v = Number(form.photoBody?.[k])
    if (Number.isFinite(v) && v > 0) photoBody[k] = v
  }
  return {
    profile: {
      gender, height, weight, preferredFit, usual, measurements,
      ...(Object.keys(shape).length ? { shape } : {}),
      ...(Object.keys(photoBody).length ? { photoBody: { ...photoBody, at: Number(form.photoBody?.at) || 0 } } : {}),
      ...(footWidth ? { footWidth } : {}),
    },
  }
}

/** 저장된 프로필이 쓸 만한지 */
export function isUsableProfile(p) {
  return !!p && typeof p === 'object' && !buildProfile({ ...p, measurements: p.measurements }).error
}
