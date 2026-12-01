// 카메라 자동 측정 루프(웹·모바일 공용): 0.2초마다 자세를 보고 안내하고, 자세가 맞고 잠깐 멈추면 3·2·1 뒤 자동으로 찍어요.
// 사용자는 멀리 서 있어 화면을 못 보니 안내는 소리로도 읽어요(같은 말은 5초에 한 번만).
import { checkPose, poseMotion, STILL_MOTION } from './poseCheck.js'

export function makeSpeaker() {
  let last = ''
  let at = 0
  const speak = (t, force = false) => {
    const now = Date.now()
    if (!force && t === last && now - at < 5000) return
    last = t
    at = now
    try {
      speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(t)
      u.lang = 'ko-KR'
      u.rate = 1.05
      speechSynthesis.speak(u)
    } catch {}
  }
  speak.stop = () => {
    try { speechSynthesis.cancel() } catch {}
  }
  return speak
}

// 비디오 한 장면을 긴 변 1024px JPEG로 떠요. mirror면 화면처럼 좌우를 뒤집어요.
export function grabFrame(video, mirror = false) {
  const c = document.createElement('canvas')
  const k = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight))
  c.width = Math.round(video.videoWidth * k)
  c.height = Math.round(video.videoHeight * k)
  const g = c.getContext('2d')
  if (mirror) {
    g.translate(c.width, 0)
    g.scale(-1, 1)
  }
  g.drawImage(video, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.9)
}

/**
 * marker: loadPose() 결과. onShot(): 찍을 때 불려요 — true를 돌려주면 끝, 아니면 다시 자세를 봐요.
 * onText(t): 화면 안내 문장, onCount(n): 3·2·1(0이면 숨김). 반환: 멈추는 함수.
 */
export function runLiveScan({ video, marker, onShot, onText, onCount, speak, scope = 'full', onPose }) {
  let alive = true
  let timer = null
  let prev = null
  let stillSince = 0
  let countdown = 0 // 0이면 세는 중이 아님
  let countAt = 0
  const show = (t) => {
    onText(t)
    speak(t)
  }
  async function tick() {
    if (!alive) return
    let lms = null
    try {
      if (video.readyState >= 2) {
        const out = marker.detect(video)
        out.segmentationMasks?.forEach((m) => m.close?.())
        lms = out.landmarks?.[0] || null
      }
    } catch {}
    onPose?.(lms)
    const c = checkPose(lms, scope)
    const now = Date.now()
    if (!c.ok) {
      stillSince = 0
      countdown = 0
      onCount(0)
      show(c.say)
    } else if (countdown) {
      // 세는 중에 움직이면 처음부터 다시 세요.
      if (poseMotion(prev, lms) > STILL_MOTION * 2) {
        countdown = 0
        onCount(0)
        show('움직였어요. 다시 멈춰 주세요.')
      } else if (now - countAt >= 1000) {
        countdown -= 1
        countAt = now
        onCount(countdown)
        if (countdown === 0) {
          prev = null
          if (await onShot()) return
        } else speak(String(countdown), true)
      }
    } else if (poseMotion(prev, lms) < STILL_MOTION) {
      if (!stillSince) stillSince = now
      if (now - stillSince > 700) {
        countdown = 3
        countAt = now
        onCount(3)
        onText('그대로 멈춰 주세요.')
        speak('좋아요. 그대로 멈춰 주세요. 3', true)
      } else show(c.say)
    } else {
      stillSince = 0
      show(c.say)
    }
    prev = lms
    if (alive) timer = setTimeout(tick, 200)
  }
  tick()
  return () => {
    alive = false
    clearTimeout(timer)
  }
}
