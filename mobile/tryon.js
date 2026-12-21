// 모바일 앱 '입어 보기' 시트(앱이 직접 만든 화면). 쇼핑몰 화면은 옷 사진 주소만 넘기고, 내 전신 사진은 이 화면에만 있어요.
// 합성은 Hugging Face 무료 IDM-VTON Space를 이 화면에서 바로 불러요(서버·토큰 없음, 하루 무료 사용량 제한).
// 내 사진은 기기에만(fitcheckPhoto) 저장하고, '입혀 보기'를 누를 때만 Space로 보내요.
import { runHfTryOn } from '../server/hfTryOn.js'
import { fitOutline, overlayShapes, FIT_CATEGORIES } from '../src/lib/fitGeometry.js'
import { measureFromPose } from '../src/lib/photoBody.js'
import { detectPose, loadImage } from '../src/lib/poseRuntime.js'
import { bodyValuesForProfile } from '../src/lib/fitEngine.js'
import { isUsableProfile } from '../src/lib/extProfile.js'
import { fitMaskPixels, fitMaskDataUrl, fitMaskNote, tryOnMask, SEND_FIT_MASK, NO_FIT_NOTE } from '../src/lib/fitMask.js'
import { tryOnGarment, scaledGarmentDataUrl, SCALE_GARMENT, SCALE_MODE, GARMENT_KEEP_NOTE } from '../src/lib/garmentScale.js'

const PHOTO_KEY = 'fitcheckPhoto' // App.js의 PHOTO_KEY와 같아야 해요
const PROFILE_KEY = 'fitcheckProfile' // src/lib/extProfile.js의 EXT_PROFILE_KEY와 같아요
const job = window.__fcTryOn || {}
const $ = (s) => document.querySelector(s)
const store = window.chrome.storage.local

const MESSAGES = {
  QUOTA: '오늘 쓸 수 있는 무료 합성 횟수를 다 썼어요. 내일 다시 해 주세요.',
  SPACE_UNAVAILABLE: '합성 AI가 지금 쉬고 있어요. 잠시 후 다시 해 주세요.',
  HF_UNREACHABLE: '인터넷 연결을 확인하고 다시 해 주세요.',
  UNSUPPORTED: '상의·아우터만 입혀 볼 수 있어요.',
}

let photo = null
let profile = null

// ---- 핏 윤곽 미리보기: 사이즈표 치수 → 사진 위 점선 윤곽 (AI 없음, 사진은 이 기기 안에서만 분석) ----
const SVG_NS = 'http://www.w3.org/2000/svg'
const sizes = job.sizes && typeof job.sizes === 'object' ? Object.keys(job.sizes) : []
const norm = (v) => String(v ?? '').replace(/\s/g, '').toUpperCase()
let fitSize = sizes.find((x) => norm(x) === norm(job.size)) || sizes[0] || null
let pose = null // { for: 사진, ok, cmPerPx, joints, width, height, person, reason }
let lastFit = null // { for: 사진, size, fit }: 지금 그린 윤곽. 입혀 보기가 이 사이즈로 마스크를 만들어요
let shownSize = null // 지금 결과 그림의 사이즈 (마스크 없이 합성했으면 null)
let posing = null // { for: 사진, promise }: 분석 중인 사진. 칩을 눌러도 다시 분석하지 않고 이걸 기다려요

function svgEl(tag, attrs, parent) {
  const n = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
  parent.append(n)
  return n
}

function drawFit(fit) {
  const svg = $('.fitfig svg')
  svg.replaceChildren()
  const o = overlayShapes(fit, pose.width, pose.height)
  if (!o) return ''
  svg.setAttribute('viewBox', `0 0 ${pose.width} ${pose.height}`)
  const color = (k) => (k ? `var(--v-${k})` : '#fff')
  for (const p of o.paths) svgEl('path', { d: p.d, fill: 'none', stroke: 'rgba(0,0,0,.45)', 'stroke-width': o.stroke * 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg)
  for (const p of o.paths) svgEl('path', { d: p.d, fill: 'none', style: `stroke:${color(p.key)}`, 'stroke-width': o.stroke, 'stroke-dasharray': o.dash, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg)
  for (const l of o.labels) {
    const g = svgEl('g', {}, svg)
    svgEl('rect', { x: l.x, y: l.y, width: l.w, height: l.h, rx: l.h / 2, fill: 'rgba(255,255,255,.94)', style: `stroke:${color(l.key)}`, 'stroke-width': o.stroke * 0.6 }, g)
    const t = svgEl('text', { x: l.tx, y: l.ty, 'font-size': o.font, 'font-weight': 700, style: `fill:${l.key ? `var(--v-${l.key})` : 'var(--ink)'}` }, g)
    l.lines.forEach((line, i) => (svgEl('tspan', { x: l.tx, dy: i ? l.lineH : 0 }, t).textContent = line))
  }
  svg.setAttribute('aria-label', `옷 윤곽: ${fit.labels.map((x) => x.text).join(', ')}`)
  return o.missingText
}

function showSizes() {
  const box = $('.sizes')
  box.replaceChildren()
  for (const x of sizes) {
    const b = document.createElement('button')
    b.type = 'button'
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-checked', String(x === fitSize))
    b.textContent = x
    b.addEventListener('click', () => {
      fitSize = x
      updateFit()
      goLabel()
    })
    box.append(b)
  }
}

// 사진이 바뀔 때만 관절을 다시 찾고, 사이즈 칩을 바꾸면 윤곽만 다시 계산해요.
async function updateFit() {
  const sec = $('.fit')
  const msg = $('.fitmsg')
  sec.hidden = !(photo && sizes.length && FIT_CATEGORIES.includes(job.category))
  if (sec.hidden) return
  showSizes()
  $('.fitfig img').src = photo
  if (!isUsableProfile(profile)) {
    $('.fitfig svg').replaceChildren()
    msg.textContent = '내 체형(키·몸무게)을 저장하면 사진 위에 사이즈별 옷 윤곽을 그려요.'
    return
  }
  if (pose?.for !== photo) {
    const target = photo
    if (posing?.for !== target) {
      $('.fitfig svg').replaceChildren()
      msg.textContent = '사진에서 어깨·골반 위치를 찾는 중이에요 (이 기기 안에서만 분석해요)…'
      posing = { for: target, promise: findPose(target) }
    }
    const found = await posing.promise
    if (target !== photo) return // 기다리는 사이에 사진을 바꿨어요: 새 사진의 updateFit이 그려요
    pose = found
  }
  lastFit = null
  if (!pose.ok) {
    msg.textContent = pose.reason
    return
  }
  try {
    const body = { ...bodyValuesForProfile(profile, { name: job.name || '', category: job.category }).values, ...(job.body || {}) }
    const fit = fitOutline({ measures: job.sizes[fitSize], body, joints: pose.joints, cmPerPx: pose.cmPerPx, category: job.category, name: job.name || '' })
    if (!fit.ok) {
      $('.fitfig svg').replaceChildren()
      msg.textContent = fit.reason
      return
    }
    lastFit = { for: photo, size: fitSize, fit }
    const missing = drawFit(fit)
    msg.textContent = `${fitSize} 사이즈표 치수로 그린 어림 윤곽이에요. AI 없이 계산했고 아직 실측으로 검증하지 않았어요.${missing ? ` ${missing}.` : ''}`
  } catch {
    $('.fitfig svg').replaceChildren()
    msg.textContent = '이 사이즈의 윤곽을 그리지 못했어요. 내 체형 정보를 다시 저장해 주세요.'
  }
}

// 사진 한 장의 관절 찾기(기기 안 MediaPipe). 실패해도 이유 문장으로 끝나요(던지지 않아요).
async function findPose(target) {
  try {
    const p = await detectPose(await loadImage(target))
    const r = measureFromPose({ ...p, heightCm: Number(profile.height), want: 'upper' })
    // 사람 윤곽(분할 마스크)도 남겨요: 입혀 보기 마스크가 지금 입은 상의 자리를 덮을 때 써요.
    const person = p.mask ? { mask: p.mask, maskW: p.maskW, maskH: p.maskH } : null
    return r.ok ? { for: target, ok: true, cmPerPx: r.cmPerPx, joints: r.joints, width: p.width, height: p.height, person } : { for: target, ok: false, reason: r.reason }
  } catch {
    return { for: target, ok: false, reason: '사진에서 어깨·골반 위치를 찾지 못했어요. 인터넷 연결(처음 한 번 분석 모델을 받아요)과 사진을 확인해 주세요.' }
  }
}

// 고른 사이즈의 옷 자리 마스크. 윤곽을 못 그렸으면(체형·관절·사이즈표 부족) 마스크 없이 보내고 이유를 적어요.
function sizeMask() {
  if (!sizes.length || !FIT_CATEGORIES.includes(job.category)) return { maskImage: null, note: `${NO_FIT_NOTE} (사이즈표 실측이 없어요).` }
  if (!lastFit || lastFit.for !== photo || lastFit.size !== fitSize || pose?.for !== photo || !pose.ok) {
    const why = $('.fitmsg').textContent
    return { maskImage: null, note: `${NO_FIT_NOTE}${why && !/어림 윤곽이에요/.test(why) ? ` (${why})` : '.'}` }
  }
  try {
    const px = fitMaskPixels({ fit: lastFit.fit, joints: pose.joints, cmPerPx: pose.cmPerPx, person: pose.person, width: pose.width, height: pose.height, category: job.category })
    if (!px.ok) return { maskImage: null, note: `${NO_FIT_NOTE} (${px.reason})` }
    const maskImage = fitMaskDataUrl(px)
    if (!maskImage) return { maskImage: null, note: `${NO_FIT_NOTE}.` }
    return { maskImage, size: fitSize, note: `${fitMaskNote({ size: fitSize, measures: job.sizes[fitSize], category: job.category, applied: px.applied })}. AI가 이 치수대로 그리지 않을 수 있어요(아직 검증 전).` }
  } catch {
    return { maskImage: null, note: `${NO_FIT_NOTE} (마스크를 만들지 못했어요).` }
  }
}

// 고른 사이즈의 비율로 늘이거나 줄인 옷 그림. 쇼핑몰 사진이 다른 출처 읽기를 막거나 기준점을 못 찾으면 원래 사진을 보내요.
async function sizeGarment() {
  if (!sizes.length || !fitSize || !FIT_CATEGORIES.includes(job.category)) return { garmentImage: null, note: `${GARMENT_KEEP_NOTE} (사이즈표 실측이 없어요).` }
  try {
    const person = pose?.for === photo && pose.ok ? { personCmPerPx: pose.cmPerPx, personHeight: pose.height } : {}
    const r = await scaledGarmentDataUrl(job.garment, { sizes: job.sizes, size: fitSize, category: job.category, mode: SCALE_MODE, ...person })
    if (!r.ok) return { garmentImage: null, note: `${GARMENT_KEEP_NOTE} (${r.reason})` }
    return { garmentImage: r.dataUrl, size: fitSize, note: `${r.note}. AI가 이 비율대로 그리지 않을 수 있어요(아직 검증 전).` }
  } catch {
    return { garmentImage: null, note: `${GARMENT_KEEP_NOTE} (옷 그림을 바꾸지 못했어요).` }
  }
}

// 결과가 있고 다른 사이즈 칩을 골랐으면 그 사이즈로 다시 입혀 볼 수 있다고 알려요(누를 때만 한 번 합성).
function goLabel() {
  const go = $('.go')
  if (!(SEND_FIT_MASK || SCALE_GARMENT) || $('.out').hidden) go.textContent = '입혀 보기'
  else go.textContent = shownSize && fitSize && fitSize !== shownSize ? `${fitSize} 사이즈로 다시 입혀 보기` : '다시 입혀 보기'
}

function say(t, err = false) {
  const m = $('.msg')
  m.textContent = t
  m.classList.toggle('err', err)
}

function showPhoto() {
  $('.me img').hidden = !photo
  if (photo) $('.me img').src = photo
  $('.me .empty').hidden = !!photo
  $('.pick').textContent = photo ? '사진 바꾸기' : '전신 사진 고르기'
  $('.go').disabled = !photo
  updateFit()
}

// 고른 사진을 긴 변 1024px JPEG로 줄여요(전송량·저장 용량).
const shrink = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight))
      const c = document.createElement('canvas')
      c.width = Math.round(img.naturalWidth * k)
      c.height = Math.round(img.naturalHeight * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/jpeg', 0.9))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image'))
    }
    img.src = url
  })

$('.cloth img').src = /^https:\/\//i.test(job.garment || '') ? job.garment : ''
$('.name').textContent = job.name || ''

store.get([PHOTO_KEY, PROFILE_KEY], (res) => {
  photo = typeof res?.[PHOTO_KEY] === 'string' && res[PHOTO_KEY].startsWith('data:image/') ? res[PHOTO_KEY] : null
  profile = res?.[PROFILE_KEY] || null
  showPhoto()
})

$('.pick').addEventListener('click', () => $('input[type=file]').click())
$('input[type=file]').addEventListener('change', async (e) => {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  try {
    photo = await shrink(file)
    store.set({ [PHOTO_KEY]: photo })
    showPhoto()
    say('')
  } catch {
    say('사진을 읽지 못했어요. 다른 사진을 골라 주세요.', true)
  }
})

$('.go').addEventListener('click', async () => {
  if (!photo || !job.garment) return
  const btn = $('.go')
  btn.disabled = $('.pick').disabled = true
  $('.out').hidden = true
  say('입혀 보는 중이에요. 1~2분 걸려요.')
  try {
    // 마스크는 사진(긴 변 1024px)과 같은 크기예요. Space가 둘 다 768×1024로 늘려 같은 자리에 맞아요.
    // 사이즈 마스크는 기본 꺼짐(fitMask.SEND_FIT_MASK, 시험용). 꺼져 있으면 마스크 없이, 문구 없이 지금처럼 보내요.
    const { maskImage, size, note } = tryOnMask(sizeMask)
    // 옷 그림 늘이기도 기본 꺼짐(garmentScale.SCALE_GARMENT, 시험용). 꺼져 있으면 옷 사진 주소를 그대로 보내요.
    const scaled = await tryOnGarment(sizeGarment)
    const r = await runHfTryOn({ personImage: photo, garmentImage: scaled.garmentImage || job.garment, category: job.category, garmentName: job.name, ...(maskImage ? { maskImage } : {}) })
    $('.out img').src = r.image
    const applied = Boolean(maskImage && r.maskApplied)
    const maskNote = applied || !maskImage ? note : `${NO_FIT_NOTE} (이번 합성 모델은 치수 마스크를 쓰지 않았어요).`
    $('.out .fitnote').textContent = [maskNote, scaled.note].filter(Boolean).join(' ')
    shownSize = applied ? size || null : scaled.size || null
    $('.out').hidden = false
    $('.out').scrollIntoView({ behavior: 'smooth', block: 'start' })
    say('')
  } catch (err) {
    say(MESSAGES[err?.code] || '합성하지 못했어요. 머리부터 허리까지 정면으로 나온 사진으로 다시 해 주세요.', true)
  } finally {
    btn.disabled = $('.pick').disabled = false
    showPhoto()
    goLabel()
  }
})
