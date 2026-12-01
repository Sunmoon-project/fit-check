// 웹캠 자동 측정: 자세를 화면·소리로 안내하고, 전신이 맞게 나온 채 잠깐 멈추면 3·2·1 뒤 자동으로 찍어요.
// onShot(사진 dataURL) → 실패 이유 문장(다시 자세를 봐요) 또는 null(끝). 사진은 이 브라우저 밖으로 나가지 않아요.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadPose } from '../lib/poseRuntime.js'
import { grabFrame, makeSpeaker, runLiveScan } from '../lib/liveScan.js'

const GUIDE = {
  full: '머리부터 발끝까지 보이게 2~3m 물러나',
  upper: '머리부터 골반까지 보이게',
  lower: '골반부터 발끝까지 보이게',
}

export default function LiveCam({ onShot, onClose, scope = 'full' }) {
  const videoRef = useRef(null)
  const [text, setText] = useState('카메라를 켜는 중이에요…')
  const [count, setCount] = useState(0)
  const [ratio, setRatio] = useState(3 / 4) // 웹캠 원본 가로/세로 (메타데이터가 오면 갱신)
  const [err, setErr] = useState('')
  const shotRef = useRef(onShot)
  shotRef.current = onShot

  useEffect(() => {
    const speak = makeSpeaker()
    let stream = null
    let stop = null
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
      let marker
      try {
        marker = await loadPose()
      } catch {
        return setErr('체형 분석 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.')
      }
      if (!alive) return
      stop = runLiveScan({
        video,
        marker,
        speak,
        scope,
        onText: setText,
        onCount: setCount,
        onShot: async () => {
          setText('찍었어요. 재는 중이에요.')
          const fail = await shotRef.current(grabFrame(video, true))
          if (!fail) {
            speak('측정이 끝났어요. 화면으로 돌아와 확인해 주세요.', true)
            return true
          }
          setText(fail)
          speak(fail, true)
          return false
        },
      })
    })()
    return () => {
      alive = false
      stop?.()
      speak.stop()
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  // body로 올려요: 카드의 등장 애니메이션(transform)이 있으면 position:fixed가 화면이 아니라 카드 기준이 돼요.
  return createPortal(
    <div className="bs-cam" role="dialog" aria-modal="true" aria-label="카메라로 자동 측정">
      <div className="bs-cam-stage" style={{ '--r': ratio }}>
        <video ref={videoRef} autoPlay playsInline muted onLoadedMetadata={(e) => { const { videoWidth: w, videoHeight: h } = e.currentTarget; if (w && h) setRatio(w / h) }} />
        <span className="bs-guide" aria-hidden />
        {count > 0 && <span key={count} className="bs-count">{count}</span>}
      </div>
      {err ? (
        <p className="error">{err}</p>
      ) : (
        <p className="bs-cam-tip" role="status" aria-live="polite">{text}</p>
      )}
      <p className="small muted">{GUIDE[scope]}, 몸에 붙는 옷을 입고 팔을 살짝 벌린 채 정면으로 서 주세요. 자세가 맞으면 자동으로 찍어요.</p>
      <div className="bs-cam-actions">
        <button type="button" className="btn ghost" onClick={onClose}>취소</button>
      </div>
    </div>,
    document.body,
  )
}
