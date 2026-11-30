// 직접 재지 않은 둘레 치수를 비슷한 체형 후기로 보정해요 (순수 함수).
// 후기 한 건의 역산값 = 그 사람이 산 사이즈의 옷 실측 − 핏 평가에 맞는 여유분.
//   정사이즈 → 적당 구간 가운데, 작아요 → 타이트 쪽, 커요 → 넉넉 쪽 여유분을 뺍니다.
// 내 체형과 가장 비슷한 후기 한 건의 역산값을 그대로 추정 치수로 써요(평균·공식값과 섞지 않아요).
// 직접 잰 부위와 신발은 건드리지 않아요. 후기는 각자 취향으로 평가하니 휴리스틱이에요.

// 후기로 역산하는 부위: 폭·둘레와 소매·기장 모두. (옷마다 어깨·기장 재는 위치가 다를 수 있지만, 가장 비슷한 후기 한 건의 값을 그대로 써요.)
export const REVIEW_EST_PARTS = ['shoulder', 'chest', 'waist', 'hip', 'thigh', 'arm', 'topLength', 'outerLength', 'inseam', 'dressLength']

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const half = (v) => Math.round(v * 2) / 2

/**
 * values: 공식 추정 + 직접 입력 치수, measured: Set(직접 잰 부위), reviews: 비슷한 체형 후기(size·fit·similarity),
 * measuresOf(size) → 그 사이즈의 실측 { part: cm }, rules: EASE_RULES (학습값이 있으면 그 기준)
 * @returns {{ values, reviewParts: { [part]: { n, from } } }}
 */
export function reviewBodyEstimate({ values, measured, reviews, measuresOf, rules }) {
  const out = { ...values }
  const reviewParts = {}
  for (const part of REVIEW_EST_PARTS) {
    const r = rules?.[part]
    if (!r || measured?.has(part) || !isNum(values[part])) continue
    const target = { small: (r.tight + r.snug) / 2, true: (r.snug + r.regular) / 2, large: (r.regular + r.relaxed) / 2 }
    // 내 체형과 가장 비슷한 후기 한 건(유사도 최고, 같으면 라벨 신뢰도 높은 쪽)의 역산값을 그대로 가져와요.
    let best = null
    let n = 0
    for (const rv of reviews || []) {
      if (rv.size == null || !(rv.fit in target)) continue
      const g = measuresOf(rv.size)?.[part]
      if (!isNum(g)) continue
      const sim = rv.similarity ?? 50
      const lw = rv.labelWeight ?? 1
      if (!(sim > 0) || !(lw > 0)) continue
      n += 1
      if (!best || sim > best.sim || (sim === best.sim && lw > best.lw)) best = { sim, lw, value: g - target[rv.fit] }
    }
    if (!best) continue
    out[part] = half(best.value)
    reviewParts[part] = { n, from: values[part], similarity: best.sim }
  }
  return { values: out, reviewParts }
}
