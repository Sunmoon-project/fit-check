// 「크기 비교용 그림」의 브라우저 쪽: 옷 사진 읽기·확인 → garmentPaste로 붙이기 → 그림(data URL).
// AI 합성을 부르지 않고 사진을 어디로도 보내지 않아요(상품 사진은 화면에 보이는 그 주소에서 픽셀을 읽을 수 있게 다시 받아요).
import { loadImage } from './imageTools.js'
import { detectPose } from './poseRuntime.js'
import { garmentFeatures, garmentFabric, pasteGarment } from './garmentPaste.js'
import { referenceLengthCm } from './fabricSheet.js'
import { KEEP_FABRIC_SCALE } from './fitMask.js'
import { fitOutline } from './fitGeometry.js'

export const COMPARE_NOTE = '크기 비교용 그림이에요. 실제로 입은 모습과 다를 수 있어요.'
const GARMENT_MAX_SIDE = 1024
const fail = (reason) => ({ ok: false, reason })

/**
 * 옷 사진에 사람이 있는지(모델 착용 사진). landmarks: MediaPipe 관절(33개) 또는 null.
 * 펼친 옷도 얼굴·어깨가 있는 것처럼 잡힐 때가 있어(실제 상품 사진에서 확인) 얼굴과 팔(팔꿈치·손목)이 함께 보일 때만 사람으로 봐요.
 */
export function wornByPerson(landmarks) {
  if (!landmarks?.length) return false
  const v = (i) => landmarks[i]?.visibility ?? 0
  return v(0) >= 0.5 && Math.max(v(13), v(14), v(15), v(16)) >= 0.5
}

// backdrop: 투명한 곳을 채울 색. 배경을 지운 내 사진(PNG)에 필요해요(옷이 몸 밖에서 투명해지고 JPEG에서 검게 돼요)
function pixels(img, { maxSide = Infinity, backdrop = null } = {}) {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * scale))
  c.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (backdrop) {
    ctx.fillStyle = backdrop
    ctx.fillRect(0, 0, c.width, c.height)
  }
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return ctx.getImageData(0, 0, c.width, c.height)
}

/**
 * 비교 그림에 쓸 윤곽. 이름에 '반팔'이 없는 티셔츠는 핏 윤곽이 짧은 소매 길이(sleeveLength)를 쓰지 않아 소매가 빠져요
 * (긴팔 판정과 섞이지 않게 한 규칙). 그림에는 판정이 없으므로 사이즈표에 있는 그 길이로 소매를 그려요. 핏 윤곽 화면은 그대로예요.
 */
export function fitForCompare({ fit, measures, body, pose, category, name }) {
  if (!fit?.ok || fit.kind?.sleeveless || !fit.missing?.includes('arm') || !(measures?.sleeveLength > 0)) return fit
  const again = fitOutline({ measures: { ...measures, arm: measures.sleeveLength }, body, joints: pose.joints, cmPerPx: pose.cmPerPx, category, name })
  return again.ok ? again : fit
}

// 픽셀을 읽을 수 있는 옷 사진. 화면의 <img>가 먼저 받아 캐시에 둔 사본에는 CORS 허용 표시가 없을 수 있어요(29CM에서 확인).
// 그러면 허용하는 쇼핑몰 사진도 실패하므로 캐시를 건너뛰고 한 번만 다시 받아요.
async function loadGarment(src) {
  if (!/^https?:/i.test(src)) return loadImage(src)
  try {
    return await loadImage(src, { crossOrigin: true })
  } catch {
    const r = await fetch(src, { mode: 'cors', cache: 'reload', credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!r.ok) throw new Error('이미지를 불러오지 못했어요.')
    const url = URL.createObjectURL(await r.blob())
    try {
      return await loadImage(url)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

/** 옷 사진 한 장을 읽고 붙일 수 있는지 확인해요. 사이즈를 바꿔도 다시 하지 않아요. @returns {{ ok, garment, features } | { ok: false, reason }} */
export async function readGarment(src, category) {
  let img
  let garment
  try {
    img = await loadGarment(src)
    garment = pixels(img, { maxSide: GARMENT_MAX_SIDE })
  } catch {
    return { ...fail('상품 사진을 읽지 못했어요(쇼핑몰이 막아 둔 사진일 수 있어요). 옷 사진을 직접 올리면 그려 볼 수 있어요.'), retry: true }
  }
  // 사람을 먼저 확인해요: 모델 사진은 옷 찾기에서도 걸리지만 '잘린 사진' 같은 엉뚱한 이유가 나와요
  if (wornByPerson((await detectPose(img)).landmarks)) return fail('사람이 입고 있는 사진이라 그리지 못했어요. 옷만 펼쳐 찍은 사진이 필요해요.')
  const features = garmentFeatures(garment, { category })
  return features.ok ? { ok: true, garment, features } : features
}

/**
 * 무늬 크기를 지킬 때 쓰는 원단. 옷(read)마다 한 번만 만들어 두고 사이즈를 바꿔도 다시 써요. chart: { 사이즈: 실측 }
 * 꺼져 있거나 사이즈표에 총장이 없으면 null(기존 방식)
 */
export function fabricFor(read, chart, category, enabled = KEEP_FABRIC_SCALE) {
  if (!enabled) return null
  const lengthCm = referenceLengthCm(chart, category)
  if (!read.fabric || read.fabric.lengthCm !== lengthCm) read.fabric = { lengthCm, sheet: garmentFabric({ garment: read.garment, features: read.features, lengthCm }) }
  return read.fabric.sheet
}

/** 내 사진 위에 고른 사이즈의 옷을 붙인 그림. fit·pose: useFitOutline 결과, chart: 모든 사이즈의 실측(sizeChart.measures) */
export async function drawSizeCompare({ photo, read, fit, pose, chart = null, category = 'top' }) {
  // 옷 찾기·원단 계산·붙이기 사이마다 화면이 한 번 움직일 틈을 줘요(이어서 하면 첫 장에서 2초 넘게 멈춰요)
  const rest = () => new Promise((r) => setTimeout(r))
  if (KEEP_FABRIC_SCALE && !read.fabric) await rest()
  const fabric = fabricFor(read, chart, category)
  if (fabric) await rest()
  const r = pasteGarment({ photo: pixels(await loadImage(photo), { backdrop: '#fff' }), garment: read.garment, features: read.features, fit, joints: pose.joints, cmPerPx: pose.cmPerPx, person: pose.person, fabric })
  if (!r.ok) return r
  const c = document.createElement('canvas')
  c.width = r.width
  c.height = r.height
  c.getContext('2d').putImageData(new ImageData(r.data, r.width, r.height), 0, 0)
  return { ok: true, image: c.toDataURL('image/jpeg', 0.9) }
}
