// 상품 페이지 HTML에서 상품 정보·사이즈표·리뷰를 뽑아냅니다.
// 사이트마다 구조가 달라서, 표준 메타데이터(JSON-LD, Open Graph)와 HTML 표를 일반적인 규칙으로 읽습니다.
// 리뷰를 자바스크립트로 따로 불러오는 사이트는 여기서 리뷰를 못 가져올 수 있어요.
import { extractPrices } from '../src/lib/priceInfo.js'
import { SITE_ONLY_NAME_RE } from '../src/lib/pageParser.js'
import * as cheerio from 'cheerio'
import { classifyCategory, ldCategoryHints, categoryInfo } from '../src/lib/categoryClassifier.js'
import { guessCategory, buildSizeChart, parseReviewText, CATEGORY_EMOJI } from '../src/lib/productCore.js'

export { guessCategory, parseReviewText }

// ---------- 사이즈표 ----------
function tableToRows($, table) {
  const rows = []
  $(table)
    .find('tr')
    .each((_, tr) => {
      const cells = []
      $(tr)
        .find('th,td')
        .each((__, c) => cells.push($(c).text().replace(/\s+/g, ' ').trim()))
      if (cells.length) rows.push(cells)
    })
  return rows
}

export function parseSizeChart($, category) {
  const rowsList = []
  $('table').each((_, table) => {
    rowsList.push(tableToRows($, table))
  })
  return buildSizeChart(rowsList, category)
}

// ---------- JSON-LD ----------
function collectJsonLd($) {
  const out = []
  $('script[type="application/ld+json"]').each((_, s) => {
    try {
      const data = JSON.parse($(s).contents().text())
      const stack = Array.isArray(data) ? [...data] : [data]
      while (stack.length) {
        const n = stack.pop()
        if (!n || typeof n !== 'object') continue
        out.push(n)
        if (Array.isArray(n['@graph'])) stack.push(...n['@graph'])
      }
    } catch {
      /* 깨진 JSON-LD는 무시 */
    }
  })
  return out
}

function isType(node, type) {
  const t = node['@type']
  return Array.isArray(t) ? t.includes(type) : t === type
}

function first(v) {
  return Array.isArray(v) ? v[0] : v
}

// JSON-LD image 는 문자열·배열·ImageObject({url} 또는 {contentUrl}) 모두 올 수 있어요.
// (29CM 는 [{"@type":"ImageObject","contentUrl":...}] 라 예전에는 객체가 그대로 남아 사진이 null 이 됐어요.)
function ldImageUrl(v) {
  for (const x of Array.isArray(v) ? v : [v]) {
    const u = typeof x === 'string' ? x : x?.url || x?.contentUrl
    if (typeof u === 'string' && u.trim()) return u.trim()
  }
  return null
}

function formatPrice(offer) {
  const o = first(offer)
  if (!o) return null
  const p = o.price ?? o.lowPrice
  if (p == null) return null
  const n = Number(p)
  if (Number.isNaN(n)) return String(p)
  return (o.priceCurrency && o.priceCurrency !== 'KRW' ? o.priceCurrency + ' ' : '') + n.toLocaleString('ko-KR') + (o.priceCurrency && o.priceCurrency !== 'KRW' ? '' : '원')
}

// '//cdn…'·상대 경로를 절대 주소로, http 는 https 로 올려요 (혼합 콘텐츠 차단 방지). 그 밖의 형식은 버려요.
function safeImageUrl(image, pageUrl) {
  if (typeof image !== 'string') return null
  try {
    const u = new URL(image, pageUrl)
    if (u.protocol === 'http:') u.protocol = 'https:'
    return u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

// ---------- 전체 ----------
export function parseProductHtml(html, pageUrl) {
  const $ = cheerio.load(html)
  const meta = (p) => $(`meta[property="${p}"]`).attr('content') || $(`meta[name="${p}"]`).attr('content') || null
  const ld = collectJsonLd($)
  const product = ld.find((n) => isType(n, 'Product')) || null
  const notes = []

  // 쇼핑몰 이름뿐인 제목('[W CONCEPT]')은 건너뛰어요 (확장과 같은 규칙)
  const name = [product?.name, meta('og:title'), $('h1').first().text(), $('title').text()].map((x) => String(x || '').replace(/\s+/g, ' ').trim()).find((x) => x && !SITE_ONLY_NAME_RE.test(x)) || ''
  // 후보를 차례로 정규화해서 쓸 수 있는 첫 주소를 써요 (JSON-LD 가 data:·javascript: 자리표시자여도 og:image 로 넘어가요)
  const imageCandidates = [ldImageUrl(product?.image), meta('og:image:secure_url'), meta('og:image'), meta('twitter:image')]
  const price = formatPrice(product?.offers) || (meta('product:price:amount') ? Number(meta('product:price:amount')).toLocaleString('ko-KR') + '원' : null)
  const mall = meta('og:site_name') || new URL(pageUrl).hostname.replace(/^www\./, '')

  // 같은 분류 함수(근거 점수 합산)를 확장·웹과 함께 써요.
  const headers = []
  $('table').each((_, t) => headers.push(...tableToRows($, t).slice(0, 1).flat().slice(0, 12)))
  const classifyInput = { name, ...ldCategoryHints(ld), headers }
  const auto = classifyCategory(classifyInput)
  const preCategory = auto.category
  const sizeChart = parseSizeChart($, preCategory)
  const category = sizeChart?.category || preCategory
  const cls = sizeChart && sizeChart.category !== auto.category ? classifyCategory({ ...classifyInput, chartCategory: sizeChart.category }) : auto
  if (!sizeChart) notes.push('페이지에서 사이즈표를 찾지 못했어요. 사이즈표가 이미지로 올라간 사이트가 많아요.')

  const sizeLabels = sizeChart ? sizeChart.rows.map((r) => r[0]) : []
  const rawReviews = []
  for (const n of [product, ...ld.filter((x) => isType(x, 'Review'))]) {
    if (!n) continue
    const list = isType(n, 'Review') ? [n] : Array.isArray(n.review) ? n.review : n.review ? [n.review] : []
    rawReviews.push(...list)
  }
  const reviews = rawReviews
    .map((r, i) => {
      const text = String(r.reviewBody || r.description || '').replace(/\s+/g, ' ').trim().slice(0, 500)
      if (!text) return null
      const parsed = parseReviewText(text, sizeLabels)
      return {
        id: i + 1,
        nick: String(first(r.author)?.name || first(r.author) || '구매자').slice(0, 20),
        rating: Number(r.reviewRating?.ratingValue) || null,
        text,
        ...parsed,
      }
    })
    .filter(Boolean)
  if (reviews.length === 0) notes.push('페이지에 리뷰가 들어 있지 않았어요. 리뷰를 따로 불러오는 사이트는 아직 지원하지 않아요.')

  const rating = product?.aggregateRating
    ? { value: Number(product.aggregateRating.ratingValue) || null, count: Number(product.aggregateRating.reviewCount || product.aggregateRating.ratingCount) || null }
    : null

  if (!name) return null
  // 가격: 화면 글 줄(글 조각 순서)과 JSON-LD로 읽어요. 서버가 받은 HTML에 가격 글이 없으면 JSON-LD 값만 써요.
  const lines = []
  $('body').find('*').contents().each((_, n) => {
    if (n.type === 'text' && lines.length < 4000) {
      const t = String(n.data || '').replace(/\s+/g, ' ').trim()
      if (t && !['script', 'style', 'noscript'].includes(n.parent?.name)) lines.push(t)
    }
  })
  const ldOffer = first(product?.offers)
  const prices = extractPrices({ lines, name, ldPrice: Number(ldOffer?.price ?? ldOffer?.lowPrice) || Number(meta('product:price:amount')) || null })
  return {
    url: pageUrl,
    source: 'live',
    mall,
    name: name.slice(0, 120),
    // 가격 비교 검색어용 브랜드 이름 (JSON-LD → 상품 메타 태그)
    brand: String((typeof product?.brand === 'string' ? product.brand : product?.brand?.name) || meta('product:brand') || '').trim().slice(0, 40),
    category,
    categoryConfidence: cls.category === category ? cls.confidence : 'low',
    categoryEvidence: categoryInfo({ ...cls, category }).evidence,
    categoryCandidates: cls.candidates,
    price,
    prices: prices.best ? prices : null,
    image: imageCandidates.map((c) => safeImageUrl(c, pageUrl)).find(Boolean) || null,
    emoji: CATEGORY_EMOJI[category],
    rating,
    sizeChart: sizeChart ? { unit: sizeChart.unit, headers: sizeChart.headers, rows: sizeChart.rows, measures: sizeChart.measures } : null,
    reviews,
    notes,
  }
}
