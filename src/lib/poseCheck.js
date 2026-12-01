// 카메라 자동 측정: 한 프레임의 관절(MediaPipe Pose 33점, 0~1 좌표)을 보고 찍을 준비가 됐는지, 아니면 무엇을 고쳐야 하는지 알려줘요 (순수 함수).
// 사용자는 휴대폰에서 2~3m 떨어져 있어서 화면을 못 봐요. 그래서 문장은 짧게, 소리로 읽어 줄 수 있게 만들어요.
// 기준은 photoBody.measureFromPose가 값을 잴 수 있는 조건(전신·정면·팔이 몸에서 떨어짐)에 맞췄어요. 실제 사용자로 검증하지 않은 휴리스틱이에요.
const I = { eyeL: 2, eyeR: 5, shL: 11, shR: 12, wrL: 15, wrR: 16, hipL: 23, hipR: 24, ankL: 27, ankR: 28 }
const MIN_VIS = 0.6
const vis = (p) => p && (p.visibility ?? 1) >= MIN_VIS

/** landmarks, scope('full'|'upper'|'lower': 어디를 잴지) → { ok:true } | { ok:false, code, say } */
export function checkPose(landmarks, scope = 'full') {
  const L = Array.isArray(landmarks) ? landmarks : null
  if (!L || L.length < 29) return { ok: false, code: 'none', say: '화면에 사람이 보이지 않아요. 카메라 앞에 서 주세요.' }
  const p = (k) => L[I[k]]
  const head = scope !== 'lower'
  const legs = scope !== 'upper'
  if (head && ![p('eyeL'), p('eyeR'), p('shL'), p('shR'), p('hipL'), p('hipR')].every(vis)) return { ok: false, code: 'upper', say: scope === 'upper' ? '머리부터 골반까지 보이게 서 주세요.' : '머리와 몸이 다 보이게 카메라 정면에 서 주세요.' }
  if (!head && !(vis(p('hipL')) && vis(p('hipR')))) return { ok: false, code: 'hips', say: '골반부터 발끝까지 보이게 서 주세요.' }
  if (legs && (!vis(p('ankL')) || !vis(p('ankR')))) return { ok: false, code: 'feet', say: '발끝까지 보이게 조금 더 뒤로 가 주세요.' }
  const top = head ? Math.min(p('eyeL').y, p('eyeR').y) : Math.min(p('hipL').y, p('hipR').y)
  const bottom = legs ? Math.max(p('ankL').y, p('ankR').y) : Math.max(p('hipL').y, p('hipR').y)
  if (top < 0.04 || bottom > 0.97) return { ok: false, code: 'edge', say: '몸이 화면 끝에 걸려요. 조금 더 뒤로 가 주세요.' }
  if (bottom - top < (scope === 'full' ? 0.45 : 0.3)) return { ok: false, code: 'far', say: '너무 멀어요. 한 걸음 앞으로 와 주세요.' }
  const mids = head ? ['shL', 'shR', 'hipL', 'hipR'] : ['hipL', 'hipR']
  const cx = mids.reduce((s, k) => s + p(k).x, 0) / mids.length
  if (cx < 0.3 || cx > 0.7) return { ok: false, code: 'side', say: '화면 가운데로 조금 옮겨 주세요.' }
  if (head) {
    const shW = Math.abs(p('shL').x - p('shR').x)
    const hipW = Math.abs(p('hipL').x - p('hipR').x)
    if (shW < hipW * 1.1) return { ok: false, code: 'turn', say: '몸을 카메라 정면으로 돌려 주세요.' }
    // 손목이 골반 관절보다 바깥으로 어깨너비의 20% 넘게 나와 있어야 팔과 몸통 윤곽이 떨어져요.
    const out = (wr, hip) => vis(wr) && Math.abs(wr.x - cx) - Math.abs(hip.x - cx) > shW * 0.2
    if (!out(p('wrL'), p('hipL')) || !out(p('wrR'), p('hipR'))) return { ok: false, code: 'arms', say: '팔을 몸에서 살짝 떼고 벌려 주세요.' }
  }
  return { ok: true, code: 'ok', say: '좋아요. 그대로 멈춰 주세요.' }
}

/** 두 프레임 사이 몸통 관절(어깨·골반·발목)의 평균 이동량(화면 비율). 작으면 멈춰 있는 거예요. */
export function poseMotion(a, b) {
  if (!a || !b) return Infinity
  const ks = [I.shL, I.shR, I.hipL, I.hipR, I.ankL, I.ankR]
  const seen = ks.filter((k) => vis(a[k]) && vis(b[k]))
  const use = seen.length ? seen : ks
  return use.reduce((s, k) => s + Math.hypot(a[k].x - b[k].x, a[k].y - b[k].y), 0) / use.length
}
export const STILL_MOTION = 0.012 // 프레임 사이 평균 이동이 이보다 작으면 멈춘 걸로 봐요
