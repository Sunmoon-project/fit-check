// 결과 화면에서 입어 보기 탭으로 넘긴 옷. 넘긴 뒤에 몸 치수를 고칠 수 있어서, 몸에 따라 달라지는 값은 보여줄 때 다시 계산해요.
import { generateFitComment } from './fitEngine.js'

/** current: { product, size, verdicts, measures, bodyValues }. 몸 값(후기 보정 포함)과 부위별 판정을 지금 체형으로 바꿔 돌려줘요. */
export function refreshTryOn(current, { profile, calibration = {}, learningModel = null } = {}) {
  if (!current?.product || !profile) return current
  const result = generateFitComment(profile, current.product, calibration, learningModel)
  return {
    ...current,
    verdicts: result.perSize.find((p) => p.size === current.size)?.verdicts || [],
    bodyValues: result.bodyValues || null,
  }
}
