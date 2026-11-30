// 확장이 상품 페이지에서 읽은 사이즈표·후기를 웹에서도 그대로 쓰기 위한 저장 형식. 이 브라우저 안(확장 저장소 → 같은 창 메시지)에서만 오가요.
// 순수 함수라 테스트할 수 있어요.
import { productUrlOfReviewPage } from './reviewPages.js'

export const SNAPSHOT_KEY = 'fitcheck.snapshots.v1'
export const SNAPSHOT_LIMIT = { products: 20, reviews: 200 }

/** 같은 상품 주소인지 비교하는 키: 광고 추적 값과 #은 빼고, 상품 번호가 들어갈 수 있는 다른 쿼리는 남겨요. */
export function snapshotKey(url) {
  try {
    const x = new URL(productUrlOfReviewPage(String(url)) || String(url))
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return null
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|gclid|fbclid|gf$|source$|ref$)/i.test(k)) x.searchParams.delete(k)
    x.searchParams.sort()
    return x.hostname.replace(/^(www|m)\./, '') + x.pathname.replace(/\/+$/, '') + x.search
  } catch {
    return null
  }
}

const hasChart = (c) => Array.isArray(c?.headers) && Array.isArray(c?.rows) && c.rows.length > 0 && c.rows.every(Array.isArray) && !!c.measures && typeof c.measures === 'object'
const cleanReviews = (list) => (Array.isArray(list) ? list : []).filter((r) => r && typeof r === 'object' && typeof r.text === 'string').slice(0, SNAPSHOT_LIMIT.reviews)

/** 분석한 상품 → 저장할 값. 사이즈표도 후기도 없으면 null. */
export function makeSnapshot(product, pageUrl, now = Date.now()) {
  const key = snapshotKey(pageUrl)
  const sizeChart = hasChart(product?.sizeChart) ? product.sizeChart : null
  const reviews = cleanReviews(product?.reviews)
  if (!key || (!sizeChart && !reviews.length)) return null
  return JSON.parse(JSON.stringify({ key, at: now, category: product.category, sizeChart, reviews }))
}

/** 새 값을 맨 앞에 넣어요. 같은 상품이면 이번에 못 읽은 사이즈표·더 적은 후기는 예전 것을 남겨요. */
export function putSnapshot(list, snap) {
  const all = Array.isArray(list) ? list : []
  const old = all.find((s) => s?.key === snap.key)
  const merged = old ? { ...snap, sizeChart: snap.sizeChart || old.sizeChart, reviews: snap.reviews.length >= (old.reviews?.length || 0) ? snap.reviews : old.reviews } : snap
  return [merged, ...all.filter((s) => s && s.key !== snap.key)].slice(0, SNAPSHOT_LIMIT.products)
}

export const findSnapshot = (list, url) => (Array.isArray(list) ? list : []).find((s) => s?.key && s.key === snapshotKey(url)) || null

/** 웹의 분석 상품에 확장이 읽은 값을 덮어써요: 사이즈표는 확장 것 그대로, 후기는 더 많이 읽은 쪽. */
export function mergeSnapshot(product, snap) {
  if (!snap) return product
  const sizeChart = hasChart(snap.sizeChart) ? snap.sizeChart : null
  const reviews = cleanReviews(snap.reviews)
  const useReviews = reviews.length > (product.reviews?.length || 0)
  if (!sizeChart && !useReviews) return product
  const notes = (product.notes || []).filter((n) => !(sizeChart && /사이즈표를 찾지 못/.test(n)) && !(useReviews && /리뷰가 들어 있지 않/.test(n)))
  const got = [sizeChart && '사이즈표', useReviews && `후기 ${reviews.length}건`].filter(Boolean).join('·')
  return {
    ...product,
    ...(sizeChart ? { sizeChart, category: snap.category || product.category } : {}),
    ...(useReviews ? { reviews } : {}),
    notes: [...notes, `크롬 확장이 이 상품 페이지에서 읽은 ${got}를 그대로 가져왔어요.`],
  }
}
