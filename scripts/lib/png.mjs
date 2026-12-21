// 아주 작은 PNG 읽기·쓰기 (Node 내장 zlib만 써요, 새 의존성 없음). 평가 스크립트(evalTryOnFit)용.
// 읽기: 8비트 회색·회색+알파·RGB·RGBA, 비월(interlace) 없음. 쓰기: 8비트 RGBA.
// 사진(JPEG)은 읽지 못해요: 실험 틀이 PNG로 바꿔 저장해요.
import { inflateSync, deflateSync } from 'node:zlib'

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 }

/** PNG 바이트 → { width, height, data: Uint8ClampedArray(RGBA) } */
export function decodePng(buf) {
  buf = Buffer.from(buf)
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('PNG가 아니에요.')
  let off = 8
  let width = 0
  let height = 0
  let depth = 0
  let type = 0
  let interlace = 0
  const idat = []
  while (off < buf.length) {
    const len = buf.readUInt32BE(off)
    const kind = buf.toString('latin1', off + 4, off + 8)
    const body = buf.subarray(off + 8, off + 8 + len)
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      depth = body[8]
      type = body[9]
      interlace = body[12]
    } else if (kind === 'IDAT') idat.push(body)
    else if (kind === 'IEND') break
    off += 12 + len
  }
  const ch = CHANNELS[type]
  if (depth !== 8 || !ch || interlace) throw new Error(`지원하지 않는 PNG 형식이에요 (비트 ${depth}, 색 ${type}, 비월 ${interlace}).`)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * ch
  const px = new Uint8Array(height * stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const cur = px.subarray(y * stride, (y + 1) * stride)
    const prev = y ? px.subarray((y - 1) * stride, y * stride) : null
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0
      const b = prev ? prev[i] : 0
      const c = prev && i >= ch ? prev[i - ch] : 0
      let p = 0
      if (f === 1) p = a
      else if (f === 2) p = b
      else if (f === 3) p = (a + b) >> 1
      else if (f === 4) {
        const q = a + b - c
        const pa = Math.abs(q - a)
        const pb = Math.abs(q - b)
        const pc = Math.abs(q - c)
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[i] = (line[i] + p) & 0xff
    }
  }
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const s = px.subarray(i * ch, i * ch + ch)
    if (ch === 1) data.set([s[0], s[0], s[0], 255], i * 4)
    else if (ch === 2) data.set([s[0], s[0], s[0], s[1]], i * 4)
    else if (ch === 3) data.set([s[0], s[1], s[2], 255], i * 4)
    else data.set(s, i * 4)
  }
  return { width, height, data }
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(kind, body) {
  const out = Buffer.alloc(12 + body.length)
  out.writeUInt32BE(body.length, 0)
  out.write(kind, 4, 'latin1')
  body.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length)
  return out
}

/** { width, height, data(RGBA) } → PNG 바이트 */
export function encodePng({ width, height, data }) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const raw = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1)
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
