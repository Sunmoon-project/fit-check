// 가격 검색: 브랜드·상품명으로 네이버 쇼핑 검색 API(공식, 무료 하루 25,000회)를 불러 쇼핑몰별 최저가를 모아요.
// 키(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET)는 서버에서만 읽고 응답·오류·로그에 넣지 않아요. 키가 없으면 꺼져 있어요.
const ENDPOINT = 'https://openapi.naver.com/v1/search/shop.json'
const TIMEOUT = 8000

export class PriceSearchError extends Error {
  constructor(code, status, message) {
    super(message)
    this.code = code
    this.status = status
  }
}

const clean = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()

/** 네이버 쇼핑 결과 → 쇼핑몰별 최저가 한 줄씩, 싼 순서. 중고·단종·판매예정(productType 4~12)은 빼요. */
export function toPriceRows(items = []) {
  const byMall = new Map()
  for (const it of items) {
    const type = Number(it.productType)
    if (type && type > 3) continue
    const price = Number(it.lprice)
    if (!Number.isFinite(price) || price <= 0) continue
    const link = String(it.link || '')
    if (!/^https:\/\//i.test(link)) continue
    const mall = clean(it.mallName) || '네이버'
    const row = { mall, name: clean(it.title), url: link, image: /^https:\/\//i.test(it.image || '') ? it.image : '', price, brand: clean(it.brand) }
    const cur = byMall.get(mall)
    if (!cur || price < cur.price) byMall.set(mall, row)
  }
  return [...byMall.values()].sort((a, b) => a.price - b.price)
}

export function createPriceSearch(env = {}, fetchImpl = globalThis.fetch) {
  const id = env.NAVER_CLIENT_ID || ''
  const secret = env.NAVER_CLIENT_SECRET || ''
  const enabled = Boolean(id && secret)
  return {
    status: () => ({ priceSearch: enabled }),
    async search(query) {
      const q = String(query ?? '').replace(/\s+/g, ' ').trim()
      if (q.length < 2 || q.length > 100) throw new PriceSearchError('BAD_QUERY', 400, '브랜드와 상품명을 2~100자로 입력해 주세요.')
      if (!enabled) throw new PriceSearchError('DISABLED', 503, '가격 검색이 아직 설정되지 않았어요. 서버에 네이버 검색 API 키를 넣어 주세요.')
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), TIMEOUT)
      let res
      try {
        res = await fetchImpl(`${ENDPOINT}?${new URLSearchParams({ query: q, display: '40', sort: 'sim' })}`, {
          headers: { 'X-Naver-Client-Id': id, 'X-Naver-Client-Secret': secret },
          signal: ctl.signal,
        })
      } catch {
        throw new PriceSearchError('UPSTREAM', 502, '가격 검색 서비스에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.')
      } finally {
        clearTimeout(timer)
      }
      if (res.status === 429) throw new PriceSearchError('QUOTA', 429, '오늘 쓸 수 있는 가격 검색 횟수를 다 썼어요. 내일 다시 해 주세요.')
      if (!res.ok) throw new PriceSearchError('UPSTREAM', 502, '가격 검색 서비스가 응답하지 않았어요. 잠시 뒤 다시 해 주세요.')
      const data = await res.json().catch(() => ({}))
      return { query: q, rows: toPriceRows(data.items) }
    },
  }
}
