// 웹캠 자동 측정: 자세를 화면·소리로 안내하고, 고른 범위가 맞게 나온 채 잠깐 멈추면 3·2·1 뒤 자동으로 찍어요.
// 찍은 장면에 뼈대와 부위별 cm를 보여주고 '다시 측정' / '그대로 반영'을 고르게 해요. 사진은 이 브라우저 밖으로 나가지 않아요.
// onMeasure(사진 dataURL) → { fail: 이유 문장 } 또는 { result, landmarks }. onApply(result): 칸에 반영.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadPose } from '../lib/poseRuntime.js'
import { grabFrame, makeSpeaker, runLiveScan } from '../lib/liveScan.js'
import { BODY_FIELDS, toSection } from '../data/measurements.js'

const GUIDE = {
  full: '머리부터 발끝까지 보이게 2~3m 물러나',
  upper: '머리부터 골반까지 보이게',
  lower: '골반부터 발끝까지 보이게',
}
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]
// cm 표를 선의 어느 점 옆에 붙일지: [점 번호(null이면 선 가운데), 가로 정렬] — 서로 겹치지 않게 좌우로 나눠요
const LABEL_AT = { shoulder: [null, 'middle'], chest: [1, 'start'], waist: [1, 'start'], hip: [1, 'start'], thigh: [0, 'end'], arm: [1, 'end'], leg: [1, 'start'] }

function Overlay({ w, h, landmarks, marks = {}, values = {} }) {
  const s = Math.max(w, h) / 100
  const at = (p) => ({ x: p.x * w, y: p.y * h })
  const joint = (i) => (landmarks?.[i] && (landmarks[i].visibility ?? 1) >= 0.5 ? at(landmarks[i]) : null)
  return (
    <svg className="bs-skel" viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {BONES.map(([i, j]) => {
        const a = joint(i)
        const b = joint(j)
        return a && b && <line key={`${i}-${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={s * 0.45} />
      })}
      {[...new Set(BONES.flat())].map((i) => joint(i) && <circle key={i} cx={joint(i).x} cy={joint(i).y} r={s * 0.7} />)}
      {Object.entries(marks).map(([k, pts]) => {
        if (!Number.isFinite(values[k])) return null
        const P = pts.map(at)
        const [i, anchor] = LABEL_AT[k]
        const p = i == null ? { x: (P[0].x + P[1].x) / 2, y: (P[0].y + P[1].y) / 2 - s * 2 } : P[Math.min(i, P.length - 1)]
        // 화면에서 왼쪽 점/오른쪽 점이 뒤집혀 있어도 바깥쪽에 붙도록 x를 골라요
        const x = i == null || k === 'arm' || k === 'leg' ? p.x : anchor === 'start' ? Math.max(...P.map((q) => q.x)) : Math.min(...P.map((q) => q.x))
        const dx = anchor === 'start' ? s : anchor === 'end' ? -s : 0
        return (
          <g key={k} className={`bs-mark bs-mark-${k}`}>
            <polyline points={P.map((q) => `${q.x},${q.y}`).join(' ')} strokeWidth={s * 0.6} />
            <text x={x + dx} y={p.y + s} textAnchor={anchor} fontSize={s * 3} strokeWidth={s * 0.7}>{BODY_FIELDS.find((f) => f.key === k).label.replace('단면', '')} {toSection(k, values[k])}</text>
          </g>
        )
      })}
    </svg>
  )
}

export default function LiveCam({ onMeasure, onApply, onClose, scope = 'full' }) {
  const videoRef = useRef(null)
  const speakRef = useRef(null)
  const [text, setText] = useState('카메라를 켜는 중이에요…')
  const [count, setCount] = useState(0)
  const [size, setSize] = useState({ w: 960, h: 1280 }) // 웹캠 원본 크기 (메타데이터가 오면 갱신)
  const [err, setErr] = useState('')
  const [marker, setMarker] = useState(null)
  const [lms, setLms] = useState(null)
  const [shot, setShot] = useState(null) // 찍은 장면과 측정 결과 (있으면 확인 화면)
  const measureRef = useRef(onMeasure)
  measureRef.current = onMeasure

  // 카메라와 분석 모델은 한 번만 켜요 ('다시 측정'에도 그대로 써요)
  useEffect(() => {
    speakRef.current = makeSpeaker()
    let stream = null
    let alive = true
    ;(async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setErr('이 브라우저는 카메라를 지원하지 않아요.')
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      } catch {
        return setErr('카메라를 쓸 수 없어요. 브라우저의 카메라 권한을 확인해 주세요.')
      }
      if (!alive) return stream.getTracks().forEach((t) => t.stop())
      const video = videoRef.current
      video.srcObject = stream
      await video.play().catch(() => {})
      setText('분석 모델을 불러오는 중이에요 (처음 한 번 약 9MB)…')
      try {
        const m = await loadPose()
        if (alive) setMarker(() => m)
      } catch {
        setErr('체형 분석 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.')
      }
    })()
    return () => {
      alive = false
      speakRef.current.stop()
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  useEffect(() => {
    if (!marker || shot) return
    const video = videoRef.current
    const speak = speakRef.current
    return runLiveScan({
      video,
      marker,
      speak,
      scope,
      onText: setText,
      onCount: setCount,
      onPose: setLms,
      onShot: async () => {
        setText('찍었어요. 재는 중이에요.')
        const url = grabFrame(video, true)
        const out = await measureRef.current(url).catch(() => ({ fail: '재지 못했어요. 다시 자세를 잡아 주세요.' }))
        if (out.fail) {
          setText(out.fail)
          speak(out.fail, true)
          return false
        }
        speak('측정이 끝났어요. 화면에서 확인해 주세요.', true)
        setShot({ url, ...out })
        return true
      },
    })
  }, [marker, shot, scope])

  // body로 올려요: 카드의 등장 애니메이션(transform)이 있으면 position:fixed가 화면이 아니라 카드 기준이 돼요.
  return createPortal(
    <div className="bs-cam" role="dialog" aria-modal="true" aria-label="카메라로 자동 측정">
      <div className="bs-cam-stage" style={{ '--r': size.w / size.h }}>
        <video ref={videoRef} autoPlay playsInline muted onLoadedMetadata={(e) => { const { videoWidth: w, videoHeight: h } = e.currentTarget; if (w && h) setSize({ w, h }) }} />
        {shot ? (
          <>
            <img src={shot.url} alt="치수를 잰 장면" />
            <Overlay {...size} landmarks={shot.landmarks} marks={shot.result.marks} values={shot.result.values} />
          </>
        ) : (
          // 화면(영상)은 거울처럼 뒤집혀 보여서 뼈대도 좌우를 뒤집어요
          lms && <Overlay {...size} landmarks={lms.map((p) => ({ ...p, x: 1 - p.x }))} />
        )}
        {!shot && count > 0 && <span key={count} className="bs-count">{count}</span>}
      </div>
      {err ? (
        <p className="error">{err}</p>
      ) : shot ? (
        <div className="bs-cam-tip" role="status">
          <p><b>추정 거리 약 {(shot.result.distanceCm / 100).toFixed(1)}m</b> · 오차 ±2~3cm · 단위 cm (가슴·허리·엉덩이·허벅지는 단면)</p>
          {shot.result.warnings.map((t) => <p key={t} className="small">{t}</p>)}
        </div>
      ) : (
        <>
          <p className="bs-cam-tip" role="status" aria-live="polite">{text}</p>
          <p className="small muted">{GUIDE[scope]}, 몸에 붙는 옷을 입고 팔을 살짝 벌린 채 정면으로 서 주세요. 자세가 맞으면 자동으로 찍어요.</p>
        </>
      )}
      <div className="bs-cam-actions">
        {shot ? (
          <>
            <button type="button" className="btn ghost" onClick={() => { setLms(null); setCount(0); setText('다시 자세를 잡아 주세요.'); setShot(null) }}>다시 측정</button>
            <button type="button" className="btn primary" onClick={() => onApply(shot.result)}>그대로 반영</button>
          </>
        ) : null}
        <button type="button" className="btn ghost" onClick={onClose}>취소</button>
      </div>
    </div>,
    document.body,
  )
}
