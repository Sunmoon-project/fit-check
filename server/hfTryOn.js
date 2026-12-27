// Hugging Face Space(IDM-VTON) 가상 피팅. Gradio HTTP API를 fetch, FormData, Blob만으로 호출해요.
// 서버(Node 18+)와 모바일 앱의 '입어 보기' 화면(WebView)에서 같은 코드를 써요(hf.space는 다른 출처 요청을 허용해요).
//   1) GET  {base}/config                     → api_prefix 확인 (Gradio 5는 '/gradio_api', Gradio 4는 없음)
//   2) POST {base}{prefix}/upload             → data URI 사진을 Space에 올리고 서버 경로를 받음
//   3) POST {base}{prefix}/call/tryon         → { event_id }
//   4) GET  {base}{prefix}/call/tryon/{id}    → SSE로 결과(FileData) 수신
//   5) 결과 이미지를 내려받아 data URI로 돌려줌 (브라우저는 hf.space에 접속하지 않고, 링크 만료도 없음)
//      결과 주소는 Space 자신의 주소(origin)일 때만 내려받아요. 토큰도 그 주소로만 보내요.
// 우리 서버에 직접 올린 Leffa(TRYON_URL)를 쓰면 같은 Gradio API를 그 주소로 불러요(토큰·쿼터 제한 없음, 설정은 docs/self-host-tryon.md).
// 토큰(HF_TOKEN)은 선택이에요. 없어도 무료 ZeroGPU 쿼터로 동작하고, 있으면 하루 쿼터가 늘어나요.

import { outerKindOf } from '../src/lib/outerKind.js'

export const DEFAULT_SPACE = 'yisol/IDM-VTON'
// 같은 IDM-VTON /tryon API를 쓰는 Space 목록 (기본 Space가 잠들었거나 붐빌 때 HF_SPACE로 바꿔 쓸 수 있어요)
export const KNOWN_SPACES = ['yisol/IDM-VTON', 'John6666/IDM-VTON', 'LPDoctor/IDM-VTON-demo', 'jjlealse/IDM-VTON']

// 공개 IDM-VTON Space의 자동 마스크는 상반신('upper_body')만 칠해요. 그래서 상의·아우터만 지원하고,
// 하의·원피스는 다리를 그대로 둔 채 상체만 다시 그리게 되므로 받지 않아요.
export const TRYON_CATEGORIES = ['top', 'outer']

// 쓸 수 있는 무료 모델. Leffa(franciszzj/Leffa, Gradio 5)는 상의·하의·원피스를 모두 지원하고 결과가 더 자연스러운 편이에요.
// 둘 다 Hugging Face 무료 ZeroGPU Space라 하루 사용량 제한이 있어요. 함수 기본값은 예전과 같은 IDM-VTON이에요.
export const TRYON_MODELS = {
  leffa: { label: 'Leffa', space: 'franciszzj/Leffa', categories: ['top', 'outer', 'bottom', 'dress'] },
  idm: { label: 'IDM-VTON', space: null, categories: TRYON_CATEGORIES },
}
export const resolveTryOnModel = (m) => (typeof m === 'string' && Object.hasOwn(TRYON_MODELS, m) ? m : 'idm')
export const isTryOnSupported = (category, model = 'idm') => category == null || TRYON_MODELS[resolveTryOnModel(model)].categories.includes(category)
// Leffa 입력: 옷 종류와 그에 맞는 체크포인트 (viton_hd는 상의 전용, dress_code는 상의·하의·원피스)
// 롱코트·롱패딩처럼 긴 아우터(총장 비율 0.5 이상)는 상체 마스크로 입히면 짧게 합성돼요: 전신 길이 체크포인트('dresses')로 그려요.
export const isLongOuter = (garmentName) => (outerKindOf(garmentName || '', 'outer')?.ratio ?? 0) >= 0.5
const LEFFA_GARMENT = { top: ['viton_hd', 'upper_body'], outer: ['viton_hd', 'upper_body'], bottom: ['dress_code', 'lower_body'], dress: ['dress_code', 'dresses'] }
// 옷 설명은 SDXL의 영어 CLIP 프롬프트("model is wearing ...")로 들어가요. 한글 상품명은 거의 도움이 안 돼서
// 영어(ASCII) 이름일 때만 쓰고, 아니면 카테고리별 영어 문구를 써요.
const GARMENT_DESC = { top: 'a top', outer: 'an outer jacket' }
const MAX_REDIRECTS = 2
const DENOISE_STEPS = 30
const SEED = 42
const CACHE_MAX = 20
const LOG_MAX = 300

// 자체 호스팅 주소(TRYON_URL): http(s) 출처만 받아요. 경로·쿼리는 버려요.
export function selfHostOrigin(url) {
  try {
    const u = new URL(String(url || '').trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null
  } catch {
    return null
  }
}

export const isValidSpaceId = (id) => typeof id === 'string' && /^[\w.-]+\/[\w.-]+$/.test(id)

export const spaceBaseUrl = (id) => `https://${id.toLowerCase().replace(/[/._]/g, '-')}.hf.space`

// Gradio SSE 본문을 [{ event, data }]로 나눠요. data는 JSON이면 파싱하고, 아니면 문자열 그대로 둬요.
export function parseSse(text) {
  const events = []
  for (const block of String(text || '').split(/\r?\n\r?\n/)) {
    let event = 'message'
    const lines = []
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) lines.push(line.slice(5).replace(/^ /, ''))
    }
    if (!lines.length && event === 'message') continue
    const raw = lines.join('\n')
    let data = raw
    try {
      data = JSON.parse(raw)
    } catch {
      // JSON이 아니면 문자열 그대로
    }
    events.push({ event, data })
  }
  return events
}

// 같은 입력으로 다시 누르면 쿼터를 쓰지 않도록 최근 결과를 메모리에 보관해요.
const cache = new Map()
export function clearTryOnCache() {
  cache.clear()
}

function hfError(status, code, message) {
  return Object.assign(new Error(message), { status, code })
}

const logUpstream = (what, detail) => console.error(`[tryon] ${what}`, String(detail ?? '').slice(0, LOG_MAX))

// 업스트림 오류(HTTP 상태 + 본문 또는 SSE 오류 메시지)를 한국어 안내로 바꿔요.
function mapUpstreamError(status, text, hasToken) {
  const t = String(text || '')
  if (status === 429 || /quota|GPU.*(limit|exceed)/i.test(t)) {
    return hfError(
      429,
      'QUOTA',
      '오늘 쓸 수 있는 무료 GPU 시간을 다 썼어요. 내일 다시 시도하거나, .env에 무료 HF_TOKEN을 넣으면 쿼터가 늘어나요.',
    )
  }
  if ((status === 401 || status === 403) && hasToken) {
    return hfError(502, 'BAD_TOKEN', 'HF 토큰이 올바르지 않아요. .env의 HF_TOKEN을 확인해주세요.')
  }
  if (status === 404 || status === 503 || /sleep|paused|building|starting|not found/i.test(t)) {
    return hfError(
      503,
      'SPACE_UNAVAILABLE',
      'Hugging Face Space가 지금 쉬고 있거나 준비 중이에요. 잠시 후 다시 시도하거나 .env의 HF_SPACE로 다른 Space를 지정해보세요.',
    )
  }
  return hfError(502, 'TRYON_FAILED', 'AI가 이유를 알려 주지 않고 합성을 멈췄어요. 사진 문제가 아닐 수 있으니 잠시 뒤 다시 해 주세요.')
}

function parseDataUri(uri) {
  const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(uri)
  if (!m) return null
  try {
    return { mime: m[1], buffer: Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)) }
  } catch {
    return null
  }
}

function toBase64(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

// 캐시 키. crypto.subtle이 없으면(보안 출처가 아닌 화면) 캐시를 쓰지 않아요.
async function sha256Hex(text) {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return null
  const d = await subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' }

const fileData = (path, origName, url) => ({ path, ...(url ? { url } : {}), orig_name: origName, meta: { _type: 'gradio.FileData' } })

export function garmentDescription(category, garmentName) {
  const name = typeof garmentName === 'string' ? garmentName.trim().slice(0, 100) : ''
  if (name && /^[\x20-\x7e]+$/.test(name)) return name
  return GARMENT_DESC[category] || GARMENT_DESC.top
}

const originOf = (url) => {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

export async function runHfTryOn({
  personImage,
  garmentImage,
  category,
  garmentName,
  space = DEFAULT_SPACE,
  token = '',
  fetchImpl = fetch,
  signal,
  model: modelId = 'idm',
  baseUrl = '', // 자체 호스팅 Leffa 주소(TRYON_URL). 있으면 Leffa를 Hugging Face 대신 이 주소로 불러요.
  maskImage, // IDM-VTON 전용: 옷을 입힐 자리(흰색)·나머지(검정) 마스크. 주면 자동 마스크 대신 이걸 써요.
} = {}) {
  const which = resolveTryOnModel(modelId)
  if (!isTryOnSupported(category, which)) {
    throw hfError(400, 'UNSUPPORTED', which === 'leffa'
      ? 'AI 합성은 상의·아우터·하의·원피스만 지원해요.'
      : '가상 피팅은 상의·아우터만 할 수 있어요.')
  }
  const selfBase = which === 'leffa' ? selfHostOrigin(baseUrl) : null
  if (which === 'leffa') {
    space = TRYON_MODELS.leffa.space
    // 운영자가 HF_SPACE로 고르지 않은 제3자 Space라서 HF_TOKEN을 보내지 않아요 (토큰 노출 방지).
    token = ''
  }
  const garmentDesc = garmentDescription(category, garmentName)
  const model = selfBase ? `${TRYON_MODELS[which].label} (자체 서버)` : `${TRYON_MODELS[which].label} (Hugging Face ${space})`
  const key = await sha256Hex([which, selfBase || space, category, garmentDesc, personImage, garmentImage, maskImage || '', isLongOuter(garmentName) ? 'long' : ''].join('\n'))
  const hit = key && cache.get(key)
  if (hit) return { ...hit, cached: true }

  const base = selfBase || spaceBaseUrl(space)
  const auth = token ? { Authorization: `Bearer ${token}` } : {}
  const hasToken = Boolean(token)

  // 모든 요청에 같은 인증 헤더와 중단 신호를 붙이고, 연결 실패는 HF_UNREACHABLE로 바꿔요.
  async function hf(url, opts = {}) {
    try {
      return await fetchImpl(url, { ...opts, signal, headers: { ...auth, ...(opts.headers || {}) } })
    } catch (e) {
      if (e?.name === 'AbortError') throw e
      logUpstream('연결 실패', e?.cause?.code || e?.message)
      throw hfError(502, 'HF_UNREACHABLE', 'Hugging Face 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.')
    }
  }

  async function failFrom(r, what) {
    const text = await r.text().catch(() => '')
    logUpstream(`${what} ${r.status}`, text)
    return mapUpstreamError(r.status, text, hasToken)
  }

  // 1) api_prefix
  const cfgRes = await hf(`${base}/config`)
  if (!cfgRes.ok) throw await failFrom(cfgRes, 'config')
  const config = await cfgRes.json().catch(() => null)
  if (!config) throw mapUpstreamError(503, 'config not json', hasToken)
  const prefix = typeof config.api_prefix === 'string' && /^(\/[\w-]+)*$/.test(config.api_prefix) ? config.api_prefix : ''
  const api = `${base}${prefix}`

  // 2) 이미지 준비: data URI는 업로드, https 주소는 Space가 직접 내려받게 넘겨요.
  async function toFileData(image, name) {
    if (/^https:\/\//i.test(image)) return fileData(image, `${name}.jpg`, image)
    const parsed = parseDataUri(image)
    if (!parsed) throw hfError(400, 'INVALID_IMAGE', '사진 형식을 확인해주세요 (PNG, JPG, WEBP).')
    const filename = `${name}.${EXT[parsed.mime] || 'jpg'}`
    const form = new FormData()
    form.append('files', new Blob([parsed.buffer], { type: parsed.mime }), filename)
    const r = await hf(`${api}/upload`, { method: 'POST', body: form })
    if (!r.ok) throw await failFrom(r, 'upload')
    const paths = await r.json().catch(() => null)
    if (!Array.isArray(paths) || typeof paths[0] !== 'string') {
      logUpstream('upload 응답 이상', JSON.stringify(paths))
      throw mapUpstreamError(502, '', hasToken)
    }
    return fileData(paths[0], filename)
  }
  const personFD = await toFileData(personImage, 'person')
  const garmentFD = await toFileData(garmentImage, 'garment')
  const maskFD = which === 'idm' && maskImage ? await toFileData(maskImage, 'mask') : null

  // 3) 작업 시작
  //   IDM-VTON /tryon: 사람 ImageEditor, 옷, 옷 설명, 자동 마스크, 자동 크롭, 단계 수, 시드
  //   Leffa /leffa_predict_vt: 사람, 옷, 참조 가속, 단계 수, 가이던스, 시드, 체크포인트, 옷 종류, 다시 그리기
  const endpoint = which === 'leffa' ? 'leffa_predict_vt' : 'tryon'
  const [vtModel, vtGarment] = category === 'outer' && isLongOuter(garmentName) ? LEFFA_GARMENT.dress : LEFFA_GARMENT[category] || LEFFA_GARMENT.top
  const data = which === 'leffa'
    ? [personFD, garmentFD, 'False', DENOISE_STEPS, 2.5, SEED, vtModel, vtGarment, 'False']
    : [{ background: personFD, layers: maskFD ? [maskFD] : [], composite: null }, garmentFD, garmentDesc, !maskFD, false, DENOISE_STEPS, SEED]
  const callRes = await hf(`${api}/call/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  })
  if (!callRes.ok) throw await failFrom(callRes, 'call')
  const { event_id: eventId } = (await callRes.json().catch(() => null)) || {}
  if (typeof eventId !== 'string' || !/^[\w-]+$/.test(eventId)) {
    logUpstream('event_id 없음', eventId)
    throw mapUpstreamError(502, '', hasToken)
  }

  // 4) 결과 수신 (SSE). 대기열이 길면 여기서 오래 기다려요.
  const sseRes = await hf(`${api}/call/${endpoint}/${eventId}`, { headers: { Accept: 'text/event-stream' } })
  if (!sseRes.ok) throw await failFrom(sseRes, 'result')
  const events = parseSse(await sseRes.text())
  const errorEvent = events.find((e) => e.event === 'error')
  if (errorEvent) {
    const detail = typeof errorEvent.data === 'string' ? errorEvent.data : JSON.stringify(errorEvent.data)
    logUpstream('Space 오류', detail)
    // Leffa Space는 토큰 없는 요청을 이유 없이(null) 거절해요 (2026-11 확인). 제3자 Space라 토큰은 보내지 않아요.
    if (which === 'leffa' && errorEvent.data == null) {
      throw hfError(502, 'LEFFA_REJECTED', 'Leffa Space가 요청을 거절했어요(로그인하지 않은 요청을 막는 것으로 보여요). IDM-VTON으로 합성해 보세요.')
    }
    throw mapUpstreamError(200, detail, hasToken)
  }
  const complete = events.find((e) => e.event === 'complete')
  const out = Array.isArray(complete?.data) ? complete.data[0] : null
  const outPath = out && (out.url || out.path)
  if (!outPath) {
    logUpstream('결과 없음', JSON.stringify(events.map((e) => e.event)))
    throw hfError(502, 'TRYON_FAILED', '합성 결과가 비어 있어요.')
  }
  // Space가 준 주소는 믿지 않아요. 절대 주소는 Space 자신의 주소일 때만 쓰고, 아니면 path로 직접 만들어요.
  // (다른 호스트로 토큰이 새거나, 서버가 엉뚱한 주소를 대신 내려받는 일을 막아요)
  let resultUrl = null
  if (/^https:\/\//i.test(out.url || '') && originOf(out.url) === base) resultUrl = out.url
  else if (typeof out.path === 'string' && out.path && !/^[a-z][\w+.-]*:/i.test(out.path)) resultUrl = `${api}/file=${out.path}`
  if (!resultUrl || originOf(resultUrl) !== base) {
    logUpstream('결과 주소 거절', out.url || out.path)
    throw hfError(502, 'TRYON_FAILED', '합성 결과를 받아오지 못했어요. 다시 시도해주세요.')
  }

  // 5) 결과를 data URI로 바꿔요. 같은 Space 안의 리디렉션만 따라가고, 실패하면 오류로 알려요.
  const downloadFailed = () => hfError(502, 'TRYON_FAILED', '합성 결과 이미지를 받아오지 못했어요. 다시 시도해주세요.')
  let r = null
  for (let hop = 0; ; hop++) {
    r = await hf(resultUrl, { redirect: 'manual' })
    // 브라우저는 리디렉션 주소를 보여 주지 않아요(opaqueredirect): 따라가게 두고 마지막 주소가 Space인지 봐요.
    if (r.type === 'opaqueredirect') {
      r = await hf(resultUrl)
      if (r.url && originOf(r.url) !== base) {
        logUpstream('결과 리디렉션 거절', r.url)
        throw downloadFailed()
      }
      break
    }
    if (r.status < 300 || r.status >= 400) break
    const next = r.headers.get('location')
    let nextUrl = null
    try {
      nextUrl = next ? new URL(next, resultUrl).href : null
    } catch {
      // 잘못된 Location은 아래에서 거절
    }
    if (hop >= MAX_REDIRECTS || !nextUrl || originOf(nextUrl) !== base) {
      logUpstream(`결과 리디렉션 거절 ${r.status}`, next)
      throw downloadFailed()
    }
    resultUrl = nextUrl
  }
  if (!r.ok) {
    logUpstream(`결과 다운로드 ${r.status}`, '')
    throw downloadFailed()
  }
  let buf
  try {
    buf = new Uint8Array(await r.arrayBuffer())
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    logUpstream('결과 다운로드 끊김', e?.message)
    throw downloadFailed()
  }
  const type = (r.headers.get('content-type') || 'image/png').split(';')[0].trim()
  const image = `data:${type.startsWith('image/') ? type : 'image/png'};base64,${toBase64(buf)}`

  // maskApplied: 우리가 준 마스크로 그렸는지(IDM-VTON만). 화면이 '치수 반영' 문구를 이 값으로 정해요.
  const result = { image, model, maskApplied: Boolean(maskFD) }
  if (key) cache.set(key, result)
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  return result
}
