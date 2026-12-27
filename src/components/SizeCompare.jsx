// 크기 비교용 그림: 옷 사진을 고른 사이즈의 치수대로 늘여 내 사진에 붙여 보여줘요. 「입은 모습」이 아니에요(AI 없음, 이 기기 안에서만).
// 기본은 꺼져 있어요(fitMask.SHOW_SIZE_COMPARE). 못 그리는 사진이면 그림 대신 이유를 보여줘요.
import { useEffect, useRef, useState } from 'react'
import { FitSizeChips } from './FitOverlay.jsx'
import { readGarment, drawSizeCompare, fitForCompare, COMPARE_NOTE } from '../lib/sizeCompareImage.js'

const SLEEVELESS_NOTE = '민소매·조끼는 아직 크기 비교용 그림을 그리지 못해요.'

export default function SizeCompare({ photo, garmentImage, category, name = '', chart = null, outline }) {
  const { fit, pose, size, sizes, setSize, note } = outline
  const joints = pose?.joints || null
  const sleeveless = !!fit?.kind?.sleeveless
  const [made, setMade] = useState(null) // { fit, garmentImage, joints, image | reason }
  const garmentRef = useRef(null) // { key, job }: 옷 사진 확인은 옷마다 한 번만

  useEffect(() => {
    if (!fit || !joints || sleeveless) return undefined
    let alive = true
    const done = (r) => alive && setMade({ fit, garmentImage, joints, image: r.image || null, reason: r.reason || '' })
    ;(async () => {
      try {
        // 계산하는 동안(약 1초) 화면이 멈추므로 로딩 표시를 먼저 그리게 해요. 그 사이 사이즈를 또 바꾸면 계산하지 않아요.
        await new Promise((r) => setTimeout(r, 60))
        if (!alive) return
        const key = `${category}|${garmentImage}`
        if (garmentRef.current?.key !== key) garmentRef.current = { key, job: readGarment(garmentImage, category) }
        const mine = garmentRef.current
        const read = await mine.job.catch((e) => {
          if (garmentRef.current === mine) garmentRef.current = null
          throw e
        })
        if (read.retry && garmentRef.current === mine) garmentRef.current = null
        if (!alive) return
        done(read.ok ? await drawSizeCompare({ photo, read, fit: fitForCompare({ fit, measures: outline.measures, body: outline.body, pose, category, name }), pose, chart, category }) : read)
      } catch {
        done({ reason: '크기 비교용 그림을 만들지 못했어요. 사진을 바꾸거나 잠시 뒤 다시 해 주세요.' })
      }
    })()
    return () => { alive = false }
    // pose는 렌더마다 새 객체라 관절(joints)로 바뀐 것을 알아봐요
  }, [photo, garmentImage, category, chart, fit, joints, sleeveless])

  // 앞 사이즈·앞 사진으로 만든 그림은 새 사이즈 이름 아래에 보여주지 않아요
  const now = made && made.fit === fit && made.joints === joints && made.garmentImage === garmentImage ? made : null
  const reason = sleeveless ? SLEEVELESS_NOTE : !fit || !joints ? note || '사진에서 어깨·골반 위치를 찾는 중이에요…' : now?.reason || ''
  const loading = !reason && !now

  return (
    <section className="size-compare" aria-label="크기 비교용 그림" aria-busy={loading}>
      <div className="section-head">
        <h4>크기 비교용 그림 <span className="muted small">{size} 사이즈</span></h4>
        <span className="tag-rough">AI 합성 아님</span>
      </div>
      <FitSizeChips sizes={sizes} value={size} onChange={setSize} />
      {reason ? (
        <p className="small" role="status">{reason}</p>
      ) : (
        <>
          <div className={`size-compare-photo ${loading ? 'is-loading' : ''}`}>
            <img src={now?.image || photo} alt={loading ? '' : `${size} 사이즈 치수대로 옷 사진을 붙인 크기 비교용 그림`} />
            {loading ? (
              <div className="tryon-wait" role="status">
                <span className="tryon-spinner" aria-hidden />
                <strong>{size} 사이즈 크기로 그리는 중…</strong>
              </div>
            ) : (
              <span className="size-compare-badge">크기 비교용 · {size}</span>
            )}
          </div>
          <p className="small"><strong>{COMPARE_NOTE}</strong></p>
          <p className="muted small">옷 사진을 사이즈표 치수대로 늘여 내 사진에 붙였어요. 주름과 옷감은 나타나지 않고, 지금 입은 옷이 밖으로 보일 수 있어요. 이 기기 안에서만 만들어요.</p>
        </>
      )}
    </section>
  )
}
