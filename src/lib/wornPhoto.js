// 리뷰 사진이 '실제로 입은 사진'인지 고르기: 작게 줄여 피부색 픽셀 비율을 봐요(얼굴·팔·손이 보이면 착용 사진).
// 사진은 브라우저 안에서만 읽고 어디로도 보내지 않아요. 픽셀을 못 읽으면(CORS) null = 모름 → 숨기지 않아요.
// ponytail: 피부색 규칙이라 베이지·살구색 옷 단독 사진은 착용으로 잘못 볼 수 있어요. 더 정확히 하려면 자세 인식(MediaPipe)으로 바꿔요.
export function isSkin(r, g, b) {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
  return r > 95 && g > 40 && b > 20 && r > g && r > b && r - Math.min(g, b) > 15 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173
}

// RGBA 픽셀 → 착용 사진이면 true. 피부가 조금(3%) 이상, 화면 대부분(55%)은 아닐 때.
export function wornFromPixels(data) {
  let skin = 0
  const n = data.length / 4
  for (let i = 0; i < data.length; i += 4) if (isSkin(data[i], data[i + 1], data[i + 2])) skin += 1
  const ratio = skin / n
  return ratio >= 0.03 && ratio <= 0.55
}

const cache = new Map()
export function isWornPhoto(url) {
  if (cache.has(url)) return cache.get(url)
  const p = new Promise((resolve) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return resolve(null)
    setTimeout(() => resolve(null), 5000) // 너무 오래 걸리면 모름으로
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = 48
        c.height = Math.max(1, Math.round((48 * img.naturalHeight) / img.naturalWidth))
        const g = c.getContext('2d', { willReadFrequently: true })
        g.drawImage(img, 0, 0, c.width, c.height)
        resolve(wornFromPixels(g.getImageData(0, 0, c.width, c.height).data))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  })
  cache.set(url, p)
  return p
}

// 사진 주소 목록 → 착용 사진만(모르는 건 남겨요). 한 번에 6장씩 읽어요.
export async function filterWorn(urls) {
  const keep = new Array(urls.length)
  for (let i = 0; i < urls.length; i += 6) {
    const part = await Promise.all(urls.slice(i, i + 6).map(isWornPhoto))
    part.forEach((v, j) => (keep[i + j] = v !== false))
  }
  return keep
}
