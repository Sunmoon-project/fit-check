// 핏 윤곽 미리보기: 사이즈표 치수로 계산한 옷 윤곽(fitGeometry)을 내 사진 위에 점선과 부위 라벨로 그려요.
// AI를 쓰지 않고 사진도 어디로 보내지 않아요. 색은 부위별 핏 판정 색(--v-*)과 같아요.
import { useEffect, useMemo, useState } from 'react'
import { overlayShapes, fitOutline, FIT_CATEGORIES } from '../lib/fitGeometry.js'
import { measureFromPose } from '../lib/photoBody.js'
import { inspectPhoto, notInspected, INSPECT_WAIT_MS, OFFLINE_NOTE } from '../lib/photoInspect.js'
import { bodyValuesForProfile, chartKeyOf } from '../lib/fitEngine.js'

/**
 * 사진 → 관절(기기 안 MediaPipe) → 고른 사이즈의 옷 윤곽. '입어 보기'(AI)를 누르기 전에도 바로 그려요.
 * verdictsBySize: { 사이즈: 부위별 판정 } (tryOnFit). 주면 라벨이 표·칩과 같은 숫자를 써요.
 * pickFirst: 고른 사이즈가 사이즈표에 없을 때 첫 사이즈로 그릴지. false면 사이즈를 누를 때까지 그리지 않아요.
 * 사진 검사(photoCheck)도 같은 분석으로 해요. 사이즈표나 키가 없어 윤곽을 못 그려도 검사는 하고, 결과는 check로 줘요(확인 중이면 null).
 * inspect: 합성할 수 있는 상품인지. false이고 윤곽도 못 그리면 분석 모델을 받지 않아요.
 * measures: { 사이즈: 실측 } (sizeChart.measures). 사이즈 칩을 바꾸면 사진은 다시 재지 않고 윤곽만 다시 계산해요.
 */
export function useFitOutline({ photo, product, profile, measures, selectedSize, bodyValues = null, verdictsBySize = null, pickFirst = true, inspect = true }) {
  const category = product?.category
  const height = Number(profile?.height)
  const usable = FIT_CATEGORIES.includes(category) && height >= 130 && height <= 220
  const sizes = useMemo(() => Object.keys(measures || {}), [measures])
  const [picked, setPicked] = useState(null)
  useEffect(() => setPicked(null), [selectedSize, measures])
  const size = (picked && sizes.includes(picked) ? picked : chartKeyOf(sizes, selectedSize)) || (pickFirst && sizes[0]) || null
  const wanted = inspect || (usable && sizes.length > 0)
  const [seen, setSeen] = useState(null) // { for: 사진, category, check, pose, retry }. retry: 분석을 못 끝냈어요(인터넷 등). 다시 분석할 수 있어요
  // 못 끝낸 분석은 인터넷이 다시 연결되거나 사이즈를 누르면 다시 해요(모바일 시트와 같아요). 사람이 안 보이는 사진은 다시 해도 같아서 하지 않아요.
  const [attempt, setAttempt] = useState(0)
  const again = () => setAttempt((n) => n + 1)
  useEffect(() => {
    if (!photo || !wanted) return undefined
    let alive = true
    let failed = false
    let reconnected = false // 분석 중에 다시 연결됐어요. 그 분석이 실패하면 바로 한 번 더 해요
    const onOnline = () => {
      if (failed) again()
      else reconnected = true
    }
    window.addEventListener('online', onOnline)
    const slow = setTimeout(() => setSeen({ for: photo, category, ...notInspected() }), INSPECT_WAIT_MS)
    inspectPhoto(photo, category).then((r) => {
      clearTimeout(slow)
      if (!alive) return
      if (r.retry && reconnected) return again()
      failed = r.retry
      setSeen({ for: photo, category, ...r })
    })
    return () => {
      alive = false
      clearTimeout(slow)
      window.removeEventListener('online', onOnline)
    }
  }, [photo, category, wanted, attempt])
  // 지금 사진을 분석한 값만 써요(사진을 막 바꿨으면 아직 확인 중). 같은 사진을 다시 분석하는 동안은 지난 결과를 그대로 둬요
  const inspected = photo && seen?.for === photo && seen.category === category ? seen : null
  const pose = useMemo(() => {
    if (!photo || !usable || !sizes.length) return { status: 'idle' }
    if (!inspected) return { status: 'loading' }
    if (inspected.retry) return { status: 'fail', reason: OFFLINE_NOTE }
    if (!inspected.check.outline) return { status: 'fail', reason: '' } // 까닭은 사진 검사 안내가 말해요
    const p = inspected.pose
    const r = measureFromPose({ ...p, heightCm: height, want: 'upper' })
    // 사람 윤곽(분할 마스크)도 남겨요: 입어 보기 마스크(fitMask)가 지금 입은 상의 자리를 덮을 때 써요.
    return r.ok
      ? { status: 'ok', cmPerPx: r.cmPerPx, joints: r.joints, width: p.width, height: p.height, person: p.mask ? { mask: p.mask, maskW: p.maskW, maskH: p.maskH } : null }
      : { status: 'fail', reason: r.reason }
  }, [photo, usable, sizes.length, inspected, height])
  const setSize = (s) => {
    setPicked(s)
    if (inspected?.retry) again()
  }
  const body = useMemo(() => {
    try {
      // 결과 화면의 부위별 판정과 같은 몸 값(후기로 보정한 값)을 받으면 그걸 우선 써요.
      const base = profile ? bodyValuesForProfile(profile, product).values : {}
      return bodyValues ? { ...base, ...bodyValues } : base
    } catch {
      return {}
    }
  }, [profile, product, bodyValues])
  const fit = useMemo(() => {
    if (pose.status !== 'ok' || !size) return null
    try {
      return fitOutline({ measures: measures[size], body, verdicts: verdictsBySize?.[size] || null, joints: pose.joints, cmPerPx: pose.cmPerPx, category, name: product?.name || '' })
    } catch {
      return { ok: false, reason: '이 사이즈의 윤곽을 그리지 못했어요.' }
    }
  }, [pose, size, measures, body, verdictsBySize, category, product?.name])
  let note = ''
  if (!FIT_CATEGORIES.includes(category)) note = ''
  else if (!sizes.length) note = '사이즈표가 없어 핏 윤곽은 그리지 않아요.'
  else if (!usable) note = '내 정보에 키를 넣으면 사진 위에 사이즈별 옷 윤곽을 그려요.'
  else if (!photo) note = ''
  else if (pose.status === 'loading') note = '사진에서 어깨·골반 위치를 찾는 중이에요 (이 기기 안에서만 분석해요)…'
  else if (pose.status === 'fail') note = pose.reason
  else if (fit && !fit.ok) note = fit.reason
  else if (!size) note = '고른 사이즈가 사이즈표에 없어요. 위에서 사이즈를 고르면 그 사이즈의 윤곽을 그려요.'
  // pose: 입어 보기 마스크용(사진 픽셀 관절·축척·사람 윤곽)
  const posed = pose.status === 'ok' ? { joints: pose.joints, cmPerPx: pose.cmPerPx, person: pose.person } : null
  return { sizes, size, setSize, fit: fit?.ok ? fit : null, width: pose.width, height: pose.height, pose: posed, measures: size ? measures?.[size] || null : null, body, note, check: inspected?.check || null, show: FIT_CATEGORIES.includes(category) && sizes.length > 0 }
}

const color = (key) => (key ? `var(--v-${key})` : '#fff')
const ink = (key) => (key ? `var(--v-${key})` : 'var(--ink, #191f28)')

/** fit: fitOutline 결과, width/height: 사진 크기(px). 사진 위에 겹쳐 놓는 SVG예요(부모가 position: relative). */
export default function FitOverlay({ fit, width, height }) {
  const o = overlayShapes(fit, width, height)
  if (!o) return null
  return (
    <svg className="fit-overlay" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`핏 윤곽: ${fit.labels.map((l) => l.text).join(', ')}`}>
      {o.paths.map((p, i) => (
        <path key={`u${i}`} d={p.d} fill="none" style={{ stroke: 'rgba(0,0,0,.45)' }} strokeWidth={o.stroke * 2.2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {o.paths.map((p, i) => (
        <path key={`p${i}`} className={`fit-line fit-${p.part}`} d={p.d} fill="none" style={{ stroke: color(p.key) }} strokeWidth={o.stroke} strokeDasharray={o.dash} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {o.labels.map((l) => (
        <g key={l.text} className="fit-label">
          <rect x={l.x} y={l.y} width={l.w} height={l.h} rx={l.h / 2} fill="rgba(255,255,255,.94)" style={{ stroke: color(l.key) }} strokeWidth={o.stroke * 0.6} />
          <text x={l.tx} y={l.ty} fontSize={o.font} fontWeight="700" style={{ fill: ink(l.key) }}>
            {l.lines.map((line, i) => <tspan key={line} x={l.tx} dy={i ? l.lineH : 0}>{line}</tspan>)}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** 윤곽을 볼 사이즈 칩. 누르면 바로 다시 그려요(AI 호출 없음). */
export function FitSizeChips({ sizes, value, onChange, labelOf = (s) => s }) {
  if (!sizes?.length) return null
  return (
    <div className="chip-row fit-sizes" role="radiogroup" aria-label="윤곽을 볼 사이즈">
      {sizes.map((s) => (
        <button key={s} type="button" role="radio" aria-checked={s === value} className={`chip small ${s === value ? 'active' : ''}`} onClick={() => onChange(s)}>{labelOf(s)}</button>
      ))}
    </div>
  )
}
