// 입어 보기 사진 한 장을 이 기기 안에서 분석하고 검사해요(브라우저 전용, 웹·모바일 공용). 사진은 어디로도 보내지 않아요.
import { detectPeople, loadImage } from './poseRuntime.js'
import { checkPhoto, imageStats } from './photoCheck.js'

const STATS_SIDE = 512
// 분석 기능을 받는 데 이보다 오래 걸리면 기다리지 않고 합성할 수 있게 해요. 분석이 끝나면 그 결과로 바꿔요.
export const INSPECT_WAIT_MS = 20000

// 핏 윤곽 자리에 보여줄 문장: 분석 기능을 못 불러왔을 때. 사진 탓이 아니에요
export const OFFLINE_NOTE = '핏 윤곽을 그리는 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요(처음 한 번 분석 모델을 받아요). 다시 연결되거나 사이즈를 누르면 다시 찾아요.'

function statsOf(img, width, height, landmarks) {
  try {
    const k = Math.min(1, STATS_SIDE / Math.max(width, height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(width * k))
    c.height = Math.max(1, Math.round(height * k))
    const ctx = c.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#fff' // 투명한 곳은 합성할 때처럼 밝은 배경으로 봐요
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(img, 0, 0, c.width, c.height)
    return imageStats(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, landmarks)
  } catch {
    return null // 픽셀을 못 읽으면 밝기·선명도는 보지 않아요
  }
}

/** 분석 기능을 못 불러왔을 때의 결과. retry: 다시 연결되면 다시 검사해요 */
export const notInspected = () => ({ check: checkPhoto({ unavailable: true }), pose: null, retry: true })

/**
 * src: 사진 data URI, category: 옷 종류
 * @returns {{ check, pose, retry }} pose: 입힐 사람 { landmarks, mask, maskW, maskH, width, height } 또는 null. 던지지 않아요
 */
export async function inspectPhoto(src, category) {
  let img
  try {
    img = await loadImage(src)
  } catch {
    return { check: checkPhoto({ broken: true }), pose: null, retry: false }
  }
  try {
    const { width, height, people } = await detectPeople(img)
    const first = checkPhoto({ width, height, people, category })
    const person = people[first.main] || null
    const check = checkPhoto({ width, height, people, category, stats: statsOf(img, width, height, person?.landmarks || null) })
    return { check, pose: person && { ...person, width, height }, retry: false }
  } catch {
    return notInspected()
  }
}
