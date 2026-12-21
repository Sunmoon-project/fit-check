// 개발 서버(vite)에 붙는 작은 API.
//   POST /api/product  { url }                          → 상품 페이지를 가져와 상품·사이즈표·리뷰 추출
//   POST /api/tryon    { personImage, garmentImage, category, garmentName?, maskImage? } → Hugging Face IDM-VTON 가상 피팅 (무료)
//                      maskImage: 고른 사이즈의 옷 자리 마스크 PNG(data URI). 주면 IDM-VTON의 자동 마스크 대신 써요.
//   POST /api/image-search { imageUrl }                 → 사진 역검색(외부 서비스, 설정이 있을 때만). 미검증: server/imageSearch.js
//   POST /api/price-search { q: '브랜드 상품명' }        → 네이버 쇼핑 검색 API로 쇼핑몰별 최저가(키가 있을 때만). server/priceSearch.js
//   GET  /api/status                                    → 서버 기능 사용 가능 여부와 사용하는 Space, imageSearch 켜짐 여부
// 키 없이도 동작해요. 선택 토큰(HF_TOKEN)과 사진 역검색 키(IMAGE_SEARCH_API_KEY)는 서버에만 있고 브라우저로 보내지 않습니다.
import { productUrlOfReviewPage } from '../src/lib/reviewPages.js'
import { safeFetchHtml, FetchError } from './safeFetch.js'
import { parseProductHtml } from './productParser.js'
import { createImageSearchService, ImageSearchError } from './imageSearch.js'
import { createPriceSearch, PriceSearchError } from './priceSearch.js'
import { runHfTryOn, isValidSpaceId, isTryOnSupported, selfHostOrigin, DEFAULT_SPACE } from './hfTryOn.js'

const MAX_BODY = 15 * 1024 * 1024 // 사진 두 장(data URI) 기준
// ZeroGPU 대기열이 길 수 있어요. 중간에 끊어도 Space의 작업은 취소되지 않고 쿼터를 쓰므로 넉넉히 기다려요.
const TRYON_TIMEOUT = 300000

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('요청이 너무 커요. 사진 크기를 줄여주세요.'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}'))
      } catch {
        reject(Object.assign(new Error('JSON 형식이 아니에요.'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

const isImageInput = (v) =>
  typeof v === 'string' && (/^data:image\/(png|jpe?g|webp);base64,/.test(v) || /^https:\/\//.test(v))

// 다른 사이트에서 몰래 보낸 POST를 막아요 (함께 쓰는 무료 GPU 쿼터 소모, 서버 대리 fetch 악용 방지).
// - Content-Type이 application/json이어야 해요. 그래야 브라우저가 preflight를 보내고, 다른 출처는 통과하지 못해요.
// - Origin 헤더가 있으면 이 서버의 주소(Host)와 같아야 해요. curl처럼 Origin이 없는 요청은 허용해요.
// - 웹/앱이 다른 주소에서 이 서버를 부를 때(모바일 앱, PWA 배포)는 allowedOrigins(ALLOWED_ORIGINS)에 적힌 출처만 추가로 허용해요.
export function checkPostRequest(headers = {}, allowedOrigins = []) {
  const type = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') return { status: 415, error: 'BAD_CONTENT_TYPE', message: 'JSON 요청만 받아요.' }
  const origin = headers.origin
  if (origin) {
    if (allowedOrigins.includes(origin)) return null
    let host = null
    try {
      host = new URL(origin).host
    } catch {
      // 잘못된 Origin은 아래에서 거절
    }
    if (!host || host !== headers.host) return { status: 403, error: 'FORBIDDEN_ORIGIN', message: '허용되지 않은 출처의 요청이에요.' }
  }
  return null
}

// "https://a.com, capacitor://localhost" → ['https://a.com', 'capacitor://localhost']
export function parseAllowedOrigins(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
}

async function handleProduct(req, res) {
  const { url } = await readJson(req)
  if (typeof url !== 'string' || url.length > 2000) return send(res, 400, { error: 'INVALID_URL', message: '상품 주소를 확인해주세요.' })
  try {
    // 후기 전체보기 주소가 와도 사이즈표가 있는 상품 메인 주소로 읽어요.
    const { html, finalUrl } = await safeFetchHtml(productUrlOfReviewPage(url.trim()) || url.trim())
    const product = parseProductHtml(html, finalUrl)
    if (!product) return send(res, 422, { error: 'NOT_PRODUCT', message: '상품 정보를 읽지 못했어요.' })
    return send(res, 200, { product })
  } catch (e) {
    if (e instanceof FetchError) return send(res, 502, { error: e.code, message: e.message })
    throw e
  }
}

async function handleTryOn(req, res, hf) {
  const body = await readJson(req)
  const { personImage, garmentImage, category, garmentName } = body
  // 'auto'는 우리 서버(TRYON_URL)가 있으면 Leffa(상의·아우터·하의·원피스), 없으면 무료 IDM-VTON(상의·아우터)이에요.
  const model = body.model === 'auto' ? (hf.selfUrl ? 'leffa' : 'idm') : body.model
  // IDM 전용: 고른 사이즈의 옷 자리 마스크(src/lib/fitMask.js, 흰색 = 다시 그릴 자리). 화면이 만든 PNG만 받아요(주소는 받지 않음).
  const maskImage = typeof body.maskImage === 'string' && /^data:image\/png;base64,/.test(body.maskImage) ? body.maskImage : undefined
  if (!isImageInput(personImage) || !isImageInput(garmentImage)) {
    return send(res, 400, { error: 'INVALID_IMAGE', message: '사진 형식을 확인해주세요 (PNG, JPG, WEBP).' })
  }
  // model: 'leffa'(상의·하의·원피스) | 'idm'(상의·아우터). 모르는 값은 예전처럼 IDM-VTON이에요.
  if (!isTryOnSupported(category, model)) {
    return send(res, 400, { error: 'UNSUPPORTED', message: model === 'leffa' ? 'AI 합성은 상의·아우터·하의·원피스만 지원해요.' : 'AI 합성은 상의·아우터만 지원해요. 무료 IDM-VTON Space는 상반신만 인식해요.' })
  }

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TRYON_TIMEOUT)
  try {
    const result = await runHfTryOn({
      personImage,
      garmentImage,
      category,
      garmentName: typeof garmentName === 'string' ? garmentName : undefined,
      space: hf.space,
      token: hf.token,
      signal: ctrl.signal,
      model,
      baseUrl: hf.selfUrl,
      maskImage,
    })
    return send(res, 200, result)
  } catch (e) {
    if (e.name === 'AbortError') {
      return send(res, 504, {
        error: 'TIMEOUT',
        message: 'AI 합성이 5분 넘게 걸려 기다리기를 멈췄어요. Space가 붐비는 중이에요. 다시 시도하면 무료 GPU 사용량을 한 번 더 쓰니 잠시 뒤에 눌러주세요.',
      })
    }
    if (e.status && e.code) return send(res, e.status, { error: e.code, message: e.message })
    throw e
  } finally {
    clearTimeout(timer)
  }
}

async function handleImageSearch(req, res, imageSearch) {
  const { imageUrl } = await readJson(req)
  try {
    const r = await imageSearch.search(imageUrl)
    return send(res, 200, { candidates: r.candidates, pages: r.pages })
  } catch (e) {
    if (e instanceof ImageSearchError) return send(res, e.status, { error: e.code, message: e.message })
    throw e
  }
}

async function handlePriceSearch(req, res, priceSearch) {
  const { q } = await readJson(req)
  try {
    return send(res, 200, await priceSearch.search(q))
  } catch (e) {
    if (e instanceof PriceSearchError) return send(res, e.status, { error: e.code, message: e.message })
    throw e
  }
}

// connect 방식 미들웨어. Vite 플러그인(개발), 프로덕션 서버(server/start.js), 독립 서버(server/standalone.js)가 모두 이걸 써요.
export function createApiMiddleware(env = {}, opts = {}) {
  let space = env.HF_SPACE || DEFAULT_SPACE
  if (!isValidSpaceId(space)) {
    console.warn(`[api] HF_SPACE 형식이 올바르지 않아 기본값(${DEFAULT_SPACE})을 써요.`)
    space = DEFAULT_SPACE
  }
  const hf = { space, token: env.HF_TOKEN || '', selfUrl: selfHostOrigin(env.TRYON_URL) || '' }
  if (env.TRYON_URL && !hf.selfUrl) console.warn('[api] TRYON_URL 형식이 올바르지 않아 쓰지 않아요 (예: http://gpu-host:7860).')
  const imageSearch = opts.imageSearch || createImageSearchService(env)
  const priceSearch = opts.priceSearch || createPriceSearch(env)
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS)
  return async (req, res, next) => {
    const path = (req.url || '').split('?')[0]
    if (!path.startsWith('/api/')) return next()
    // 허용 목록에 있는 다른 출처(모바일 앱 등)에만 CORS 헤더를 붙여요. 그 외에는 브라우저가 응답을 막아요.
    const origin = req.headers.origin
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        res.setHeader('Access-Control-Max-Age', '600')
        res.statusCode = 204
        return res.end()
      }
    }
    try {
      if (path === '/api/status' && req.method === 'GET') return send(res, 200, { tryon: true, provider: hf.selfUrl ? 'self-hosted' : 'huggingface', space, token: Boolean(hf.token), selfHosted: Boolean(hf.selfUrl), ...imageSearch.status(), ...priceSearch.status() })
      if (req.method === 'POST') {
        const bad = checkPostRequest(req.headers, allowedOrigins)
        if (bad) return send(res, bad.status, { error: bad.error, message: bad.message })
      }
      if (path === '/api/product' && req.method === 'POST') return await handleProduct(req, res)
      if (path === '/api/tryon' && req.method === 'POST') return await handleTryOn(req, res, hf)
      if (path === '/api/price-search' && req.method === 'POST') return await handlePriceSearch(req, res, priceSearch)
      if (path === '/api/image-search' && req.method === 'POST') return await handleImageSearch(req, res, imageSearch)
      return send(res, 404, { error: 'NOT_FOUND' })
    } catch (e) {
      console.error('[api]', e)
      return send(res, e.status || 500, { error: 'SERVER', message: e.status ? e.message : '서버 오류가 났어요.' })
    }
  }
}

export function fitCheckApi(env, opts = {}) {
  const middleware = createApiMiddleware(env, opts)
  return {
    name: 'fit-check-api',
    middleware, // server/start.js(프로덕션·Docker)에서 Vite 없이 씀
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}
