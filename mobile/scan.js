// 아이폰 앱의 '내 체형' 시트에만 들어가요(확장에는 넣지 않아요): 전신 사진 한 장으로 어깨·가슴·허리를 재서 칸을 채워요.
// 웹의 BodyScan과 같은 계산(MediaPipe Pose + 내 키)을 써요. 사진은 휴대폰 안에서만 분석하고 어디로도 보내지 않아요.
// 처음 한 번 MediaPipe(JS·WASM·모델 약 9MB)를 jsDelivr·Google 저장소에서 내려받아요(웹 앱과 같은 버전).
import { detectPose, loadImage, loadPose } from '../src/lib/poseRuntime.js'
import { checkPose, poseMotion, STILL_MOTION } from '../src/lib/poseCheck.js'
import { measureFromPose, BAND } from '../src/lib/photoBody.js'
import { estimateBody } from '../src/lib/bodyEstimate.js'

// 엉덩이는 사진(옷·자세)로는 오차가 커서 재지 않아요.
const PARTS = [['shoulder', '어깨'], ['chest', '가슴'], ['waist', '허리']]
const COLOR = { shoulder: '#3182f6', chest: '#12b886', waist: '#f59f00' }
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]
const NS = 'http://www.w3.org/2000/svg'
const node = (tag, attrs = {}, text) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  if (text != null) n.textContent = text
  return n
}
const svgNode = (tag, attrs) => {
  const n = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  return n
}

// 결과: 사진 위에 관절선과 잰 위치(어깨너비 선, 가슴·허리 높이 선)를 그리고, 부위별 값을 표로 보여줘요.
function showResult(img, pose, r, formula) {
  const W = img.naturalWidth
  const H = img.naturalHeight
  const a = r.anchors
  const sh = { y: ((a.shoulderL.y + a.shoulderR.y) / 2) * H, l: Math.min(a.shoulderL.x, a.shoulderR.x) * W, r: Math.max(a.shoulderL.x, a.shoulderR.x) * W }
  const hipY = ((a.hipL.y + a.hipR.y) / 2) * H
  const stroke = W / 110
  const fig = node('div', { class: 'scan-fig' })
  const photo = node('img', { src: img.src, alt: '치수를 잰 사진' })
  const svg = svgNode('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' })
  const lm = pose.landmarks
  for (const [i, j] of BONES) svg.append(svgNode('line', { x1: lm[i].x * W, y1: lm[i].y * H, x2: lm[j].x * W, y2: lm[j].y * H, stroke: 'rgba(255,255,255,.85)', 'stroke-width': stroke * 0.7, 'stroke-linecap': 'round' }))
  const pad = (sh.r - sh.l) * 0.12
  const lines = [['shoulder', sh.y, sh.l, sh.r]]
  for (const k of ['chest', 'waist']) lines.push([k, sh.y + (hipY - sh.y) * BAND[k], sh.l + pad, sh.r - pad])
  for (const [k, y, x1, x2] of lines) {
    if (!Number.isFinite(r.values[k])) continue
    svg.append(svgNode('line', { x1, y1: y, x2, y2: y, stroke: COLOR[k], 'stroke-width': stroke, 'stroke-linecap': 'round' }))
    for (const x of [x1, x2]) svg.append(svgNode('circle', { cx: x, cy: y, r: stroke * 1.3, fill: COLOR[k] }))
  }
  fig.append(photo, svg)

  const table = node('table', { class: 'scan-table' })
  const head = node('tr')
  for (const t of ['부위', '사진에서', '키·몸무게', '채운 값']) head.append(node('th', {}, t))
  table.append(head)
  const cm = (v) => (Number.isFinite(v) ? `${v}` : '-')
  for (const [k, name] of PARTS) {
    const tr = node('tr')
    const th = node('th')
    th.append(node('i', { style: `background:${COLOR[k]}` }), document.createTextNode(name))
    tr.append(th, node('td', {}, cm(r.raw[k])), node('td', {}, cm(formula[k])), node('td', { class: 'v' }, cm(r.values[k])))
    table.append(tr)
  }
  const unit = node('p', { class: 'scan-unit' }, '단위 cm · 사진 값과 키·몸무게 공식을 섞어 채웠어요.')
  result.replaceChildren(fig, table, unit)
  result.hidden = false
}
const form = document.getElementById('form')
const box = document.createElement('div')
box.className = 'scan'
box.innerHTML = `<button type="button" class="scan-btn">카메라로 자동 측정</button>
<p class="scan-tip">휴대폰을 벽에 세워 두고 2~3m 뒤로 가세요. 소리로 안내하고, 자세가 맞으면 자동으로 찍어요.</p>
<button type="button" class="scan-pick">앨범 사진으로 재기</button>
<input type="file" accept="image/*" hidden />
<p class="scan-msg" role="status" aria-live="polite"></p>
<div class="scan-result" hidden></div>`
form.querySelector('details').before(box)
const btn = box.querySelector('.scan-btn')
const pick = box.querySelector('.scan-pick')
const input = box.querySelector('input')
const msg = box.querySelector('.scan-msg')
const result = box.querySelector('.scan-result')
const say = (t, err = false) => {
  msg.textContent = t
  msg.className = `scan-msg${err ? ' err' : ''}`
}

// 큰 사진은 1024px로 줄여요(분석 속도·메모리).
const shrink = (file) =>
  loadImage(URL.createObjectURL(file)).then((img) => {
    const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k)
    c.height = Math.round(img.naturalHeight * k)
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    URL.revokeObjectURL(img.src)
    return loadImage(c.toDataURL('image/jpeg', 0.9))
  })

const heightOk = () => {
  const h = Number(form.elements.height.value)
  if (h >= 130 && h <= 220) return true
  say('키를 먼저 입력해 주세요. 사진 속 길이를 키로 cm로 바꿔요.', true)
  return false
}

// 사진 한 장 → 칸 채우기와 결과 표시. 못 재면 이유 문장을 돌려줘요.
async function measureImage(img) {
  const pose = await detectPose(img)
  const f = form.elements
  const profile = { gender: f.gender.value || 'male', height: Number(f.height.value), weight: Number(f.weight.value) || 0 }
  const formula = profile.weight ? estimateBody(profile).values : {}
  const r = measureFromPose({ ...pose, heightCm: profile.height, formula })
  if (!r.ok) return r.reason
  for (const [k] of PARTS) if (Number.isFinite(r.values[k])) f[`m-${k}`].value = r.values[k]
  showResult(img, pose, r, formula)
  // 잰 사진은 '입어 보기'에도 쓰게 기기에만 저장해요(쇼핑몰 화면은 이 사진을 읽을 수 없어요).
  if (/^data:image\//.test(img.src || '')) window.chrome.storage.local.set({ fitcheckPhoto: img.src })
  // 잰 값은 바로 저장해 쇼핑몰 분석에 그대로 쓰여요(시트는 닫지 않아요).
  window.__fcStay = true
  try {
    form.requestSubmit()
  } finally {
    setTimeout(() => (window.__fcStay = false), 0)
  }
  say(`잰 치수를 저장했어요. 이제 쇼핑몰 분석에 바로 쓰여요.${r.warnings.length ? ` ${r.warnings.join(' ')}` : ''}`)
  return null
}

pick.addEventListener('click', () => heightOk() && input.click())

input.addEventListener('change', async () => {
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  btn.disabled = pick.disabled = true
  try {
    say('체형 분석 모델을 불러오는 중이에요 (처음 한 번 약 9MB)…')
    const fail = await measureImage(await shrink(file))
    if (fail) {
      result.hidden = true
      say(fail, true)
    }
  } catch {
    say('체형 분석 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', true)
  } finally {
    btn.disabled = pick.disabled = false
  }
})

// ---- 카메라 자동 측정: 화면을 계속 보며 자세를 소리로 안내하고, 조건이 맞고 잠깐 멈추면 3초 뒤 자동으로 찍어요. ----
// 사용자는 멀리 서 있어 화면을 못 보니 같은 말을 반복하지 않게 바뀔 때만(또는 5초마다) 읽어요.
let lastSpoken = ''
let lastSpokenAt = 0
function speak(t, force = false) {
  const now = Date.now()
  if (!force && t === lastSpoken && now - lastSpokenAt < 5000) return
  lastSpoken = t
  lastSpokenAt = now
  try {
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(t)
    u.lang = 'ko-KR'
    u.rate = 1.05
    speechSynthesis.speak(u)
  } catch {}
}

btn.addEventListener('click', async () => {
  if (!heightOk()) return
  if (!navigator.mediaDevices?.getUserMedia) return say('이 화면에서는 카메라를 쓸 수 없어요. 앨범 사진으로 재기를 써 주세요.', true)
  const cam = node('div', { class: 'cam', role: 'dialog', 'aria-modal': 'true', 'aria-label': '카메라로 자동 측정' })
  const video = node('video', { playsinline: '', muted: '', autoplay: '' })
  video.muted = true
  const text = node('p', { class: 'cam-say', role: 'status', 'aria-live': 'polite' }, '카메라를 켜는 중이에요…')
  const count = node('b', { class: 'cam-count' })
  const bar = node('div', { class: 'cam-bar' })
  const flip = node('button', { type: 'button' }, '카메라 전환')
  const stop = node('button', { type: 'button' }, '취소')
  bar.append(flip, stop)
  cam.append(video, count, text, bar)
  document.body.append(cam)

  let facing = 'user'
  let stream = null
  let alive = true
  let timer = null
  const show = (t) => {
    text.textContent = t
    speak(t)
  }
  const close = () => {
    alive = false
    clearTimeout(timer)
    stream?.getTracks().forEach((t) => t.stop())
    try { speechSynthesis.cancel() } catch {}
    cam.remove()
  }
  stop.addEventListener('click', close)
  async function open() {
    stream?.getTracks().forEach((t) => t.stop())
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 720 }, height: { ideal: 1280 } }, audio: false })
    video.srcObject = stream
    video.classList.toggle('mirror', facing === 'user')
    await video.play().catch(() => {})
  }
  flip.addEventListener('click', () => {
    facing = facing === 'user' ? 'environment' : 'user'
    open().catch(() => show('카메라를 바꾸지 못했어요.'))
  })
  try {
    await open()
  } catch {
    close()
    return say('카메라를 켜지 못했어요. 설정에서 카메라 권한을 허용해 주세요.', true)
  }
  show('분석 모델을 불러오는 중이에요.')
  let marker
  try {
    marker = await loadPose()
  } catch {
    close()
    return say('체형 분석 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', true)
  }

  let prev = null
  let stillSince = 0
  let countdown = 0 // 0이면 세는 중이 아님
  let countAt = 0
  async function capture() {
    const c = document.createElement('canvas')
    const k = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight))
    c.width = Math.round(video.videoWidth * k)
    c.height = Math.round(video.videoHeight * k)
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height)
    show('찍었어요. 재는 중이에요.')
    const img = await loadImage(c.toDataURL('image/jpeg', 0.9))
    const fail = await measureImage(img)
    if (!fail) {
      speak('측정이 끝났어요. 휴대폰으로 돌아와 확인해 주세요.', true)
      alive = false
      setTimeout(close, 2500)
      return true
    }
    show(fail)
    return false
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
    const c = checkPose(lms)
    const now = Date.now()
    if (!c.ok) {
      stillSince = 0
      countdown = 0
      count.textContent = ''
      show(c.say)
    } else if (countdown) {
      // 세는 중에 움직이면 처음부터 다시 세요.
      if (poseMotion(prev, lms) > STILL_MOTION * 2) {
        countdown = 0
        count.textContent = ''
        show('움직였어요. 다시 멈춰 주세요.')
      } else if (now - countAt >= 1000) {
        countdown -= 1
        countAt = now
        if (countdown === 0) {
          count.textContent = ''
          prev = null
          if (await capture()) return
        } else {
          count.textContent = String(countdown)
          speak(String(countdown), true)
        }
      }
    } else if (poseMotion(prev, lms) < STILL_MOTION) {
      if (!stillSince) stillSince = now
      if (now - stillSince > 700) {
        countdown = 3
        countAt = now
        count.textContent = '3'
        text.textContent = '그대로 멈춰 주세요.'
        speak('좋아요. 그대로 멈춰 주세요. 3', true)
      } else show(c.say)
    } else {
      stillSince = 0
      show(c.say)
    }
    prev = lms
    timer = setTimeout(tick, 200)
  }
  tick()
})
