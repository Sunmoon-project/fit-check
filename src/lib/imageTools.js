// 브라우저 전용 이미지 도구 (canvas 사용). 사진은 서버로 보내기 전에 여기서 줄입니다.
import { checkPhoto, isWholeImage, photoMessage } from './photoCheck.js'

const brokenPhoto = () => new Error(photoMessage(checkPhoto({ broken: true })))

/** 고른 파일이 끝까지 있는 사진인지 확인하고, 일부만 남았으면 안내 문구로 던져요. */
export async function assertWholeImage(file) {
  const bytes = await file.arrayBuffer().catch(() => null)
  if (!bytes || !isWholeImage(new Uint8Array(bytes))) throw brokenPhoto()
}

export function loadImage(src, { crossOrigin = false } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    // 원격 상품 이미지는 CORS 허용일 때만 canvas로 픽셀을 읽을 수 있어요.
    if (crossOrigin) img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('이미지를 불러오지 못했어요.'))
    img.src = src
  })
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(new Error('파일을 읽지 못했어요.'))
    r.readAsDataURL(file)
  })
}

// 업로드 파일을 긴 변 maxSide 이하로 줄여 data URL로. (/api/tryon 요청 15MB 제한 대비)
export async function fileToDataUrl(file, maxSide = 1024) {
  if (!file || !/^image\/(png|jpe?g|webp)$/.test(file.type)) {
    throw new Error('PNG, JPG, WEBP 사진만 올릴 수 있어요.')
  }
  await assertWholeImage(file)
  const raw = await readAsDataUrl(file)
  const img = await loadImage(raw).catch(() => {
    throw brokenPhoto()
  })
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.round(img.naturalWidth * scale)
  const h = Math.round(img.naturalHeight * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d').drawImage(img, 0, 0, w, h)
  // PNG는 투명 배경을 살리고, 나머지는 용량이 작은 JPEG로
  return file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88)
}

// IDM-VTON은 입력을 768x1024(3:4)로 강제로 늘려 처리하고 결과도 3:4로 줘요.
// 그래서 보내기 전에 사진을 비율 유지한 채 3:4 캔버스 가운데에 놓고(여백은 가장자리 평균색),
// 결과를 받으면 rect(0~1 비율) 영역만 잘라 원본 비율로 되돌려요.
export const TRYON_ASPECT = 3 / 4

// 가장자리 픽셀(RGBA 배열들)의 알파 가중 평균색. 투명 픽셀(rgba 0,0,0,0)이 평균을 검정으로 끌지 않게 해요.
// 불투명한 픽셀이 하나도 없으면 흰색.
export function edgeAverageColor(edges) {
  let r = 0, g = 0, b = 0, a = 0
  for (const d of edges) {
    for (let i = 0; i + 3 < d.length; i += 4) {
      const al = d[i + 3]
      r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al
    }
  }
  if (a === 0) return [255, 255, 255]
  return [Math.round(r / a), Math.round(g / a), Math.round(b / a)]
}

export async function padToAspect(src, aspect = TRYON_ASPECT) {
  const img = await loadImage(src)
  const w = img.naturalWidth
  const h = img.naturalHeight
  const fits = Math.abs(w / h - aspect) < 0.01
  // 3:4에 가깝고 알파가 있을 수 있는 형식(PNG·WebP·GIF)이 아니면 원본 그대로 보내요.
  if (fits && !/^data:image\/(png|webp|gif)/i.test(src)) return { dataUrl: src, rect: null }
  const cw = fits ? w : w / h > aspect ? w : Math.round(h * aspect)
  const ch = fits ? h : w / h > aspect ? Math.round(w / aspect) : h
  const x = Math.round((cw - w) / 2)
  const y = Math.round((ch - h) / 2)
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  // 사진 가장자리 한 줄씩의 평균색으로 여백을 채워요 (스튜디오 배경이면 자연스럽게 이어져요)
  const probe = document.createElement('canvas')
  probe.width = w
  probe.height = h
  const pctx = probe.getContext('2d', { willReadFrequently: true })
  pctx.drawImage(img, 0, 0)
  let [r, g, b] = [255, 255, 255]
  try {
    ;[r, g, b] = edgeAverageColor([pctx.getImageData(0, 0, w, 1).data, pctx.getImageData(0, h - 1, w, 1).data, pctx.getImageData(0, 0, 1, h).data, pctx.getImageData(w - 1, 0, 1, h).data])
  } catch {
    // 픽셀을 못 읽으면 흰색
  }
  ctx.fillStyle = `rgb(${r},${g},${b})`
  ctx.fillRect(0, 0, cw, ch)
  ctx.drawImage(img, x, y, w, h)
  // 투명 영역은 위에서 칠한 배경색 위에 합성돼 JPEG로 바꿔도 검정이 되지 않아요.
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.92), rect: fits ? null : { x: x / cw, y: y / ch, w: w / cw, h: h / ch } }
}

export async function cropToRect(src, rect) {
  if (!rect) return src
  const img = await loadImage(src)
  const sx = Math.round(rect.x * img.naturalWidth)
  const sy = Math.round(rect.y * img.naturalHeight)
  const sw = Math.round(rect.w * img.naturalWidth)
  const sh = Math.round(rect.h * img.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = sw
  canvas.height = sh
  canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
  return canvas.toDataURL('image/jpeg', 0.92)
}

// 네 모서리 색과 비슷한 픽셀을 테두리에서부터 flood fill로 투명하게 만듭니다 (프로토타입 방식).
function floodRemove(ctx, w, h, tolerance) {
  const imgData = ctx.getImageData(0, 0, w, h)
  const data = imgData.data
  const visited = new Uint8Array(w * h)
  const stack = []
  const colorAt = (id) => [data[id * 4], data[id * 4 + 1], data[id * 4 + 2]]
  const corners = [colorAt(0), colorAt(w - 1), colorAt((h - 1) * w), colorAt(h * w - 1)]
  const tol2 = tolerance * tolerance
  const isBg = (id) => {
    const i = id * 4
    for (const c of corners) {
      const dr = data[i] - c[0]
      const dg = data[i + 1] - c[1]
      const db = data[i + 2] - c[2]
      if (dr * dr + dg * dg + db * db < tol2) return true
    }
    return false
  }
  const tryPush = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return
    const id = y * w + x
    if (visited[id] || !isBg(id)) return
    visited[id] = 1
    stack.push(id)
  }
  for (let x = 0; x < w; x++) { tryPush(x, 0); tryPush(x, h - 1) }
  for (let y = 0; y < h; y++) { tryPush(0, y); tryPush(w - 1, y) }
  while (stack.length) {
    const id = stack.pop()
    data[id * 4 + 3] = 0
    const x = id % w
    const y = (id - x) / w
    tryPush(x + 1, y); tryPush(x - 1, y); tryPush(x, y + 1); tryPush(x, y - 1)
  }
  ctx.putImageData(imgData, 0, 0)
}

// 남은 옷 영역만 잘라내기
function cropToContent(canvas) {
  const ctx = canvas.getContext('2d')
  const { width: w, height: h } = canvas
  const data = ctx.getImageData(0, 0, w, h).data
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 12) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return canvas
  const cw = maxX - minX + 1
  const ch = maxY - minY + 1
  const out = document.createElement('canvas')
  out.width = cw
  out.height = ch
  out.getContext('2d').drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch)
  return out
}

// 인물 사진 위에 옷 이미지를 얹은 합성 미리보기를 작은 JPEG로 (옷장 저장용).
// layout: { leftPct, topPct, widthPct } — 사진 크기 대비 %. 옷이 원격 이미지면 canvas가 오염돼 실패할 수 있어요.
export async function composePreview(personSrc, garmentSrc, layout, maxSide = 480) {
  const [person, garment] = await Promise.all([loadImage(personSrc), loadImage(garmentSrc)])
  const scale = Math.min(1, maxSide / Math.max(person.naturalWidth, person.naturalHeight))
  const W = Math.round(person.naturalWidth * scale)
  const H = Math.round(person.naturalHeight * scale)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  ctx.drawImage(person, 0, 0, W, H)
  const gw = (W * layout.widthPct) / 100
  const gh = gw * (garment.naturalHeight / garment.naturalWidth)
  ctx.drawImage(garment, (W * layout.leftPct) / 100, (H * layout.topPct) / 100, gw, gh)
  return canvas.toDataURL('image/jpeg', 0.82)
}

// 반환: { dataUrl, removed } — removed=false면 배경 제거 없이 원본을 그대로 씁니다.
export async function removeBackground(src, tolerance = 34, maxSide = 720) {
  const isRemote = /^https?:/i.test(src)
  let img
  try {
    img = await loadImage(src, { crossOrigin: isRemote })
  } catch {
    // CORS 헤더가 없는 쇼핑몰 이미지는 crossOrigin 로드가 실패해요. 원본만 표시합니다.
    return { dataUrl: src, removed: false, reason: 'CORS' }
  }
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, w, h)
  try {
    floodRemove(ctx, w, h, tolerance)
    return { dataUrl: cropToContent(canvas).toDataURL('image/png'), removed: true }
  } catch {
    // canvas가 오염(tainted)되면 픽셀을 읽을 수 없어요.
    return { dataUrl: src, removed: false, reason: 'CORS' }
  }
}

// AI 합성은 사진을 3:4로 늘려서 돌려줘요. 결과를 원래 사진 비율로 다시 맞춰 전후가 같은 비율로 보이게 해요.
export async function matchAspect(resultSrc, refSrc) {
  const [res, ref] = await Promise.all([loadImage(resultSrc), loadImage(refSrc)])
  const want = ref.naturalWidth / ref.naturalHeight
  if (!want || Math.abs(res.naturalWidth / res.naturalHeight - want) < 0.02) return resultSrc
  const c = document.createElement('canvas')
  c.height = res.naturalHeight
  c.width = Math.round(res.naturalHeight * want)
  c.getContext('2d').drawImage(res, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.92)
}
