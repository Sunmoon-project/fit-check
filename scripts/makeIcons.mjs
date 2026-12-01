// 핏체크 로고(체크 + 줄자 눈금, Figma '핏체크 로고' 프레임)로 웹·확장·모바일 아이콘 PNG를 만들어요 (의존성 없음).
//   npm run icons
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const INK = [30, 30, 30]
const CREAM = [250, 246, 233]
// 380x380 좌표: 배경 (10,10) 360x360 r88, 체크 선 굵기 40(둥근 끝), 눈금 [x, y, 높이, 투명도] 너비 8
const CHECK = [[100, 190], [160, 250], [282, 110]]
const TICKS = [62, 94, 126, 158, 190, 222, 254, 286, 318].map((x, i) => (i % 4 ? [x, 306, 20, 0.5] : [x, 292, 34, 0.9]))

// 거리 함수 (음수면 도형 안)
const roundRect = (px, py, x, y, w, h, r) => {
  const dx = Math.abs(px - x - w / 2) - (w / 2 - r)
  const dy = Math.abs(py - y - h / 2) - (h / 2 - r)
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r
}
const segment = (px, py, [ax, ay], [bx, by]) => {
  const t = Math.min(1, Math.max(0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
  return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay))
}

/**
 * size: 픽셀. bg: 'round'(둥근 사각, 바깥 투명) | 'full'(꽉 채움) | 'none'(투명). scale: 마크 크기(가운데 기준).
 * ticks: 아주 작은 아이콘에서는 눈금이 뭉개져서 빼고 체크를 키워요.
 */
function icon(size, { bg = 'round', scale = 1, ticks = size > 32, fg = CREAM, alpha = true } = {}) {
  const k = 360 / size // 픽셀 하나의 도형 좌표 길이 (배경 360칸이 아이콘 전체)
  const mark = ticks ? scale : scale * 1.15
  const mid = ticks ? [190, 190] : [191, 180]
  const channels = alpha ? 4 : 3
  const raw = Buffer.alloc(size * (size * channels + 1))
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = 10 + (x + 0.5) * k
      const py = 10 + (y + 0.5) * k
      const cover = (d, unit = k) => Math.min(1, Math.max(0, 0.5 - d / unit))
      let a = bg === 'full' ? 1 : bg === 'round' ? cover(roundRect(px, py, 10, 10, 360, 360, 88)) : 0
      let c = INK
      const mx = mid[0] + (px - 190) / mark
      const my = mid[1] + (py - 190) / mark
      let m = cover(Math.min(segment(mx, my, CHECK[0], CHECK[1]), segment(mx, my, CHECK[1], CHECK[2])) - 20, k / mark)
      if (ticks) for (const [tx, ty, h, o] of TICKS) m = Math.max(m, o * cover(roundRect(mx, my, tx, ty, 8, h, 4), k / mark))
      const out = m + a * (1 - m)
      if (out > 0) c = fg.map((v, i) => Math.round((v * m + INK[i] * a * (1 - m)) / out))
      raw.set([...c, Math.round(out * 255)].slice(0, channels), y * (size * channels + 1) + 1 + x * channels)
    }
  }
  return png(size, raw, alpha ? 6 : 2)
}

const solid = (size) => {
  const row = Buffer.from([0, ...Array.from({ length: size }, () => INK).flat()])
  return png(size, Buffer.concat(Array.from({ length: size }, () => row)), 2)
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => (buf.reduce((c, b) => crcTable[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc(body), body.length + 4)
  return out
}
function png(size, raw, colorType) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr.set([8, colorType, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const save = (path, data) => writeFileSync(new URL(`../${path}`, import.meta.url), data)
for (const d of ['extension/icons', 'public/icons', 'mobile/assets']) mkdirSync(new URL(`../${d}/`, import.meta.url), { recursive: true })
for (const n of [16, 48, 128]) save(`extension/icons/icon${n}.png`, icon(n))
// PWA: 꽉 찬 배경 + 안쪽 마크라서 maskable(원형 마스크)에도 그대로 써요
for (const n of [192, 512]) save(`public/icons/icon-${n}.png`, icon(n, { bg: 'full', scale: 0.75 }))
// 아이폰 아이콘은 투명이 없어야 해요 (모서리는 iOS가 둥글려요)
save('mobile/assets/icon.png', icon(1024, { bg: 'full', alpha: false }))
// 안드로이드 적응형 아이콘: 가운데 약 61%만 항상 보여요
save('mobile/assets/android-icon-foreground.png', icon(1024, { bg: 'none', scale: 0.65 }))
save('mobile/assets/android-icon-monochrome.png', icon(1024, { bg: 'none', scale: 0.65, fg: [255, 255, 255] }))
save('mobile/assets/android-icon-background.png', solid(1024))
save('mobile/assets/splash-icon.png', icon(1024))
save('mobile/assets/favicon.png', icon(48))
