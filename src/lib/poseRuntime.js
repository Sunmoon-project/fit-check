// MediaPipe Pose Landmarker를 처음 쓸 때만 불러와요 (무료, 브라우저 안에서 실행). 사진은 어디로도 보내지 않아요.
// 내려받는 것: JS·WASM(jsDelivr, 버전 고정)과 모델 파일(Google 저장소, 버전 고정) — 약 9MB, 브라우저가 캐시해요.
const VERSION = '0.10.14'
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'

const ready = {} // 'one': 한 사람(체형 재기·자동 촬영), 'many': 여러 사람(입어 보기 사진 검사). 같은 모델 파일을 설정만 다르게 써요
let failed = 0 // 모듈을 받지 못한 횟수

const OPTIONS = {
  one: { numPoses: 1 },
  // 여러 사람인지 알아야 해서 놓치지 않게 기준을 낮춰요. 잘못 찾은 관절은 photoCheck가 걸러요.
  many: { numPoses: 4, minPoseDetectionConfidence: 0.3 },
}

async function create(delegate, kind) {
  // 브라우저에 따라 받지 못한 모듈 주소를 기억해 다시 받지 않을 수 있어서, 실패한 뒤에는 주소를 조금 바꿔 다시 받아요.
  const vision = await import(/* @vite-ignore */ `${CDN}/vision_bundle.mjs${failed ? `?retry=${failed}` : ''}`).catch((e) => {
    failed += 1
    throw e
  })
  const files = await vision.FilesetResolver.forVisionTasks(`${CDN}/wasm`)
  return vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'IMAGE',
    ...OPTIONS[kind],
    outputSegmentationMasks: true,
  })
}

export function loadPose(kind = 'one') {
  if (!ready[kind]) {
    // GPU가 안 되는 환경이면 CPU로 다시 시도해요. 실패하면 다음에 다시 불러올 수 있게 비워 둬요.
    ready[kind] = create('GPU', kind).catch(() => create('CPU', kind)).catch((e) => {
      ready[kind] = null
      throw e
    })
  }
  return ready[kind]
}

/** img: 다 읽힌 HTMLImageElement → { landmarks, width, height, mask, maskW, maskH } */
export async function detectPose(img) {
  const lm = await loadPose()
  const r = lm.detect(img)
  const m = r.segmentationMasks?.[0] || null
  const out = {
    landmarks: r.landmarks?.[0] || null,
    width: img.naturalWidth,
    height: img.naturalHeight,
    mask: m ? m.getAsFloat32Array().slice() : null,
    maskW: m?.width || 0,
    maskH: m?.height || 0,
  }
  m?.close?.()
  return out
}

// 사진의 한 네모(area, px. 사진 밖은 회색)만 떼어 사람을 찾고, 관절·윤곽을 사진 전체 자리로 되돌려요.
function detectIn(lm, img, area) {
  const W = img.naturalWidth
  const H = img.naturalHeight
  let input = img
  if (area) {
    input = document.createElement('canvas')
    input.width = area.w
    input.height = area.h
    const ctx = input.getContext('2d')
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, area.w, area.h)
    ctx.drawImage(img, -area.x, -area.y)
  }
  const r = lm.detect(input)
  const people = (r.landmarks || []).map((marks, i) => {
    const m = r.segmentationMasks?.[i]
    const mask = m ? m.getAsFloat32Array().slice() : null
    const one = { landmarks: marks, world: r.worldLandmarks?.[i] || null, mask, maskW: m?.width || 0, maskH: m?.height || 0 }
    if (!area) return one
    one.landmarks = marks.map((p) => ({ ...p, x: (p.x * area.w + area.x) / W, y: (p.y * area.h + area.y) / H }))
    if (mask) {
      const full = new Float32Array(W * H)
      for (let y = Math.max(0, area.y); y < Math.min(H, area.y + area.h); y++) {
        for (let x = Math.max(0, area.x); x < Math.min(W, area.x + area.w); x++) {
          full[y * W + x] = mask[Math.floor(((y - area.y) * m.height) / area.h) * m.width + Math.floor(((x - area.x) * m.width) / area.w)]
        }
      }
      Object.assign(one, { mask: full, maskW: W, maskH: H })
    }
    return one
  })
  r.segmentationMasks?.forEach((m) => m.close())
  return people
}

/** img: 다 읽힌 HTMLImageElement → { width, height, people: [{ landmarks, world, mask, maskW, maskH }] } (최대 4명) */
export async function detectPeople(img) {
  const lm = await loadPose('many')
  const W = img.naturalWidth
  const H = img.naturalHeight
  let people = detectIn(lm, img)
  // 선명한 정면인데도 못 찾는 사진이 있어요. 둘레에 여백을 두면 찾는 일이 많아 한 번 더 봐요.
  if (!people.length) {
    const [x, y] = [Math.round(W / 4), Math.round(H / 4)]
    people = detectIn(lm, img, { x: -x, y: -y, w: W + 2 * x, h: H + 2 * y })
  }
  // 아주 길쭉한 사진은 통째로 보면 사람이 너무 작아져요. 가운데 정사각형만 봐요.
  if (!people.length && Math.max(W / H, H / W) > 2) {
    const s = Math.min(W, H)
    people = detectIn(lm, img, { x: Math.round((W - s) / 2), y: Math.round((H - s) / 2), w: s, h: s })
  }
  return { width: W, height: H, people }
}

/** data URI → 다 읽힌 이미지 */
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('사진을 읽지 못했어요.'))
    img.src = src
  })
}
