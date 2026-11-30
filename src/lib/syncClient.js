// 웹 앱 쪽 연결: 확장 브리지가 보낸 message를 받아 handler로 넘기고, 처리한 id를 ack로 돌려줘요.
// win/loc을 주입할 수 있어 가짜 창으로 테스트합니다.
import { isTrustedMessage, postTargetOrigin, parseDeliverMessage, makeAckMessage, makeReadyMessage, makeProfileMessage, makeSnapshotRequest, parseSnapshotMessage } from './wardrobeSync.js'

// handler(entries) → 처리 완료한 id 배열 (저장에 실패한 항목은 빼야 확장이 다시 보내요). 반환값: 연결 해제 함수.
export function connectExtensionSync(handler, win = window, loc = win.location) {
  const target = postTargetOrigin(loc)
  function onMessage(event) {
    if (!isTrustedMessage(event, win, loc)) return
    const entries = parseDeliverMessage(event.data)
    if (!entries || entries.length === 0) return
    const ids = handler(entries)
    if (Array.isArray(ids) && ids.length > 0) win.postMessage(makeAckMessage(ids), target)
  }
  win.addEventListener('message', onMessage)
  win.postMessage(makeReadyMessage(), target) // 브리지가 먼저 보냈어도 놓치지 않게 한 번 요청
  return () => win.removeEventListener('message', onMessage)
}

// 웹에서 저장한 체형을 확장으로 보내요(확장이 없으면 아무도 받지 않아요). 같은 창 안에서만 오가요.
export function sendProfileToExtension(profile, win = window, loc = win.location) {
  if (profile) win.postMessage(makeProfileMessage(profile), postTargetOrigin(loc))
}

// 확장이 이 상품에서 읽어 둔 사이즈표·후기를 받아요. 확장이 없거나 읽은 적이 없으면 null.
export function requestSnapshot(url, win = window, loc = win.location, timeoutMs = 700) {
  return new Promise((resolve) => {
    const done = (v) => {
      clearTimeout(timer)
      win.removeEventListener('message', onMessage)
      resolve(v)
    }
    function onMessage(event) {
      if (!isTrustedMessage(event, win, loc)) return
      const r = parseSnapshotMessage(event.data, url)
      if (r) done(r.snapshot)
    }
    const timer = setTimeout(() => done(null), timeoutMs)
    win.addEventListener('message', onMessage)
    win.postMessage(makeSnapshotRequest(url), postTargetOrigin(loc))
  })
}
