// 모바일 앱 '입어 보기' 시트(앱이 직접 만든 화면). 쇼핑몰 화면은 옷 사진 주소만 넘기고, 내 전신 사진은 이 화면에만 있어요.
// 합성은 Hugging Face 무료 IDM-VTON Space를 이 화면에서 바로 불러요(서버·토큰 없음, 하루 무료 사용량 제한).
// 내 사진은 기기에만(fitcheckPhoto) 저장하고, '입혀 보기'를 누를 때만 Space로 보내요.
import { runHfTryOn } from '../server/hfTryOn.js'

const PHOTO_KEY = 'fitcheckPhoto' // App.js의 PHOTO_KEY와 같아야 해요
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

store.get(PHOTO_KEY, (res) => {
  photo = typeof res?.[PHOTO_KEY] === 'string' && res[PHOTO_KEY].startsWith('data:image/') ? res[PHOTO_KEY] : null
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
    const r = await runHfTryOn({ personImage: photo, garmentImage: job.garment, category: job.category, garmentName: job.name })
    $('.out img').src = r.image
    $('.out').hidden = false
    $('.out').scrollIntoView({ behavior: 'smooth', block: 'start' })
    say('')
  } catch (err) {
    say(MESSAGES[err?.code] || '합성하지 못했어요. 머리부터 허리까지 정면으로 나온 사진으로 다시 해 주세요.', true)
  } finally {
    btn.disabled = $('.pick').disabled = false
    showPhoto()
  }
})
