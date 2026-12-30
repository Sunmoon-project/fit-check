// 순수 로직 스모크 테스트 (의존성 없음): node scripts/smoke.mjs
import assert from 'node:assert/strict'
import { BODY_FIELDS } from '../src/data/measurements.js'
import { estimateBody } from '../src/lib/bodyEstimate.js'
import {
  partVerdicts,
  recommendSize,
  generateFitComment,
  computeCalibration,
  bodyValuesForProfile,
  describeEvidence,
  CONFIDENCE_LABEL,
} from '../src/lib/fitEngine.js'
import {
  parseCsv,
  parseRows,
  mergeMapping,
  normalizeGender,
  normalizeBodyRow,
  normalizeBodyRows,
  errorStats,
  evaluateBody,
  fitLinear,
} from './lib/bodyMetrics.mjs'
import { PRODUCTS } from '../src/data/mockData.js'
import { edgeAverageColor } from '../src/lib/imageTools.js'
import { parseReviewText, analyzeSizeCharts, stripColumnNumbers, buildSizeChart, mapHeader } from '../src/lib/productCore.js'
import { parseProductHtml } from '../server/productParser.js'
import { setRectProvider, readOptionLabels, parsePage, isProductPage, splitSentences, extractCardView, parseGender } from '../src/lib/pageParser.js'
import { analyzePage, manualChartRows } from '../src/lib/extAnalyze.js'
import { collectDiagnostics, diagnosticLines, formatReport, REPORT_MAX } from '../src/lib/diagnose.js'
import { buildExportEnvelope, buildUsedExportEnvelope, parseEnvelopeData, parseImportText, sanitizeItem, addImportedItem, LIMITS as IMPORT_LIMITS } from '../src/lib/wardrobeImport.js'
import {
  SYNC_QUEUE_KEY, WEB_APP_ORIGINS, BRIDGE_MATCHES, QUEUE_MAX, QUEUE_TTL_MS, isAllowedPage, postTargetOrigin, isTrustedMessage, enqueue, pruneQueue, removeAcked,
  makeDeliverMessage, makeAckMessage, makeReadyMessage, parseDeliverMessage, parseAckMessage, isReadyMessage, applyDelivery, newQueueId, syncNotice,
} from '../src/lib/wardrobeSync.js'
import { connectExtensionSync } from '../src/lib/syncClient.js'
import { compareSizes, MEASURE_ONLY_LABEL } from '../src/lib/sizeCompare.js'
import { summarizeSizeChart, NO_CHART_MESSAGE } from '../src/lib/sizeSummary.js'
import { buildProfile, isUsableProfile } from '../src/lib/extProfile.js'
import { fakeDocument } from './lib/cheerioDom.mjs'
import { checkManifest } from './checkExtension.mjs'
import { findUndeclared } from './checkGlobals.mjs'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve as resolvePath } from 'node:path'
import vm from 'node:vm'
import { build as viteBuild } from 'vite'
import { findSimilar, describeDiff, categoryGroup, makeWardrobeItem } from '../src/lib/wardrobe.js'
import { isPrivateIp, decodeHtml, safeLookup } from '../server/safeFetch.js'
import { checkPostRequest, parseAllowedOrigins, createApiMiddleware } from '../server/api.js'
import {
  parseHeightCm, parseWeightKg, normalizeFit, normalizeRow, normalizeLines,
  confusionMatrix, accuracy, precisionRecall, neighborVotePredictions, trueRateByBucket, evaluate,
} from './lib/fitMetrics.mjs'
import { bodySimilarity, splitReviews, matchReviews, BODY_SIM } from '../src/lib/fitEngine.js'
import { runHfTryOn, parseSse, spaceBaseUrl, isValidSpaceId, clearTryOnCache, garmentDescription, isTryOnSupported, selfHostOrigin, DEFAULT_SPACE } from '../server/hfTryOn.js'

import { toContribution, toBand, toDomain, contributionKey, ALLOWED_DOMAINS, SCHEMA_VERSION } from '../src/lib/contribution.js'
import { MAX_STEPS, MAX_MS, STALL_LIMIT, STOP_REASONS, AUTO_TARGET, MORE_STEP, shouldStop, isSafeMoreButton, isReviewTab, isInnerScroller, loadTarget, reviewPageLink, loadResultText, toReportStop } from '../src/lib/reviewLoader.js'
import { CONSENT_SUMMARY, CONSENT_VERSION } from '../src/data/consent.js'
import { loadConsent, purgeStaleConsent, saveConsent, enqueueContribution, loadContribQueue, recordsForUpload } from '../src/lib/storage.js'

import { toSamples, mergeSamples } from '../src/lib/learnSamples.js'
import { trainModel, validateModel, resolveLearned, learningStatus, emptyModel, LEARN, LEARN_SCHEMA_VERSION, brandKeyOf } from '../src/lib/learnedModel.js'
import { LEARN_KEY, localAdapter, chromeAdapter, loadLearning, addSamples, resetLearning, learnFromProduct } from '../src/lib/learnStore.js'
import { EASE_RULES, classifyEase } from '../src/lib/fitEngine.js'
import { classifyBrandRegion, regionLine, regionKeyOf, BRAND_REGION_DICT, REGION_SCORE, REGION_HYPOTHESIS_NOTE } from '../src/lib/brandRegion.js'
import { representativeMeasure, sizeSystemHint, SIZE_SYSTEM_FLAG } from '../src/lib/sizeSystems.js'
import { createSizeChartDb, SIZE_CHART_DB_KEY, SIZE_CHART_DB_VERSION, normalizeText, normalizeCode, brandKeyOfName, modelSimilarity, modelTokens, chartRecordFromProduct, toEntry } from '../src/lib/sizeChartDb.js'

import { USED_SITES, USED_SITES_NOTE, usedSiteOf, parseListingText, readListing, listingText, isUsedListingPage } from '../src/lib/usedListing.js'
import { analyzeUsedListing, findChartMatches, usedSearchQuery, usedVerdictFrom, usedWardrobeItem, USED_DB_MIN_SCORE, USED_NO_REVIEW_NOTE } from '../src/lib/usedAnalyze.js'
import { createImageSearcher, IMAGE_SEARCH_DISABLED_TEXT } from '../src/lib/imageSearch.js'
import { createLabelReader, LABEL_OCR_DISABLED_TEXT } from '../src/lib/labelOcr.js'
import {
  DEMO_NOTE, NO_DATA_MESSAGE, wilson, assignFolds, predictFromEase, withinSizes, sizeOrderOf, eligibleReview, parseEvalInput,
  summarizeLabels, summarizeSizes, judge, evaluateReviews, evaluateSamples, makeDemoDataset, formatReport as formatEvalReport,
} from './lib/fitEval.mjs'
import { runEvalCli } from './lib/evalCli.mjs'
import { buildLearnExport, EXPORT_KIND } from '../src/lib/learnExport.js'

let passed = 0
function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`ok - ${name}`)
  } catch (e) {
    console.error(`not ok - ${name}`)
    throw e
  }
}
async function atest(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`ok - ${name}`)
  } catch (e) {
    console.error(`not ok - ${name}`)
    throw e
  }
}

const profile = {
  gender: 'male',
  height: 175,
  weight: 70,
  shape: { shoulder: 'normal', belly: 'none', lower: 'normal' },
  usual: { top: 'L', bottom: '', shoes: '' },
  preferredFit: 'regular',
  measurements: { chest: 98 },
}

test('estimateBody: BODY_FIELDS 전부 반환, 직접 입력 우선', () => {
  const { values, measured } = estimateBody(profile)
  for (const f of BODY_FIELDS) assert.equal(typeof values[f.key], 'number', f.key)
  assert.equal(values.chest, 98)
  assert.ok(measured.has('chest'))
  assert.ok(!measured.has('waist'))
})

test('partVerdicts: 단면 기준 판정 — -1 미만 작을 수 있음, -1~2 타이트, 2~3 적당, 4~5 넉넉, 6 이상 매우 넉넉 (둘레 부위는 2배로 계산)', () => {
  const chest = (g) => partVerdicts({ chest: 100 }, { chest: g }, 'top')[0]
  assert.equal(chest(106).ease, 6) // 둘레 +6 = 단면 +3
  assert.deepEqual([97, 98, 102, 104, 106, 109.8, 110, 115, 116].map((g) => chest(g).verdict), ['작을 수 있음', '타이트', '타이트', '적당', '적당', '넉넉', '넉넉', '매우 넉넉', '매우 넉넉'])
  assert.equal(chest(97).level, 0)
  const sh = (g) => partVerdicts({ shoulder: 45 }, { shoulder: g }, 'top')[0].verdict
  assert.deepEqual([43.9, 44, 46, 47, 48, 49, 50, 51, 53].map(sh), ['작을 수 있음', '타이트', '타이트', '적당', '적당', '넉넉', '넉넉', '매우 넉넉', '매우 넉넉'])
})

test('partVerdicts: 판정 라벨은 보이는 여유 cm 그대로, 보정 오프셋은 라벨을 옮기지 않음', () => {
  // 가슴 둘레 여유 5는 '적당'(4~10). 오프셋이 있어도 라벨은 그대로예요(오프셋은 추천 사이즈 점수에만 써요).
  assert.equal(partVerdicts({ chest: 100 }, { chest: 105 }, 'top')[0].verdict, '적당')
  const v = partVerdicts({ chest: 100 }, { chest: 105 }, 'top', { chest: { offset: 2 } })
  assert.equal(v[0].verdict, '적당')
  // 사용자가 본 경우: 단면 여유 +5.8(둘레 +11.6)은 겹쳐 입을 옷·브랜드 보정이 커도 '넉넉'
  const o = partVerdicts({ chest: 105.6 }, { chest: 117.2 }, 'outer', {}, { offset: 8, rules: {} })[0]
  assert.equal(o.verdict, '넉넉')
})

test('recommendSize: 데모 상의에서 사이즈표에 있는 사이즈 반환', () => {
  const top = PRODUCTS['https://shop-a.example.com/goods/12345']
  const { values } = bodyValuesForProfile(profile)
  const r = recommendSize(values, top.sizeChart, top.category, 'regular')
  assert.ok(r)
  const sizes = top.sizeChart.rows.map((row) => String(row[0]))
  assert.ok(sizes.includes(r.bestSize), r.bestSize)
  assert.equal(r.perSize.length, sizes.length)
  for (const p of r.perSize) assert.ok(p.score >= 0 && p.score <= 100)
})

test('generateFitComment: 모든 데모 상품에서 동작', () => {
  for (const p of Object.values(PRODUCTS)) {
    const r = generateFitComment(profile, p)
    assert.ok(r.headline && r.body, p.name)
    assert.ok(Array.isArray(r.matched) && Array.isArray(r.otherReviews))
  }
})

test('generateFitComment: 실제 치수가 작게 나오는 가게 — 가장 큰 사이즈도 작으면 후기가 받쳐도 확신하지 않고 알려 줘요', () => {
  const measures = { S: { shoulder: 36, chest: 80 }, M: { shoulder: 38, chest: 84 }, L: { shoulder: 40, chest: 88 }, XL: { shoulder: 42, chest: 92 } }
  const rv = (id) => ({ id, nick: `n${id}`, rating: 4, text: '', height: 175, weight: 70, size: 'XL', fit: 'small' })
  const product = { url: 'https://example.com/p/small', source: 'live', name: '작게 나오는 셔츠', category: 'top', sizeChart: { unit: 'cm', measures }, reviews: [rv(1), rv(2), rv(3)], notes: [] }
  const r = generateFitComment(profile, product)
  assert.equal(r.recommendedSize, 'XL')
  assert.equal(r.confidence, 'low')
  assert.match(r.headline, /도 작을 수 있어요/)
  assert.match(r.note, /가장 큰 사이즈도/)
})

test('generateFitComment: 키·몸무게·사이즈 없는 후기도 처리', () => {
  const product = {
    url: 'https://example.com/p/1',
    source: 'live',
    name: '테스트 셔츠',
    category: 'top',
    sizeChart: {
      unit: 'cm',
      headers: ['사이즈', '어깨', '가슴'],
      rows: [['M', 45, 52], ['L', 47, 55]],
      measures: { M: { shoulder: 45, chest: 104 }, L: { shoulder: 47, chest: 110 } },
    },
    reviews: [
      { id: 1, nick: 'a', rating: 5, text: '좋아요', height: null, weight: null, size: null, fit: null },
      { id: 2, nick: 'b', rating: 4, text: '정사이즈', height: null, weight: null, size: 'M', fit: 'true' },
      { id: 3, nick: 'c', rating: 4, text: '키 176 70kg L', height: 176, weight: 70, size: 'L', fit: null },
    ],
    notes: [],
  }
  const r = generateFitComment(profile, product)
  assert.ok(['M', 'L'].includes(r.recommendedSize))
  assert.equal(r.matched.length, 1)
  assert.equal(r.otherReviews.length, 2)
  assert.ok(r.verdicts.length > 0)

  // 사이즈표도 후기도 없으면 평소 사이즈로 안내
  const bare = generateFitComment(profile, { ...product, sizeChart: null, reviews: [] })
  assert.equal(bare.recommendedSize, 'L')
  assert.equal(bare.confidence, 'low')
})

test('computeCalibration: ±6 제한, 1건이면 절반', () => {
  // 가슴 여유 30에서 작았음 → 30-6=24 → 6으로 제한 → 1건이라 3
  const one = computeCalibration([{ result: 'small', returned: false, parts: { chest: 30 } }])
  assert.equal(one.chest.offset, 3)
  assert.equal(one.chest.samples, 1)
  const two = computeCalibration([
    { result: 'small', returned: true, parts: { chest: 30 } },
    { result: 'small', returned: false, parts: { chest: 28 } },
  ])
  assert.equal(two.chest.offset, 6)
  // 컸음 → 음수 방향, 제한 -6
  const big = computeCalibration([
    { result: 'large', parts: { waist: -10 } },
    { result: 'large', parts: { waist: -12 } },
  ])
  assert.equal(big.waist.offset, -6)
  // 모르는 부위는 무시
  assert.deepEqual(computeCalibration([{ result: 'true', parts: { footWidth: 2 } }]), {})
})

test('parseProductHtml: 상품 사진 — ImageObject(contentUrl)·og 대체·주소 정규화', () => {
  const page = (ld, metas = '') => `<!doctype html><html><head>${metas}<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: '가짜 다운', ...ld })}</script></head><body></body></html>`
  const url = 'https://shop.example.com/products/1'
  // 29CM 형태: image 가 [{ImageObject, contentUrl}] 배열 (예전엔 객체가 남아 null)
  assert.equal(parseProductHtml(page({ image: [{ '@type': 'ImageObject', contentUrl: 'https://img.example.com/a.jpg', width: 1000 }] }), url).image, 'https://img.example.com/a.jpg')
  assert.equal(parseProductHtml(page({ image: { '@type': 'ImageObject', url: 'https://img.example.com/b.jpg' } }), url).image, 'https://img.example.com/b.jpg')
  assert.equal(parseProductHtml(page({ image: ['https://img.example.com/c.jpg', 'https://img.example.com/d.jpg'] }), url).image, 'https://img.example.com/c.jpg')
  // JSON-LD 에서 못 읽으면 og:image → twitter:image
  assert.equal(parseProductHtml(page({ image: [{ '@type': 'ImageObject' }] }, '<meta property="og:image" content="https://img.example.com/og.jpg">'), url).image, 'https://img.example.com/og.jpg')
  assert.equal(parseProductHtml(page({}, '<meta name="twitter:image" content="https://img.example.com/tw.jpg">'), url).image, 'https://img.example.com/tw.jpg')
  assert.equal(parseProductHtml(page({}, '<meta property="og:image:secure_url" content="https://img.example.com/s.jpg"><meta property="og:image" content="http://img.example.com/x.jpg">'), url).image, 'https://img.example.com/s.jpg')
  // 주소 정규화: // → https, 상대 경로 → 절대, http → https, 위험한 형식은 버림
  assert.equal(parseProductHtml(page({ image: '//img.example.com/e.jpg' }), url).image, 'https://img.example.com/e.jpg')
  assert.equal(parseProductHtml(page({ image: '/static/f.jpg' }), url).image, 'https://shop.example.com/static/f.jpg')
  assert.equal(parseProductHtml(page({ image: 'http://img.example.com/g.jpg' }), url).image, 'https://img.example.com/g.jpg')
  assert.equal(parseProductHtml(page({ image: 'javascript:alert(1)' }), url).image, null)
  assert.equal(parseProductHtml(page({ image: 'data:image/gif;base64,R0lGOD' }, '<meta property="og:image" content="https://img.example.com/og2.jpg">'), url).image, 'https://img.example.com/og2.jpg')
  assert.equal(parseProductHtml(page({}), url).image, null)
})

test('parseProductHtml: JSON-LD 상품·리뷰 + 사이즈 표', () => {
  const html = `<!doctype html><html><head>
    <meta property="og:site_name" content="테스트몰">
    <script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: '오버핏 코튼 셔츠',
      image: 'https://cdn.example.com/a.jpg',
      offers: { '@type': 'Offer', price: '39000', priceCurrency: 'KRW' },
      review: [
        { '@type': 'Review', author: { name: '구매자1' }, reviewRating: { ratingValue: 5 }, reviewBody: '키 175cm 몸무게 70kg M 사이즈 구매했는데 정사이즈예요' },
        { '@type': 'Review', author: '구매자2', reviewBody: '색이 예뻐요' },
      ],
    })}</script></head><body>
    <table>
      <tr><th>사이즈</th><th>어깨</th><th>가슴단면</th><th>총장</th></tr>
      <tr><td>M</td><td>48</td><td>56</td><td>72</td></tr>
      <tr><td>L</td><td>50</td><td>59</td><td>74</td></tr>
    </table></body></html>`
  const p = parseProductHtml(html, 'https://shop.example.com/goods/1')
  assert.equal(p.name, '오버핏 코튼 셔츠')
  assert.equal(p.mall, '테스트몰')
  assert.equal(p.price, '39,000원')
  assert.equal(p.category, 'top')
  assert.deepEqual(p.sizeChart.measures.M, { shoulder: 48, chest: 112, topLength: 72 })
  assert.equal(p.reviews.length, 2)
  assert.equal(p.reviews[0].height, 175)
  assert.equal(p.reviews[0].weight, 70)
  assert.equal(p.reviews[0].size, 'M')
  assert.equal(p.reviews[0].fit, 'true')
  assert.equal(p.reviews[1].height, null)
  assert.deepEqual(p.notes, [])

  // 파싱 결과로 추천까지
  const r = generateFitComment(profile, p)
  assert.ok(['M', 'L'].includes(r.recommendedSize))
})

test('옷장: 같은 그룹에서 가장 비슷한 옷과 부위별 차이', () => {
  const mk = (id, category, measures) => ({ id, product: { name: id, category, url: id }, size: 'M', measures })
  const wardrobe = [
    mk('a', 'top', { shoulder: 46, chest: 104, topLength: 70 }),
    mk('b', 'outer', { shoulder: 50, chest: 116, topLength: 74 }),
    mk('c', 'bottom', { waist: 80, hip: 100 }),
  ]
  const cmp = findSimilar({ id: 'x', category: 'top', measures: { shoulder: 47, chest: 108, topLength: 70 } }, wardrobe)
  assert.equal(cmp.item.id, 'a')
  assert.deepEqual(cmp.diffs.map((d) => d.diff), [1, 4, 0])
  assert.equal(describeDiff(cmp.diffs[1]), '가슴 +4cm 큼')
  assert.equal(describeDiff(cmp.diffs[2]), '총장 비슷')
  assert.equal(findSimilar({ id: 'y', category: 'shoes', measures: { footLength: 270 } }, wardrobe), null)
  assert.equal(categoryGroup('dress'), 'upper')

  const product = PRODUCTS[Object.keys(PRODUCTS)[0]]
  const size = Object.keys(product.sizeChart.measures)[0]
  const item = makeWardrobeItem({ product, size, verdicts: [{ part: 'chest', label: '가슴', verdict: '적당', key: 'regular', ease: 8, level: 2 }] })
  assert.deepEqual(item.measures, product.sizeChart.measures[size])
  assert.deepEqual(Object.keys(item.verdicts[0]), ['part', 'label', 'verdict', 'key', 'ease'])
  assert.equal(item.image, null)
})

test('isPrivateIp: 내부망·IPv4-mapped IPv6 차단, 공인 주소 허용', () => {
  const blocked = [
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '198.18.0.1', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', 'ff02::1', '64:ff9b::7f00:1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::FFFF:C0A8:0001', 'not-an-ip',
  ]
  for (const ip of blocked) assert.equal(isPrivateIp(ip), true, ip)
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '211.231.99.80', '2606:4700::1111']) {
    assert.equal(isPrivateIp(ip), false, ip)
  }
})

await atest('safeLookup(DNS 리바인딩 방지): 접속 순간 내부 IP면 거부하고, 실제 요청이 이 lookup을 쓴다', async () => {
  const run = (opts) => new Promise((r) => safeLookup('localhost', opts, (e, a) => r(e ? e.code : a)))
  assert.equal(await run({}), 'BLOCKED')
  assert.equal(await run({ all: true }), 'BLOCKED')
  const code = readFileSync(new URL('../server/safeFetch.js', import.meta.url), 'utf8')
  assert.ok(/lookup:\s*safeLookup/.test(code), 'request()가 safeLookup으로 접속해야 해요')
  assert.ok(!/\bfetch\(/.test(code), '전역 fetch는 lookup을 고정하지 못해서 쓰지 않아요')
})

test('decodeHtml: Content-Type·meta charset으로 EUC-KR 해석', () => {
  const euckr = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb]) // '한글'
  assert.equal(decodeHtml(euckr, 'text/html; charset=EUC-KR'), '한글')
  const meta = Buffer.concat([Buffer.from('<meta charset="euc-kr"><p>'), euckr])
  assert.equal(decodeHtml(meta, 'text/html').endsWith('한글'), true)
  assert.equal(decodeHtml(Buffer.from('<p>한글</p>'), 'text/html'), '<p>한글</p>')
  assert.equal(decodeHtml(Buffer.from('abc'), 'text/html; charset=bogus-x'), 'abc')
})

test('checkPostRequest: JSON + 같은 출처만 허용', () => {
  const host = 'localhost:5173'
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json' }), null)
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json; charset=utf-8', origin: 'http://localhost:5173' }), null)
  assert.equal(checkPostRequest({ host, 'content-type': 'text/plain' }).status, 415)
  assert.equal(checkPostRequest({ host }).status, 415)
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json', origin: 'https://evil.example' }).status, 403)
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json', origin: 'null' }).status, 403)
})

test('checkPostRequest: ALLOWED_ORIGINS에 적은 출처(모바일 앱)만 추가로 허용', () => {
  const host = 'api.example.com'
  const allowed = parseAllowedOrigins('https://localhost, capacitor://localhost/ ,')
  assert.deepEqual(allowed, ['https://localhost', 'capacitor://localhost'])
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json', origin: 'https://localhost' }, allowed), null)
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json', origin: 'capacitor://localhost' }, allowed), null)
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json', origin: 'https://evil.example' }, allowed).status, 403)
  assert.equal(checkPostRequest({ host, 'content-type': 'application/json', origin: 'https://localhost' }).status, 403)
  assert.equal(checkPostRequest({ host, 'content-type': 'text/plain', origin: 'https://localhost' }, allowed).status, 415)
})

// ---- Hugging Face IDM-VTON (가짜 fetch로 Gradio 흐름 검사) ----
const BASE = 'https://yisol-idm-vton.hf.space'
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const resp = (body, { status = 200, type = 'application/json' } = {}) =>
  new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': type },
  })

// 호출을 기록하는 가짜 fetch. sse로 결과 스트림 본문을 바꿀 수 있어요.
function fakeHf({ prefix = '/gradio_api', sse, extra } = {}) {
  const calls = []
  const api = `${BASE}${prefix}`
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts })
    const special = extra && (await extra(url, opts))
    if (special) return special
    if (url === `${BASE}/config`) return resp({ api_prefix: prefix })
    if (url === `${api}/upload`) return resp([`/tmp/gradio/upload${calls.length}.png`])
    if (url === `${api}/call/tryon`) return resp({ event_id: 'ev123' })
    if (url === `${api}/call/tryon/ev123`) {
      const body = sse ?? `event: generating\ndata: null\n\nevent: complete\ndata: ${JSON.stringify([
        { path: '/tmp/gradio/out.webp', url: `${api}/file=/tmp/gradio/out.webp`, meta: { _type: 'gradio.FileData' } },
        { path: '/tmp/gradio/mask.webp' },
      ])}\n\n`
      return resp(body, { type: 'text/event-stream' })
    }
    if (url === `${api}/file=/tmp/gradio/out.webp`) return resp(new Uint8Array([1, 2, 3]), { type: 'image/webp' })
    return resp('not found', { status: 404, type: 'text/plain' })
  }
  return { calls, fetchImpl }
}

const authOf = (c) => c.opts.headers?.Authorization

test('hfTryOn: Space 주소·ID 검사·SSE 파싱', () => {
  assert.equal(spaceBaseUrl('yisol/IDM-VTON'), 'https://yisol-idm-vton.hf.space')
  assert.equal(spaceBaseUrl('LPDoctor/IDM-VTON-demo'), 'https://lpdoctor-idm-vton-demo.hf.space')
  assert.equal(isValidSpaceId(DEFAULT_SPACE), true)
  assert.equal(isValidSpaceId('a/b/c'), false)
  assert.equal(isValidSpaceId('evil.com#'), false)
  assert.equal(isValidSpaceId(''), false)
  const events = parseSse('event: heartbeat\ndata: null\n\nevent: complete\ndata: [{"path":"/x.png"}]\n\n')
  assert.deepEqual(events, [
    { event: 'heartbeat', data: null },
    { event: 'complete', data: [{ path: '/x.png' }] },
  ])
  assert.deepEqual(parseSse('event: error\ndata: GPU quota exceeded'), [{ event: 'error', data: 'GPU quota exceeded' }])
})

await atest('hfTryOn: config → upload → call → SSE → 결과 data URI (토큰 없음)', async () => {
  clearTryOnCache()
  const { calls, fetchImpl } = fakeHf()
  const r = await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', garmentName: '  오버핏 셔츠  ', fetchImpl })
  const api = `${BASE}/gradio_api`
  assert.deepEqual(calls.map((c) => c.url), [
    `${BASE}/config`,
    `${api}/upload`,
    `${api}/upload`,
    `${api}/call/tryon`,
    `${api}/call/tryon/ev123`,
    `${api}/file=/tmp/gradio/out.webp`,
  ])
  // 업로드는 multipart, 필드 이름 files
  const form = calls[1].opts.body
  assert.ok(form instanceof FormData)
  const file = form.get('files')
  assert.equal(file.name, 'person.png')
  assert.equal(file.type, 'image/png')
  assert.equal(calls[2].opts.body.get('files').name, 'garment.png')
  // /call/tryon 입력 모양
  const { data } = JSON.parse(calls[3].opts.body)
  assert.equal(data.length, 7)
  assert.deepEqual(data[0], {
    background: { path: '/tmp/gradio/upload2.png', orig_name: 'person.png', meta: { _type: 'gradio.FileData' } },
    layers: [],
    composite: null,
  })
  assert.equal(data[1].path, '/tmp/gradio/upload3.png')
  assert.deepEqual(data.slice(2), ['a top', true, false, 30, 42]) // 한글 이름 대신 영어 문구
  for (const c of calls) assert.equal(authOf(c), undefined)
  assert.equal(r.image, 'data:image/webp;base64,AQID')
  assert.equal(r.model, 'IDM-VTON (Hugging Face yisol/IDM-VTON)')
  assert.equal(r.cached, undefined)
})

await atest('hfTryOn: 토큰은 있을 때만 보내고, https 옷 주소는 업로드 없이 넘김', async () => {
  clearTryOnCache()
  const { calls, fetchImpl } = fakeHf({ prefix: '' })
  const garment = 'https://cdn.example.com/shirt.jpg'
  await runHfTryOn({ personImage: PNG_1PX, garmentImage: garment, category: 'outer', token: 'hf_test', fetchImpl })
  assert.equal(calls.filter((c) => c.url.endsWith('/upload')).length, 1)
  assert.equal(calls[1].url, `${BASE}/upload`) // Gradio 4: 접두사 없음
  for (const c of calls) assert.equal(authOf(c), 'Bearer hf_test')
  const { data } = JSON.parse(calls.find((c) => c.url.endsWith('/call/tryon')).opts.body)
  assert.deepEqual(data[1], { path: garment, url: garment, orig_name: 'garment.jpg', meta: { _type: 'gradio.FileData' } })
  assert.equal(data[2], 'an outer jacket')
})

await atest('hfTryOn: 쿼터 소진 SSE 오류 → 429 QUOTA, Space 없음 → 503', async () => {
  clearTryOnCache()
  const origError = console.error
  console.error = () => {}
  try {
    const { fetchImpl } = fakeHf({ sse: 'event: error\ndata: "You have exceeded your GPU quota (60s requested vs. 0s left)."\n\n' })
    await assert.rejects(
      runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', fetchImpl }),
      (e) => e.status === 429 && e.code === 'QUOTA' && /HF_TOKEN/.test(e.message),
    )
    const gone = async () => resp('Not Found', { status: 404, type: 'text/plain' })
    await assert.rejects(
      runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', fetchImpl: gone }),
      (e) => e.status === 503 && e.code === 'SPACE_UNAVAILABLE',
    )
    const offline = async () => { throw new TypeError('fetch failed') }
    await assert.rejects(
      runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', fetchImpl: offline }),
      (e) => e.status === 502 && e.code === 'HF_UNREACHABLE',
    )
  } finally {
    console.error = origError
  }
})

await atest('hfTryOn: 같은 입력은 캐시에서 바로 반환 (fetch 0회)', async () => {
  clearTryOnCache()
  const first = fakeHf()
  const args = { personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'outer', garmentName: 'Wool Jacket' }
  const a = await runHfTryOn({ ...args, fetchImpl: first.fetchImpl })
  const second = fakeHf()
  const b = await runHfTryOn({ ...args, fetchImpl: second.fetchImpl })
  assert.equal(second.calls.length, 0)
  assert.equal(b.cached, true)
  assert.equal(b.image, a.image)
  // 입력이 다르면 다시 호출
  await runHfTryOn({ ...args, garmentName: 'Denim Jacket', fetchImpl: second.fetchImpl })
  assert.ok(second.calls.length > 0)
})

// 테스트 중 [tryon] 로그를 숨겨요.
async function quiet(fn) {
  const origError = console.error
  console.error = () => {}
  try {
    await fn()
  } finally {
    console.error = origError
  }
}
const sseWith = (out) => `event: complete\ndata: ${JSON.stringify([out])}\n\n`
const isFailed = (e) => e.status === 502 && e.code === 'TRYON_FAILED'

test('hfTryOn: 옷 설명은 영어 이름만 그대로, 한글은 카테고리 영어 문구', () => {
  assert.equal(garmentDescription('top', 'Oversized Cotton Shirt'), 'Oversized Cotton Shirt')
  assert.equal(garmentDescription('top', '오버핏 코튼 셔츠'), 'a top')
  assert.equal(garmentDescription('outer', 'Wool 코트'), 'an outer jacket')
  assert.equal(garmentDescription(undefined, ''), 'a top')
  assert.equal(garmentDescription('top', 'x'.repeat(200)).length, 100)
  assert.equal(isTryOnSupported('top'), true)
  assert.equal(isTryOnSupported('outer'), true)
  for (const c of ['bottom', 'dress', 'shoes']) assert.equal(isTryOnSupported(c), false)
})

await atest('hfTryOn: 하의·원피스·신발은 업스트림 호출 없이 400 UNSUPPORTED', async () => {
  clearTryOnCache()
  for (const category of ['bottom', 'dress', 'shoes']) {
    const { calls, fetchImpl } = fakeHf()
    await assert.rejects(
      runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category, fetchImpl }),
      (e) => e.status === 400 && e.code === 'UNSUPPORTED',
    )
    assert.equal(calls.length, 0)
  }
})

await atest('hfTryOn: 다른 호스트 결과 주소는 쓰지 않고 토큰도 보내지 않음', async () => {
  await quiet(async () => {
    const api = `${BASE}/gradio_api`
    // 절대 주소가 다른 호스트면 path로 Space 주소를 직접 만들어요.
    clearTryOnCache()
    let f = fakeHf({ sse: sseWith({ path: '/tmp/gradio/out.webp', url: 'https://attacker.example/x.png' }) })
    let r = await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', token: 'hf_secret', fetchImpl: f.fetchImpl })
    assert.equal(r.image, 'data:image/webp;base64,AQID')
    assert.equal(f.calls.at(-1).url, `${api}/file=/tmp/gradio/out.webp`)
    assert.ok(f.calls.every((c) => c.url.startsWith(`${BASE}/`)))
    // 같은 호스트라도 http:// 주소는 쓰지 않아요.
    clearTryOnCache()
    f = fakeHf({ sse: sseWith({ path: '/tmp/gradio/out.webp', url: 'http://yisol-idm-vton.hf.space/gradio_api/file=/tmp/gradio/out.webp' }) })
    await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', token: 'hf_secret', fetchImpl: f.fetchImpl })
    assert.equal(f.calls.at(-1).url, `${api}/file=/tmp/gradio/out.webp`)
    // path도 없으면 오류이고, 그 주소로는 요청하지 않아요.
    for (const out of [{ url: 'https://attacker.example/x.png' }, { path: 'https://attacker.example/x.png' }]) {
      clearTryOnCache()
      f = fakeHf({ sse: sseWith(out) })
      await assert.rejects(runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', token: 'hf_secret', fetchImpl: f.fetchImpl }), isFailed)
      assert.ok(f.calls.every((c) => c.url.startsWith(`${BASE}/`)))
    }
  })
})

await atest('hfTryOn: path만 있는 결과는 {api}/file= 주소로 내려받음', async () => {
  clearTryOnCache()
  const f = fakeHf({ sse: sseWith({ path: '/tmp/gradio/out.webp' }) })
  const r = await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', fetchImpl: f.fetchImpl })
  assert.equal(f.calls.at(-1).url, `${BASE}/gradio_api/file=/tmp/gradio/out.webp`)
  assert.equal(f.calls.at(-1).opts.redirect, 'manual')
  assert.equal(r.image, 'data:image/webp;base64,AQID')
})

await atest('hfTryOn: 결과 다운로드 실패는 주소 대신 오류, 캐시하지 않음', async () => {
  await quiet(async () => {
    clearTryOnCache()
    const fileUrl = `${BASE}/gradio_api/file=/tmp/gradio/out.webp`
    const fail = fakeHf({ extra: (url) => url === fileUrl && resp('boom', { status: 500, type: 'text/plain' }) })
    const args = { personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top' }
    await assert.rejects(runHfTryOn({ ...args, fetchImpl: fail.fetchImpl }), isFailed)
    // 실패 결과는 보관하지 않아서 다시 누르면 다시 호출해요.
    const again = fakeHf()
    const r = await runHfTryOn({ ...args, fetchImpl: again.fetchImpl })
    assert.ok(again.calls.length > 0)
    assert.equal(r.cached, undefined)
  })
})

await atest('hfTryOn: 결과 리디렉션은 같은 Space 안에서만 따라감', async () => {
  await quiet(async () => {
    const fileUrl = `${BASE}/gradio_api/file=/tmp/gradio/out.webp`
    const moved = `${BASE}/gradio_api/file=/tmp/gradio/moved.webp`
    const redirect = (location) => new Response(null, { status: 302, headers: { location } })
    clearTryOnCache()
    let f = fakeHf({
      extra: (url) => (url === fileUrl ? redirect('/gradio_api/file=/tmp/gradio/moved.webp') : url === moved && resp(new Uint8Array([9]), { type: 'image/png' })),
    })
    const r = await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', token: 'hf_secret', fetchImpl: f.fetchImpl })
    assert.equal(r.image, 'data:image/png;base64,CQ==')
    assert.equal(f.calls.at(-1).url, moved)
    clearTryOnCache()
    f = fakeHf({ extra: (url) => url === fileUrl && redirect('https://attacker.example/x.png') })
    await assert.rejects(runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', token: 'hf_secret', fetchImpl: f.fetchImpl }), isFailed)
    assert.ok(f.calls.every((c) => c.url.startsWith(`${BASE}/`)))
  })
})

await atest('hfTryOn: 중단 신호는 AbortError로 그대로 전달, 캐시하지 않음', async () => {
  clearTryOnCache()
  const ctrl = new AbortController()
  const f = fakeHf({
    extra: (url, opts) =>
      url.endsWith('/call/tryon/ev123') &&
      new Promise((_, reject) => {
        ctrl.abort()
        if (opts.signal?.aborted) reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      }),
  })
  const args = { personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top' }
  await assert.rejects(runHfTryOn({ ...args, fetchImpl: f.fetchImpl, signal: ctrl.signal }), (e) => e.name === 'AbortError')
  const again = fakeHf()
  await runHfTryOn({ ...args, fetchImpl: again.fetchImpl })
  assert.ok(again.calls.length > 0)
})

await atest('hfTryOn: 토큰이 있는데 401이면 BAD_TOKEN', async () => {
  await quiet(async () => {
    clearTryOnCache()
    const denied = async () => resp('Unauthorized', { status: 401, type: 'text/plain' })
    await assert.rejects(
      runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', token: 'hf_bad', fetchImpl: denied }),
      (e) => e.status === 502 && e.code === 'BAD_TOKEN',
    )
  })
})

test('fitMetrics: 키 ft/in -> cm, 몸무게 lbs -> kg 변환', () => {
  assert.equal(parseHeightCm('5\' 8"'), 172.7)
  assert.equal(parseHeightCm('5ft 0in'), 152.4)
  assert.equal(parseHeightCm('170cm'), 170)
  assert.equal(parseHeightCm('abc'), null)
  assert.equal(parseHeightCm(null), null)
  assert.equal(parseWeightKg('137lbs'), 62.1)
  assert.equal(parseWeightKg('60kg'), 60)
  assert.equal(parseWeightKg('많이'), null)
})

test('fitMetrics: 핏 라벨 small/fit/large -> small/true/large', () => {
  assert.equal(normalizeFit('fit'), 'true')
  assert.equal(normalizeFit('Small'), 'small')
  assert.equal(normalizeFit('large'), 'large')
  assert.equal(normalizeFit('weird'), null)
})

test('fitMetrics: 행 정규화와 제외 사유 집계', () => {
  const ok = normalizeRow({ item_id: 'a', size: '8', fit: 'fit', height: '5\' 6"', weight: '130lbs' })
  assert.deepEqual(ok, { item: 'a', size: '8', fit: 'true', height: 167.6, weight: 59 })
  assert.ok(normalizeRow({ item_id: 'a', size: '8', fit: 'fit', weight: '130lbs' }).excluded)
  const text = [
    JSON.stringify({ item_id: 'a', size: 'm', fit: 'small', height: '5\' 6"', weight: '130lbs' }),
    '',
    '{깨짐',
    JSON.stringify({ item_id: 'a', size: 'm', fit: '??', height: '5\' 6"', weight: '130lbs' }),
  ].join('\n')
  const n = normalizeLines(text)
  assert.equal(n.total, 3)
  assert.equal(n.rows.length, 1)
  assert.equal(n.rows[0].size, 'M')
  assert.equal(n.excluded['JSON 해석 실패'], 1)
})

test('fitMetrics: 혼동행렬, 정확도, precision/recall', () => {
  const pairs = [
    { actual: 'true', predicted: 'true' },
    { actual: 'true', predicted: 'true' },
    { actual: 'true', predicted: 'small' },
    { actual: 'small', predicted: 'small' },
    { actual: 'large', predicted: 'true' },
  ]
  const m = confusionMatrix(pairs)
  assert.equal(m.true.true, 2)
  assert.equal(m.true.small, 1)
  assert.equal(m.large.true, 1)
  assert.equal(accuracy(m), 3 / 5)
  const pr = precisionRecall(m)
  assert.equal(pr.true.precision, 2 / 3)
  assert.equal(pr.true.recall, 2 / 3)
  assert.equal(pr.small.precision, 1 / 2)
  assert.equal(pr.small.recall, 1)
  assert.equal(pr.large.precision, null)
  assert.equal(pr.large.recall, 0)
  assert.equal(accuracy(confusionMatrix([])), null)
})

test('fitMetrics: 이웃 투표는 자기 자신과 다른 사이즈를 제외하고, 이웃이 없으면 예측 불가', () => {
  const rows = [
    { item: 'a', size: 'M', fit: 'small', height: 165, weight: 55 },
    { item: 'a', size: 'M', fit: 'small', height: 165, weight: 56 },
    { item: 'a', size: 'M', fit: 'large', height: 190, weight: 100 },
    { item: 'a', size: 'L', fit: 'true', height: 165, weight: 55 },
  ]
  const p = neighborVotePredictions(rows, bodySimilarity)
  assert.equal(p.length, 4)
  assert.equal(p.find((x) => x.index === 0).predicted, 'small')
  assert.equal(p.find((x) => x.index === 2).predicted, null)
  assert.equal(p.find((x) => x.index === 3).predicted, null)
})

test('fitMetrics: 구간별 정사이즈 비율', () => {
  const rows = [
    { height: 150, fit: 'true' },
    { height: 152, fit: 'small' },
    { height: 170, fit: 'true' },
  ]
  const b = trueRateByBucket(rows, 'height', [160])
  assert.equal(b[0].n, 2)
  assert.equal(b[0].rate, 0.5)
  assert.equal(b[1].rate, 1)
})

test('bodyMetrics: 오차 지표 (MAE, RMSE, bias, 이내 비율)', () => {
  const s = errorStats([1, -2, 4, -6])
  assert.equal(s.n, 4)
  assert.equal(s.mae, 3.25)
  assert.equal(s.bias, -0.75)
  assert.ok(Math.abs(s.rmse - Math.sqrt(57 / 4)) < 1e-9)
  assert.equal(s.within3, 0.5)
  assert.equal(s.within5, 0.75)
  assert.equal(errorStats([]), null)
})

test('bodyMetrics: CSV 파싱(따옴표, BOM, CRLF)과 성별 정규화', () => {
  const rows = parseCsv('\uFEFFgender,note\r\n여,"a,b"\r\nM,"say ""hi"""\r\n')
  assert.equal(rows.length, 2)
  assert.equal(rows[0].note, 'a,b')
  assert.equal(rows[1].note, 'say "hi"')
  assert.equal(normalizeGender('여'), 'female')
  assert.equal(normalizeGender('M'), 'male')
  assert.equal(normalizeGender('?'), null)
  assert.equal(parseRows('[{"a":1}]').length, 1)
  assert.equal(parseRows('{"a":1}\n{"a":2}').length, 2)
})

test('bodyMetrics: 컬럼 매핑 덮어쓰기와 mm 단위 변환', () => {
  const map = mergeMapping({ height: 'H_mm', footLength: 'F' })
  const r = normalizeBodyRow({ gender: '남', H_mm: '1700', weight: '65', F: '260' }, map, 'mm')
  assert.equal(r.height, 170)
  assert.equal(r.actual.footLength, 260)
  assert.equal(normalizeBodyRow({ gender: '남', H_mm: '1700', weight: '65' }, map, 'mm').excluded, '실측 부위 값 없음')
  assert.equal(normalizeBodyRow({ gender: 'x', height: 170, weight: 60, waist: 70 }, mergeMapping()).excluded, '성별 없음/해석 불가')
  const n = normalizeBodyRows([{ gender: 'female', height: 160, weight: 50, waist: 66 }, null], mergeMapping())
  assert.equal(n.rows.length, 1)
  assert.equal(n.total, 2)
})

test('bodyMetrics: 추정과 실측 비교, 발길이는 cm로 환산', () => {
  const est = estimateBody({ gender: 'female', height: 160, weight: 50 }).values
  const rows = [{ gender: 'female', height: 160, weight: 50, actual: { waist: est.waist + 4, footLength: est.footLength } }]
  const res = evaluateBody(rows, estimateBody)
  assert.equal(res.female.waist.bias, -4)
  assert.equal(res.female.waist.within3, 0)
  assert.equal(res.female.waist.within5, 1)
  assert.equal(res.female.footLength.mae, 0)
  assert.equal(res.male.waist, undefined)
})

test('bodyMetrics: 최소제곱 회귀가 정확한 선형 관계를 복원', () => {
  const samples = []
  for (const h of [150, 160, 170, 180]) for (const w of [45, 60, 75]) samples.push({ height: h, weight: w, value: 0.3 * h + 0.5 * w + 7 })
  const f = fitLinear(samples)
  assert.ok(Math.abs(f.height - 0.3) < 1e-6 && Math.abs(f.weight - 0.5) < 1e-6 && Math.abs(f.intercept - 7) < 1e-4)
  assert.equal(fitLinear(samples.slice(0, 3)), null)
  assert.equal(fitLinear(samples.map((s) => ({ ...s, weight: 50 }))), null)
})

const FB = { url: 'https://www.musinsa.com/products/123456?utm=x', productName: '오버핏 셔츠 아주긴이름', category: 'top', size: 'M', result: 'large', returned: true, parts: { chest: 9.3, shoulder: 1.1 }, savedAt: Date.UTC(2026, 10, 2) }
const PF = { gender: 'male', height: '172', weight: 63, shape: { shoulder: 'normal', belly: 'none', lower: 'normal' }, usual: { top: 'M', bottom: '30' }, measurements: { chest: 98 }, preferredFit: 'regular' }

test('toBand: 5단위 구간 경계', () => {
  assert.equal(toBand(170, 5), '170-174')
  assert.equal(toBand(174.9, 5), '170-174')
  assert.equal(toBand(175, 5), '175-179')
  assert.equal(toBand('63', 5), '60-64')
  assert.equal(toBand(0, 5), null)
  assert.equal(toBand('abc', 5), null)
})

test('toDomain: 도메인만 남김', () => {
  assert.equal(toDomain('https://www.musinsa.com/products/1?a=b'), 'musinsa.com')
  assert.equal(toDomain('not a url'), null)
})

test('toContribution: 미동의면 null', () => {
  assert.equal(toContribution(FB, PF, false), null)
  assert.equal(toContribution(FB, PF, undefined), null)
  assert.equal(toContribution(FB, PF, 'true'), null)
})

test('toContribution: 식별 정보 제외, 구간 값만', () => {
  const c = toContribution(FB, PF, true)
  assert.equal(c.schemaVersion, SCHEMA_VERSION)
  assert.equal(c.body.heightBand, '170-174')
  assert.equal(c.body.weightBand, '60-64')
  assert.equal(c.domain, 'musinsa.com')
  assert.equal(c.month, '2026-11')
  assert.deepEqual(c.parts, { chest: 10, shoulder: 2 })
  const json = JSON.stringify(c)
  for (const bad of ['productName', 'url', 'photo', 'image', 'measurements', 'usual', '오버핏', '123456', 'utm']) assert.ok(!json.includes(bad), bad)
  assert.ok(!json.includes('172') && !/"weight":63/.test(json))
  assert.ok(!('productName' in c) && !('url' in c) && !('savedAt' in c))
})

test('toContribution: 기존 feedback 형식(parts 없음 등)도 처리, 필수값 없으면 null', () => {
  const old = { url: 'https://www.musinsa.com/x', productName: 'x', category: 'top', size: 'L', result: 'true', returned: false, savedAt: 1 }
  const c = toContribution(old, PF, true)
  assert.deepEqual(c.parts, {})
  assert.equal(c.returned, false)
  assert.equal(toContribution({ ...old, result: '?' }, PF, true), null)
  assert.equal(toContribution(old, { ...PF, height: '' }, true), null)
})

test('동의 문구에 철회와 미동의 사용 가능 안내 포함', () => {
  const all = CONSENT_SUMMARY.join(' ')
  assert.ok(all.includes('철회') && all.includes('동의하지 않아도'))
})

test('toDomain: IP, localhost, 사설·예시 호스트는 null', () => {
  for (const u of ['http://192.168.0.1/a', 'http://localhost:3000/a', 'http://[::1]/a', 'https://shop.internal/a', 'https://intranet/a', 'https://a.example.com/p', 'https://example.com/p', 'https://x.test/p']) assert.equal(toDomain(u), null, u)
  assert.equal(toDomain('https://m.musinsa.com/p'), 'musinsa.com')
})

test('toContribution: 공개 도메인을 알 수 없으면 null(데모 상품 제외)', () => {
  assert.equal(toContribution({ ...FB, url: 'https://shop.example.com/p/1' }, PF, true), null)
  assert.equal(toContribution({ ...FB, url: '' }, PF, true), null)
})

test('toContribution: shape는 어깨·배·하체만 복사', () => {
  const c = toContribution(FB, { ...PF, shape: { shoulder: 'wide', belly: 'none', lower: 'normal', extra: 'x', nested: { a: 1 } } }, true)
  assert.deepEqual(c.body.shape, { shoulder: 'wide', belly: 'none', lower: 'normal' })
  assert.equal(toContribution(FB, { ...PF, shape: null }, true).body.shape, null)
})

test('동의 문구: 미구현 k-익명 공개를 현재형으로 약속하지 않음', () => {
  const all = CONSENT_SUMMARY.join(' ')
  assert.ok(all.includes('계획') && all.includes('아직 적용되지 않았어요'))
  assert.ok(!all.includes('가려낼 수 있는 값은 보내지 않아요'))
})

function withLocalStorage(fn) {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }
  try { fn() } finally { delete globalThis.localStorage }
}

test('대기열: 같은 달·도메인·종류·사이즈의 다른 상품은 덮어쓰지 않고, 같은 상품은 최신으로 교체', () => {
  withLocalStorage(() => {
    const a = { ...FB, url: 'https://www.musinsa.com/products/111' }
    const b = { ...FB, url: 'https://www.musinsa.com/products/222' }
    assert.notEqual(contributionKey(a), contributionKey(b))
    assert.equal(contributionKey(a), contributionKey({ ...a, url: 'https://www.musinsa.com/products/111?utm=1' }))
    enqueueContribution(toContribution(a, PF, true), contributionKey(a), CONSENT_VERSION)
    enqueueContribution(toContribution(b, PF, true), contributionKey(b), CONSENT_VERSION)
    assert.equal(loadContribQueue().length, 2)
    enqueueContribution(toContribution({ ...a, result: 'small' }, PF, true), contributionKey(a), CONSENT_VERSION)
    const q = loadContribQueue()
    assert.equal(q.length, 2)
    assert.equal(q.find((e) => e.key === contributionKey(a)).record.result, 'small')
    assert.ok(!JSON.stringify(q).includes('111'))
    assert.equal(enqueueContribution(null, 'k', 1), false)
  })
})

test('동의 버전이 바뀌면 이전 동의로 쌓인 대기열도 지워짐', () => {
  withLocalStorage(() => {
    saveConsent(true, CONSENT_VERSION)
    enqueueContribution(toContribution(FB, PF, true), contributionKey(FB), CONSENT_VERSION)
    assert.equal(loadConsent(CONSENT_VERSION), true)
    assert.equal(loadContribQueue().length, 1)
    assert.equal(loadConsent(CONSENT_VERSION + 1), false)
    assert.equal(loadContribQueue().length, 1) // 읽기는 삭제하지 않음
    assert.equal(purgeStaleConsent(CONSENT_VERSION + 1), true)
    assert.equal(loadContribQueue().length, 0)
    assert.equal(loadConsent(CONSENT_VERSION), false)
  })
})

test('contributionKey: 쿼리로 상품을 가르는 URL은 다른 키, www·추적 파라미터는 같은 키', () => {
  const k = (url) => contributionKey({ ...FB, url })
  assert.notEqual(k('https://shop.com/goods/view?goodsNo=1'), k('https://shop.com/goods/view?goodsNo=2'))
  assert.notEqual(k('https://shop.com/detail.html?product_no=1'), k('https://shop.com/detail.html?product_no=2'))
  assert.equal(k('https://www.shop.com/goods/view?goodsNo=1'), k('https://shop.com/goods/view?goodsNo=1&utm_source=a&fbclid=x'))
  assert.equal(k('https://shop.com/g?a=1&b=2'), k('https://shop.com/g?b=2&a=1'))
})

test('edgeAverageColor: 투명 픽셀은 평균에서 빠지고, 전부 투명하면 흰색', () => {
  assert.deepEqual(edgeAverageColor([new Uint8ClampedArray([0, 0, 0, 0, 200, 100, 50, 255])]), [200, 100, 50])
  assert.deepEqual(edgeAverageColor([new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 0])]), [255, 255, 255])
  assert.deepEqual(edgeAverageColor([]), [255, 255, 255])
  assert.deepEqual(edgeAverageColor([new Uint8ClampedArray([100, 0, 0, 255]), new Uint8ClampedArray([200, 0, 0, 255])]), [150, 0, 0])
  assert.deepEqual(edgeAverageColor([new Uint8ClampedArray([100, 0, 0, 255, 0, 0, 0, 0, 200, 0, 0, 255])]), [150, 0, 0])
})

test('toDomain: 허용 목록 밖(소규모·무료 서브도메인)은 null, 허용 목록은 통과', () => {
  for (const u of ['https://tiny-shop.co.kr/p/1', 'https://mystore.cafe24.com/p/1', 'https://abc.myshopify.com/p', 'https://smartstore.naver.com/abc/products/1']) assert.equal(toDomain(u), null, u)
  assert.equal(toContribution({ ...FB, url: 'https://tiny-shop.co.kr/p/1' }, PF, true), null)
  assert.equal(toContribution({ ...FB, url: 'https://www.musinsa.com/products/1' }, PF, true).domain, 'musinsa.com')
  assert.ok(ALLOWED_DOMAINS.includes('musinsa.com'))
})

test('recordsForUpload: record만 반환하고 key·이전 동의 버전 항목은 제외', () => {
  const rec = toContribution({ ...FB, url: 'https://www.musinsa.com/products/1' }, PF, true)
  const q = [
    { key: 'k1', consentVersion: CONSENT_VERSION, record: rec },
    { key: 'k2', consentVersion: CONSENT_VERSION - 1, record: rec },
  ]
  const out = recordsForUpload(q, CONSENT_VERSION)
  assert.equal(out.length, 1)
  assert.ok(!('key' in out[0]) && !JSON.stringify(out).includes('k1'))
  assert.deepEqual(recordsForUpload(null, CONSENT_VERSION), [])
})

test('loadConsent는 저장소를 바꾸지 않고, purgeStaleConsent만 지움', () => {
  withLocalStorage(() => {
    saveConsent(true, CONSENT_VERSION)
    enqueueContribution(toContribution({ ...FB, url: 'https://www.musinsa.com/products/1' }, PF, true), 'k', CONSENT_VERSION)
    assert.equal(loadConsent(CONSENT_VERSION + 1), false)
    assert.equal(loadContribQueue().length, 1)
    assert.equal(purgeStaleConsent(CONSENT_VERSION), false)
    assert.equal(purgeStaleConsent(CONSENT_VERSION + 1), true)
    assert.equal(loadContribQueue().length, 0)
    assert.equal(loadConsent(CONSENT_VERSION), false)
  })
})

test('fitMetrics: 이웃 투표 동률은 예측 불가로 처리하고 집계', () => {
  // 비슷한 체형 이웃 둘의 라벨이 small/large로 갈려 득표가 같음
  const rows = [
    { item: 'a', size: 'M', fit: 'true', height: 165, weight: 55 },
    { item: 'a', size: 'M', fit: 'small', height: 165, weight: 55 },
    { item: 'a', size: 'M', fit: 'large', height: 165, weight: 55 },
  ]
  const p = neighborVotePredictions(rows, bodySimilarity)
  const me = p.find((x) => x.index === 0)
  assert.equal(me.predicted, null)
  assert.equal(me.tie, true)
  assert.equal(evaluate(rows, bodySimilarity).ties, 3) // 세 행 모두 이웃 둘의 라벨이 갈림
})

test('evidence: 리뷰·사이즈표 개수가 실제 데이터와 일치', () => {
  const p = Object.values(PRODUCTS)[0]
  const profile = { height: 170, weight: 65, gender: 'male', preferredFit: 'regular' }
  const r = generateFitComment(profile, p)
  assert.equal(r.evidence.reviewTotal, (p.reviews || []).length)
  assert.equal(r.evidence.reviewMatched, r.matched.length)
  assert.equal(r.evidence.sizeChart, !!p.sizeChart && r.perSize.length > 0)
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ height: 170, weight: 65, size: 'M', fit: 'true', i }))
  const r12 = generateFitComment(profile, { ...p, reviews: mk(12) })
  assert.equal(r12.evidence.reviewTotal, 12)
  assert.equal(r12.evidence.reviewMatched, r12.matched.length)
  assert.equal(r12.evidence.reviewVotes <= r12.evidence.reviewMatched, true)
})

test('describeEvidence: 높음/보통/낮음 문구와 개수', () => {
  const ev = { reviewTotal: 12, reviewMatched: 5, reviewVotes: 5, sizeChart: true, measuredParts: 2, estimatedParts: 0, calibrated: false }
  const hi = describeEvidence(ev, 'high')
  assert.equal(hi.summary, '리뷰 12건 중 비슷한 체형 5건 · 사이즈표 실측 비교 · 확신도 높음')
  assert.equal(hi.reasons.length, 0)
  const mid = describeEvidence({ ...ev, estimatedParts: 1 }, 'medium')
  assert.ok(mid.summary.includes('확신도 보통'))
  assert.ok(mid.reasons.some((x) => x.includes('1개 부위')))
  const lo = describeEvidence(ev, 'low')
  assert.ok(lo.summary.includes('확신도 낮음'))
  assert.ok(lo.reasons.length > 0)
  // 요약의 숫자는 evidence에 있는 값뿐
  const nums = hi.summary.match(/\d+/g).map(Number)
  assert.ok(nums.every((n) => Object.values(ev).includes(n)))
})

test('describeEvidence: 리뷰·사이즈표가 없으면 낮음과 사유', () => {
  const profile = { height: 170, weight: 65, gender: 'male' }
  const r = generateFitComment(profile, { name: 'x', category: 'top', sizeChart: null, reviews: [] })
  assert.equal(r.confidence, 'low')
  assert.equal(r.evidence.reviewTotal, 0)
  assert.equal(r.evidence.sizeChart, false)
  const d = describeEvidence(r.evidence, r.confidence)
  assert.ok(d.summary.includes('리뷰 없음') && d.summary.includes('사이즈표 없음'))
  assert.ok(d.reasons.some((x) => x.includes('리뷰가 없어요')))
  assert.ok(!/\d/.test(d.summary.replace(CONFIDENCE_LABEL.low.text, '')))
})


// ---------- 크롬 확장: DOM 파서 ----------
// JS로 그려진 페이지처럼 div 기반 리뷰 + 표 하나 (실제 쇼핑몰 HTML이 아니라 직접 만든 예시예요)
const EXT_HTML = `<html><head><title>x</title><meta property="og:title" content="오버핏 후드 티셔츠"></head><body>
<h1>오버핏 후드 티셔츠</h1>
<table><tr><th>사이즈</th><th>어깨너비</th><th>가슴단면</th><th>총장</th></tr>
<tr><td>M</td><td>50</td><td>57</td><td>68</td></tr>
<tr><td>L</td><td>52</td><td>60</td><td>70</td></tr></table>
<div class="ReviewList"><div class="review-item"><span>키 175 몸무게 70 L 사이즈로 구매했는데 딱 맞아요 정사이즈예요</span></div>
<div class="review-item"><span>키 173 몸무게 68 M 샀는데 작아요 타이트합니다</span></div>
<div class="review-item"><span>짧음</span></div></div></body></html>`

test('DOM 파서: 이름·사이즈표(단면 ×2)·리뷰를 읽는다', () => {
  const p = parsePage(fakeDocument(EXT_HTML), 'https://shop.example/p/1')
  assert.equal(p.name, '오버핏 후드 티셔츠')
  assert.equal(p.category, 'top')
  assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['M', 'L'])
  assert.equal(p.sizeChart.measures.M.chest, 114)
  assert.equal(p.sizeChart.measures.L.shoulder, 52)
  assert.equal(p.reviews.length, 2)
  assert.deepEqual([p.reviews[0].height, p.reviews[0].weight, p.reviews[0].size, p.reviews[0].fit], [175, 70, 'L', 'true'])
  assert.equal(p.reviews[1].fit, 'small')
})

test('DOM 파서와 서버 파서가 같은 표에서 같은 사이즈표를 만든다', () => {
  const html = `<html><head><title>t</title><meta property="og:title" content="오버핏 후드 티셔츠"></head><body>${EXT_HTML.match(/<table>[\s\S]*<\/table>/)[0]}</body></html>`
  const server = parseProductHtml(html, 'https://shop.example/p/1')
  const dom = parsePage(fakeDocument(html), 'https://shop.example/p/1')
  const { view, ...domChart } = dom.sizeChart // view는 화면 표시용이라 서버 결과에는 없어요
  assert.ok(view && Array.isArray(view.rows))
  assert.deepEqual(domChart, server.sizeChart)
  assert.equal(dom.category, server.category)
})

test('DOM 파서: JSON-LD 리뷰도 읽고 같은 문장은 한 번만 센다', () => {
  const ld = JSON.stringify({ '@type': 'Product', name: '슬랙스 팬츠', review: [{ reviewBody: '키 180 몸무게 75 L 사이즈로 구매 정사이즈예요 잘 맞아요' }] })
  const html = `<html><body><script type="application/ld+json">${ld}</script><div class="review">키 180 몸무게 75 L 사이즈로 구매 정사이즈예요 잘 맞아요</div></body></html>`
  const p = parsePage(fakeDocument(html), 'https://shop.example/p/2')
  assert.equal(p.category, 'bottom')
  assert.equal(p.reviews.length, 1)
  assert.equal(p.sizeChart, null)
  assert.ok(p.notes.some((n) => n.includes('사이즈표')))
})

test('DOM 파서: 단서 없는 안내 문구는 리뷰 건수에 넣지 않는다', () => {
  const html = '<html><body><h1>니트</h1><div class="review-guide">리뷰 작성하고 적립금 받아가세요 지금 바로</div><div class="review-item">키 170 몸무게 60 M 사이즈로 구매 정사이즈예요</div></body></html>'
  assert.equal(parsePage(fakeDocument(html), '').reviews.length, 1)
})

test('상품 페이지 판별: JSON-LD Product·og:type·사이즈표만 true', () => {
  assert.equal(isProductPage(fakeDocument('<html><body><h1>주문 내역</h1></body></html>')), false)
  assert.equal(isProductPage(fakeDocument('<html><head><meta property="og:type" content="product"></head><body></body></html>')), true)
  assert.equal(isProductPage(fakeDocument(EXT_HTML)), true)
})

test('DOM 파서: 이름을 못 읽으면 null, 깨진 JSON-LD는 무시', () => {
  assert.equal(parsePage(fakeDocument('<html><body><p>hi</p></body></html>'), ''), null)
  const p = parsePage(fakeDocument('<html><body><h1>니트</h1><script type="application/ld+json">{oops</script></body></html>'), '')
  assert.equal(p.name, '니트')
})

test('확장 분석: generateFitComment와 같은 추천·확신도·근거 문장', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular', measurements: {} }).profile
  const doc = fakeDocument(EXT_HTML)
  const r = analyzePage(doc, 'https://shop.example/p/1', profile)
  const direct = generateFitComment(profile, parsePage(doc, 'https://shop.example/p/1'))
  assert.equal(r.status, 'ok')
  assert.equal(r.recommendedSize, direct.recommendedSize)
  assert.equal(r.confidence, direct.confidence)
  assert.equal(r.summary, describeEvidence(direct.evidence, direct.confidence).summary)
  assert.ok(r.summary.includes(CONFIDENCE_LABEL[direct.confidence].text))
})

test('확장 분석: 사이즈표도 리뷰도 없으면 추천하지 않고 알린다', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70' }).profile
  const r = analyzePage(fakeDocument('<html><body><h1>니트 스웨터</h1></body></html>'), '', profile)
  assert.equal(r.status, 'no-data')
  assert.ok(!('recommendedSize' in r))
  assert.equal(analyzePage(fakeDocument('<html><body></body></html>'), '', profile).status, 'no-product')
})

test('확장 프로필: 입력 검증과 치수 정리', () => {
  assert.ok(buildProfile({ gender: '', height: '175', weight: '70' }).error)
  assert.ok(buildProfile({ gender: 'male', height: '90', weight: '70' }).error)
  assert.ok(buildProfile({ gender: 'male', height: '175', weight: '500' }).error)
  const { profile } = buildProfile({ gender: 'female', height: '160', weight: '50', preferredFit: 'bad', measurements: { chest: '88', waist: '', hip: 'abc' } })
  assert.equal(profile.preferredFit, 'regular')
  assert.deepEqual(profile.measurements, { chest: 88 })
  assert.ok(isUsableProfile(profile))
  assert.ok(!isUsableProfile(null))
})

// ---------- 크롬 확장: <table>이 아닌 사이즈표 (전부 직접 만든 가짜 HTML, 실제 무신사 DOM이 아님) ----------
const TABLE_CHART_HTML = '<html><body><h1>오버핏 후드 티셔츠</h1><table><tr><th>사이즈</th><th>어깨너비</th><th>가슴단면</th><th>총장</th></tr><tr><td>M</td><td>50</td><td>57</td><td>68</td></tr><tr><td>L</td><td>52</td><td>60</td><td>70</td></tr></table></body></html>'
const wrapBody = (inner) => `<html><head><meta property="og:title" content="오버핏 후드 티셔츠"></head><body><h1>오버핏 후드 티셔츠</h1>${inner}</body></html>`
const refMeasures = parsePage(fakeDocument(TABLE_CHART_HTML), '').sizeChart.measures
const measuresOf = (html) => parsePage(fakeDocument(wrapBody(html)), '').sizeChart?.measures

test('가짜 HTML: class만 있는 div/grid 사이즈표가 table과 같은 measures를 만든다', () => {
  const html = `<section><h3>사이즈 정보</h3><div class="sz-grid">
<div class="sz-row"><span class="c">사이즈</span><span class="c">어깨너비</span><span class="c">가슴단면</span><span class="c">총장</span></div>
<div class="sz-row"><span class="c">M</span><span class="c">50</span><span class="c">57</span><span class="c">68</span></div>
<div class="sz-row"><span class="c">L</span><span class="c">52</span><span class="c">60</span><span class="c">70</span></div></div></section>`
  assert.deepEqual(measuresOf(html), refMeasures)
})

test('가짜 HTML: 칸이 한 줄로 늘어선 CSS grid도 읽는다', () => {
  const cells = ['사이즈', '어깨너비', '가슴단면', '총장', 'M', '50', '57', '68', 'L', '52', '60', '70'].map((c) => `<div>${c}</div>`).join('')
  assert.deepEqual(measuresOf(`<div class="g">${cells}</div>`), refMeasures)
})

test('가짜 HTML: role=table/row/cell 사이즈표가 table과 같은 measures를 만든다', () => {
  const row = (cs, role = 'cell') => `<div role="row">${cs.map((c) => `<div role="${role}">${c}</div>`).join('')}</div>`
  const html = `<div role="table">${row(['사이즈', '어깨너비', '가슴단면', '총장'], 'columnheader')}${row(['M', '50', '57', '68'])}${row(['L', '52', '60', '70'])}</div>`
  assert.deepEqual(measuresOf(html), refMeasures)
})

test('가짜 HTML: 세로 방향(한 줄이 한 항목) 사이즈표를 뒤집어 읽는다', () => {
  const line = (cs) => `<ul class="m">${cs.map((c) => `<li>${c}</li>`).join('')}</ul>`
  const html = `<div class="chart">${line(['사이즈', 'M', 'L'])}${line(['어깨너비', '50', '52'])}${line(['가슴단면', '57', '60'])}${line(['총장', '68', '70'])}</div>`
  assert.deepEqual(measuresOf(html), refMeasures)
})

test('가짜 HTML: 한 열이 한 사이즈인 열 단위 구조도 읽는다', () => {
  const col = (cs) => `<div class="col">${cs.map((c) => `<span>${c}</span>`).join('')}</div>`
  const html = `<div class="cols">${col(['사이즈', '어깨너비', '가슴단면', '총장'])}${col(['M', '50', '57', '68'])}${col(['L', '52', '60', '70'])}</div>`
  assert.deepEqual(measuresOf(html), refMeasures)
})

test('가짜 HTML: 숨겨진(display:none, hidden, aria-hidden) 사이즈표도 읽는다', () => {
  const chart = `<div class="sz"><div class="r"><b>사이즈</b><b>어깨너비</b><b>가슴단면</b><b>총장</b></div><div class="r"><b>M</b><b>50</b><b>57</b><b>68</b></div><div class="r"><b>L</b><b>52</b><b>60</b><b>70</b></div></div>`
  for (const attrs of ['style="display:none"', 'hidden', 'aria-hidden="true"']) {
    assert.deepEqual(measuresOf(`<div ${attrs}>${chart}</div>`), refMeasures, attrs)
  }
})

test('가짜 HTML: 단위가 따로 붙은 칸과 Free/95/100(M)/(cm) 머리글을 허용한다', () => {
  const row = (cs) => `<div class="r">${cs.map((c) => `<i>${c}</i>`).join('')}</div>`
  const html = `<div>${row(['사이즈', '어깨(cm)', '가슴단면(cm)', '총장(cm)'])}${row(['Free', '50', '57', '68'])}${row(['95', '51', '58', '69'])}${row(['100(M)', '52', '60', '70'])}${row(['M cm', '53', '61', '71'])}</div>`
  const m = measuresOf(html)
  assert.deepEqual(Object.keys(m).sort(), ['100(M)', '95', 'FREE', 'M'])
  assert.equal(m.FREE.shoulder, 50)
})

test('가짜 HTML: 나중에 그려지는 사이즈표는 그려지기 전엔 없고 후엔 읽힌다', () => {
  const before = '<div class="sz-area"><h3>사이즈 정보</h3></div>'
  const chart = '<div class="r"><b>사이즈</b><b>어깨너비</b><b>가슴단면</b><b>총장</b></div><div class="r"><b>M</b><b>50</b><b>57</b><b>68</b></div>'
  assert.equal(parsePage(fakeDocument(wrapBody(before)), '').sizeChart, null)
  assert.ok(parsePage(fakeDocument(wrapBody(`<div class="sz-area"><h3>사이즈 정보</h3><div>${chart}</div></div>`)), '').sizeChart)
})

const PLANT = { name: '비밀상품이름XYZ', review: '리뷰본문비밀문장 키 171 몸무게 63 M 사이즈 정사이즈예요', profile: '체형값987654' }
const IMG_HTML = `<html><head><meta property="og:title" content="${PLANT.name}"></head><body><h1>${PLANT.name}</h1>
<section class="size-info"><h3>사이즈 정보</h3><img src="a.jpg"></section>
<div class="review-item">${PLANT.review}</div><div class="x">${PLANT.profile}</div></body></html>`

test('가짜 HTML: 이미지뿐인 사이즈표는 차트 없이 진단 개수를 던지지 않고 만든다', () => {
  const root = fakeDocument(IMG_HTML)
  assert.equal(parsePage(root, '').sizeChart, null)
  const d = collectDiagnostics(root, 'https://shop.example/p/1?a=1#h', '0.1.0')
  assert.equal(d.chartRowCount, 0)
  assert.equal(d.imageNearHeading, true)
  assert.equal(d.tableCount, 0)
  assert.equal(d.reviewsKept, 1)
})

test('가짜 HTML: 진단 리포트에 프로필·리뷰 글·상품명·쿼리·해시가 없다', () => {
  const d = collectDiagnostics(fakeDocument(IMG_HTML), 'https://shop.example/p/1?token=SECRETQ#frag', '0.1.0')
  d.errorName = 'TypeError'
  d.errorMessage = 'x failed at https://shop.example/p/1?token=SECRETQ'
  const rep = formatReport(d)
  for (const bad of [PLANT.name, PLANT.profile, '리뷰본문비밀문장', 'SECRETQ', 'frag', '171']) assert.ok(!rep.includes(bad), bad)
  assert.ok(rep.includes('https://shop.example/p/1'))
  assert.ok(rep.includes('0.1.0'))
  assert.ok(!rep.includes('failed at'))
  assert.ok(rep.includes('TypeError'))
})

test('가짜 HTML: 오류 경로 리포트는 오류 이름만 담고 페이지 글이 든 메시지는 버린다', () => {
  const d = collectDiagnostics(fakeDocument(IMG_HTML), 'https://shop.example/p/1', '0.1.0')
  d.errorName = 'DOMException'
  d.errorMessage = `bad node: ${PLANT.review} ${PLANT.name}`
  const rep = formatReport(d)
  assert.ok(rep.includes('DOMException'))
  for (const bad of [PLANT.name, '리뷰본문비밀문장', 'bad node']) assert.ok(!rep.includes(bad), bad)
})

test('사이즈 이름이 숫자(호칭)인 표도 읽는다: W컨셉 상품 페이지의 046 (95)·048 (100)', () => {
  const table = '<table><tr><th>사이즈</th><th>가슴둘레</th><th>어깨너비</th><th>화장</th><th>총길이</th></tr><tr><td>046 (95)</td><td>119cm</td><td>59cm</td><td>-</td><td>74cm</td></tr><tr><td>048 (100)</td><td>124cm</td><td>60.5cm</td><td>-</td><td>76cm</td></tr></table>'
  const { sizeChart } = parsePage(fakeDocument(wrapBody(table)), '')
  assert.deepEqual(Object.values(sizeChart.display), ['046 (95)', '048 (100)'])
  assert.equal(sizeChart.measures['048(100)'].shoulder, 60.5)
  // 후기가 괄호 안 숫자('95')로 사이즈를 말해도 이어져요
  const card = (t) => `<li class="review-item"><p>${t}</p></li>`
  const p = parsePage(fakeDocument(wrapBody(`${table}<ul class="reviews">${card('176cm 72kg 95 사이즈 구매했는데 딱 맞아요')}${card('180cm 78kg 구매 옵션 048 (100) 딱 맞아요')}</ul>`)), '')
  assert.deepEqual(p.reviews.map((r) => r.size), ['95', '048(100)'])
  // '95 (100)'과 '100'이 섞인 표도 괄호 앞 숫자로 순서를 봐요
  const mixed = '<table><tr><th>사이즈</th><th>가슴단면</th><th>총장</th></tr><tr><td>95 (100)</td><td>55</td><td>68</td></tr><tr><td>100</td><td>57</td><td>70</td></tr><tr><td>105</td><td>59</td><td>72</td></tr></table>'
  assert.equal(parsePage(fakeDocument(wrapBody(mixed)), '').sizeChart.rows.length, 3)
})

test('가짜 HTML: 메뉴·상품 목록·스펙 격자는 사이즈표로 읽지 않는다', () => {
  const nav = '<ul class="nav"><li><a>기장</a><a>허리</a></li><li><a>소매</a><a>어깨</a></li><li><a>가슴</a><a>단면</a></li></ul>'
  const list = '<ul class="goods">' + Array.from({ length: 4 }, (_, i) => `<li><span>허리 편한 바지 ${i}</span><span>${10000 + i}원</span></li>`).join('') + '</ul>'
  const spec = '<dl class="spec"><div><dt>기장</dt><dd>긴 기장</dd></div><div><dt>허리</dt><dd>밴딩</dd></div><div><dt>소매</dt><dd>없음</dd></div></dl>'
  for (const html of [nav, list, spec]) assert.equal(parsePage(fakeDocument(wrapBody(html)), '').sizeChart, null, html.slice(0, 30))
})

test('가짜 HTML: 차트 앞에 측정 단어 조각이 많아도 실제 차트를 찾는다', () => {
  const noise = Array.from({ length: 120 }, (_, i) => `<p>기장 ${i}</p>`).join('')
  const chart = '<div class="c"><div><b>사이즈</b><b>어깨</b><b>가슴</b></div><div><b>M</b><b>50</b><b>57</b></div><div><b>L</b><b>52</b><b>60</b></div></div>'
  assert.ok(parsePage(fakeDocument(wrapBody(noise + chart)), '').sizeChart)
})

test('가짜 HTML: 진단 리포트 길이는 상한을 넘지 않는다', () => {
  const rows = Array.from({ length: 300 }, (_, i) => `<div class="r${i}"><b>사이즈</b><b>어깨</b><b>M</b></div>`).join('')
  const rep = formatReport(collectDiagnostics(fakeDocument(wrapBody(`<div class="big">${rows}</div>`)), 'https://shop.example/p/' + 'a'.repeat(5000)))
  assert.ok(rep.length <= REPORT_MAX)
})

test('가짜 HTML: 데이터가 없을 때 analyzePage 메시지와 details에 구체적인 개수가 있다', () => {
  const r = analyzePage(fakeDocument(IMG_HTML), 'https://shop.example/p/1', { height: 175, weight: 70 }, '0.1.0')
  assert.equal(r.status, 'no-data')
  assert.ok(r.message.includes('이미지'))
  assert.ok(r.details.some((l) => /table 0개/.test(l)))
  assert.ok(r.details.some((l) => /리뷰 후보 \d+개/.test(l)))
  assert.equal(r.recommendedSize, undefined)
  assert.ok(r.diagnostics && typeof r.diagnostics.gridCandidateCount === 'number')
})

test('가짜 HTML: 직접 입력한 사이즈표로 분석을 다시 할 수 있다', () => {
  const extraRows = manualChartRows('어깨 가슴 총장', 'M 50 57 68\nL 52 60 70\n잘못된 줄 1')
  assert.equal(extraRows[0].length, 3)
  const r = analyzePage(fakeDocument(IMG_HTML), 'https://shop.example/p/1', { height: 175, weight: 70 }, '', { extraRows })
  assert.equal(r.status, 'ok')
  assert.deepEqual(manualChartRows('', 'M 1'), [])
})

// ---- 구매 옵션 이름·표 라벨 판단 (전부 가짜 HTML이며 실제 무신사 페이지 검증이 아니에요) ----
const OPTION_LIST = ['0 (S)', '1 (M)', '2 (L)', '3 (XL)', '4 (2XL)']
  .map((l, i) => `<li><span>${l}</span><span>${i < 2 ? '11.13(금) 이내 발송 예정 예약배송' : '내일(월) 도착보장'}</span></li>`)
  .join('')
const optionsHtml = `<ul class="option-list">${OPTION_LIST}</ul>`
const chartTable = (labels) =>
  `<table><tr><th>사이즈</th><th>총장</th><th>어깨</th><th>가슴</th><th>소매</th></tr>` +
  labels.map((l, i) => `<tr><td>${l}</td><td>${67 + i * 2}</td><td>${44 + i * 2}</td><td>${52 + i * 2}</td><td>${60 + i}</td></tr>`).join('') +
  `</table>`
const fakeProfile = { height: 175, weight: 70, gender: 'male', preferredFit: 'regular' }

test('가짜 HTML: li/button의 "리뷰 250" "좋아요 300"은 mm 옵션으로 읽지 않고, select의 mm 옵션은 읽는다', () => {
  const noise = fakeDocument(wrapBody(`<ul><li>리뷰 250</li><li>좋아요 300</li></ul><button>찜 280</button>`))
  assert.deepEqual(readOptionLabels(noise), [])
  const shoe = fakeDocument(wrapBody(`<select><option>화이트 / 250</option><option>화이트 / 260</option></select><ul><li>블랙 / 270</li></ul>`))
  assert.deepEqual(readOptionLabels(shoe), ['250', '260', '270'])
})

test('가짜 HTML: "N (X)" 옵션과 mm 숫자가 섞이면 더 많은 한 종류만 돌려준다', () => {
  const doc = fakeDocument(wrapBody(`<select><option>블랙 / 0 (S)</option><option>블랙 / 1 (M)</option><option>블랙 / 2 (L)</option><option>블랙 / 250</option><option>블랙 / 260</option></select>`))
  assert.deepEqual(readOptionLabels(doc), ['0 (S)', '1 (M)', '2 (L)'])
})

test('가짜 HTML: "0 (S)"~"4 (2XL)" 옵션과 같은 이름의 사이즈표는 인식하고 추천은 옵션 이름으로 보여준다', () => {
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${chartTable(OPTION_LIST_LABELS())}`))
  const p = parsePage(doc, '')
  assert.deepEqual(p.optionLabels, ['0 (S)', '1 (M)', '2 (L)', '3 (XL)', '4 (2XL)'])
  assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['0(S)', '1(M)', '2(L)', '3(XL)', '4(2XL)'])
  assert.equal(p.sizeChart.display['1(M)'], '1 (M)')
  const r = analyzePage(doc, '', fakeProfile)
  assert.equal(r.status, 'ok')
  assert.ok(OPTION_LIST_LABELS().includes(r.recommendedLabel), r.recommendedLabel)
  assert.ok(r.headline.includes(r.recommendedLabel))
})
function OPTION_LIST_LABELS() {
  return ['0 (S)', '1 (M)', '2 (L)', '3 (XL)', '4 (2XL)']
}

test('가짜 HTML: 표 라벨이 "S/M/L" 글자뿐이어도 옵션 "N (S)"와 이어져 옵션 이름으로 보여준다', () => {
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${chartTable(['S', 'M', 'L', 'XL', '2XL'])}`))
  const p = parsePage(doc, '')
  assert.equal(p.sizeChart.display.M, '1 (M)')
  const r = analyzePage(doc, '', fakeProfile)
  assert.ok(r.recommendedLabel == null || OPTION_LIST_LABELS().includes(r.recommendedLabel))
})

test('가짜 HTML: 사이즈 이름 줄이 없고 첫 열에 총장 값(67/69/71)이 있는 격자는 67을 사이즈로 읽지 않는다', () => {
  const grid =
    '<div class="g"><div><b>총장</b><b>67</b><b>69</b><b>71</b></div><div><b>어깨</b><b>45</b><b>47</b><b>49</b></div><div><b>가슴</b><b>55</b><b>57</b><b>59</b></div></div>'
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${grid}`))
  const p = parsePage(doc, '')
  assert.equal(p.sizeChart, null)
  const r = analyzePage(doc, '', fakeProfile)
  assert.notEqual(r.recommendedSize, '67')
  assert.notEqual(r.recommendedLabel, '67')
  assert.ok(!JSON.stringify(r).includes('"67"'))
  const rep = formatReport(collectDiagnostics(doc, 'https://shop.example/p/1'))
  assert.match(rep, /뒤집어도 못 쓴 후보 [1-9]/)
})

// 가로세로가 뒤집힌 표: 첫 열이 실측 항목, 첫 행이 사이즈 이름
const MEASURE_ROWS = [
  ['총장', 67, 69, 71, 73, 75],
  ['어깨너비', 44, 46, 48, 50, 52],
  ['가슴단면', 52, 54, 56, 58, 60],
  ['소매길이', 60, 61, 62, 63, 64],
]
const flippedTable = (names) =>
  `<table><tr><th>사이즈</th>${names.map((n) => `<th>${n}</th>`).join('')}</tr>` +
  MEASURE_ROWS.map((r) => `<tr><td>${r[0]}</td>${r.slice(1).map((v) => `<td>${v}</td>`).join('')}</tr>`).join('') +
  `</table>`
const flippedGrid = (names) =>
  `<div class="g"><div><b>사이즈</b>${names.map((n) => `<b>${n}</b>`).join('')}</div>` +
  MEASURE_ROWS.map((r) => `<div><b>${r[0]}</b>${r.slice(1).map((v) => `<b>${v}</b>`).join('')}</div>`).join('') +
  `</div>`

test('가짜 HTML: 첫 열이 실측 항목이고 첫 행이 0~4인 뒤집힌 표를 옵션 "0 (S)"~"4 (2XL)"와 이어 읽는다', () => {
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${flippedTable([0, 1, 2, 3, 4])}`))
  const p = parsePage(doc, '')
  assert.ok(p.sizeChart)
  assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['0(S)', '1(M)', '2(L)', '3(XL)', '4(2XL)'])
  assert.equal(p.sizeChart.display['0(S)'], '0 (S)')
  assert.equal(p.sizeChart.headers[1], '총장')
  assert.equal(p.sizeChart.rows[0][1], '67')
  assert.equal(p.sizeChartMeta.flipped, 1)
  const r = analyzePage(doc, '', fakeProfile)
  assert.equal(r.status, 'ok')
  assert.ok(OPTION_LIST_LABELS().includes(r.recommendedLabel), r.recommendedLabel)
  assert.notEqual(r.recommendedLabel, '67')
  const rep = formatReport(collectDiagnostics(doc, 'https://shop.example/p/1'))
  assert.match(rep, /뒤집어 읽은 후보 [1-9]/)
})

test('가짜 HTML: 첫 행이 S,M,L,XL,2XL인 뒤집힌 표도 옵션 이름으로 보여준다', () => {
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${flippedTable(['S', 'M', 'L', 'XL', '2XL'])}`))
  const p = parsePage(doc, '')
  assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['S', 'M', 'L', 'XL', '2XL'])
  assert.equal(p.sizeChart.display.M, '1 (M)')
  const r = analyzePage(doc, '', fakeProfile)
  assert.ok(r.recommendedLabel == null || OPTION_LIST_LABELS().includes(r.recommendedLabel))
  // 옵션이 없어도 글자 사이즈 이름이면 읽는다
  assert.ok(parsePage(fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${flippedTable(['S', 'M', 'L', 'XL', '2XL'])}`)), '').sizeChart)
})

test('가짜 HTML: 뒤집힌 표에서도 총장 값 67은 사이즈 이름으로 읽히지 않는다', () => {
  // 옵션이 없을 때 뒤집어 읽은 숫자 이름 후보는 쓰지 않는다 (같은 모양의 세로 후보가 있으면 그쪽이 쓰일 수는 있어요)
  const noOpt = parsePage(fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${flippedTable([0, 1, 2, 3, 4])}`)), '')
  assert.equal(noOpt.sizeChartMeta.flipped, 0)
  assert.ok(!(noOpt.sizeChart?.rows || []).some((row) => row[0] === '67'))
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${flippedTable([0, 1, 2, 3, 4])}`))
  const r = analyzePage(doc, '', fakeProfile)
  // 값 칸의 원문 '67'은 있어도 되지만 사이즈 이름·추천으로는 나오면 안 돼요
  assert.ok(!r.chartView.rows.some((row) => row.label === '67' || row.shown === '67'))
  assert.ok(r.recommendedSize !== '67' && r.recommendedLabel !== '67')
  const p = parsePage(doc, '')
  assert.ok(!p.sizeChart.rows.some((row) => row[0] === '67'))
})

test('가짜 HTML: 뒤집힌 표의 사이즈 이름이 구매 옵션과 전혀 안 맞으면 거부한다', () => {
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${flippedTable([95, 100, 105, 110, 115])}`))
  const p = parsePage(doc, '')
  assert.equal(p.sizeChart, null)
  assert.ok(p.sizeChartMeta.rejectedNoOverlap >= 1)
})

test('가짜 HTML: div로 만든 뒤집힌 격자도 뒤집어 읽는다', () => {
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${flippedGrid([0, 1, 2, 3, 4])}`))
  const p = parsePage(doc, '')
  assert.ok(p.sizeChart)
  assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['0(S)', '1(M)', '2(L)', '3(XL)', '4(2XL)'])
  assert.ok(p.sizeChartMeta.flipped >= 1)
})

test('가짜 HTML: 사이즈 제목 근처가 이미지뿐이면 이미지로 제공된 것 같다는 안내를 준다', () => {
  const doc = fakeDocument(wrapBody('<h1>코튼 재킷 아우터</h1><div><h3>사이즈 정보</h3><img src="a.png"></div>'))
  const p = parsePage(doc, '')
  assert.equal(p.sizeChart, null)
  assert.ok(p.notes.some((n) => /이미지로 제공된 것 같아요.*직접 입력/.test(n)))
})

test('가짜 HTML: 숫자뿐인 라벨은 증가 순서가 아니거나 한 줄뿐이면 사이즈표로 쓰지 않는다', () => {
  const t = (labels) => `<table><tr><th>사이즈</th><th>어깨</th></tr>${labels.map((l) => `<tr><td>${l}</td><td>45</td></tr>`).join('')}</table>`
  assert.equal(parsePage(fakeDocument(wrapBody(`<h1>재킷</h1>${t([71, 67, 69])}`)), '').sizeChart, null)
  assert.equal(parsePage(fakeDocument(wrapBody(`<h1>재킷</h1>${t([95])}`)), '').sizeChart, null)
  assert.equal(parsePage(fakeDocument(wrapBody(`<h1>재킷</h1>${t([95, 100, 105])}`)), '').sizeChart.rows.length, 3)
})

test('가짜 HTML: 구매 옵션과 이름이 하나도 겹치지 않는 사이즈표는 버리고 추천하지 않는다', () => {
  const doc = fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${optionsHtml}${chartTable(['95', '100', '105'])}`))
  const p = parsePage(doc, '')
  assert.equal(p.sizeChart, null)
  assert.ok(p.notes.some((n) => n.includes('구매 옵션과 맞지 않아')))
  const r = analyzePage(doc, '', fakeProfile)
  assert.equal(r.status, 'no-data')
  assert.equal(r.recommendedSize, undefined)
  assert.match(formatReport(collectDiagnostics(doc, '')), /구매 옵션과 안 겹쳐 버린 후보 [1-9]개/)
})

test('가짜 HTML: 후기 733건 표시와 불러온 2건이면 요약에 "불러온 2건 / 전체 약 733건"을 밝힌다', () => {
  const rv = (t) => `<div class="review-item">${t}</div>`
  const html =
    `<h1>코튼 재킷 아우터</h1><div class="tab"><span>후기 733</span></div>${optionsHtml}${chartTable(OPTION_LIST_LABELS())}` +
    rv('키 175 몸무게 70 1 (M) 사이즈로 샀는데 정사이즈예요') +
    rv('키 172 몸무게 66 M 사이즈 구매 약간 커요 만족합니다')
  const doc = fakeDocument(wrapBody(html))
  const p = parsePage(doc, '')
  assert.equal(p.reviewTotalOnPage, 733)
  assert.equal(p.reviews.length, 2)
  const r = analyzePage(doc, '', fakeProfile)
  assert.ok(r.summary.includes('페이지에 불러온 리뷰 2건'), r.summary)
  assert.ok(r.summary.includes('전체 약 733건 중 일부'), r.summary)
  assert.ok(OPTION_LIST_LABELS().includes(r.recommendedLabel))
})

test('가짜 HTML: 전체 리뷰 수 표시는 보수적으로 읽고 없으면 null이다', () => {
  const total = (inner) => parsePage(fakeDocument(wrapBody(`<h1>재킷</h1>${inner}`)), '').reviewTotalOnPage
  assert.equal(total('<em>리뷰 1,234개</em>'), 1234)
  assert.equal(total('<p>리뷰 <span>(733)</span></p>'), 733)
  assert.equal(total('<p>리뷰 작성하고 적립금 1000원 받기</p>'), null)
  assert.equal(total('<p>포토리뷰 120</p>'), null)
})

test('가짜 HTML: 리뷰 목록의 li도 키·몸무게 단서가 있을 때만 리뷰로 센다', () => {
  const html = `<h1>재킷</h1><ul class="review-list"><li>키 180 몸무게 75 L 사이즈 샀어요 잘 맞아요</li><li>리뷰 작성하고 적립금 받아가세요 지금 바로</li></ul>`
  assert.equal(parsePage(fakeDocument(wrapBody(html)), '').reviews.length, 1)
})

test('가짜 HTML: 진단 리포트에 새 판단 줄이 있고 리뷰 글·체형 정보는 없다', () => {
  const secret = '비밀후기문장키175'
  const html =
    `<h1>코튼 재킷 아우터</h1><span>후기 733</span>${optionsHtml}${chartTable(OPTION_LIST_LABELS())}` +
    `<div class="review-item">${secret} 몸무게 70 1 (M) 사이즈로 샀어요 정사이즈</div>`
  const rep = formatReport(collectDiagnostics(fakeDocument(wrapBody(html)), 'https://shop.example/p/1?uid=9'))
  for (const want of ['사이즈표 후보', '선택한 후보', '사이즈 이름 5개', '모양 paren', '구매 옵션 이름 5개, 표와 겹침 5개', '불러온 리뷰 1건', '전체 리뷰 약 733건'])
    assert.ok(rep.includes(want), want)
  assert.ok(!rep.includes(secret) && !rep.includes('uid=9') && !rep.includes('코튼 재킷'))
  assert.ok(rep.length <= REPORT_MAX)
})

const NOCHART_REVIEWS = ['ZQXWORD1 키 183 몸무게 77 L 사이즈 샀어요 정사이즈', 'ZQXWORD2 178cm 66kg M 사이즈로 샀어요 작아요', 'ZQXWORD3 키 169 몸무게 58 S 사이즈 샀어요 커요', 'ZQXWORD4 그냥 좋아요']
const NOCHART_HTML = `<h1>코튼 재킷 아우터</h1>${NOCHART_REVIEWS.map((t) => `<div class="review-item">${t}</div>`).join('')}`

test('확장 분석: 사이즈표 없이 리뷰만 있는 ok 결과도 diagnostics와 sizeChartMissing을 가진다', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70' }).profile
  const r = analyzePage(fakeDocument(wrapBody(NOCHART_HTML)), 'https://shop.example/p/1', profile)
  assert.equal(r.status, 'ok')
  assert.equal(r.sizeChartMissing, true)
  assert.ok(r.diagnostics && r.diagnostics.reviewStats.loaded >= 3)
  const withChart = analyzePage(fakeDocument(EXT_HTML), 'https://shop.example/p/1', profile)
  assert.equal(withChart.status, 'ok')
  assert.equal(withChart.sizeChartMissing, false)
  assert.ok(withChart.diagnostics)
})

test('진단 리포트: 리뷰 통계 개수와 스크롤 정보가 있고 리뷰 글·키·몸무게 값은 없다', () => {
  const d = collectDiagnostics(fakeDocument(wrapBody(NOCHART_HTML)), 'https://shop.example/p/1', '', { scroll: { before: 3, after: 12, stop: 'reached-end' } })
  const s = d.reviewStats
  assert.ok(s.loaded >= 3 && s.withHeight >= 1 && s.withWeight >= 1 && s.withBoth >= 1 && s.withSize >= 1 && s.withFit >= 1)
  assert.ok(s.numCm >= 1 && s.numKg >= 1 && s.wordHeight >= 1 && s.wordWeight >= 1)
  const rep = formatReport(d)
  assert.ok(rep.includes('몸무게 읽음') && rep.includes('숫자+cm') && rep.includes('3건 -> 12건, 멈춘 이유 reached-end'))
  for (const secret of ['ZQXWORD', '183', '178', '77', '66kg', '169']) assert.ok(!rep.includes(secret), secret)
  assert.ok(rep.length <= REPORT_MAX)
  const bad = formatReport(collectDiagnostics(fakeDocument(wrapBody(NOCHART_HTML)), '', '', { scroll: { before: 1, after: 2, stop: '비밀 글' } }))
  assert.ok(bad.includes('멈춘 이유 not-run') && !bad.includes('비밀'))
  assert.ok(!formatReport(collectDiagnostics(fakeDocument(wrapBody(NOCHART_HTML)), '')).includes('리뷰 불러오기'))
})

test('확장 소스와 diagnose.js에 네트워크 호출이 없다 (새 코드 포함)', () => {
  for (const f of ['src/lib/diagnose.js', 'src/lib/pageParser.js', 'src/lib/extAnalyze.js', 'extension/content.js']) {
    const code = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
    assert.ok(!/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket)\b/.test(code), f)
  }
})

// ---------- 크롬 확장: manifest ----------
const EXT_MANIFEST = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'))

test('확장 manifest: MV3, 최소 권한, 광범위 호스트 권한·원격 코드 없음', () => {
  assert.deepEqual(checkManifest(EXT_MANIFEST), [])
  assert.deepEqual([...EXT_MANIFEST.permissions].sort(), ['activeTab', 'scripting', 'storage'])
  assert.equal(EXT_MANIFEST.host_permissions, undefined)
  // 쇼핑몰마다 한 줄씩 늘어나요. 너무 넓은 주소는 checkManifest가 따로 막아요.
  assert.ok(EXT_MANIFEST.content_scripts[0].matches.length <= 12)
  assert.equal(EXT_MANIFEST.background, undefined, 'service worker 없음')
})

test('확장 manifest 검사기: 나쁜 manifest를 잡아낸다', () => {
  const bad = { ...EXT_MANIFEST, manifest_version: 2, host_permissions: ['<all_urls>'], content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'] }], content_security_policy: { extension_pages: "script-src 'self' https://evil.example/x.js" } }
  const errs = checkManifest(bad)
  assert.ok(errs.length >= 4, errs.join('|'))
})

test('확장 소스에 네트워크 호출이 없다', () => {
  for (const f of ['content.js', 'bridge.js', 'popup.js']) {
    const code = readFileSync(new URL(`../extension/${f}`, import.meta.url), 'utf8')
    assert.ok(!/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket)\b/.test(code), f)
  }
})

const HW_CASES = [
  ['175cm 70kg', 175, 70],
  ['175cm/70kg', 175, 70],
  ['175cm · 70kg', 175, 70],
  ['키 175 몸무게 70', 175, 70],
  ['키175/몸무게70', 175, 70],
  ['175 / 70', 175, 70],
  ['후기 175/70 입니다', 175, 70],
  ['175.5cm', 175.5, null],
  ['남성 · 175cm · 70kg', 175, 70],
  ['키 205 몸무게 90', 205, 90],
]

test('리뷰 키·몸무게: 여러 표기를 읽는다', () => {
  for (const [text, h, w] of HW_CASES) {
    const r = parseReviewText(text)
    assert.deepEqual([r.height, r.weight], [h, w], text)
  }
})

test('리뷰 키·몸무게: 가격·날짜·할인율은 읽지 않는다', () => {
  for (const text of ['175,000원', '2024-01-175', '70% 할인', '1175 / 70', '175 / 700', '175/70/3']) {
    const r = parseReviewText(text)
    assert.deepEqual([r.height, r.weight], [null, null], text)
  }
})

test('리뷰 키·몸무게: 175/100 같은 의류 사이즈 표기는 읽지 않는다', () => {
  for (const text of ['175/100 구매했어요', '175/100 사이즈 입니다', '사이즈 175/100', 'size: 170/95', '170/95호 샀어요']) {
    const r = parseReviewText(text)
    assert.deepEqual([r.height, r.weight], [null, null], text)
  }
})

test('content.js: 더보기 후보는 button으로 좁고, 중단은 대기를 깨우며, 전체 수를 넘긴다', () => {
  const src = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.ok(!src.includes('javascript:'))
  assert.ok(src.includes(`querySelectorAll('button, [role="button"]')`))
  assert.ok(src.includes('quietWait(STEP_QUIET_MS, STEP_WAIT_MS, state)') && src.includes('loader.wake()'))
  assert.ok(src.includes('count, total, target,') && !src.includes('total: null'))
  assert.ok(src.includes(`behavior: 'instant'`))
})

test('content.js CSS(소스 분석, 가짜 DOM 아님): 탭 규칙이 중복되지 않고 선택된 탭의 글자·배경 대비가 4.5:1 이상이다', () => {
  const src = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  const rules = []
  for (const m of src.matchAll(/^(\.[a-z][\w.:-]*)\{([^}]*)\}$/gm)) rules.push({ sel: m[1], decl: m[2] })
  const count = (sel) => rules.filter((r) => r.sel === sel).length
  for (const sel of ['.tabs', '.tab', '.tab.on', '.rtabs', '.rtab', '.rtab.on']) assert.ok(count(sel) <= 1, `${sel} 중복 정의`)
  const hex = (c) => { const h = c.replace('#', ''); const f = h.length === 3 ? [...h].map((x) => x + x).join('') : h; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255) }
  const lum = (c) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  const prop = (decl, name) => decl.match(new RegExp(`(?:^|;)${name}:(#[0-9a-fA-F]{3,6}|none)`))?.[1]
  // 선택된 탭 = 기본 규칙 + .on 규칙(.on이 특이도가 높아 우선). background 미지정/none은 흰 카드 위라고 봐요.
  for (const base of ['.tab', '.rtab']) {
    const b = rules.filter((r) => r.sel === base).map((r) => r.decl).join(';')
    const on = rules.filter((r) => r.sel === `${base}.on`).map((r) => r.decl).join(';')
    const color = prop(on, 'color') || prop(b, 'color')
    const bgRaw = prop(on, 'background') || prop(b, 'background')
    const bg = !bgRaw || bgRaw === 'none' ? '#ffffff' : bgRaw
    assert.ok(color, `${base}.on 글자색`)
    assert.ok(ratio(color, bg) >= 4.5, `${base}.on 대비 ${color} on ${bg}`)
  }
  assert.ok(src.includes(`'rtab on' : 'rtab'`) && src.includes(`el('button', 'rtab'`) && src.includes(`el('div', 'rtabs')`), '리뷰 탭은 rtab 클래스를 써요')
  assert.ok(src.includes(`'tab on' : 'tab'`), '사이즈 비교 알약 탭은 tab 클래스를 유지해요')
})

test('DOM 파서: 리뷰 요소의 다양한 키·몸무게 표기를 읽는다', () => {
  const items = ['남성 · 175cm · 70kg L 사이즈로 구매 정사이즈예요', '키175/몸무게70 M 사이즈로 구매 잘 맞아요', '175 / 70 L 사이즈로 구매 정사이즈예요']
  const html = `<html><body><h1>니트</h1>${items.map((x) => `<div class="review-item">${x}</div>`).join('')}</body></html>`
  const p = parsePage(fakeDocument(html), '')
  assert.equal(p.reviews.length, 3)
  for (const r of p.reviews) assert.deepEqual([r.height, r.weight], [175, 70])
})

test('reviewLoader.shouldStop: 한도·중단·전체 수·정체를 정해진 이유로 알려준다', () => {
  assert.equal(shouldStop({ steps: 1, elapsedMs: 1000, stalls: 0, count: 5, total: 50 }), null)
  assert.equal(shouldStop({ aborted: true, count: 5, total: 5 }), 'aborted')
  assert.equal(shouldStop({ count: 50, total: 50 }), 'reached-total')
  assert.equal(shouldStop({ count: 5, total: null }), null)
  assert.equal(shouldStop({ stalls: STALL_LIMIT }), 'no-more')
  assert.equal(shouldStop({ steps: MAX_STEPS }), 'limit-steps')
  assert.equal(shouldStop({ elapsedMs: MAX_MS }), 'limit-time')
  assert.equal(shouldStop({ count: 30, target: 30 }), 'reached-target')
  assert.equal(shouldStop({ count: 29, target: 30 }), null)
  assert.equal(toReportStop('reached-target'), 'limit')
  for (const reason of STOP_REASONS) assert.ok(['reached-end', 'no-growth', 'limit', 'limit-time', 'aborted'].includes(toReportStop(reason)))
  assert.equal(toReportStop('이상한 값'), 'not-run')
})

test('reviewLoader.isSafeMoreButton: 리뷰 영역의 더보기만 허용한다', () => {
  const inReview = { inReviewContainer: true }
  for (const t of ['더보기', '더 보기', '리뷰 더보기', '후기 더보기', ' 더보기 ']) assert.equal(isSafeMoreButton(t, inReview), true, t)
  for (const t of ['구매하기', '장바구니 담기', '좋아요', '리뷰 작성', '바로구매', '신고', '삭제', '로그인', '찜', '', '더보기 구매하기'])
    assert.equal(isSafeMoreButton(t, inReview), false, t)
  assert.equal(isSafeMoreButton('더보기', { inReviewContainer: false }), false)
  assert.equal(isSafeMoreButton('더보기', null), false)
})

test('reviewLoader: 자동은 30건까지, 더 불러오기는 누를 때마다 지금 + 10건이 목표다', () => {
  assert.equal(AUTO_TARGET, 30)
  assert.equal(MORE_STEP, 10)
  assert.equal(loadTarget(11, 'auto'), 30)
  assert.equal(loadTarget(34, 'auto'), 44, '화면 요소가 이미 30을 넘으면 10건 더')
  assert.equal(loadTarget(20, 'page'), 100)
  assert.equal(loadTarget(11, 'more'), 21)
  {
    const h = 'https://shop.com/p/1'
    assert.equal(reviewPageLink('후기 전체보기', '/review/1', h), 'https://shop.com/review/1')
    assert.equal(reviewPageLink('리뷰 (1,234) 전체보기', '/r', h), 'https://shop.com/r')
    assert.equal(reviewPageLink('후기 전체보기', 'https://other.com/r', h), null, '다른 사이트로 가는 링크는 안 열어요')
    assert.equal(reviewPageLink('구매하기', '/buy', h), null)
    assert.equal(reviewPageLink('리뷰 더보기', '/p/1', h), null, '같은 주소면 따로 열 필요 없어요')
  }
  assert.equal(loadTarget(30, 'more'), 40)
  assert.equal(loadTarget(null, 'more'), 10)
})

test('reviewLoader.isSafeMoreButton: 후기·리뷰 더보기, 다음, 바로 다음 쪽 번호만 허용하고 구매·쿠폰 같은 버튼은 막는다', () => {
  const inReview = { inReviewContainer: true, currentPage: 1 }
  for (const t of ['후기 더보기', '리뷰 더보기', '리뷰 더 보기', '더보기', '다음', '다음 페이지', '2'])
    assert.equal(isSafeMoreButton(t, inReview), true, t)
  for (const t of ['구매하기', '장바구니', '좋아요', '쿠폰 받기', '주문하기', '결제', '찜하기', '공유', '댓글 3', '3', '1', '0', '다음 쿠폰', '쿠폰 더보기', '이전', '후기 작성'])
    assert.equal(isSafeMoreButton(t, inReview), false, t)
  assert.equal(isSafeMoreButton('2', { inReviewContainer: true }), false, '지금 쪽을 모르면 쪽 번호는 누르지 않아요')
  assert.equal(isSafeMoreButton('2', { inReviewContainer: false, currentPage: 1 }), false, '리뷰 영역 밖 쪽 번호')
  assert.equal(isSafeMoreButton('다음', { inReviewContainer: false }), false, '리뷰 영역 밖 다음')
  assert.equal(isSafeMoreButton('4', { inReviewContainer: true, currentPage: 3 }), true)
})

test('reviewLoader.isReviewTab: 탭이라고 밝힌 아직 안 열린 리뷰 탭만 누른다', () => {
  for (const t of ['스냅·후기', '스냅 · 후기', '후기', '리뷰', '후기 1,234', '스냅·후기(733)', '리뷰 (12)'])
    assert.equal(isReviewTab(t, { role: 'tab' }), true, t)
  assert.equal(isReviewTab('스냅·후기', { inTablist: true, href: '#review' }), true)
  assert.equal(isReviewTab('스냅·후기', { role: null, inTablist: false }), false, '탭이라고 밝히지 않은 요소')
  assert.equal(isReviewTab('스냅·후기', { role: 'tab', selected: true }), false, '이미 열린 탭')
  assert.equal(isReviewTab('스냅·후기', { role: 'tab', href: '/review/goods/1' }), false, '다른 페이지 링크')
  for (const t of ['후기 작성', '리뷰 쓰고 쿠폰 받기', '상품정보', '구매후기 이벤트', '스냅', ''])
    assert.equal(isReviewTab(t, { role: 'tab' }), false, t)
  assert.equal(isReviewTab('후기', null), false)
})

test('reviewLoader.isInnerScroller: overflow-y가 auto/scroll이고 내용이 더 길 때만 안쪽 스크롤 상자다', () => {
  assert.equal(isInnerScroller({ overflowY: 'auto', scrollHeight: 2000, clientHeight: 500 }), true)
  assert.equal(isInnerScroller({ overflowY: 'scroll', scrollHeight: 2000, clientHeight: 500 }), true)
  assert.equal(isInnerScroller({ overflowY: 'visible', scrollHeight: 2000, clientHeight: 500 }), false)
  assert.equal(isInnerScroller({ overflowY: 'auto', scrollHeight: 500, clientHeight: 500 }), false)
  assert.equal(isInnerScroller({ overflowY: 'auto', scrollHeight: 500, clientHeight: 0 }), false)
  assert.equal(isInnerScroller(), false)
})

test('reviewLoader.loadResultText: 늘면 더 불러온 건수와 총 건수, 안 늘면 이유를 알려주고 "N건에서 N건으로"는 쓰지 않는다', () => {
  assert.equal(loadResultText({ before: 11, after: 21, reason: 'reached-target', clicked: true }), '리뷰 10건을 더 불러왔어요(총 21건)')
  assert.equal(loadResultText({ before: 11, after: 11, reason: 'no-more', clicked: true }), '더 불러올 리뷰가 없어요(현재 11건)')
  assert.equal(loadResultText({ before: 11, after: 11, reason: 'reached-total' }), '더 불러올 리뷰가 없어요(현재 11건)')
  assert.equal(loadResultText({ before: 11, after: 11, reason: 'no-more', clicked: false }), '리뷰를 더 불러오지 못했어요(현재 11건) — 리뷰 탭을 열고 다시 눌러 주세요')
  assert.equal(loadResultText({ before: 11, after: 11, reason: 'aborted' }), '불러오기를 중단했어요(현재 11건)')
  assert.ok(loadResultText({ before: 11, after: 11, reason: 'no-more', grewOnPage: true }).includes('현재 11건'))
  for (const a of [[11, 11], [11, 21], [0, 0], [5, 3]]) assert.ok(!/건에서 .*건으로/.test(loadResultText({ before: a[0], after: a[1], reason: 'no-more' })), String(a))
})

test('diagnose: 리뷰 불러오기 멈춘 이유(시간 한도·중단)가 리포트에 보인다', () => {
  for (const stop of ['limit-time', 'aborted']) {
    const rep = formatReport(collectDiagnostics(fakeDocument(wrapBody(NOCHART_HTML)), '', '', { scroll: { before: 2, after: 9, stop } }))
    assert.ok(rep.includes(stop), stop)
  }
})

// 확장 content.js를 임시 폴더에 IIFE로 빌드해 가짜 DOM(node:vm)에서 fab 클릭(run) 경로를 실행합니다. 실제 무신사·크롬이 아니에요.
async function runContentInFakeDom(pageHtml = null, extra = {}, measurements = {}, learnStore = null) {
  const root = resolvePath(import.meta.dirname, '..')
  const outDir = mkdtempSync(join(tmpdir(), 'fitcheck-content-'))
  try {
    await viteBuild({
      configFile: false, root, logLevel: 'silent', publicDir: false,
      build: { outDir, emptyOutDir: true, minify: false, target: 'es2020', lib: { entry: resolvePath(root, 'extension/content.js'), formats: ['iife'], name: 'fitcheck_content', fileName: () => 'content.js' } },
    })
    const code = readFileSync(join(outDir, 'content.js'), 'utf8')
    const texts = []
    const listeners = {}
    const asNode = (n) => {
      if (n && typeof n === 'object' && typeof n.tagName === 'string') return n
      const t = String(n)
      texts.push(t)
      return { nodeType: 3, textContent: t }
    }
    const makeEl = (tag) => {
      const e = {
        tagName: String(tag).toUpperCase(), children: [], className: '', hidden: false, disabled: false, style: {},
        set innerHTML(v) { throw new Error('innerHTML 사용 금지') }, set outerHTML(v) { throw new Error('outerHTML 사용 금지') }, insertAdjacentHTML() { throw new Error('insertAdjacentHTML 사용 금지') },
        _text: '', set textContent(v) { this._text = String(v); texts.push(this._text) }, get textContent() { return this._text },
        // 실제 DOM처럼 요소가 아닌 값은 String()으로 바꾼 글자 노드로 넣어요 (객체를 넣으면 '[object Object]'가 보여요).
        append(...n) { this.children.push(...n.map(asNode)) }, appendChild(n) { this.children.push(n); return n }, replaceChildren(...n) { this.children = n.map(asNode) },
        setAttribute() {}, getAttribute() { return null }, addEventListener(type, fn) { (this._l ||= {})[type] = fn }, click() { this._l?.click?.() },
        classList: {
          contains: (c) => e.className.split(' ').includes(c),
          toggle: (c, on) => { const set = new Set(e.className.split(' ').filter(Boolean)); (on ?? !set.has(c)) ? set.add(c) : set.delete(c); e.className = [...set].join(' ') },
        },
        attachShadow() { return makeEl('shadow') }, remove() {}, select() {}, querySelectorAll() { return [] }, querySelector() { return null }, closest() { return null },
      }
      return e
    }
    const created = []
    const storageCalls = []
    const pageDoc = typeof pageHtml === 'string' ? fakeDocument(pageHtml) : pageHtml || null
    const doc = {
      readyState: 'complete', body: makeEl('body'), documentElement: makeEl('html'),
      createElement(tag) { const e = makeEl(tag); created.push(e); return e },
      querySelectorAll(sel) { return pageDoc ? pageDoc.querySelectorAll(sel) : [] }, querySelector(sel) { return pageDoc ? pageDoc.querySelector(sel) : null }, execCommand() { return false },
    }
    const win = { scrollX: 0, scrollY: 0, scrollTo() {} }
    const profile = buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular', measurements }).profile
    const sandbox = {
      URL, document: doc, window: win, location: { href: 'https://shop.example/products/1' }, navigator: {},
      MutationObserver: class { observe() {} disconnect() {} },
      CSSStyleSheet: class { replaceSync() {} },
      setTimeout: (f) => setTimeout(f, 0), clearTimeout,
      ...extra,
      chrome: {
        runtime: { getManifest: () => ({ version: '0.0.0' }), onMessage: { addListener: (f) => { listeners.msg = f } } },
        // learnStore(Map)를 주면 학습값 키만 실제로 저장·삭제하는 가짜 chrome.storage.local이 돼요 (JSON 왕복으로 복사). 없으면 예전과 같아요.
        storage: { local: {
          get: (k, cb) => cb({ fitcheckProfile: profile, ...(learnStore ? Object.fromEntries([...learnStore].map(([key, v]) => [key, JSON.parse(v)])) : {}) }),
          set: (...a) => { storageCalls.push(['set', a]); if (learnStore && a[0] && typeof a[0] === 'object') for (const [key, v] of Object.entries(a[0])) learnStore.set(key, JSON.stringify(v)); a.find((x) => typeof x === 'function')?.() },
          remove: (...a) => { storageCalls.push(['remove', a]); if (learnStore && typeof a[0] === 'string') learnStore.delete(a[0]); a.find((x) => typeof x === 'function')?.() },
          clear: (...a) => storageCalls.push(['clear', a]),
        } },
      },
    }
    sandbox.window = Object.assign(sandbox.window, sandbox)
    vm.createContext(sandbox)
    vm.runInContext(code, sandbox)
    listeners.msg({ type: 'fitcheck-run' }) // 팝업에서 실행한 경우: 버튼을 만들고 run()을 호출
    for (let i = 0; i < 200; i++) {
      await new Promise((r) => setTimeout(r, 10))
      const f = created.find((e) => e.className === 'fab')
      if (f && !f.disabled && f.textContent === '내 사이즈 찾기') break
    }
    return { texts, created, storageCalls, sandbox }
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}

await atest('content.js(가짜 DOM, vm): 분석 실행 경로에서 ReferenceError 없이 끝난다', async () => {
  const { texts } = await runContentInFakeDom()
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')), '오류 카드가 나오면 안 돼요')
  assert.ok(texts.some((t) => t.includes('내 사이즈 찾기')), '실행이 끝나 버튼이 돌아와야 해요')
})

// ---- 리뷰 원문·사이즈표 원본 표시 (전부 직접 만든 가짜 HTML과 가짜 DOM이에요. 실제 무신사·크롬에서 확인한 것이 아니에요) ----
const LONG_REVIEW = '키 175 몸무게 70 1 (M) 사이즈로 샀어요 정사이즈예요 ' + '소재가 부드럽고 어깨 라인이 깔끔하게 떨어져서 마음에 들어요. '.repeat(4)
const VIEW_REVIEWS = [
  LONG_REVIEW,
  '키 174 몸무게 69 1 (M) 사이즈 구매 잘 맞아요',
  '키 150 몸무게 45 0 (S) 사이즈 구매 커요',
  'ZQOTHER 체형은 안 적었지만 M 사이즈 구매 정사이즈로 잘 맞아요',
  '&lt;img src=x onerror=alert(1)&gt; 키 175 몸무게 70 M 사이즈 구매 정사이즈',
]
const VIEW_HTML = (chartHtml) =>
  wrapBody(`${optionsHtml}${chartHtml}${VIEW_REVIEWS.map((t) => `<div class="review-item">${t}</div>`).join('')}`)

test('가짜 HTML: 분석 결과에 리뷰 원문(읽은 키·몸무게·사이즈·핏)과 사이즈표 원본이 들어 있다', () => {
  const r = analyzePage(fakeDocument(VIEW_HTML(chartTable(OPTION_LIST_LABELS()))), '', fakeProfile)
  assert.equal(r.status, 'ok')
  const rv = r.reviewViews
  assert.ok(rv.matched.length >= 2 && rv.matchedTotal === rv.matched.length)
  assert.ok(rv.matched.every((x) => x.similarity >= 55))
  const first = rv.matched.find((x) => x.text.startsWith('키 175 몸무게 70 1 (M)'))
  assert.equal(first.text, LONG_REVIEW.replace(/\s+/g, ' ').trim()) // 페이지에서 읽은 글 그대로
  assert.deepEqual([first.height, first.weight, first.size, first.fit, first.fitLabel], [175, 70, '1 (M)', 'true', '잘 맞아요'])
  const other = rv.others.find((x) => x.text.startsWith('ZQOTHER'))
  assert.deepEqual([other.height, other.weight], [null, null]) // 못 읽은 항목은 null -> 화면에서 '못 읽음'
  assert.ok(other.size === 'M' || other.size === '1 (M)')
  const v = r.chartView
  assert.deepEqual(v.headers, ['총장', '어깨', '가슴', '소매'])
  assert.equal(v.rows.length, 5)
  assert.equal(v.flipped, false)
  assert.ok(v.rows.some((row) => row.label === v.recommended), '추천 사이즈 행이 표 안에 있어야 해요')
  const chest = v.rows[0].cells[2] // 가슴 52 -> 단면으로 보고 둘레 104로 환산
  assert.deepEqual([chest.raw, chest.value, chest.converted], ['52', 52, false])
  const len = v.rows[0].cells[0]
  assert.deepEqual([len.raw, len.converted], ['67', false])
})

test('가짜 HTML: 뒤집어 읽은 사이즈표는 chartView.flipped와 원문 머리글을 유지한다', () => {
  const r = analyzePage(fakeDocument(VIEW_HTML(flippedTable([0, 1, 2, 3, 4]))), '', fakeProfile)
  assert.equal(r.chartView.flipped, true)
  assert.deepEqual(r.chartView.headers, ['총장', '어깨너비', '가슴단면', '소매길이'])
  assert.equal(r.chartView.rows[0].shown, '0 (S)')
  assert.equal(r.chartView.rows[0].cells[2].converted, false) // 단면 표는 단면 그대로 보여줘요
})

test('가짜 HTML: 사이즈표를 못 읽으면 chartView는 null이고 리뷰 원문은 그대로 있다', () => {
  const r = analyzePage(fakeDocument(wrapBody(NOCHART_HTML)), '', fakeProfile)
  assert.equal(r.status, 'ok')
  assert.equal(r.chartView, null)
  assert.ok(r.reviewViews.matched.length + r.reviewViews.others.length >= 3)
})

test('진단 리포트에는 리뷰 원문이 들어가지 않는다 (카드 표시와 별개)', () => {
  const doc = fakeDocument(VIEW_HTML(chartTable(OPTION_LIST_LABELS())))
  const rep = formatReport(analyzePage(doc, 'https://shop.example/p/1', fakeProfile).diagnostics)
  for (const piece of ['ZQOTHER', '소재가 부드럽고', 'onerror']) assert.ok(!rep.includes(piece), piece)
})

test('content.js 소스: innerHTML·outerHTML·insertAdjacentHTML·document.write를 쓰지 않는다', () => {
  const src = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|DOMParser/.test(src))
})

await atest('content.js(가짜 DOM, vm): 리뷰 원문·사이즈표 구역이 오류 없이 그려지고 페이지 글은 텍스트로만 들어간다', async () => {
  const { texts, created } = await runContentInFakeDom(VIEW_HTML(chartTable(OPTION_LIST_LABELS())))
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')), '오류 카드가 나오면 안 돼요')
  const has = (s) => texts.some((t) => t.includes(s))
  assert.ok(has('리뷰 원문 (비슷한 체형'), '리뷰 구역 제목')
  assert.ok(has('읽은 사이즈표 (페이지 그대로)'), '사이즈표 구역 제목')
  assert.ok(has('(추천)'), '추천 행 표시')
  assert.ok(!texts.some((t) => /^→ \d/.test(t)), '단면 표는 환산 없이 그대로 보여줘요')
  assert.ok(has('키 175cm') && has('몸무게 70kg') && has('구매 사이즈 1 (M)') && has('핏 평가 잘 맞아요'))
  // 긴 리뷰는 미리보기 + 더보기
  const preview = LONG_REVIEW.replace(/\s+/g, ' ').trim().slice(0, 120)
  assert.ok(texts.includes(`${preview}…`), '긴 리뷰 미리보기')
  const more = created.find((e) => e.className === 'lnk')
  assert.ok(more, '더보기 버튼')
  more._l.click()
  assert.ok(texts.includes(LONG_REVIEW.replace(/\s+/g, ' ').trim()), '더보기를 누르면 전체 글')
  // 나머지 리뷰 구역은 처음엔 비어 있다가 열면 그려진다
  assert.ok(!has('ZQOTHER'))
  for (const d of created.filter((e) => e.tagName === 'DETAILS')) {
    d.open = true
    d._l?.toggle?.()
  }
  assert.ok(!has('ZQOTHER'), '전체 리뷰 탭은 열기 전에는 그리지 않아요')
  created.find((e) => e.className.split(' ').includes('rtab') && e.textContent === '전체 리뷰')._l.click()
  assert.ok(has('ZQOTHER'), '전체 리뷰 탭')
  assert.ok(texts.some((t) => t.includes('키 못 읽음') && t.length < 20), '못 읽은 항목 표시')
  // 페이지 글에 든 <img ...> 는 요소가 아니라 글자로만 들어간다
  assert.ok(has('<img src=x onerror=alert(1)>'))
  assert.ok(!created.some((e) => e.tagName === 'IMG' || e.tagName === 'SCRIPT'))
})

await atest('content.js(가짜 DOM, vm): 카드 문구가 줄었고 오래된 안내가 없으며 최소화·닫기가 동작한다', async () => {
  const { texts, created } = await runContentInFakeDom(VIEW_HTML(chartTable(OPTION_LIST_LABELS())))
  const all = texts.join('\n')
  for (const stale of ['자동으로 스크롤하지 않아요', '이 페이지에 불러와진 리뷰만 읽어요', '최종 선택은', '정확도를 측정한 값이 아니에요. 참고용', '이 브라우저 밖으로 나가지 않아요'])
    assert.ok(!all.includes(stale), stale)
  // 확신도 배지가 '(참고용)'을 말하므로 같은 뜻의 고지 줄은 따로 두지 않아요 (사용자 요청: 불필요한 글 줄이기)
  assert.equal(texts.filter((t) => t.includes('확신도는 정확도를 측정한 값이 아니에요')).length, 0)
  // 기본으로 보이는 영역(fold 바깥)의 문장 수는 적다: card 직계 자식은 헤더, 상품(사진·이름), 분류줄, 사이즈, 근거 한 줄, fold뿐
  // 리뷰 자동 불러오기 진행 카드가 먼저 그려지므로, 마지막에 그린 결과 카드를 봐요.
  const card = created.findLast((e) => e.className.split(' ').includes('card'))
  assert.deepEqual(card.children.map((c) => c.className.split(' ')[0]), ['row', 'prd', 'row', 'size', 'fold'])
  // 최소화하면 fold가 숨겨지는 클래스가 붙고, 다시 누르면 풀린다
  const mini = created.findLast((e) => e.tagName === 'BUTTON' && e.textContent === '−')
  mini._l.click()
  assert.ok(card.className.split(' ').includes('min'))
  const plus = created.findLast((e) => e.tagName === 'BUTTON' && e.textContent === '+')
  plus._l.click()
  assert.ok(!card.className.split(' ').includes('min'))
  const close = created.findLast((e) => e.tagName === 'BUTTON' && e.textContent === '×')
  assert.ok(close)
})

test('content.js 소스: 카드 최대 높이·내부 스크롤·최소화 스타일이 있다', () => {
  const src = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.ok(/\.card\{[^}]*max-height:min\(80vh,560px[^}]*overflow-y:auto/.test(src))
  assert.ok(src.includes('.card.min .fold{display:none}'))
})

test('formatReport: 오류 위치와 식별자 줄은 검증된 값만 보인다', () => {
  const base = collectDiagnostics(fakeDocument(wrapBody(NOCHART_HTML)), '')
  const rep = formatReport({ ...base, errorName: 'ReferenceError', errorWhere: 'wait', errorIdent: 'state' })
  assert.ok(rep.includes('오류 위치: wait, 식별자: state'))
  const bad = formatReport({ ...base, errorName: 'ReferenceError', errorWhere: 'wait', errorIdent: 'a b<script>' })
  assert.ok(bad.includes('오류 위치: wait') && !bad.includes('식별자') && !bad.includes('script'))
  const badWhere = formatReport({ ...base, errorName: 'ReferenceError', errorWhere: '리뷰 본문 키 175', errorIdent: 'state' })
  assert.ok(!badWhere.includes('오류 위치') && !badWhere.includes('175'))
  assert.ok(!formatReport(base).includes('오류 위치'))
})

// 클래스 이름이 해시처럼 보이는 가짜 리뷰 카드: 키·몸무게는 본문과 다른 span, 구매 옵션은 따로
const CARD_BODIES = ['ZQCARD1 배송이 빨라요 만족합니다 감사해요', 'ZQCARD2 재질이 부드럽고 좋아요 추천해요', 'ZQCARD3 색상이 사진과 같아요 예뻐요', 'ZQCARD4 정사이즈로 잘 맞아요 편해요', 'ZQCARD5 길이가 적당하고 핏이 좋아요', 'ZQCARD6 겨울에 입기 딱 좋아요 따뜻해요', 'ZQCARD7 세탁해도 줄지 않았어요 좋아요', 'ZQCARD8 가격 대비 훌륭해요 재구매 의사 있어요']
const cardsHtml = CARD_BODIES.map(
  (b, i) =>
    `<div class="sc-a1b2c3 xYz${i}"><div class="hd9"><span class="q7">${i % 2 ? '여성' : '남성'} · ${170 + i}cm · ${60 + i}kg</span></div><p class="bd3">${b}</p><div class="op5">구매 옵션: 1 (M)</div></div>`,
).join('')
const CARD_HTML = `<h1>코튼 재킷 아우터</h1>${optionsHtml}${chartTable(OPTION_LIST_LABELS())}<section class="lst0">${cardsHtml}</section><div class="zz1"><span>리뷰 작성하고 적립금 받기 안내 문구입니다</span><span>사진 후기를 남겨 주세요 감사합니다</span></div>`

test('가짜 HTML: 반복되는 리뷰 카드에서 별도 요소의 키·몸무게와 구매 옵션 사이즈를 읽고 안내 문구는 세지 않는다', () => {
  const p = parsePage(fakeDocument(wrapBody(CARD_HTML)), '')
  assert.equal(p.reviews.length, 8)
  assert.equal(p.reviews.filter((r) => r.height != null).length, 8)
  assert.equal(p.reviews.filter((r) => r.weight != null).length, 8)
  assert.equal(p.reviews.filter((r) => r.size === 'M').length, 8)
  assert.ok(p.reviews.every((r) => !r.text.includes('적립금')))
  assert.equal(p.reviewMeta.cards, 8)
})

test('가짜 HTML: 진단 리포트에 버린 후보 사유별 개수와 카드 개수가 있고 리뷰 글·값은 없다', () => {
  const d = collectDiagnostics(fakeDocument(wrapBody(CARD_HTML)), 'https://shop.example/p/1')
  assert.equal(d.reviewStats.withHeight, 8)
  assert.equal(d.reviewStats.withWeight, 8)
  const rep = formatReport(d)
  assert.ok(/버린 리뷰 후보 사유: 너무 짧음 \d+, 너무 김 \d+, 안쪽 중복 \d+, 단서 없음 \d+, 중복 \d+/.test(rep))
  assert.ok(rep.includes('리뷰 카드로 묶은 개수: 8'))
  for (const secret of ['ZQCARD', '170cm', '177', '적립금']) assert.ok(!rep.includes(secret), secret)
  assert.ok(rep.length <= REPORT_MAX)
})

test('가짜 HTML: 사이즈표 셀(150cm 등)은 리뷰 카드로 세지 않는다', () => {
  const rows = ['S', 'M', 'L', 'XL'].map((z, i) => `<tr><td>${z}</td><td>${150 + i * 5}cm</td><td>${50 + i * 5}kg</td><td>${60 + i}</td></tr>`).join('')
  const table = `<table><tr><th>사이즈</th><th>키</th><th>몸무게</th><th>총장</th></tr>${rows}</table>`
  const p = parsePage(fakeDocument(wrapBody(`${table}${optionsHtml}`)), '')
  assert.equal(p.reviewMeta.cards, 0)
  assert.equal(p.reviews.length, 0)
})

test('parseReviewText: 구매 옵션 사이즈가 본문 속 다른 사이즈 언급보다 먼저 쓰인다', () => {
  assert.equal(parseReviewText('M로 구매했어요 175cm 70kg 그런데 0(S) 도 있었어요').size, 'M')
  assert.equal(parseReviewText('구매 옵션: 1 (L) 175cm 70kg 예전에 S로 샀어요').size, 'L')
  assert.equal(parseReviewText('175cm 70kg 구매한 옵션 0(S)').size, 'S')
})

test('가짜 HTML: 일반 표의 숫자 라벨 행도 구매 옵션 이름(0(S))으로 이어진다', () => {
  const html = `<ul class="option-list"><li>0 (S)</li><li>1 (M)</li><li>2 (L)</li></ul><table><tr><th>사이즈</th><th>어깨</th><th>가슴</th></tr><tr><td>0</td><td>44</td><td>50</td></tr><tr><td>1</td><td>46</td><td>52</td></tr><tr><td>2</td><td>48</td><td>54</td></tr></table>`
  const p = parsePage(fakeDocument(wrapBody(html)), '')
  assert.ok(p.sizeChart, '표를 읽어야 해요')
  assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['0(S)', '1(M)', '2(L)'])
})

test('가짜 HTML: div 격자 사이즈표(150cm 등)도 리뷰 카드로 세지 않는다', () => {
  const rows = ['S', 'M', 'L', 'XL'].map((z, i) => `<div class="r"><span>${z}</span><span>${150 + i * 5}cm</span><span>${50 + i * 5}kg</span><span>${60 + i}</span></div>`).join('')
  const p = parsePage(fakeDocument(wrapBody(`<div class="g">${rows}</div>${optionsHtml}`)), '')
  assert.equal(p.reviewMeta.cards, 0)
  assert.equal(p.reviews.length, 0)
})

test('가짜 HTML: 리뷰 단서가 있는 반복 카드는 계속 카드로 읽는다', () => {
  const rows = [0, 1, 2, 3].map((i) => `<div class="r"><span>25.01.0${i + 1}</span><span>${170 + i}cm</span><span>구매 옵션 : 블랙 / M</span><span>잘 맞아요</span></div>`).join('')
  const p = parsePage(fakeDocument(wrapBody(`<div class="g">${rows}</div>`)), '')
  assert.equal(p.reviewMeta.cards, 4)
})

test('parseReviewText: 구매 옵션 뒤에 색상이 먼저 와도 옵션의 사이즈를 쓴다', () => {
  assert.equal(parseReviewText('키 170cm 구매 옵션 : 블랙 / M 평소 L로 구매했는데 딱 맞아요').size, 'M')
  assert.equal(parseReviewText('키 170cm 구매 옵션 : Black / 1 (L) 평소 S로 구매했어요').size, 'L')
})

test('가짜 HTML: 옵션 번호와 표 번호가 어긋난 숫자 라벨 표는 거부한다', () => {
  const html = `<ul class="option-list"><li>0 (S)</li><li>1 (M)</li><li>2 (L)</li></ul><table><tr><th>사이즈</th><th>어깨</th><th>가슴</th></tr><tr><td>5</td><td>44</td><td>50</td></tr><tr><td>6</td><td>46</td><td>52</td></tr><tr><td>7</td><td>48</td><td>54</td></tr></table>`
  const p = parsePage(fakeDocument(wrapBody(html)), '')
  assert.equal(p.sizeChart, null)
})

test('formatReport: 오류 위치 profile 단계도 허용된다', () => {
  const base = collectDiagnostics(fakeDocument(wrapBody(NOCHART_HTML)), '')
  assert.ok(formatReport({ ...base, errorName: 'Error', errorWhere: 'profile' }).includes('오류 위치: profile'))
})

test('parseReviewText(가짜 문자열): 구매 옵션에 사이즈가 없으면 평소 사이즈를 구매 사이즈로 읽지 않는다', () => {
  assert.equal(parseReviewText('키 170cm 구매 옵션 : 블랙 평소 L 입는데 M 샀어요').size, 'M')
  assert.equal(parseReviewText('키 170cm 구매 옵션 : 블랙 평소 L 입는데 정사이즈예요').size, null)
  assert.equal(parseReviewText('키 170cm 구매 옵션 : 블랙 평소 L 입는데 M 샀어요', ['S', 'L']).size, null)
  assert.equal(parseReviewText('평소 사이즈는 L인데 이번엔 M으로 구매했어요 키 175cm').size, 'M')
  assert.equal(parseReviewText('보통 L 입는데 이건 잘 모르겠어요 키 175cm').size, null)
  assert.equal(parseReviewText('키 170cm 구매 옵션 : 블랙 / L 평소 M 입는데 크게 나와요').size, 'L')
  assert.equal(parseReviewText('구매 옵션 : 블랙 M, L 두 개 샀어요').size, null)
})

test('가짜 HTML: 리뷰의 구매 옵션에 사이즈가 없고 평소 사이즈만 있으면 옵션 이름 목록으로 교차 확인한다', () => {
  const cards = [0, 1, 2].map((i) => `<div class="c"><span>25.01.0${i + 1}</span><span>구매 옵션 : 블랙 평소 L 입는데 ${i === 0 ? 'M 샀어요' : '잘 모르겠어요'} 키 17${i}cm</span><span>배송 빨라요</span></div>`).join('')
  const p = parsePage(fakeDocument(wrapBody(`<ul class="option-list"><li>0 (S)</li><li>1 (M)</li><li>2 (L)</li></ul><div class="list">${cards}</div>`)), '')
  assert.equal(p.reviews.length, 3)
  assert.deepEqual(p.reviews.map((r) => r.size), ['M', null, null])
})

test('가짜 HTML: 사이즈표 격자 칸에 구매라는 낱말이 있어도 가짜 리뷰가 남지 않는다', () => {
  const rows = [['S', '구매', '150cm', '50kg'], ['M', '155cm', '55kg', '61'], ['L', '160cm', '60kg', '62'], ['XL', '165cm', '65kg', '63']]
    .map((r) => `<div class="r">${r.map((c) => `<span>${c}</span>`).join('')}</div>`)
    .join('')
  const p = parsePage(fakeDocument(wrapBody(`<div class="g"><div class="hd"><span>사이즈</span><span>가슴</span><span>키</span><span>몸무게</span></div>${rows}</div>${optionsHtml}`)), '')
  assert.equal(p.reviewMeta.cards, 0)
  assert.equal(p.reviews.length, 0)
})

test('가짜 HTML: 사이즈표 표 안의 review 클래스 요소와 서술형 없는 짧은 카드는 리뷰로 세지 않는다', () => {
  const table = `<table class="size-review"><tr><th>사이즈</th><th>가슴</th><th>기장</th></tr><tr class="review-row"><td>S 구매 90cm 50kg</td><td>50</td><td>60</td></tr><tr><td>M</td><td>52</td><td>62</td></tr><tr><td>L</td><td>54</td><td>64</td></tr></table>`
  const p = parsePage(fakeDocument(wrapBody(`${table}${optionsHtml}`)), '')
  assert.equal(p.reviews.length, 0)
  const bare = [0, 1, 2].map((i) => `<div class="r"><span>M</span><span>구매</span><span>17${i}cm</span></div>`).join('')
  const q = parsePage(fakeDocument(wrapBody(`<div class="g">${bare}</div>`)), '')
  assert.equal(q.reviews.length, 0)
})

test('가짜 HTML: 실측 낱말이 든 일반 리뷰 목록은 사이즈표로 오인해 버리지 않는다', () => {
  const cards = [0, 1, 2].map((i) => `<div class="c"><span>25.01.0${i + 1}</span><span>구매 옵션 : 블랙 / M</span><span>기장</span><span>키 17${i}cm 몸무게 6${i}kg 구매했는데 만족해요</span></div>`).join('')
  const p = parsePage(fakeDocument(wrapBody(`<div class="list">${cards}</div>`)), '')
  assert.equal(p.reviews.length, 3)
})

// ---- 사이즈표를 못 읽던 모양들 (전부 직접 만든 가짜 HTML이에요. 실제 무신사 DOM이 아니고, 실제 원인은 확정하지 못했어요) ----
{
  const MROWS = [['총장', 67, 69, 71, 73, 75], ['어깨너비', 44, 46, 48, 50, 52], ['가슴단면', 52, 54, 56, 58, 60], ['소매길이', 60, 61, 62, 63, 64]]
  const tdRow = (r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`
  const thRow = (r) => `<tr>${r.map((c) => `<th>${c}</th>`).join('')}</tr>`
  const readChart = (html, withOptions = true) => parsePage(fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${withOptions ? optionsHtml : ''}${html}`)), '')
  const CASES = {
    '머리글 첫 칸이 빈칸': `<table>${thRow(['', 0, 1, 2, 3, 4])}${MROWS.map(tdRow).join('')}</table>`,
    '머리글 첫 칸이 cm': `<table>${thRow(['cm', 0, 1, 2, 3, 4])}${MROWS.map(tdRow).join('')}</table>`,
    '사이즈 이름이 0(S) 붙여쓰기': `<table>${thRow(['사이즈', '0(S)', '1(M)', '2(L)', '3(XL)', '4(2XL)'])}${MROWS.map(tdRow).join('')}</table>`,
    '항목명에 (cm) 단위': `<table>${thRow(['사이즈', 0, 1, 2, 3, 4])}${MROWS.map((r) => tdRow([`${r[0]}(cm)`, ...r.slice(1)])).join('')}</table>`,
    '값에 - 와 빈칸': `<table>${thRow(['사이즈', 0, 1, 2, 3, 4])}${MROWS.map((r, i) => tdRow(i === 3 ? [r[0], '-', '-', 62, '', 64] : r)).join('')}</table>`,
    '사이즈 이름 줄 위에 단위 안내 줄': `<table><tr><th colspan="6">단위: cm</th></tr>${thRow(['사이즈', 0, 1, 2, 3, 4])}${MROWS.map(tdRow).join('')}</table>`,
    '실측 줄 끝에 단위 칸': `<table>${thRow(['사이즈', 0, 1, 2, 3, 4, '단위'])}${MROWS.map((r) => tdRow([...r, 'cm'])).join('')}</table>`,
    '사이즈 이름 줄만 있는 표 + 실측 줄만 있는 표(table 2개)': `<table>${thRow(['사이즈', 0, 1, 2, 3, 4])}</table><table>${MROWS.map(tdRow).join('')}</table>`,
    '실측 줄만 있는 표(이름 줄 없음, 구매 옵션 5개와 칸 수 일치)': `<table>${MROWS.map(tdRow).join('')}</table>`,
    '머리글 제목 칸이 빠진 일반 표': `<table><tr><th>총장</th><th>어깨</th><th>가슴</th></tr>${[0, 1, 2].map((i) => tdRow([`${i} (${'SML'[i]})`, 67 + i, 44 + i, 52 + i])).join('')}</table>`,
  }
  for (const [name, html] of Object.entries(CASES)) {
    test(`가짜 HTML(사이즈표 읽기): ${name}`, () => {
      const p = readChart(html)
      assert.ok(p.sizeChart, '사이즈표를 읽어야 해요')
      assert.ok(p.sizeChart.rows.length >= 3)
      assert.ok(!p.sizeChart.rows.some((r) => r[0] === '67'))
      if (p.sizeChart.rows.length === 5) assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['0(S)', '1(M)', '2(L)', '3(XL)', '4(2XL)'])
    })
  }

  test('가짜 HTML(사이즈표 읽기): 이름 줄이 다른 표나 구매 옵션에서 왔다면 어디서 가져왔는지 남긴다', () => {
    assert.equal(readChart(CASES['사이즈 이름 줄만 있는 표 + 실측 줄만 있는 표(table 2개)']).sizeChartMeta.namesFrom, 'other-table')
    assert.equal(readChart(CASES['실측 줄만 있는 표(이름 줄 없음, 구매 옵션 5개와 칸 수 일치)']).sizeChartMeta.namesFrom, 'options')
    assert.equal(readChart(CASES['머리글 첫 칸이 cm']).sizeChartMeta.namesFrom, 'table')
    // 옵션이 없고 이름 줄도 없으면 이름을 지어내지 않는다
    assert.equal(readChart(CASES['실측 줄만 있는 표(이름 줄 없음, 구매 옵션 5개와 칸 수 일치)'], false).sizeChart, null)
    // 옵션 개수와 칸 수가 다르면 옵션 순서로 이름 붙이지 않는다
    const four = `<table>${MROWS.map((r) => tdRow(r.slice(0, 5))).join('')}</table>`
    assert.equal(readChart(four).sizeChart, null)
  })

  test('가짜 HTML(사이즈표 읽기): M(95) 같은 글자+치수 이름도 사이즈 이름으로 읽고 구매 옵션과 잇는다', () => {
    const t = `<table>${thRow(['사이즈', '총장', '어깨'])}${['S', 'M', 'L'].map((s, i) => tdRow([`${s}(${95 + i * 5})`, 67 + i, 44 + i])).join('')}</table>`
    const p = readChart(t)
    assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['S(95)', 'M(100)', 'L(105)'])
    assert.equal(p.sizeChartMeta.overlap, 3)
  })

  test('가짜 HTML(진단): 리포트에 사이즈표 후보별 헤더 모양(L/N/T)과 버린 사유가 한 줄씩 있고 페이지 글은 없다', () => {
    const secret = 'ZZ비밀항목명'
    // 첫 열이 실측 항목인데 이름 줄도 다른 표도 없고, 구매 옵션도 없는 경우 -> 못 읽은 사유가 보여야 한다
    const bad = `<table>${tdRow(['총장', 67, 69, 71])}${tdRow([`어깨${secret}`, 44, 46, 48])}</table>`
    const doc = fakeDocument(wrapBody(bad))
    const rep = formatReport(collectDiagnostics(doc, 'https://shop.example/p/1'))
    const line = rep.split('\n').find((l) => l.startsWith('후보 1번'))
    assert.ok(line, rep)
    assert.match(line, /\(table, 2줄 x 4칸\) 머리글 \[T N N N\] 첫 열 \[T T\] -> 첫 열이 실측 항목인데 사이즈 이름 줄을 못 찾음/)
    assert.ok(!rep.includes(secret))
    // 읽은 표는 '선택함'과 이름 출처가 나온다
    const ok = formatReport(collectDiagnostics(fakeDocument(wrapBody(`${optionsHtml}${CASES['사이즈 이름 줄만 있는 표 + 실측 줄만 있는 표(table 2개)']}`)), ''))
    assert.match(ok, /-> 선택함/)
    assert.match(ok, /사이즈 이름 출처: 다른 표/)
    assert.ok(ok.length <= REPORT_MAX)
  })
}

test('checkGlobals(가짜 코드 조각): 다른 함수의 지역 변수를 참조하는 직전 state 버그 모양을 잡는다', () => {
  const buggy = `(function(){
    async function run() { let state = 'start'; await waitForRender(); state = 'done' }
    function waitForRender() { return new Promise((resolve) => { setTimeout(resolve, 10); console.log(state) }) }
    run(); chrome.runtime.sendMessage({})
  })()`
  assert.deepEqual(findUndeclared(buggy), ['state'])
  assert.deepEqual(findUndeclared('(function(){ const a = 1; function f(){ return a + typoName } f(); document.title })()'), ['typoName'])
})

test('checkGlobals(가짜 코드 조각): 선언된 이름·브라우저 전역·화살표/클래스/구조분해는 오탐하지 않는다', () => {
  const ok = `(function(){ const {a, b: [c]} = {a: 1, b: [2]}; class K { m(x = a) { return x + c } } const f = (...r) => r.length
    try { new K().m() } catch (e) { console.log(e) } for (const k of [1]) { f(k) } label: for (;;) { break label }
    document.body; window.x = location.href; chrome.storage.local; setTimeout(f, 1); new MutationObserver(f) })()`
  assert.deepEqual(findUndeclared(ok), [])
})

await atest('checkGlobals: 임시 폴더에 빌드한 content.js·popup.js에 선언되지 않은 식별자가 없다', async () => {
  const root = resolvePath(import.meta.dirname, '..')
  const outDir = mkdtempSync(join(tmpdir(), 'fitcheck-globals-'))
  try {
    for (const name of ['content', 'popup']) {
      await viteBuild({
        configFile: false, root, logLevel: 'silent', publicDir: false,
        build: { outDir, emptyOutDir: false, minify: false, target: 'es2020', lib: { entry: resolvePath(root, `extension/${name}.js`), formats: ['iife'], name: `fitcheck_${name}`, fileName: () => `${name}.js` } },
      })
      assert.deepEqual(findUndeclared(readFileSync(join(outDir, `${name}.js`), 'utf8')), [], name)
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
})

// ---- 리뷰 카드 항목만 읽기 (직접 만든 가짜 HTML이에요. 실제 무신사·크롬에서 확인한 것이 아니에요) ----
const RB_BODY = '일단 엄청 가볍고 색상도 예쁜데 따뜻.... 경량과 헤비 아우터 중간정도 되는 거 같음. 매우 만족.'
const RB_PRODUCT = '[10주년기획] © 모두의 Comfortemp® 미드웨이트 패딩_4 COLOR'
const RB_PHOTO = 'https://img.example.com/review1.jpg'
const rbCard = (i, extraImgs = '') =>
  `<li class="sc-x${i}"><div class="u1"><img src="https://img.example.com/avatar.png" alt="프로필" width="32"><span class="n1">지루한플럼반바지</span></div><span class="d1">26.10.08</span><span class="s1">5</span>` +
  `<div class="pr"><img src="https://img.example.com/thumb.jpg" alt="" width="80"><dl><span class="l">상품명</span><span class="v">${RB_PRODUCT}</span></dl></div>` +
  `<div class="o1"><span class="l">구매옵션</span><span class="v">그레이 · 2 (L)</span></div>` +
  `<div class="b1"><span class="l">체형정보</span><span class="v">남성 · 170cm · 70kg</span></div>` +
  `<p class="t1">${RB_BODY}</p><p class="t2">${RB_BODY} ...</p><button class="m">더보기</button>` +
  `<img src="${RB_PHOTO}" alt="" width="300">${extraImgs}<button class="h">도움돼요 11</button><button class="c">댓글</button></li>`
const RB_HTML = (cards) => wrapBody(`<h1>패딩 아우터</h1><ul class="lst9">${cards}</ul>`)
const RB_FULL = RB_HTML([rbCard(0), rbCard(1, '<img src="javascript:alert(1)"><img src="data:image/png;base64,AAAA">'), rbCard(2)].map((c, i) => c.replace('26.10.08', `26.10.0${i + 1}`).replace('지루한플럼반바지', i === 0 ? '지루한플럼반바지' : `닉${'abc'[i]}`)).join(''))

test('가짜 HTML: 리뷰 카드에서 닉네임·상품명·사이즈·본문(한 번만)·사진만 읽는다', () => {
  const p = parsePage(fakeDocument(RB_FULL), '')
  assert.ok(p.reviews.length >= 3)
  const r = p.reviews[0]
  assert.equal(r.view.body, RB_BODY)
  assert.equal(r.view.nick, '지루한플럼반바지')
  assert.equal(r.view.productName, RB_PRODUCT)
  assert.deepEqual([r.height, r.weight, r.size], [170, 70, 'L'])
  assert.deepEqual(r.view.photos, [RB_PHOTO])
  for (const bad of ['더보기', '도움돼요', '댓글', '상품명', '26.10', '지루한', '구매옵션']) assert.ok(!r.view.body.includes(bad), bad)
  const v = extractCardView(fakeDocument(RB_FULL).querySelectorAll('li')[0])
  assert.equal(v.option, '그레이 · 2 (L)')
  assert.equal(v.sizePart, '2 (L)')
  assert.equal(v.bodyInfo, '남성 · 170cm · 70kg')
  assert.equal(v.deduped, true)
  assert.deepEqual(p.reviews[1].view.photos, [RB_PHOTO]) // javascript:, data: 제외
  assert.ok(p.reviews.every((x) => x.view.productName === RB_PRODUCT))
})

test('splitSentences: 문장 끝 기호에서 나누고 소수점·ver.2는 나누지 않는다', () => {
  const s = splitSentences(RB_BODY)
  assert.deepEqual(s, ['일단 엄청 가볍고 색상도 예쁜데 따뜻....', '경량과 헤비 아우터 중간정도 되는 거 같음.', '매우 만족.'])
  assert.deepEqual(splitSentences('길이 2.5 늘었고 ver.2 입니다! 좋아요?? 네\n다음 줄'), ['길이 2.5 늘었고 ver.2 입니다!', '좋아요??', '네', '다음 줄'])
  assert.deepEqual(splitSentences(''), [])
})

test('가짜 HTML: <br>이 든 본문은 줄바꿈으로 읽고 문장을 나눈다', () => {
  const card = (i) => `<li class="k${i}"><span>닉${i}네임</span><span>상품명</span><span>겨울 패딩 상품</span><span>구매옵션</span><span>블랙 · M</span><span>체형정보</span><span>남성 · 175cm · 72kg</span><p>첫째 줄은 만족해요<br>둘째 줄은 따뜻해요</p></li>`
  const p = parsePage(fakeDocument(RB_HTML([0, 1, 2].map(card).join(''))), '')
  assert.equal(p.reviews[0].view.body, '첫째 줄은 만족해요\n둘째 줄은 따뜻해요')
  assert.deepEqual(splitSentences(p.reviews[0].view.body), ['첫째 줄은 만족해요', '둘째 줄은 따뜻해요'])
})

test('가짜 HTML: 라벨이 없는 카드는 전체 글에서 화면 글자만 빼고 본문으로 쓴다', () => {
  const card = (i) => `<li class="z${i}"><span>26.10.0${i + 1}</span><p>키 17${i} 몸무게 6${i} M 사이즈 구매 정사이즈로 잘 맞아요 편해요</p><button>더보기</button><button>도움돼요 3</button></li>`
  const p = parsePage(fakeDocument(RB_HTML([0, 1, 2].map(card).join(''))), '')
  assert.ok(p.reviews.length >= 3)
  assert.equal(p.reviews[0].view.productName, '')
  assert.ok(p.reviews[0].view.body.includes('정사이즈로 잘 맞아요') && !/더보기|도움돼요|26\.10/.test(p.reviews[0].view.body))
  const rep = formatReport(collectDiagnostics(fakeDocument(RB_HTML([0, 1, 2].map(card).join(''))), ''))
  assert.ok(/전체 글 대체 3건/.test(rep))
})

test('가짜 HTML: 진단 리포트와 기여 기록에는 닉네임·상품명·본문·사진 주소가 없고 추출 건수 줄만 있다', () => {
  const doc = fakeDocument(RB_FULL)
  const rep = formatReport(collectDiagnostics(doc, 'https://shop.example/p/1'))
  for (const piece of ['지루한', 'Comfortemp', '가볍고', 'img.example.com', '170cm', RB_PHOTO]) assert.ok(!rep.includes(piece), piece)
  assert.ok(/본문 추출: 라벨 구조 3건, 전체 글 대체 0건, 접힘\/펼침 중복 제거 3건 \| 닉네임 읽음 3건, 상품명 읽음 3건, 사진 있는 리뷰 3건/.test(rep))
  const r = analyzePage(doc, 'https://www.musinsa.com/products/1', fakeProfile)
  assert.ok(!JSON.stringify(r.diagnostics).includes('지루한'))
  const fb = { ...FB, url: 'https://www.musinsa.com/products/1' }
  const rv = parsePage(doc, '').reviews[0]
  const rec = JSON.stringify(toContribution({ ...fb, reviewNick: rv.view.nick, productName: rv.view.productName, body: rv.view.body, photo: rv.view.photos[0] }, PF, true))
  for (const piece of [rv.view.nick, rv.view.productName, rv.view.body, 'img.example.com', '지루한']) assert.ok(!rec.includes(piece), piece)
})

await atest('content.js(가짜 DOM, vm): 문장별 블록·사진 썸네일·닉네임/상품명이 그려지고, 리뷰 저장은 웹 전달용 보관 한 곳뿐이다', async () => {
  const { texts, created, storageCalls } = await runContentInFakeDom(RB_FULL)
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')), '오류 카드가 나오면 안 돼요')
  assert.ok(texts.includes('지루한플럼반바지'))
  assert.ok(texts.includes(`상품명 ${RB_PRODUCT}`))
  assert.ok(created.filter((e) => e.className === 'sent').length >= 3, '문장마다 별도 블록')
  assert.ok(!texts.some((t) => t.includes('도움돼요') || t.includes('더보기도움')))
  const imgs = created.filter((e) => e.tagName === 'IMG')
  assert.ok(imgs.length >= 1 && imgs.every((e) => e.src === RB_PHOTO && e.loading === 'lazy' && e.referrerPolicy === 'no-referrer'))
  assert.ok(!created.some((e) => /^(javascript|data):/i.test(e.src || '')))
  assert.ok(!created.some((e) => e.tagName === 'A'))
  assert.ok(storageCalls.every(([op, args]) => op === 'set' && Object.keys(args[0]).join() === 'fitcheck.snapshots.v1'), '리뷰는 웹 전달용 보관(이 브라우저) 말고는 저장하지 않아요')
})

await atest('content.js(가짜 DOM, vm): 본문이 3문장보다 길면 더보기로 전체 문장을 펼친다', async () => {
  const long = RB_BODY.replace('매우 만족.', '매우 만족. 배송도 빨랐음.')
  const { created } = await runContentInFakeDom(RB_FULL.replaceAll(RB_BODY, long))
  const more = created.find((e) => e.className === 'lnk')
  assert.ok(more && more.textContent === '더보기')
  const before = created.filter((e) => e.className === 'sent').length
  more._l.click()
  assert.equal(more.textContent, '접기')
  assert.ok(created.filter((e) => e.className === 'sent').length > before)
})

// ---- 리뷰 카드 읽기 보완 (직접 만든 가짜 HTML, 실제 무신사가 아님) ----
const rbVariant = (edit) => {
  const cards = [0, 1, 2].map((i) => edit(rbCard(i).replace('26.10.08', `26.10.0${i + 1}`)))
  return fakeDocument(RB_HTML(cards.join('')))
}
const rbFirst = (doc) => extractCardView(doc.querySelectorAll('li')[0])

test('가짜 HTML: <b> 같은 인라인 태그가 섞인 본문도 한 문장으로 읽는다', () => {
  const doc = rbVariant((c) => c.replace(`<p class="t1">${RB_BODY}</p><p class="t2">${RB_BODY} ...</p>`, '<p class="t1">가볍고 <b>정말</b> 따뜻해요. 만족<span>!</span></p>'))
  const v = rbFirst(doc)
  assert.equal(v.body, '가볍고 정말 따뜻해요. 만족!')
  assert.deepEqual(splitSentences(v.body), ['가볍고 정말 따뜻해요.', '만족!'])
  const p = parsePage(doc, '')
  assert.deepEqual([p.reviews[0].height, p.reviews[0].weight], [170, 70])
})

test('가짜 HTML: 문단이 여러 개인 본문은 모두 이어 붙이고 겹친 미리보기만 뺀다', () => {
  const two = (c) => c.replace(`<p class="t1">${RB_BODY}</p><p class="t2">${RB_BODY} ...</p>`, '<p class="t1">첫 문단입니다 좋아요.</p><p class="t2">둘째 문단은 조금 더 길게 적었어요 만족.</p><p class="t3">둘째 문단은 조금 더 길게 적었어요 만족. ...</p>')
  const v = rbFirst(rbVariant(two))
  assert.equal(v.body, '첫 문단입니다 좋아요.\n둘째 문단은 조금 더 길게 적었어요 만족.')
  assert.equal(rbFirst(fakeDocument(RB_FULL)).body, RB_BODY) // 기존 접힘 복사본 제거는 그대로
})

test('가짜 HTML: 지연 로딩 사진은 data-src를 쓰고 빈 그림 주소는 버린다', () => {
  const lazy = (c) => c.replace(`<img src="${RB_PHOTO}" alt="" width="300">`, `<img src="https://img.example.com/blank.gif" data-src="${RB_PHOTO}" alt="" width="300"><img src="https://img.example.com/spacer.gif" alt="" width="300">`)
  assert.deepEqual(rbFirst(rbVariant(lazy)).photos, [RB_PHOTO])
})

test('가짜 HTML: 닉네임 앞의 베스트·LV 배지는 닉네임이 아니다', () => {
  const badge = (c) => c.replace('<span class="n1">지루한플럼반바지</span>', '<span class="bd">베스트</span><span class="lv">LV.3</span><span class="n1">지루한플럼반바지</span>')
  assert.equal(rbFirst(rbVariant(badge)).nick, '지루한플럼반바지')
})

test('가짜 HTML: 본문이 없으면 빈 문장 목록을 주고 content.js는 빈 문단을 그리지 않는다', async () => {
  const empty = (c) => c.replace(`<p class="t1">${RB_BODY}</p><p class="t2">${RB_BODY} ...</p>`, '')
  const view = analyzePage(rbVariant(empty), 'https://shop.example/p/9', { height: 170, weight: 70 }, '').reviewViews
  for (const rv of [...(view?.matched || []), ...(view?.others || [])]) assert.deepEqual(rv.sentences, [])
  const { created } = await runContentInFakeDom(RB_FULL.replaceAll(RB_BODY, '').replaceAll(' ...', ''))
  assert.equal(created.filter((e) => e.className === 'sent' && !e.textContent).length, 0)
})

test('가짜 HTML: 문장이 40개를 넘으면 잘렸다는 표시를 주고, 카드를 감싼 <a> 안의 본문도 읽는다', () => {
  const longBody = Array.from({ length: 45 }, (_, i) => `문장 ${i + 1}번 좋아요.`).join(' ')
  const doc = rbVariant((c) => c.replace(`<p class="t1">${RB_BODY}</p><p class="t2">${RB_BODY} ...</p>`, `<p class="t1">${longBody}</p>`))
  const rv = analyzePage(doc, 'https://shop.example/p/9', { height: 170, weight: 70 }, '').reviewViews
  const one = [...rv.matched, ...rv.others][0]
  assert.equal(one.sentences.length, 40)
  assert.equal(one.sentencesCut, true)
  const wrapped = fakeDocument(`<html><body><a href="/r/1"><div class="card"><span>닉</span><span>상품명</span><span>${RB_PRODUCT}</span><span>구매옵션</span><span>그레이 · 2 (L)</span><p>따뜻하고 가벼워서 만족해요.</p></div></a></body></html>`)
  assert.equal(extractCardView(wrapped.querySelectorAll('div')[0]).body, '따뜻하고 가벼워서 만족해요.')
})

// ---- 옷장 가져오기·리뷰 탭 (전부 가짜 HTML과 가짜 데이터예요. 실제 무신사·크롬에서 확인한 것이 아니에요) ----
const fakeEnvelope = (patch = {}) => ({
  app: 'fitcheck', kind: 'wardrobe-item', v: 1,
  item: {
    product: { name: '가짜 니트', mall: 'shop.example', category: 'top', image: 'https://img.example.com/p.jpg', url: 'https://shop.example/p/1' },
    size: 'M', measures: { chest: 104, shoulder: 50 },
    verdicts: [{ part: 'chest', label: '가슴', verdict: '적당', key: 'regular', ease: 8 }],
    reviews: [{ nick: '가짜닉', text: '가짜 리뷰 본문', photos: ['https://img.example.com/r1.jpg'], height: 175, weight: 70, size: 'M', fitLabel: '잘 맞아요', similarity: 80 }],
    ...patch,
  },
})

test('가짜 데이터: 내보낸 봉투를 다시 가져오면 같은 내용이 된다 (왕복)', () => {
  const r = analyzePage(fakeDocument(VIEW_HTML(chartTable(OPTION_LIST_LABELS()))), 'https://shop.example/products/1', fakeProfile)
  const env = buildExportEnvelope(r, { now: 1000 })
  assert.deepEqual([env.app, env.kind, env.v], ['fitcheck', 'wardrobe-item', 1])
  const back = parseImportText(JSON.stringify(env), { now: 2000 })
  assert.equal(back.ok, true)
  assert.equal(back.item.source, 'extension')
  assert.equal(back.item.product.name, r.name)
  assert.equal(back.item.product.mall, 'shop.example')
  assert.equal(back.item.product.url, 'https://shop.example/products/1')
  assert.equal(back.item.size, r.recommendedLabel)
  assert.ok(back.item.verdicts.length > 0 && back.item.measures)
  assert.equal(back.item.reviews.length, Math.min(IMPORT_LIMITS.reviews, r.reviewViews.matched.length + r.reviewViews.others.length))
  assert.deepEqual(back.item.reviews.map((x) => x.text), env.item.reviews.map((x) => x.text))
  assert.equal(buildExportEnvelope({ status: 'no-data' }), null)
})

test('가짜 데이터: 가져오기 거부 (javascript:·data: 주소, 잘못된 형식, 큰 입력, 다른 앱·버전)', () => {
  const ok = parseImportText(JSON.stringify(fakeEnvelope()))
  assert.equal(ok.ok, true)
  const bad = (text) => assert.equal(parseImportText(text).ok, false, String(text).slice(0, 40))
  bad('')
  bad('   ')
  bad('이건 JSON이 아니에요')
  bad('[1,2]')
  bad('x'.repeat(IMPORT_LIMITS.text + 1))
  bad(JSON.stringify({ ...fakeEnvelope(), app: 'other' }))
  bad(JSON.stringify({ ...fakeEnvelope(), kind: 'profile' }))
  bad(JSON.stringify({ ...fakeEnvelope(), v: 2 }))
  bad(JSON.stringify({ ...fakeEnvelope(), item: null }))
  bad(JSON.stringify(fakeEnvelope({ product: { name: 'x', category: 'weird' } })))
  bad(JSON.stringify(fakeEnvelope({ product: { name: 123, category: 'top' } })))
  bad(JSON.stringify(fakeEnvelope({ measures: 'abc' })))
  bad(JSON.stringify(fakeEnvelope({ reviews: 'abc' })))
  bad(JSON.stringify(fakeEnvelope({ size: { a: 1 } })))
  // 나쁜 주소는 항목은 받되 그 주소만 버린다
  const evil = parseImportText(JSON.stringify(fakeEnvelope({
    product: { name: '가짜', category: 'top', image: 'javascript:alert(1)', url: 'data:text/html,hi' },
    reviews: [{ text: '본문', photos: ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'file:///etc/passwd', 'ftp://x/y.jpg', 'https://ok.example/a.jpg', 'https://x.example/' + 'a'.repeat(600)] }],
  })))
  assert.equal(evil.ok, true)
  assert.equal(evil.item.product.image, null)
  assert.equal(evil.item.product.url, '')
  assert.deepEqual(evil.item.reviews[0].photos, ['https://ok.example/a.jpg'])
})

test('가짜 데이터: 가져오기 길이·개수·범위 제한과 모르는 키 버리기', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ nick: 'n'.repeat(50), text: `리뷰${i} ` + 'ㅇ'.repeat(900), photos: Array.from({ length: 9 }, (_, k) => `https://img.example.com/${i}-${k}.jpg`), height: 90 + i * 5, weight: 20 + i * 7, evil: '<script>' }))
  const res = parseImportText(JSON.stringify(fakeEnvelope({
    product: { name: '이'.repeat(500), mall: 'm'.repeat(100), category: 'top', url: 'https://shop.example/p/1', extra: 'x' },
    reviews: many, hacked: true, size: 'L'.repeat(100),
  })))
  assert.equal(res.ok, true)
  const it = res.item
  assert.equal(it.product.name.length, IMPORT_LIMITS.name)
  assert.equal(it.product.mall.length, IMPORT_LIMITS.mall)
  assert.equal(it.size.length, IMPORT_LIMITS.size)
  assert.ok(it.reviews.length <= IMPORT_LIMITS.reviews)
  assert.ok(it.reviews.every((r) => r.nick.length <= IMPORT_LIMITS.nick && r.text.length <= IMPORT_LIMITS.review && r.photos.length <= IMPORT_LIMITS.photosPerReview))
  assert.ok(it.reviews.reduce((n, r) => n + r.photos.length, 0) <= IMPORT_LIMITS.photosTotal)
  assert.ok(it.reviews.every((r) => (r.height == null || (r.height >= 100 && r.height <= 230)) && (r.weight == null || (r.weight >= 30 && r.weight <= 200))))
  assert.ok(!('hacked' in it) && !('extra' in it.product) && it.reviews.every((r) => !('evil' in r)))
  assert.equal(sanitizeItem(null), null)
  // 같은 상품·같은 사이즈는 새 항목으로 바뀐다
  const a = sanitizeItem(fakeEnvelope().item)
  const b = sanitizeItem(fakeEnvelope().item)
  assert.equal(addImportedItem([a], b).length, 1)
  assert.equal(addImportedItem([a], { ...b, size: 'L' }).length, 2)
})

test('가짜 데이터: 같은 옷을 다시 가져와도 기존 합성 이미지와 id를 이어받는다', () => {
  const old = { ...sanitizeItem(fakeEnvelope().item), id: 'w-old', image: 'data:image/png;base64,AAAA', imageKind: 'ai' }
  const fresh = sanitizeItem(fakeEnvelope().item)
  const out = addImportedItem([old], fresh)
  assert.equal(out.length, 1)
  assert.equal(out[0].id, 'w-old')
  assert.equal(out[0].image, old.image)
  assert.equal(out[0].imageKind, 'ai')
  assert.deepEqual(out[0].reviews, fresh.reviews)
})

test('가짜 데이터: 리뷰 사진은 https만, 중복은 한 번만 남기고 measures는 유효한 키부터 12개를 채운다', () => {
  const res = parseImportText(JSON.stringify(fakeEnvelope({
    reviews: [{ text: '본문', photos: ['http://img.example.com/a.jpg', 'https://img.example.com/b.jpg', 'https://img.example.com/b.jpg'] }],
  })))
  assert.deepEqual(res.item.reviews[0].photos, ['https://img.example.com/b.jpg'])
  const junk = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`bad_${i}`, 1]))
  const it = sanitizeItem({ ...fakeEnvelope().item, measures: { ...junk, chest: 50, length: 70 } })
  assert.equal(it.measures.chest, 50)
  assert.equal(it.measures.length, 70)
})

test('가짜 데이터: trimNote는 지워진 리뷰와 밀려난 옷을 문구로 알린다', async () => {
  const { trimNote } = await import('../src/lib/storage.js')
  assert.equal(trimNote({ trimmed: false }), '')
  assert.match(trimNote({ trimmed: true, reviewsCleared: 2, imagesCleared: 0, droppedItems: 0 }), /리뷰를 지웠어요/)
  assert.match(trimNote({ trimmed: true, reviewsCleared: 0, imagesCleared: 1, droppedItems: 3 }), /3개가 빠졌어요.*합성 이미지/)
})

test('가짜 데이터: saveWardrobe는 용량이 부족하면 이미지, 그다음 리뷰 순으로 오래된 항목부터 덜어낸다', async () => {
  const { saveWardrobe } = await import('../src/lib/storage.js')
  const prev = globalThis.localStorage
  const mk = (id) => ({ id, product: { name: id, category: 'top', url: `https://s.example/${id}` }, size: 'M', image: 'data:image/png;base64,AAAA', imageKind: 'ai', reviews: [{ text: '리뷰', photos: [] }] })
  try {
    const strip = (w, reviews) => ({ ...w, image: null, imageKind: null, reviews })
    const [a, b, c] = [mk('a'), mk('b'), mk('c')]
    // 이미지를 다 빼고 c의 리뷰까지 빼야 들어가는 용량
    const limit = JSON.stringify([strip(a, a.reviews), strip(b, b.reviews), strip(c, [])]).length
    globalThis.localStorage = { getItem: () => null, removeItem() {}, setItem: (k, v) => { if (v.length > limit) throw new Error('quota') } }
    const res = saveWardrobe([a, b, c])
    assert.equal(res.failed, undefined)
    assert.ok(res.list.every((w) => w.image === null), '이미지가 먼저 모두 빠져요')
    assert.deepEqual(res.list.map((w) => w.reviews.length), [1, 1, 0], '그다음 가장 오래된 항목의 리뷰부터 빠져요')
    assert.equal(res.reviewsCleared, 1)
    assert.equal(res.imagesCleared, 3)
    globalThis.localStorage = { getItem: () => null, removeItem() {}, setItem() { throw new Error('quota') } }
    assert.equal(saveWardrobe([mk('a')]).failed, true)
  } finally {
    if (prev === undefined) delete globalThis.localStorage
    else globalThis.localStorage = prev
  }
})

test('가짜 HTML: 닉네임·리뷰 본문은 진단 리포트와 기여 기록에 들어가지 않는다', () => {
  const doc = fakeDocument(RB_FULL)
  const r = analyzePage(doc, 'https://www.musinsa.com/products/1', { height: 170, weight: 70, gender: 'male', preferredFit: 'regular' })
  assert.equal(r.status, 'ok')
  const secrets = ['지루한플럼반바지', RB_BODY.slice(0, 20), RB_PHOTO]
  const mine = [...r.reviewViews.matched, ...r.reviewViews.others]
  assert.ok(mine.some((v) => v.nick === '지루한플럼반바지' && v.text.includes(RB_BODY.slice(0, 20))), '카드용 값에는 있어요')
  const report = formatReport(r.diagnostics)
  const diag = JSON.stringify(r.diagnostics)
  const rec = toContribution({ url: 'https://www.musinsa.com/products/1', productName: r.name, category: 'top', size: 'M', result: 'true', returned: false, parts: {}, savedAt: 1 }, { gender: 'male', height: 170, weight: 70, preferredFit: 'regular' }, true)
  assert.ok(rec)
  for (const piece of secrets) {
    assert.ok(!report.includes(piece), `리포트: ${piece}`)
    assert.ok(!diag.includes(piece), `진단 값: ${piece}`)
    assert.ok(!JSON.stringify(rec).includes(piece), `기여 기록: ${piece}`)
  }
  // 내보내기 봉투에는 있다 (사용자가 누를 때만 만들어요)
  assert.ok(JSON.stringify(buildExportEnvelope(r)).includes('지루한플럼반바지'))
})

await atest('content.js(가짜 DOM, vm): 리뷰 탭 4개와 사진 모아보기, 내 옷장으로 보내기 버튼이 오류 없이 그려진다', async () => {
  const { texts, created } = await runContentInFakeDom(RB_FULL)
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  const tabs = created.filter((e) => e.className.split(' ').includes('rtab'))
  assert.deepEqual(tabs.map((t) => t.textContent), ['비슷한 체형', '전체 리뷰', '사진 모아보기'])
  assert.equal(created.find((e) => e.children.includes(tabs[0]))?.className, 'rtabs', '리뷰 탭 목록은 사이즈 알약 탭(tabs)과 다른 클래스')
  assert.ok(tabs.every((t) => !t.className.split(' ').includes('tab')), '리뷰 탭은 사이즈 알약 탭(tab) 클래스를 같이 쓰지 않아요')
  const panel = created.find((e) => e.className === 'tp')
  assert.ok(panel, '스크롤 패널')
  tabs[1]._l.click()
  assert.deepEqual(tabs.map((t) => t.className), ['rtab', 'rtab on', 'rtab'], '누른 리뷰 탭만 rtab on')
  assert.ok(panel.children.length > 0, '리뷰 탭을 누른 뒤 패널이 비어 있지 않아요')
  tabs[2]._l.click()
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)) // 착용 사진 고르기(비동기)를 기다려요
  const imgs = created.filter((e) => e.tagName === 'IMG' && e.className === 'ph big')
  assert.ok(imgs.length >= 1 && imgs.every((i) => i.src.startsWith('https://') && i.referrerPolicy === 'no-referrer' && i.loading === 'lazy'))
  assert.ok(!created.some((e) => e.tagName === 'IMG' && /^(javascript|data):/i.test(e.src || '')))
  const send = created.find((e) => e.tagName === 'BUTTON' && e.textContent === '내 옷장으로 보내기')
  assert.ok(send, '보내기 버튼')
  assert.ok(!texts.some((t) => t.includes('3일 안에') || t.includes('localhost:5173')), '보내기 안내문·개발 서버 링크는 없어요')
  assert.ok(!texts.some((t) => t.includes('닉네임·리뷰 원문') || t.includes('서버로 보내지 않고')), '앞 문장 삭제')
  const more = created.find((e) => e.tagName === 'BUTTON' && e.textContent === '리뷰 더 불러오기')
  const stopBtn = created.findLast((e) => e.tagName === 'BUTTON' && e.textContent === '중단')
  const row = created.find((e) => e.children.includes(more))
  assert.ok(more && stopBtn && row && row.className === 'btns' && row.children.includes(stopBtn), '불러오기와 중단은 같은 .btns 안')
  assert.ok(created.find((e) => e.children.includes(send))?.className === 'btns', '보내기 버튼도 .btns 안')
  const css = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  const gap = css.match(/\.btns\{[^}]*gap:(\d+)px/)
  assert.ok(gap && Number(gap[1]) >= 8 && /\.btns\{[^}]*flex-wrap:wrap/.test(css), '.btns 간격 8px 이상, 줄바꿈 허용')
  assert.ok(!created.some((e) => e.tagName === 'TEXTAREA' && e.readOnly), '누르기 전에는 내용을 만들지 않아요')
  await send._l.click()
  await new Promise((r) => setTimeout(r, 20))
  const copy = created.find((e) => e.tagName === 'BUTTON' && e.textContent === '붙여넣기용으로 복사')
  assert.ok(copy, '대체 복사 버튼')
  copy._l.click()
  await new Promise((r) => setTimeout(r, 20))
  const ta = created.find((e) => e.tagName === 'TEXTAREA' && e.readOnly)
  assert.ok(ta, '읽기 전용 칸')
  assert.equal(parseImportText(ta.value).ok, true)
})

await atest('content.js(가짜 DOM, vm): 비슷한 체형 사진을 누르면 확대 오버레이가 뜨고 Esc·닫기·바깥 클릭으로 닫히며 http는 열리지 않는다', async () => {
  const { created } = await runContentInFakeDom(RB_FULL)
  const thumbs = created.filter((e) => e.tagName === 'IMG' && e.className === 'ph')
  assert.ok(thumbs.length >= 1, '비슷한 체형 탭의 작은 사진')
  const t = thumbs[0]
  assert.equal(t.tabIndex, 0, '키보드로 닿아요')
  const zooms = () => created.filter((e) => e.className === 'zoom')
  assert.equal(zooms().length, 0, '누르기 전에는 없어요')
  t._l.click()
  const ov = zooms()[0]
  assert.ok(ov, '확대 오버레이')
  const big = ov.children.find((c) => c.tagName === 'IMG')
  assert.ok(big.src.startsWith('https://') && big.referrerPolicy === 'no-referrer')
  let removed = 0
  ov.remove = () => { removed += 1 }
  const closeBtn = ov.children.find((c) => c.tagName === 'BUTTON' && c.className.includes('zx'))
  assert.ok(closeBtn, '닫기 버튼')
  ov._l.keydown({ key: 'Escape' })
  assert.equal(removed, 1, 'Esc로 닫혀요')
  closeBtn._l.click()
  assert.equal(removed, 2, '닫기 버튼')
  ov._l.click({ target: ov })
  assert.equal(removed, 3, '바깥 클릭')
  ov._l.click({ target: big })
  assert.equal(removed, 3, '사진 자체를 눌러도 닫히지 않아요')
  // 키보드: Enter로 열린다
  const before = zooms().length
  t._l.keydown({ key: 'Enter' })
  assert.equal(zooms().length, before + 1)
})

await atest('content.js(가짜 DOM, vm): http 사진은 확대하지 않는다', async () => {
  const html = RB_FULL.replace(new RegExp(RB_PHOTO.replace(/[.]/g, '\\.'), 'g'), 'http://img.example.com/insecure.jpg')
  const { created } = await runContentInFakeDom(html)
  const thumbs = created.filter((e) => e.tagName === 'IMG' && e.className === 'ph' && e.src.startsWith('http://'))
  for (const t of thumbs) {
    assert.ok(!t._l?.click, 'http 사진에는 클릭 핸들러가 없어요')
    assert.notEqual(t.tabIndex, 0)
  }
  assert.ok(!created.some((e) => e.className === 'zoom'))
})

await atest('content.js(가짜 DOM, vm): 보내기를 누르면 변환된 항목이 확장 저장소 대기열에 들어가고 체형 정보는 없다', async () => {
  const { created, storageCalls } = await runContentInFakeDom(RB_FULL)
  const before = storageCalls.length
  const send = created.find((e) => e.tagName === 'BUTTON' && e.textContent === '내 옷장으로 보내기')
  await send._l.click()
  await new Promise((r) => setTimeout(r, 20))
  const sets = storageCalls.slice(before).filter((c) => c[0] === 'set')
  assert.equal(sets.length, 1)
  const queue = sets[0][1][0][SYNC_QUEUE_KEY]
  assert.equal(queue.length, 1)
  assert.equal(parseImportText(JSON.stringify(queue[0].envelope)).ok, true)
  const dump = JSON.stringify(queue)
  assert.ok(!dump.includes('"height":175') || !dump.includes('preferredFit'), '체형 정보 없음')
  assert.ok(!dump.includes('preferredFit') && !dump.includes('footLength'))
  assert.ok(!created.some((e) => e.tagName === 'A' && /개발 서버/.test(e.textContent)), '개발 서버 웹 열기 링크는 없어요')
})

test('content.js 소스: 보내기는 클릭 핸들러 안에서만 만들고 네트워크 호출을 쓰지 않는다', () => {
  const src = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(src))
  assert.ok(/addEventListener\('click', async \(\) => \{\n\s+const env = buildExportEnvelope/.test(src))
})


// ---- 성별 + 체형 유사도 기준 (가짜 HTML·가짜 데이터만 사용. 기준 숫자는 설계상 판단이고 실제 데이터로 검증한 값이 아니에요) ----
test('가짜 문자열: 체형 정보 줄에서 성별을 읽는다 (남성/여성/남자/여자/남/여, 구분자 여러 가지)', () => {
  for (const [s, g] of [['남성 · 170cm · 70kg', 'male'], ['여성 · 160cm · 50kg', 'female'], ['남자 175cm 70kg', 'male'], ['여자 / 158cm / 48kg', 'female'], ['남 180cm 75kg', 'male'], ['여 162cm 52kg', 'female']]) {
    assert.equal(parseGender(s), g, s)
    assert.equal(parseGender(s, true), g, `strict ${s}`)
  }
  assert.equal(parseGender('170cm · 70kg'), null)
  assert.equal(parseGender(''), null)
})

test('가짜 문자열: 리뷰 본문 속 단어는 성별로 읽지 않는다 (카드 전체 글에서는 숫자 옆 표기만)', () => {
  assert.equal(parseGender('남자친구 선물로 샀어요. 여름에 입기 좋아요. 키 170 몸무게 70', true), null)
  assert.equal(parseGender('여자친구가 170cm 입니다', true), null)
  assert.equal(parseGender('남성용인데 170cm 70kg 입니다', true), null)
})

test('가짜 HTML: 리뷰 카드의 체형 줄에서 review.gender를 읽고 본문 속 단어는 무시한다', () => {
  const card = (info, body) => `<div class="review-item"><span>${info}</span> <span>구매 옵션 1 (M)</span> <p>${body}</p></div>`
  const doc = fakeDocument(wrapBody(`${optionsHtml}${chartTable(OPTION_LIST_LABELS())}${card('남성 · 175cm · 70kg', '정사이즈예요 잘 맞아요')}${card('여성 · 160cm · 50kg', '남자친구 선물 정사이즈 잘 맞아요')}${card('175cm · 70kg', '남자친구 선물 정사이즈 잘 맞아요')}`))
  const p = parsePage(doc, '')
  const g = p.reviews.map((r) => r.gender)
  assert.ok(g.includes('male') && g.includes('female'))
  assert.ok(p.reviews.every((r) => r.gender === 'male' || r.gender === 'female' || r.gender === null))
  assert.ok(p.reviews.filter((r) => r.height === 175 && r.gender === 'female').length === 0)
})

test('가짜 데이터: 성별이 다르면 0점이고 matched에 절대 들어가지 않는다 (기준 0이어도)', () => {
  const me = { gender: 'male', height: 175, weight: 70 }
  const r = { height: 175, weight: 70, gender: 'female' }
  assert.equal(bodySimilarity(me, r), 0)
  assert.equal(matchReviews(me, [r], 0).length, 0)
  assert.equal(splitReviews(me, [r], 0).others.length, 1)
})

test('가짜 데이터: 후기 성별을 못 읽으면 10점 감점, 내 성별이 없으면 성별을 따지지 않는다', () => {
  const me = { gender: 'male', height: 175, weight: 70 }
  assert.equal(bodySimilarity(me, { height: 175, weight: 70, gender: 'male' }), 100)
  assert.equal(bodySimilarity(me, { height: 175, weight: 70, gender: null }), 100 - BODY_SIM.unknownGenderPenalty)
  assert.equal(bodySimilarity(me, { height: 175, weight: 70 }), 100 - BODY_SIM.unknownGenderPenalty)
  const noG = { height: 175, weight: 70 }
  assert.equal(bodySimilarity(noG, { height: 175, weight: 70, gender: 'female' }), 100)
  assert.equal(bodySimilarity(noG, { height: 175, weight: 70 }), 100)
  assert.equal(bodySimilarity(me, { height: null, weight: 70, gender: 'male' }), null)
})

test('가짜 데이터: 키가 같아도 몸무게 20kg 차이는 비슷한 체형이 아니다, 가까운 체형은 맞는다', () => {
  const me = { gender: 'male', height: 175, weight: 70 }
  assert.ok(bodySimilarity(me, { height: 175, weight: 90, gender: 'male' }) < BODY_SIM.threshold)
  assert.equal(matchReviews(me, [{ height: 175, weight: 90, gender: 'male' }]).length, 0)
  assert.ok(bodySimilarity(me, { height: 177, weight: 72, gender: 'male' }) >= BODY_SIM.threshold)
  assert.equal(matchReviews(me, [{ height: 177, weight: 72, gender: 'male' }]).length, 1)
  assert.equal(BODY_SIM.threshold, 65)
})

test('가짜 데이터: 체형 차이가 커질수록 유사도는 줄어들기만 한다', () => {
  const me = { gender: 'female', height: 165, weight: 55 }
  let prev = Infinity
  for (let d = 0; d <= 40; d++) {
    const sim = bodySimilarity(me, { height: 165 + d, weight: 55 + d, gender: 'female' })
    assert.ok(sim <= prev)
    prev = sim
  }
  assert.equal(prev, 0)
})


// ---- 확장 → 웹 옷장 자동 전달 (가짜 데이터·가짜 창·가짜 chrome.storage만 사용. 실제 크롬에서 확인한 것이 아니에요) ----
const FAKE_ENV = (name = '가짜 니트', url = 'https://shop.example/p/1', size = 'L') => ({
  app: 'fitcheck', kind: 'wardrobe-item', v: 1,
  item: { product: { name, mall: '가짜몰', category: 'top', image: null, url }, size, measures: { chest: 55 }, verdicts: [], reviews: [{ nick: '가짜닉', text: '가짜 리뷰', photos: ['https://img.example/a.jpg'] }] },
})
const NOW = 1_800_000_000_000

test('가짜 데이터 sync: 대기열 넣기 - 항목 id·시간이 붙고 같은 상품·사이즈는 하나로 합쳐진다', () => {
  let q = []
  const a = enqueue(q, FAKE_ENV('A'), { now: NOW, id: 'qaaaaaaa' })
  assert.equal(a.ok, true)
  q = a.queue
  const b = enqueue(q, FAKE_ENV('B', 'https://shop.example/p/2'), { now: NOW + 1, id: 'qbbbbbbb' })
  q = b.queue
  assert.equal(q.length, 2)
  const a2 = enqueue(q, FAKE_ENV('A2'), { now: NOW + 2, id: 'qcccccc1' }) // 같은 상품·사이즈
  assert.deepEqual(a2.queue.map((e) => e.envelope.item.product.name), ['B', 'A2'])
  assert.equal(enqueue(q, null).ok, false)
  assert.equal(enqueue(q, { item: 1 }).ok, false)
  assert.match(newQueueId(NOW, 0.5), /^q[a-z0-9]{6,40}$/)
})

test('가짜 데이터 sync: 대기열 상한과 만료, 형식이 틀린 항목 제거', () => {
  let q = []
  for (let i = 0; i < QUEUE_MAX + 5; i++) q = enqueue(q, FAKE_ENV(`n${i}`, `https://shop.example/p/${i}`), { now: NOW + i, id: `qid${String(i).padStart(5, '0')}` }).queue
  assert.equal(q.length, QUEUE_MAX)
  assert.equal(q[q.length - 1].envelope.item.product.name, `n${QUEUE_MAX + 4}`, '오래된 것부터 버림')
  const later = NOW + QUEUE_TTL_MS + 5000
  assert.deepEqual(pruneQueue(q, later).map((e) => e.queuedAt), q.filter((e) => later - e.queuedAt <= QUEUE_TTL_MS).map((e) => e.queuedAt))
  assert.equal(pruneQueue(q, NOW + QUEUE_TTL_MS + 10_000_000).length, 0, '모두 만료')
  const bad = [{ id: 'x', queuedAt: NOW, envelope: {} }, { id: 'qgood1234', queuedAt: NOW, envelope: {} }, { id: 'qgood1234', queuedAt: NOW, envelope: {} }, null, 'str', { id: 'qfuture12', queuedAt: NOW + 3_600_000, envelope: {} }]
  assert.deepEqual(pruneQueue(bad, NOW).map((e) => e.id), ['qgood1234'])
  assert.deepEqual(pruneQueue('nope', NOW), [])
  const big = { app: 'fitcheck', kind: 'wardrobe-item', v: 1, item: { x: 'a'.repeat(IMPORT_LIMITS.text + 1) } }
  assert.equal(enqueue([], big, { now: NOW }).ok, false, '너무 큰 항목')
})

test('가짜 데이터 sync: ack로 대기열에서 삭제하고 모르는 id는 무시한다', () => {
  const q = ['qaaaaaaa', 'qbbbbbbb', 'qcccccc1'].map((id, i) => ({ id, queuedAt: NOW + i, envelope: FAKE_ENV() }))
  assert.deepEqual(removeAcked(q, ['qbbbbbbb', 'qzzzzzzz']).map((e) => e.id), ['qaaaaaaa', 'qcccccc1'])
  assert.equal(removeAcked(q, null).length, 3)
})

test('가짜 데이터 sync: 페이지 허용 판정 - 허용 출처와 fit-check.html 파일만', () => {
  for (const o of WEB_APP_ORIGINS) assert.equal(isAllowedPage({ protocol: new URL(o).protocol, origin: o, pathname: '/' }), true, o)
  assert.equal(isAllowedPage({ protocol: 'file:', origin: 'null', pathname: '/Users/x/fit-check/dist/fit-check.html' }), true)
  for (const loc of [
    { protocol: 'file:', origin: 'null', pathname: '/Users/x/evil.html' },
    { protocol: 'file:', origin: 'null', pathname: '/Users/x/fit-check.html/../a.html' },
    { protocol: 'https:', origin: 'https://evil.example', pathname: '/' },
    { protocol: 'http:', origin: 'http://localhost:3000', pathname: '/' },
    { protocol: 'https:', origin: 'https://localhost:5173', pathname: '/' },
    { protocol: 'http:', origin: 'http://localhost:5173.evil.example', pathname: '/' },
    null, {},
  ]) assert.equal(isAllowedPage(loc), false, JSON.stringify(loc))
})

test('가짜 데이터 sync: manifest의 브리지 matches가 허용 출처 상수와 일치한다', () => {
  const bridge = EXT_MANIFEST.content_scripts.find((c) => c.js.includes('bridge.js'))
  assert.ok(bridge)
  assert.deepEqual([...bridge.matches].sort(), [...BRIDGE_MATCHES].sort())
  assert.ok(!EXT_MANIFEST.content_scripts.find((c) => c.js.includes('content.js')).matches.some((m) => /localhost|127\.0\.0\.1|file:/.test(m)), '쇼핑몰 content script에는 웹 앱 주소가 없다')
  assert.ok(bridge.matches.filter((m) => m.startsWith('file:')).every((m) => m === 'file:///*/fit-check.html'))
  const bad = { ...EXT_MANIFEST, content_scripts: [{ matches: ['file:///*'], js: ['bridge.js'] }] }
  assert.ok(checkManifest(bad).some((e) => e.includes('file://')))
})

test('가짜 데이터 sync: message 이벤트 신뢰 판정 - source, origin, file:// 의 null origin', () => {
  const win = {}
  const http = { protocol: 'http:', origin: 'http://localhost:5173' }
  const file = { protocol: 'file:', origin: 'null' }
  const ev = (o) => ({ data: { a: 1 }, source: win, origin: 'http://localhost:5173', ...o })
  assert.equal(isTrustedMessage(ev(), win, http), true)
  assert.equal(isTrustedMessage(ev({ source: {} }), win, http), false, '다른 창(iframe 등)')
  assert.equal(isTrustedMessage(ev({ source: null }), win, http), false)
  assert.equal(isTrustedMessage(ev({ origin: 'https://evil.example' }), win, http), false)
  assert.equal(isTrustedMessage(ev({ origin: 'null' }), win, http), false, 'http 페이지에서 null origin 거부')
  assert.equal(isTrustedMessage(ev({ data: 'str' }), win, http), false)
  assert.equal(isTrustedMessage(ev({ data: [1] }), win, http), false)
  assert.equal(isTrustedMessage(ev({ origin: 'null' }), win, file), true)
  assert.equal(isTrustedMessage(ev({ origin: 'http://localhost:5173' }), win, file), false)
  assert.equal(isTrustedMessage(ev({ origin: 'null', source: {} }), win, file), false)
  assert.equal(postTargetOrigin(http), 'http://localhost:5173')
  assert.equal(postTargetOrigin(file), '*')
})

test('가짜 데이터 sync: 메시지 모양 검사 - 틀린 메시지는 거부한다', () => {
  const q = [{ id: 'qaaaaaaa', queuedAt: NOW, envelope: FAKE_ENV() }]
  assert.equal(parseDeliverMessage(makeDeliverMessage(q)).length, 1)
  for (const m of [null, 'x', {}, { ...makeDeliverMessage(q), source: 'other' }, { ...makeDeliverMessage(q), v: 2 }, { ...makeDeliverMessage(q), type: 'ack' }, { ...makeDeliverMessage(q), entries: 'x' }]) assert.equal(parseDeliverMessage(m), null)
  assert.deepEqual(parseDeliverMessage({ ...makeDeliverMessage(q), entries: [...q, { id: 'bad', queuedAt: 1, envelope: {} }, null] }).map((e) => e.id), ['qaaaaaaa'])
  assert.deepEqual(parseAckMessage(makeAckMessage(['qaaaaaaa'])), ['qaaaaaaa'])
  assert.deepEqual(parseAckMessage({ ...makeAckMessage([]), ids: ['qaaaaaaa', 5, 'bad id', { a: 1 }] }), ['qaaaaaaa'])
  for (const m of [null, {}, { ...makeAckMessage(['qaaaaaaa']), source: 'fitcheck-ext' }, { ...makeAckMessage(['qaaaaaaa']), ids: 'x' }, makeDeliverMessage(q)]) assert.equal(parseAckMessage(m), null)
  assert.equal(isReadyMessage(makeReadyMessage()), true)
  assert.equal(isReadyMessage({ ...makeReadyMessage(), source: 'x' }), false)
  assert.equal(isReadyMessage(makeAckMessage([])), false)
})

test('가짜 데이터 sync: 전달 반영 - 한 번만 저장(중복 전달), 형식 오류·만료는 건너뛰고 처리 완료로 표시', () => {
  const entries = [
    { id: 'qaaaaaaa', queuedAt: NOW, envelope: FAKE_ENV('A', 'https://shop.example/p/1') },
    { id: 'qbbbbbbb', queuedAt: NOW + 1, envelope: FAKE_ENV('B', 'https://shop.example/p/2') },
  ]
  const r1 = applyDelivery([], entries, [], { now: NOW + 5, addItem: addImportedItem })
  assert.deepEqual(r1.savedIds.sort(), ['qaaaaaaa', 'qbbbbbbb'])
  assert.deepEqual(r1.list.map((w) => w.product.name), ['B', 'A'], '최근 것이 맨 앞')
  assert.ok(r1.list.every((w) => w.source === 'extension'))
  assert.equal(syncNotice(r1), '확장에서 2벌 가져왔어요.')
  // 같은 항목을 다시 전달(ack가 늦거나 유실): 저장하지 않고 처리 완료만
  const r2 = applyDelivery(r1.list, entries, r1.seen, { now: NOW + 6, addItem: addImportedItem })
  assert.deepEqual(r2.savedIds, [])
  assert.equal(r2.list.length, 2)
  assert.deepEqual(r2.ignoredIds.sort(), ['qaaaaaaa', 'qbbbbbbb'])
  assert.equal(syncNotice(r2), '')
  // 한 번의 전달 안에서 같은 id가 두 번
  const r3 = applyDelivery([], [entries[0], entries[0]], [], { now: NOW + 5, addItem: addImportedItem })
  assert.equal(r3.list.length, 1)
  assert.equal(r3.duplicates, 1)
  // 형식 오류 / 만료 / 위험 주소
  const evil = FAKE_ENV('악성')
  evil.item.product.url = 'javascript:alert(1)'
  evil.item.product.image = 'data:image/png;base64,AAAA'
  evil.item.reviews[0].photos = ['javascript:1', 'https://ok.example/x.jpg']
  const r4 = applyDelivery([], [
    { id: 'qbad00001', queuedAt: NOW, envelope: { app: 'other' } },
    { id: 'qold00001', queuedAt: NOW - QUEUE_TTL_MS - 1, envelope: FAKE_ENV('만료') },
    { id: 'qevil0001', queuedAt: NOW, envelope: evil },
  ], [], { now: NOW + 5, addItem: addImportedItem })
  assert.equal(r4.rejected, 2)
  assert.deepEqual(r4.savedIds, ['qevil0001'])
  assert.equal(r4.list[0].product.url, '')
  assert.equal(r4.list[0].product.image, null)
  assert.deepEqual(r4.list[0].reviews[0].photos, ['https://ok.example/x.jpg'])
  assert.equal(r4.ignoredIds.length, 2)
  assert.equal(syncNotice({ savedIds: [], rejected: 1 }), '확장에서 보낸 내용을 읽지 못했어요.')
  // seen 상한
  const many = applyDelivery([], [entries[0]], Array.from({ length: 500 }, (_, i) => `qold${i}xxxx`), { now: NOW + 5, addItem: addImportedItem })
  assert.equal(many.seen.length, 200)
  assert.equal(many.seen[many.seen.length - 1], 'qaaaaaaa')
})

test('가짜 데이터 sync: 같은 상품·사이즈가 옷장에 있으면 합성 이미지는 유지하고 id 기준 중복 저장은 없다', () => {
  const existing = [{ id: 'wold', savedAt: 1, product: { name: '기존', mall: '', category: 'top', image: null, emoji: null, url: 'https://shop.example/p/1' }, size: 'L', measures: null, verdicts: [], image: 'data:image/png;base64,XX', imageKind: 'ai', reviews: [] }]
  const r = applyDelivery(existing, [{ id: 'qaaaaaaa', queuedAt: NOW, envelope: FAKE_ENV('새 이름') }], [], { now: NOW + 1, addItem: addImportedItem })
  assert.equal(r.list.length, 1)
  assert.equal(r.list[0].id, 'wold')
  assert.equal(r.list[0].image, 'data:image/png;base64,XX')
  assert.equal(r.list[0].product.name, '새 이름')
})

// 가짜 창: postMessage는 같은 창의 리스너에게 source=창 자신, origin=설정값으로 전달합니다.
function fakeWindow(origin, protocol = 'http:') {
  const listeners = []
  const posted = []
  const win = {
    location: { origin, protocol, pathname: protocol === 'file:' ? '/x/fit-check.html' : '/' },
    posted,
    addEventListener: (t, f) => t === 'message' && listeners.push(f),
    removeEventListener: (t, f) => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1) },
    postMessage(data, target) { posted.push({ data, target }) },
    deliverToSelf(data, ev = {}) { for (const f of [...listeners]) f({ data, source: win, origin: win.location.origin, ...ev }) },
    listenerCount: () => listeners.length,
  }
  return win
}

test('가짜 데이터 sync: 웹 앱 연결 - 전달을 받으면 처리하고 ack, 출처가 다르면 무시, 해제하면 더 받지 않는다', () => {
  const win = fakeWindow('http://localhost:5173')
  const got = []
  const off = connectExtensionSync((entries) => { got.push(entries); return entries.map((e) => e.id) }, win)
  assert.equal(win.posted[0].data.type, 'ready')
  assert.equal(win.posted[0].target, 'http://localhost:5173')
  const q = [{ id: 'qaaaaaaa', queuedAt: NOW, envelope: FAKE_ENV() }]
  win.deliverToSelf(makeDeliverMessage(q), { origin: 'https://evil.example' })
  win.deliverToSelf(makeDeliverMessage(q), { source: {} })
  win.deliverToSelf({ type: 'deliver', entries: q })
  win.deliverToSelf(makeDeliverMessage([]))
  assert.equal(got.length, 0)
  win.deliverToSelf(makeDeliverMessage(q))
  assert.equal(got.length, 1)
  assert.deepEqual(win.posted[1].data, makeAckMessage(['qaaaaaaa']))
  off()
  win.deliverToSelf(makeDeliverMessage(q))
  assert.equal(got.length, 1)
  assert.equal(win.listenerCount(), 0)
  // 저장에 실패해 아무것도 처리하지 못하면 ack를 보내지 않는다
  const w2 = fakeWindow('null', 'file:')
  connectExtensionSync(() => [], w2)
  w2.deliverToSelf(makeDeliverMessage(q))
  assert.equal(w2.posted.length, 1, 'ready만 있고 ack 없음')
  assert.equal(w2.posted[0].target, '*')
})

// 브리지(extension/bridge.js)를 IIFE로 빌드해 가짜 window·chrome.storage에서 실행합니다.
async function runBridge(loc, initialQueue) {
  const root = resolvePath(import.meta.dirname, '..')
  const outDir = mkdtempSync(join(tmpdir(), 'fitcheck-bridge-'))
  try {
    await viteBuild({
      configFile: false, root, logLevel: 'silent', publicDir: false,
      build: { outDir, emptyOutDir: true, minify: false, target: 'es2020', lib: { entry: resolvePath(root, 'extension/bridge.js'), formats: ['iife'], name: 'fitcheck_bridge', fileName: () => 'bridge.js' } },
    })
    const code = readFileSync(join(outDir, 'bridge.js'), 'utf8')
    assert.deepEqual(findUndeclared(code), [])
    assert.ok(!/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket)\b/.test(code))
    const win = fakeWindow(loc.origin, loc.protocol)
    win.location = loc
    const store = { [SYNC_QUEUE_KEY]: initialQueue }
    let changed = null
    const chromeFake = {
      storage: {
        local: {
          get: (k, cb) => cb({ [k]: store[k] }),
          set: (obj, cb) => { Object.assign(store, JSON.parse(JSON.stringify(obj))); changed?.({ [SYNC_QUEUE_KEY]: {} }, 'local'); cb?.() },
        },
        onChanged: { addListener: (f) => { changed = f } },
      },
    }
    const sandbox = { window: win, chrome: chromeFake, console }
    vm.createContext(sandbox)
    vm.runInContext(code, sandbox)
    return { win, store, fireChanged: (area = 'local') => changed?.({ [SYNC_QUEUE_KEY]: {} }, area), hasChangedListener: () => !!changed }
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}

await atest('브리지(가짜 window·chrome.storage): 열릴 때와 ready 요청에 대기열을 전달하고, ack를 받은 항목만 지운다', async () => {
  const now = Date.now()
  const q = [
    { id: 'qaaaaaaa', queuedAt: now - 1000, envelope: FAKE_ENV('A', 'https://shop.example/p/1') },
    { id: 'qbbbbbbb', queuedAt: now - 500, envelope: FAKE_ENV('B', 'https://shop.example/p/2') },
  ]
  const { win, store, fireChanged } = await runBridge({ protocol: 'http:', origin: 'http://localhost:5173', pathname: '/' }, q)
  assert.equal(win.posted.length, 1)
  assert.equal(win.posted[0].data.type, 'deliver')
  assert.equal(win.posted[0].data.entries.length, 2)
  assert.equal(win.posted[0].target, 'http://localhost:5173')
  win.deliverToSelf(makeReadyMessage())
  assert.equal(win.posted.length, 2)
  // 다른 출처·다른 창에서 온 ack는 무시
  win.deliverToSelf(makeAckMessage(['qaaaaaaa']), { origin: 'https://evil.example' })
  win.deliverToSelf(makeAckMessage(['qaaaaaaa']), { source: {} })
  assert.equal(store[SYNC_QUEUE_KEY].length, 2)
  // 모르는 명령은 무시 (페이지가 확장에 시킬 수 있는 일은 ready, ack뿐)
  win.deliverToSelf({ source: 'fitcheck-web', v: 1, type: 'clear-all' })
  win.deliverToSelf({ source: 'fitcheck-web', v: 1, type: 'set-profile', profile: {} })
  assert.equal(store[SYNC_QUEUE_KEY].length, 2)
  win.deliverToSelf(makeAckMessage(['qaaaaaaa']))
  assert.deepEqual(store[SYNC_QUEUE_KEY].map((e) => e.id), ['qbbbbbbb'])
  // 저장소가 바뀌면(웹이 이미 열려 있을 때 새로 보냄) 바로 전달
  const n = win.posted.length
  fireChanged('sync')
  assert.equal(win.posted.length, n, 'local 영역이 아니면 무시')
  fireChanged('local')
  assert.equal(win.posted.length, n + 1)
  win.deliverToSelf(makeAckMessage(['qbbbbbbb']))
  assert.equal(store[SYNC_QUEUE_KEY].length, 0)
  const m = win.posted.length
  fireChanged('local')
  assert.equal(win.posted.length, m, '빈 대기열은 보내지 않아요')
})

await atest('브리지(가짜 window·chrome.storage): 만료·형식 오류 항목은 전달하지 않고 대기열에서 정리한다', async () => {
  const now = Date.now()
  const q = [
    { id: 'qold00001', queuedAt: now - QUEUE_TTL_MS - 1000, envelope: FAKE_ENV('만료') },
    { id: 'bad', queuedAt: now, envelope: {} },
    { id: 'qgood0001', queuedAt: now, envelope: FAKE_ENV('정상') },
  ]
  const { win, store } = await runBridge({ protocol: 'http:', origin: 'http://127.0.0.1:4173', pathname: '/' }, q)
  assert.deepEqual(Array.from(win.posted[0].data.entries, (e) => e.id), ['qgood0001']) // vm 안에서 만든 배열이라 realm이 달라 Array.from으로 옮겨요
  assert.deepEqual(store[SYNC_QUEUE_KEY].map((e) => e.id), ['qgood0001'])
})

await atest('브리지(가짜 window): file:// 단일 HTML에서는 null origin과 targetOrigin * 로 동작한다', async () => {
  const now = Date.now()
  const q = [{ id: 'qaaaaaaa', queuedAt: now, envelope: FAKE_ENV() }]
  const { win, store } = await runBridge({ protocol: 'file:', origin: 'null', pathname: '/Users/x/fit-check/dist/fit-check.html' }, q)
  assert.equal(win.posted[0].target, '*')
  win.deliverToSelf(makeAckMessage(['qaaaaaaa']), { origin: 'http://localhost:5173' })
  assert.equal(store[SYNC_QUEUE_KEY].length, 1)
  win.deliverToSelf(makeAckMessage(['qaaaaaaa']), { origin: 'null' })
  assert.equal(store[SYNC_QUEUE_KEY].length, 0)
})

await atest('브리지(가짜 window): 허용 목록에 없는 페이지에서는 아무것도 하지 않는다', async () => {
  const q = [{ id: 'qaaaaaaa', queuedAt: Date.now(), envelope: FAKE_ENV() }]
  for (const loc of [
    { protocol: 'https:', origin: 'https://evil.example', pathname: '/' },
    { protocol: 'file:', origin: 'null', pathname: '/Users/x/other.html' },
    { protocol: 'http:', origin: 'http://localhost:3000', pathname: '/' },
  ]) {
    const { win, store, hasChangedListener } = await runBridge(loc, q)
    assert.equal(win.posted.length, 0, loc.origin + loc.pathname)
    assert.equal(win.listenerCount(), 0)
    assert.equal(hasChangedListener(), false)
    win.deliverToSelf(makeAckMessage(['qaaaaaaa']))
    assert.equal(store[SYNC_QUEUE_KEY].length, 1)
  }
})

test('빌드된 웹 앱 소스: 자동 가져오기 연결과 알림이 App에 있고, 확장 → 웹 메시지에 체형 정보 필드가 없다(체형은 웹 → 확장만)', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.ok(app.includes('connectExtensionSync') && app.includes('applyDelivery') && app.includes('sync-notice'))
  const sync = readFileSync(new URL('../src/lib/wardrobeSync.js', import.meta.url), 'utf8')
  assert.ok(!/preferredFit|footLength|loadProfile|EXT_PROFILE_KEY/.test(sync))
  const bridge = readFileSync(new URL('../extension/bridge.js', import.meta.url), 'utf8')
  // 체형은 웹 → 확장 한 방향만: 브리지는 체형을 읽지 않고(get 없음), buildProfile을 거친 값만 써요.
  assert.ok(!/get\(\s*EXT_PROFILE_KEY|fitcheckProfile|innerHTML|eval\(/.test(bridge))
  assert.ok(/buildProfile\(incoming\)/.test(bridge) && /set\(\{ \[EXT_PROFILE_KEY\]: profile \}\)/.test(bridge))
  assert.ok(!bridge.includes("'*'"), 'targetOrigin 결정은 postTargetOrigin 한 곳')
})

test('웹 앱 소스: 이미 처리된 전달만 받아도 옷장 상태를 저장소 기준으로 새로 읽는다 (여러 탭)', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const i = app.indexOf('if (r.savedIds.length === 0) {')
  assert.ok(i > 0 && app.slice(i, i + 300).includes('setWardrobe(loadWardrobe())'))
})

test('가짜 데이터 sync: 두 탭(가짜 window)이 같은 전달을 받아도 한 번만 담긴다', () => {
  const entries = [{ id: 'qaaaaaaa', queuedAt: NOW, envelope: FAKE_ENV() }]
  let store = [], seen = []
  const handler = (es) => {
    const r = applyDelivery(store, es, seen, { now: NOW + 1, addItem: addImportedItem })
    store = r.list; seen = r.seen
    return [...r.savedIds, ...r.ignoredIds]
  }
  const a = fakeWindow('http://localhost:5173'), b = fakeWindow('http://localhost:5173')
  connectExtensionSync(handler, a); connectExtensionSync(handler, b)
  a.deliverToSelf(makeDeliverMessage(entries)); b.deliverToSelf(makeDeliverMessage(entries))
  assert.equal(store.length, 1)
  assert.deepEqual(b.posted[1].data.ids, ['qaaaaaaa'], '두 번째 탭도 처리 완료로 ack')
})

test('확장 분석: 상품 페이지가 아닌 화면(장바구니 등)은 따로 안내하고, 상품 페이지로 보이면 기존 문구를 쓴다', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70' }).profile
  const cart = analyzePage(fakeDocument('<html><body><h1>장바구니</h1><p>담긴 상품이 없어요</p></body></html>'), 'https://shop.example/cart', profile)
  assert.equal(cart.status, 'no-data')
  assert.equal(cart.notProductPage, true)
  assert.ok(cart.message.includes('상품 상세 페이지가 아니에요') && cart.diagnostics, '직접 입력·리포트는 남김')
  const prod = analyzePage(fakeDocument('<html><head><meta property="og:type" content="product"></head><body><h1>니트 스웨터</h1></body></html>'), 'https://shop.example/p/1', profile)
  assert.equal(prod.status, 'no-data')
  assert.equal(prod.notProductPage, false)
  assert.ok(!prod.message.includes('상품 상세 페이지가 아니에요'))
})

test('사이즈표: 신발은 사이즈 이름(mm)이 발길이로 읽힌다 (가짜 표)', () => {
  const chartOf = (rows, cat, opts = []) => analyzeSizeCharts(rows, cat, opts)
  for (const [rows, cat] of [
    [[[['사이즈(mm)', '230', '240', '250', '260']]], 'top'],
    [[[['KR', '230', '240', '250'], ['US', '5', '6', '7']]], 'shoes'],
    [[[['사이즈'], ['230mm'], ['240mm'], ['250mm']]], 'shoes'],
    [[[['사이즈', '발 길이', '발볼'], ['230', '230', '95'], ['240', '240', '98']]], 'shoes'],
  ]) {
    const { chart } = chartOf(rows, cat)
    assert.ok(chart, JSON.stringify(rows))
    assert.equal(chart.category, 'shoes')
    assert.equal(chart.unit, 'mm')
    for (const [k, m] of Object.entries(chart.measures)) assert.equal(m.footLength, Number(k))
  }
  const fromOptions = chartOf([], 'shoes', ['블랙 / 240', '블랙 / 250'])
  assert.deepEqual(Object.keys(fromOptions.chart.measures), ['240', '250'])
  assert.equal(chartOf([[['사이즈', '230', '240']]], 'shoes').chart, null, '2개뿐이면 표로 보지 않음')
  assert.equal(chartOf([[['번호', '3', '2', '1', '9']]], 'shoes').chart, null, 'mm 범위 밖이거나 커지지 않으면 거부')
  assert.equal(chartOf([[['사이즈', '230', '240', '250']]], 'top', []).chart, null, '신발 근거가 없으면 일반 옷으로 오해하지 않음')
})

test('사이즈표: 옵션에 색상이 붙어도(블랙 / M) 영문 헤더(Size, Length, Chest)도 읽는다 (가짜 표)', () => {
  const { chart, meta } = analyzeSizeCharts([[['사이즈', '어깨', '가슴'], ['M', '45', '55'], ['L', '47', '58']]], 'top', ['블랙 / M', '블랙 / L'])
  assert.deepEqual(Object.keys(chart.measures), ['M', 'L'])
  assert.equal(meta.overlap, 2)
  const num = analyzeSizeCharts([[['사이즈', '어깨', '가슴'], ['0', '45', '55'], ['1', '47', '58']]], 'top', ['블랙 / 0 (S)', '블랙 / 1 (M)'])
  assert.deepEqual(Object.keys(num.chart.measures), ['0(S)', '1(M)'])
  const en = analyzeSizeCharts([[['Size', 'Length', 'Chest'], ['S', '70', '100'], ['M', '72', '104']]], 'top', [])
  assert.deepEqual(Object.keys(en.chart.measures), ['S', 'M'])
  assert.equal(en.chart.measures.M.chest, 104)
  const wrong = analyzeSizeCharts([[['사이즈', '어깨', '가슴'], ['M', '45', '55'], ['L', '47', '58']]], 'top', ['블랙 / XL'])
  assert.equal(wrong.chart, null, '옵션과 전혀 안 겹치면 여전히 거부')
})

test('리뷰 신발 사이즈: 265mm 구매, 270 신어요, 구매옵션 화이트 / 255, 평소 사이즈는 제외 (가짜 문장)', () => {
  const labels = ['250', '255', '260', '265', '270']
  for (const [text, want] of [
    ['265mm 구매했어요', '265'], ['270 신어요 딱 맞음', '270'], ['구매옵션 화이트 / 255 발볼 넓어요', '255'],
    ['평소 250 신는데 260 샀어요', '260'], ['250 신는데 265 구매했어요', '265'], ['260mm 사이즈 정사이즈', '260'],
  ]) {
    assert.equal(parseReviewText(text, labels).size, want, text)
    assert.equal(parseReviewText(text, []).size, want, `${text} (라벨 없음)`)
  }
  for (const text of ['굽 30mm 편해요', '평소 250 신어요', '두 켤레 샀어요 250 260']) assert.equal(parseReviewText(text, labels).size, null, text)
  assert.equal(parseReviewText('300 신어요', labels).size, null, '표에 없는 사이즈')
})

test('사이즈표 회귀 방지: 95/100·S/M 같은 묶음 옵션은 표 줄 이름을 바꾸지 않고, 옵션만으로 의류를 신발로 만들지 않는다 (가짜 표)', () => {
  const num = [[['사이즈', '어깨', '가슴'], ['95', '45', '55'], ['100', '47', '58'], ['105', '49', '61']]]
  const alpha = [[['사이즈', '어깨', '가슴'], ['S', '45', '55'], ['M', '47', '58'], ['L', '49', '61']]]
  const a = analyzeSizeCharts(num, 'top', ['95/100', '105']).chart
  assert.deepEqual(Object.keys(a.measures), ['95', '100', '105'])
  assert.equal(a.display, undefined)
  const b = analyzeSizeCharts(alpha, 'top', ['S/M', 'L']).chart
  assert.deepEqual(Object.keys(b.measures), ['S', 'M', 'L'])
  assert.equal(b.display, undefined)
  const shoeLike = analyzeSizeCharts([], 'top', ['블랙 270', '블랙 280'])
  assert.equal(shoeLike.chart, null, '옵션 2개만으로는 신발 표를 만들지 않음')
  assert.equal(analyzeSizeCharts([], 'top', ['블랙 270', '블랙 275', '블랙 280']).chart.category, 'shoes')
  assert.equal(analyzeSizeCharts([], 'top', ['블랙 271', '블랙 272', '블랙 273']).chart, null, '5mm 단위가 아니면 거부')
  const kr = analyzeSizeCharts([[['KR', '230', '240', '250'], ['US', '5', '6', '7']]], 'top', []).chart
  assert.deepEqual(Object.keys(kr.measures), ['230', '240', '250'])
  assert.equal(kr.category, 'shoes')
})

test('리뷰 사이즈: 사이즈표가 없을 때 2024 주문 같은 연도·숫자를 사이즈로 읽지 않는다', () => {
  for (const t of ['2024 주문 후 만족', '12024 구매', '가격 3,250 구매했어요']) assert.equal(parseReviewText(t, []).size, null, t)
  assert.equal(parseReviewText('265 주문했어요', []).size, '265')
})

const SIZE_ROWS_0_3 = [['0', '66', '50', '56', '60', '48'], ['1', '68', '52', '58', '61', '50'], ['2', '70', '54', '60', '62', '52'], ['3', '72', '56', '62', '63', '54']]
const tableHtml = (head, second) => `<html><body><h1>오버핏 맨투맨</h1><table>${[head, second, ...SIZE_ROWS_0_3].filter(Boolean).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></body></html>`

test('가짜 HTML: 후보1 모양(머리글에 실측 항목, 첫 열 0~3, 구매 옵션 없음)에서 사이즈표 4행을 읽는다', () => {
  const heads = [['사이즈 기장', '총장', '어깨너비', '가슴단면', '소매길이', '밑단'], ['총장', '총장', '어깨너비', '가슴단면', '소매길이', '밑단']]
  for (const head of heads) {
    for (const second of [['cm', 'cm', 'cm', 'cm', 'cm', 'cm'], ['MY', '', '', '', '', ''], ['', '', '', '', '', ''], null]) {
      const page = parsePage(fakeDocument(tableHtml(head, second)), 'https://example.com/p/1')
      assert.equal(page.sizeChart?.rows.length, 4, `${head[0]}/${second?.[0]}`)
      assert.deepEqual(Object.keys(page.sizeChart.measures), ['0', '1', '2', '3'])
      assert.equal(page.sizeChartMeta.namesFrom, 'normal-retry')
    }
  }
  const rep = formatReport(collectDiagnostics(fakeDocument(tableHtml(heads[0], ['cm', 'cm', 'cm', 'cm', 'cm', 'cm'])), 'https://shop.example/p/1', '0.1.0'))
  assert.match(rep, /정상 표로 재시도/)
})

test('가짜 HTML: 옵션 \'0 (S)\' 변형은 표 \'0\'과 이어져 원문 라벨로 보인다', () => {
  const opts = '<select><option>블랙 / 0 (S)</option><option>블랙 / 1 (M)</option><option>블랙 / 2 (L)</option><option>블랙 / 3 (XL)</option></select>'
  const html = tableHtml(['사이즈 기장', '총장', '어깨너비', '가슴단면', '소매길이', '밑단'], ['cm', 'cm', 'cm', 'cm', 'cm', 'cm']).replace('<h1>', `${opts}<h1>`)
  const page = parsePage(fakeDocument(html), '')
  assert.deepEqual(page.optionLabels, ['0 (S)', '1 (M)', '2 (L)', '3 (XL)'])
  assert.deepEqual(Object.keys(page.sizeChart.measures), ['0(S)', '1(M)', '2(L)', '3(XL)'])
  const ld = `<script type="application/ld+json">{"@type":"Product","name":"x","offers":[{"name":"블랙 / 0 (S)"},{"name":"블랙 / 1 (M)"}]}</script>`
  assert.deepEqual(parsePage(fakeDocument(`<html><body>${ld}<h1>x</h1></body></html>`), '').optionLabels, ['0 (S)', '1 (M)'])
})

test('가짜 HTML: 총장 67처럼 첫 열이 치수값이고 머리글이 실측 항목이 아니면 정상 표로 오인하지 않는다', () => {
  const rows = [['총장', '67', '69', '71'], ['어깨', '50', '52', '54']]
  assert.equal(analyzeSizeCharts([rows], 'top', []).chart, null)
  const page = parsePage(fakeDocument('<html><body><h1>x</h1><table><tr><td>총장</td><td>67</td></tr><tr><td>69</td><td>50</td></tr><tr><td>71</td><td>52</td></tr></table></body></html>'), '')
  assert.equal(page.sizeChart, null)
})

test('리뷰 구매옵션: 상품 사이즈 목록이 비어 있어도 마지막 칸 숫자·FREE·250을 사이즈로 읽는다 (가짜 글)', () => {
  assert.equal(parseReviewText('구매 옵션 블랙 · 1 키 175 몸무게 70', []).size, '1')
  assert.equal(parseReviewText('구매 옵션 그레이 · 2 (L)', []).size, 'L')
  assert.equal(parseReviewText('구매 옵션 블랙 · FREE', []).size, 'FREE')
  assert.equal(parseReviewText('구매 옵션 화이트 / 250', []).size, '250')
  assert.equal(parseReviewText('평소 L 입는데 잘 맞아요', []).size, null, '평소 L은 계속 차단')
  assert.equal(parseReviewText('구매 옵션 2024 좋아요', []).size, null)
  assert.equal(parseReviewText('구매 옵션 블랙 · 1', ['S', 'M']).size, null, '사이즈 목록이 있으면 목록과 맞을 때만')
})

test('가짜 HTML: 신발 사이즈표 변형(사이즈(mm) 줄, 발길이 열, 옵션만)도 읽는다', () => {
  const shoe = (html) => parsePage(fakeDocument(`<html><body><h1>러닝화</h1>${html}</body></html>`), '')
  const a = shoe('<table><tr><th>사이즈</th><th>발길이</th><th>발볼</th></tr><tr><td>mm</td><td>mm</td><td>mm</td></tr><tr><td>230</td><td>230</td><td>95</td></tr><tr><td>240</td><td>240</td><td>98</td></tr></table>')
  assert.deepEqual(Object.keys(a.sizeChart.measures), ['230', '240'])
  const b = shoe('<table><tr><td>KR</td><td>230</td><td>240</td><td>250</td></tr><tr><td>US</td><td>5</td><td>6</td><td>7</td></tr></table>')
  assert.deepEqual(Object.keys(b.sizeChart.measures), ['230', '240', '250'])
  const c = shoe('<select><option>화이트 / 250</option><option>화이트 / 255</option><option>화이트 / 260</option></select>')
  assert.deepEqual(Object.keys(c.sizeChart?.measures || {}), ['250', '255', '260'])
})

const sysPage = (name, head, rows, opts = '') => parsePage(fakeDocument(`<html><body>${opts}<h1>${name}</h1><table>${[head, ...rows].map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></body></html>`), '')
const SYS_HEAD = ['사이즈', '총장', '어깨너비', '가슴단면', '소매길이']
const sysRows = (names) => names.map((n, i) => [n, 66 + i * 2, 48 + i * 2, 54 + i * 2, 60 + i])

test('가짜 HTML: 숫자 0~3 사이즈와 S~XL 글자 사이즈 표가 같은 실측 항목(가슴단면·어깨너비·소매길이·총장)을 읽는다', () => {
  for (const names of [['0', '1', '2', '3'], ['S', 'M', 'L', 'XL']]) {
    const page = sysPage('오버핏 맨투맨', SYS_HEAD, sysRows(names))
    assert.deepEqual(Object.keys(page.sizeChart.measures), names, names.join())
    const m = page.sizeChart.measures[names[0]]
    assert.equal(m.shoulder, 48)
    assert.equal(m.chest, 108, '가슴단면 54 x 2')
    assert.equal(m.arm, 60)
    assert.equal(m.topLength, 66)
  }
})

test('가짜 HTML: 2XL·XXL·3XL·FREE, 여성 44/55/66/77, 90~110 사이즈를 표와 옵션에서 읽는다', () => {
  for (const names of [['L', 'XL', '2XL', '3XL'], ['M', 'L', 'XL', 'XXL'], ['FREE'], ['44', '55', '66', '77'], ['90', '95', '100', '105', '110']]) {
    const page = sysPage('코튼 셔츠', SYS_HEAD, sysRows(names))
    assert.deepEqual(Object.keys(page.sizeChart?.measures || {}), names.map((n) => n), names.join())
  }
  const opts = '<select><option>44</option><option>55</option><option>66</option><option>77</option></select>'
  assert.deepEqual(parsePage(fakeDocument(`<html><body>${opts}<h1>x</h1></body></html>`), '').optionLabels, ['44', '55', '66', '77'])
  const opts2 = '<select><option>3XL</option><option>FREE</option><option>XXL</option></select>'
  assert.deepEqual(parsePage(fakeDocument(`<html><body>${opts2}<h1>x</h1></body></html>`), '').optionLabels, ['3XL', 'FREE', 'XXL'])
})

test('가짜 HTML: 바지 인치 28~34 허리·허벅지 표는 하의이고 신발로 읽지 않는다', () => {
  const head = ['사이즈', '총장', '허리단면', '허벅지단면', '밑위']
  const rows = [['28', 100, 37, 30, 28], ['30', 101, 39, 31, 28.5], ['32', 102, 41, 32, 29], ['34', 103, 43, 33, 29.5]]
  const page = sysPage('와이드 팬츠', head, rows)
  assert.deepEqual(Object.keys(page.sizeChart.measures), ['28', '30', '32', '34'])
  assert.equal(page.category, 'bottom')
  assert.equal(page.sizeChart.measures['28'].waist, 74)
})

test('가짜 HTML: 230부터 시작하는 신발 표와 옵션만 있는 신발은 shoes와 발길이로 읽는다', () => {
  const sizes = ['230', '235', '240', '250', '260', '270', '280']
  const table = sysPage('캔버스 운동화', ['사이즈(mm)', '발길이'], sizes.map((n) => [n, n]))
  assert.equal(table.category, 'shoes')
  assert.equal(table.sizeChart.measures['230'].footLength, 230)
  assert.deepEqual(Object.keys(table.sizeChart.measures), sizes)
  // 상품명에 신발 단어가 없어도 JSON-LD category/빵부스러기 또는 mm 줄로 알아본다
  const ld = '<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[{"name":"신발"},{"name":"스니커즈"}]}</script>'
  const optHtml = sizes.slice(0, 4).map((n) => `<option>화이트 / ${n}</option>`).join('')
  for (const extra of ['', ld]) {
    const p = parsePage(fakeDocument(`<html><body>${extra}<h1>모델 A</h1><select>${optHtml}</select></body></html>`), '')
    assert.equal(p.category, 'shoes')
    assert.deepEqual(Object.keys(p.sizeChart.measures), ['230', '235', '240', '250'])
    assert.equal(p.sizeChart.measures['230'].footLength, 230)
  }
  const kr = parsePage(fakeDocument(`<html><body><h1>모델 B</h1><table><tr><td>KR</td><td>230</td><td>235</td><td>240</td></tr></table></body></html>`), '')
  assert.equal(kr.category, 'shoes')
  const cat = parsePage(fakeDocument('<html><body><script type="application/ld+json">{"@type":"Product","name":"모델 C","category":"신발 > 스니커즈"}</script><h1>모델 C</h1></body></html>'), '')
  assert.equal(cat.category, 'shoes')
})

test('가짜 HTML: 의류 옵션(95/100/105, 28~34, S~XL)과 총장 67은 신발로 오인하지 않는다', () => {
  for (const labels of [['95', '100', '105'], ['28', '30', '32', '34'], ['S', 'M', 'L', 'XL'], ['0', '1', '2', '3']]) {
    const o = labels.map((n) => `<option>${n}</option>`).join('')
    const p = parsePage(fakeDocument(`<html><body><h1>니트 가디건</h1><select>${o}</select></body></html>`), '')
    assert.notEqual(p.category, 'shoes', labels.join())
  }
  assert.equal(analyzeSizeCharts([[['총장', '67', '69', '71'], ['어깨', '50', '52', '54']]], 'top', []).chart, null)
})

test('발길이 범위: 210~310mm만 유효하고 230부터 시작하는 신발 사이즈는 모두 범위 안이다', async () => {
  const { inFieldRange, SHOE_SIZES } = await import('../src/data/measurements.js')
  assert.ok(inFieldRange('footLength', 230) && inFieldRange('footLength', 210) && inFieldRange('footLength', 310))
  assert.ok(!inFieldRange('footLength', 67) && !inFieldRange('footLength', 205) && !inFieldRange('footLength', 320))
  assert.ok(SHOE_SIZES.every((n) => inFieldRange('footLength', n)))
})

test('확장 카드 CSS: 근거 요약은 배경 박스 없이 12px, 글꼴은 한글 폰트 우선', () => {
  const js = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.ok(js.includes('.sum{margin:8px 0 0;color:#555;font-size:12px}'))
  assert.ok(js.includes("font-family:'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',-apple-system"))
})

test('색 대비: 제목·막대 색이 흰/연회색 배경에서 기준(글자 4.5:1, 막대 3:1) 이상이다 (계산, 실제 화면 확인 아님)', () => {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  const v = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))[1]
  for (const [name, bg] of [['tone-measure', '#ffffff'], ['tone-review', '#ffffff'], ['tone-chart', '#ffffff'], ['tone-tryon', '#ffffff'], ['tone-reco', '#f3faf6'], ['muted-2', '#ffffff']]) assert.ok(ratio(v(name), bg) >= 4.5, name)
  assert.ok(ratio(css.match(/\.tone-compare \{[^}]*--tone-text: (#[0-9a-f]{6})/i)[1], '#ffffff') >= 4.5, 'compare 제목')
  assert.ok(ratio(css.match(/\.tone-feedback \{[^}]*--tone-text: (#[0-9a-f]{6})/i)[1], '#ffffff') >= 4.5, 'feedback 제목')
  for (const c of ['#80808a', '#b8650a']) assert.ok(ratio(c, '#f4f4f5') >= 3, `막대 ${c}`)
})

// ---- FEAT-002: 실측 머리글 동의어, 부위별 비교(sizeCompare), 표 여러 개 중 실측표 선택 (직접 만든 가짜 HTML이며 실제 무신사 확인이 아니에요) ----
test('가짜 HTML: 머리글 동의어 변형이 같은 부위로 읽히고 단면은 둘레로, 길이는 그대로 읽는다', () => {
  const cases = [
    ['전체길이', 'topLength', 70, 70], ['기장', 'topLength', 70, 70], ['어깨', 'shoulder', 48, 48], ['가슴단면', 'chest', 54, 108], ['가슴둘레', 'chest', 108, 108],
    ['품', 'chest', 55, 110], ['팔길이', 'arm', 60, 60], ['소매통', 'sleeveWidth', 20, 40], ['암홀', 'sleeveWidth', 24, 48], ['소매단면', 'sleeveWidth', 18, 36],
    ['허리둘레', 'waist', 76, 76], ['힙', 'hip', 98, 98], ['엉덩이단면', 'hip', 50, 100], ['허벅지', 'thigh', 60, 60], ['밑위길이', 'rise', 29, 29],
    ['밑단단면', 'hem', 20, 40], ['무릎단면', 'knee', 22, 44],
  ]
  for (const [head, key, raw, expect] of cases) {
    const page = sysPage('티셔츠', ['사이즈', head], [['S', raw], ['M', raw + 1]])
    assert.equal(page.sizeChart?.measures?.S?.[key], expect, `${head} -> ${key}`)
  }
})

test('가짜 HTML: 화장(목 중심~소매 끝)은 어깨 절반을 빼 팔길이로 바꾸고, 어깨가 없으면 가슴 단면×0.9로 어림하며, 둘 다 없으면 쓰지 않는다', () => {
  const withShoulder = sysPage('셔츠', ['사이즈', '어깨', '화장'], [['M', 46, 84], ['L', 48, 86]])
  assert.equal(withShoulder.sizeChart.measures.M.arm, 61)
  assert.equal(withShoulder.sizeChart.measures.L.arm, 62)
  const noShoulder = sysPage('셔츠', ['사이즈', '가슴단면', '화장'], [['M', 55, 84], ['L', 57, 86]])
  assert.equal(noShoulder.sizeChart.measures.M.arm, 59.3, '어깨 ≈ 55×0.9=49.5 → 84−24.75')
  assert.equal(noShoulder.sizeChart.measures.M.chest, 110)
  // 무신사 점퍼 표: 어깨너비 열이 '-', 소매길이 89(80 넘음) → 화장으로 보고 변환
  const jumper = sysPage('경량 패딩', ['사이즈', '총장', '어깨너비', '가슴단면', '소매길이', '밑단단면'], [['M', 66.5, '-', 58.5, 89, 57.5], ['L', 68.5, '-', 61, 91, 60]])
  assert.ok(jumper.sizeChart.measures.M.arm > 55 && jumper.sizeChart.measures.M.arm < 70, `소매 ${jumper.sizeChart.measures.M.arm}`)
  assert.ok(jumper.sizeChart.measures.L.arm > jumper.sizeChart.measures.M.arm)
  const neither = sysPage('셔츠', ['사이즈', '총장', '화장'], [['M', 70, 84], ['L', 72, 86]])
  assert.equal(neither.sizeChart.measures.M.arm, undefined)
})

test('가짜 HTML: 하의 허리단면·허벅지단면·밑위·밑단·총장 + 인치 28~34는 둘레로 바꾸고 밑위·밑단을 따로 읽는다', () => {
  const head = ['사이즈', '총장', '허리단면', '허벅지단면', '밑위', '밑단단면']
  const rows = [['28', 100, 37, 30, 28, 18], ['30', 101, 39, 31, 28.5, 18.5], ['32', 102, 41, 32, 29, 19], ['34', 103, 43, 33, 29.5, 19.5]]
  const page = sysPage('와이드 팬츠', head, rows)
  assert.equal(page.category, 'bottom')
  assert.deepEqual(page.sizeChart.measures['30'], { inseam: 101, waist: 78, thigh: 62, rise: 28.5, hem: 37 })
  assert.deepEqual(page.sizeChart.view.keys, ['inseam', 'waist', 'thigh', 'rise', 'hem'])
  assert.ok(page.sizeChart.view.used.every(Boolean), '읽은 열이 모두 계산에 쓰이는 열로 표시돼요')
})

test('가짜 HTML: 신발 230~280 mm + 발볼은 발길이와 발볼(mm)로 읽는다', () => {
  const sizes = ['230', '240', '250', '260', '270', '280']
  const page = sysPage('캔버스 운동화', ['사이즈(mm)', '발길이', '발볼'], sizes.map((n, i) => [n, n, 95 + i * 2]))
  assert.equal(page.category, 'shoes')
  assert.equal(page.sizeChart.measures['230'].footLength, 230)
  assert.equal(page.sizeChart.measures['230'].footWidth, 95)
  const cm = sysPage('캔버스 운동화', ['사이즈(mm)', '발길이', '발볼(cm)'], sizes.map((n, i) => [n, n, 9.5 + i * 0.2]))
  assert.equal(cm.sizeChart.measures['230'].footWidth, 95, 'cm로 적힌 발볼은 mm로 바꿔요')
})

test('가짜 HTML: 1~4 수량 select는 사이즈 옵션으로 읽지 않는다', () => {
  const qty = fakeDocument(wrapBody('<select><option>1</option><option>2</option><option>3</option><option>4</option></select>'))
  assert.deepEqual(readOptionLabels(qty), [])
  const sized = fakeDocument(wrapBody('<select><option>M</option><option>L</option></select>'))
  assert.deepEqual(readOptionLabels(sized), ['M', 'L'])
})

test('가짜 HTML: 굽높이가 mm(50)로 적힌 표는 cm(5)로 읽고 cm 표기는 그대로 둔다', () => {
  const sizes = ['230', '240', '250']
  const mm = sysPage('앵클 부츠', ['사이즈(mm)', '발길이', '굽높이'], sizes.map((n, i) => [n, n, 50 + i * 5]))
  assert.equal(mm.sizeChart.measures['230'].heelHeight, 5)
  const cm = sysPage('앵클 부츠', ['사이즈(mm)', '발길이', '굽높이(cm)'], sizes.map((n, i) => [n, n, 4.5 + i]))
  assert.equal(cm.sizeChart.measures['230'].heelHeight, 4.5)
})

test('진단: 비교 표 생성 실패는 진단 줄에 남고, 확장 비교 값에는 쓰지 않는 필드가 없다', () => {
  const doc = fakeDocument('<html><body><h1>니트</h1></body></html>')
  assert.ok(diagnosticLines(collectDiagnostics(doc, '', '', { compareFailed: true })).some((l) => l.includes('비교 표')))
  assert.ok(!diagnosticLines(collectDiagnostics(doc, '', '')).some((l) => l.includes('비교 표')))
  const r = analyzePage(fakeDocument(EXT_HTML), 'https://shop.example/p/1', buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular', measurements: {} }).profile)
  assert.ok(!('measureOnlyLabel' in (r.compareView || {})))
})

test('웹 SizeChart: 사이즈 행 선택은 키보드로 누를 수 있는 버튼을 쓴다', () => {
  const src = readFileSync(resolvePath('src/components/SizeChart.jsx'), 'utf8')
  assert.ok(/<button type="button" className="row-select"/.test(src))
})

test('가짜 HTML: 표가 2개면 추천 키·몸무게 표나 부위가 적은 안내표보다 실측표를 고른다', () => {
  const guide = `<table><tr><td>사이즈</td><td>추천 키</td><td>추천 몸무게</td></tr><tr><td>S</td><td>165</td><td>55</td></tr><tr><td>M</td><td>175</td><td>65</td></tr><tr><td>L</td><td>180</td><td>75</td></tr></table>`
  const real = `<table>${[SYS_HEAD, ...sysRows(['S', 'M', 'L'])].map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`
  for (const html of [guide + real, real + guide]) {
    const { chart, meta } = analyzeSizeCharts([...fakeDocument(`<html><body>${html}</body></html>`).querySelectorAll('table')].map((t) => [...t.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td')].map((c) => c.textContent.trim()))), 'top', [])
    assert.equal(chart.measures.M.chest, 112)
    assert.equal(chart.view.ignored.length, 1)
    assert.equal(chart.view.ignored[0].kind, 'recommend')
    assert.ok(meta.candidates.some((c) => c.reason === 'selected'))
  }
  // 가슴만 있는 안내표(2열)와 실측표가 같이 있으면 읽을 수 있는 열이 많은 실측표를 골라요.
  const small = [['사이즈', '가슴'], ['S', '90'], ['M', '95'], ['L', '100']]
  const full = [SYS_HEAD, ...sysRows(['S', 'M', 'L']).map((r) => r.map(String))]
  assert.equal(analyzeSizeCharts([small, full], 'top', []).chart.view.headers.length, 4)
  // 상의 상품이면 상의 실측표를, 하의 상품이면 하의 실측표를 골라요.
  const bottom = [['사이즈', '총장', '허리단면', '허벅지단면'], ['S', '100', '37', '30'], ['M', '101', '39', '31'], ['L', '102', '41', '32']]
  assert.ok(analyzeSizeCharts([bottom, full], 'top', []).chart.measures.M.shoulder != null)
  assert.ok(analyzeSizeCharts([full, bottom], 'bottom', []).chart.measures.M.waist != null)
})

test('sizeCompare: 사이즈별 내 치수·옷 실측·여유·판정을 만들고 비교 기준 없는 부위는 실측만 표시한다', () => {
  const page = sysPage('와이드 팬츠', ['사이즈', '총장', '허리단면', '허벅지단면', '밑위', '밑단단면'], [['28', 100, 37, 30, 28, 18], ['32', 102, 41, 32, 29, 19]])
  const body = bodyValuesForProfile({ gender: 'male', height: 175, weight: 70, measurements: { waist: 76 } })
  const cmp = compareSizes({ chart: page.sizeChart, bodyValues: body.values, measured: body.measured, category: 'bottom' })
  assert.deepEqual(cmp.sizes.map((x) => x.size), ['28', '32'])
  const rows = Object.fromEntries(cmp.sizes[0].rows.map((r) => [r.part, r]))
  // 허리는 단면으로 보여줘요: 옷 37(표 그대로), 내 38(직접 잰 둘레 76의 절반), 여유 -1
  assert.equal(rows.waist.garment, 37)
  assert.equal(rows.waist.body, 38)
  assert.equal(rows.waist.bodyKind, 'measured')
  assert.equal(rows.waist.ease, -1)
  assert.ok(rows.waist.verdict)
  assert.equal(rows.thigh.bodyKind, 'estimated')
  assert.equal(rows.inseam.bodyKind, 'standard')
  assert.equal(rows.inseam.basis, 'heuristic')
  for (const part of ['rise', 'hem']) {
    assert.equal(rows[part].verdict, null)
    assert.equal(rows[part].body, null)
    assert.equal(rows[part].note, MEASURE_ONLY_LABEL)
  }
  assert.deepEqual(cmp.measureOnlyParts.sort(), ['hem', 'rise'])
  assert.equal(rows.hem.garment, 18)
  // 기존 판정과 같아요
  assert.equal(rows.waist.verdict, partVerdicts(body.values, page.sizeChart.measures['28'], 'bottom').find((v) => v.part === 'waist').verdict)
  assert.deepEqual(compareSizes({ chart: null }), { sizes: [], measureOnlyParts: [], hasComparable: false })
})

await atest('가짜 HTML + vm: 확장 카드에 사이즈 탭과 내 치수/옷 실측/여유/판정 비교 표가 그려지고 비교 기준 없는 부위는 실측만 표시로 나온다', async () => {
  const head = ['사이즈', '총장', '허리단면', '허벅지단면', '밑위', '밑단단면']
  const rows = [['28', 100, 37, 30, 28, 18], ['30', 101, 39, 31, 28.5, 18.5], ['32', 102, 41, 32, 29, 19], ['34', 103, 43, 33, 29.5, 19.5]]
  const html = `<html><head><meta property="og:title" content="와이드 팬츠"></head><body><h1>와이드 팬츠</h1><table>${[head, ...rows].map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>${VIEW_REVIEWS.map((t) => `<div class="review-item">${t}</div>`).join('')}</body></html>`
  const { texts, created } = await runContentInFakeDom(html)
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  assert.ok(texts.includes('사이즈표 비교 (내 치수 vs 옷 실측)'), '비교 섹션')
  for (const h of ['부위', '내 치수', '옷 실측', '여유', '판정']) assert.ok(texts.includes(h), h)
  // 카드를 다시 그리는 경우가 있어 마지막으로 그린 4개 탭만 봅니다.
  const allTabs = created.filter((e) => e.tagName === 'BUTTON' && e.className.split(' ').includes('tab'))
  assert.ok(allTabs.length >= 4 && allTabs.length % 4 === 0)
  const tabs = allTabs.slice(-4)
  assert.ok(tabs.some((t) => t.className.includes('on')))
  assert.ok(texts.includes('실측만 표시(비교 기준 없음)'), '밑위·밑단은 비교 기준이 없다고 표시')
  assert.ok(texts.includes('밑위') && texts.includes('밑단 단면') && texts.includes('허리 단면'))
  // 탭을 누르면 그 사이즈의 표가 보여요
  const panels = created.filter((e) => e.tagName === 'DIV' && e.className === 'tw' && e.children[0]?.tagName === 'TABLE' && e.children[0].children[0]?.children[1]?._text === '내 치수')
  assert.ok(panels.length >= 4)
  const last = panels.slice(-4)
  assert.deepEqual(last.map((p) => p.hidden), [false, true, true, true])
  tabs[2]._l.click()
  assert.deepEqual(last.map((p) => p.hidden), [true, true, false, true])
})

// ---- 사이즈표 요약 (가짜 데이터) ----
const ssRow = (label, garment, extra = {}) => ({ label, unit: 'cm', garment, body: null, verdict: null, ...extra })
const ssSizes = (labels, rowsOf) => labels.map((l, i) => ({ size: l, label: l, rows: rowsOf(i) }))
const topRows = (i) => [ssRow('어깨', 44 + i * 2, { body: 45, verdict: '넉넉' }), ssRow('가슴', 52 + i * 4, { body: 53, verdict: '적당' }), ssRow('팔길이', 60), ssRow('총장', 67 + i * 2, { body: 68, verdict: '짧은 편' })]

test('sizeSummary: 상의는 어깨·가슴·소매·총장과 위·아래 사이즈 차이, 한 줄 판정을 준다', () => {
  const sm = summarizeSizeChart({ sizes: ssSizes(['S', 'M', 'L'], topRows), recommended: 'M', category: 'top' })
  assert.equal(sm.status, 'ok')
  assert.deepEqual(sm.sizes, ['S', 'M', 'L'])
  assert.equal(sm.recommended, 'M')
  assert.deepEqual(sm.keyParts.map((k) => k.label), ['어깨', '가슴', '팔길이', '총장'])
  assert.equal(sm.neighbors.lowerDiff, 'S보다 어깨 +2cm, 가슴 +4cm, 총장 +2cm')
  assert.equal(sm.neighbors.upperDiff, 'L보다 어깨 -2cm, 가슴 -4cm, 총장 -2cm')
  assert.equal(sm.verdictLine, '어깨 넉넉 · 가슴 적당 · 총장 짧은 편')
})

test('sizeSummary: 하의·신발은 각자 핵심 부위를 고르고 최대 4개다', () => {
  const bottom = summarizeSizeChart({ sizes: ssSizes(['28', '30'], (i) => [ssRow('총장', 100), ssRow('허리', 37 + i * 2), ssRow('엉덩이', 50), ssRow('허벅지', 30), ssRow('밑위', 28), ssRow('밑단', 18)]), recommended: '28', category: 'bottom' })
  assert.deepEqual(bottom.keyParts.map((k) => k.label), ['허리', '허벅지', '밑위', '총장'])
  assert.equal(bottom.neighbors.lowerDiff, null)
  assert.equal(bottom.neighbors.upperDiff, '30보다 허리 -2cm')
  const shoes = summarizeSizeChart({ sizes: ssSizes(['250', '260'], (i) => [{ ...ssRow('발길이', 250 + i * 10), unit: 'mm' }, { ...ssRow('발볼', 100), unit: 'mm' }]), recommended: '250', category: 'shoes' })
  assert.deepEqual(shoes.keyParts.map((k) => `${k.label}${k.value}${k.unit}`), ['발길이250mm', '발볼100mm'])
  assert.equal(shoes.neighbors.upperDiff, '260보다 발길이 -10mm')
})

test('sizeSummary: 맨 위 사이즈는 아래쪽만, 맨 아래 사이즈는 위쪽만 차이를 준다', () => {
  const sizes = ssSizes(['S', 'M', 'L'], topRows)
  const top = summarizeSizeChart({ sizes, recommended: 'L', category: 'top' })
  assert.ok(top.neighbors.lowerDiff && top.neighbors.upperDiff === null)
  const low = summarizeSizeChart({ sizes, recommended: 's', category: 'top' })
  assert.ok(low.neighbors.lowerDiff === null && low.neighbors.upperDiff)
})

test('sizeSummary: 같은 값은 차이에서 빼고, 모두 같으면 차이를 생략한다', () => {
  const same = summarizeSizeChart({ sizes: ssSizes(['M', 'L'], () => [ssRow('어깨', 50), ssRow('가슴', 57)]), recommended: 'M', category: 'top' })
  assert.deepEqual(same.neighbors, { lowerDiff: null, upperDiff: null })
  const part = summarizeSizeChart({ sizes: ssSizes(['M', 'L'], (i) => [ssRow('어깨', 50), ssRow('가슴', 57 + i * 3)]), recommended: 'M', category: 'top' })
  assert.equal(part.neighbors.upperDiff, 'L보다 가슴 -3cm')
})

test('sizeSummary: 내 치수가 없으면 판정 줄이 없고, 추천이 없으면 실측·차이도 없다', () => {
  const sizes = ssSizes(['M', 'L'], () => [ssRow('어깨', 50), ssRow('가슴', 57)])
  assert.equal(summarizeSizeChart({ sizes, recommended: 'M', category: 'top' }).verdictLine, null)
  const none = summarizeSizeChart({ sizes, recommended: null, category: 'top' })
  assert.equal(none.status, 'ok')
  assert.deepEqual([none.recommended, none.keyParts, none.verdictLine], [null, [], null])
})

test('sizeSummary: 표를 못 읽으면 none과 안내를 준다', () => {
  for (const input of [undefined, {}, { sizes: [] }, { sizes: [{ size: 'M', label: 'M', rows: [] }] }]) {
    const sm = summarizeSizeChart(input)
    assert.equal(sm.status, 'none')
    assert.equal(sm.message, NO_CHART_MESSAGE)
    assert.deepEqual(sm.sizes, [])
  }
})

test('sizeSummary: 사이즈 이름은 원문 라벨 그대로고, 직렬화해도 같다', () => {
  const sizes = [{ size: '1', label: '1 (M)', rows: [ssRow('어깨', 50)] }, { size: '2', label: '2 (L)', rows: [ssRow('어깨', 52)] }]
  const sm = summarizeSizeChart({ sizes, recommended: '1', category: 'top' })
  assert.deepEqual(sm.sizes, ['1 (M)', '2 (L)'])
  assert.equal(sm.recommended, '1 (M)')
  assert.equal(sm.neighbors.upperDiff, '2 (L)보다 어깨 -2cm')
  assert.deepEqual(JSON.parse(JSON.stringify(sm)), sm)
})

test('확장 분석: 사이즈표가 있으면 sizeSummary가 ok, 없으면 none이다', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70' }).profile
  const r = analyzePage(fakeDocument(VIEW_HTML(chartTable(OPTION_LIST_LABELS()))), '', profile)
  assert.equal(r.sizeSummary.status, 'ok')
  assert.ok(r.sizeSummary.sizes.length >= 2 && r.sizeSummary.keyParts.length >= 1)
  assert.equal(r.sizeSummary.recommended !== null, r.recommendedSize != null)
  const nochart = analyzePage(fakeDocument(wrapBody(NOCHART_HTML)), '', profile)
  assert.equal(nochart.status, 'ok')
  assert.equal(nochart.sizeSummary.status, 'none')
})

await atest('content.js(가짜 DOM, vm): 사이즈표 요약 대신 사이즈표 비교가 접히지 않고 바로 나온다', async () => {
  const { texts, created } = await runContentInFakeDom(VIEW_HTML(chartTable(OPTION_LIST_LABELS())))
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  assert.ok(texts.includes('사이즈표 비교 (내 치수 vs 옷 실측)') && !texts.includes('사이즈표 요약'))
  assert.ok(created.some((e) => e.className === 'cpnow'), '요약 자리에 비교표')
  assert.ok(!created.some((e) => e.tagName === 'DETAILS' && e.children[0]?.textContent?.startsWith('사이즈표 비교')), '접는 구역으로 또 넣지 않아요')
})

await atest('content.js(가짜 DOM, vm): 표를 못 읽으면 안내와 사이즈표 직접 입력 링크가 나온다', async () => {
  const { texts, created } = await runContentInFakeDom(wrapBody(NOCHART_HTML))
  assert.ok(texts.includes('사이즈표 요약') && texts.includes(NO_CHART_MESSAGE))
  const link = created.find((e) => e.className === 'lnk' && e.textContent === '사이즈표 직접 입력')
  assert.ok(link, '직접 입력 링크')
  link._l.click()
  link._l.click()
  assert.equal(created.filter((e) => e.tagName === 'TEXTAREA').length, 1, '두 번 눌러도 양식은 하나예요')
  assert.equal(created.filter((e) => e.textContent === '이 표로 다시 분석').length, 1, '다시 분석 버튼도 하나예요')
})

test('content.js CSS(소스 분석): 사이즈표 요약 글자·칩 대비가 4.5:1 이상이다', () => {
  const src = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  const hex = (c) => { const h = c.replace('#', ''); const f = h.length === 3 ? [...h].map((x) => x + x).join('') : h; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255) }
  const lum = (c) => { const [r, g, b] = hex(c).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  const rule = (sel) => src.match(new RegExp(`^${sel.replace(/[.]/g, '\\.')}\\{([^}]*)\\}$`, 'm'))?.[1] || ''
  const col = (decl, name) => decl.match(new RegExp(`(?:^|;)${name}:(#[0-9a-fA-F]{3,6})`))?.[1]
  const on = rule('.ssc span.on')
  assert.ok(ratio(col(on, 'color'), col(on, 'background')) >= 4.5, '선택 칩')
  assert.ok(ratio(col(rule('.ssc span'), 'color'), '#ffffff') >= 4.5, '일반 칩')
  assert.ok(ratio(col(rule('.ss .sst'), 'color'), '#ffffff') >= 4.5, '제목')
  assert.ok(ratio(col(rule('.ss p'), 'color'), '#ffffff') >= 4.5, '본문')
  assert.ok(ratio(col(rule('.ss p.tiny'), 'color'), '#ffffff') >= 4.5, '보조 글')
})

// ---- 가짜 HTML(무신사 스크린샷 구조): 실제 무신사 페이지로 확인한 것이 아니라 스크린샷 화면 구조를 옮긴 가짜 HTML이에요.
const MS_HEADS = ['총장', '어깨너비', '가슴단면', '소매길이', '밑단단면', '소매부리단면', '암홀']
const MS_DATA = [['0 (S)', '67', '50.5', '59.5', '60.5'], ['1 (M)', '69', '52', '62', '62'], ['2 (L)', '71', '53.5', '64.5', '63.5'], ['3 (XL)', '73', '55', '67', '65'], ['4 (2XL)', '75', '56.5', '69.5', '66.5']]
const MS_HEAD_CELL = {
  span: (i, h, t) => `<${t}><span>${i + 1}</span><span>${h}</span></${t}>`,
  br: (i, h, t) => `<${t}>${i + 1}<br>${h}</${t}>`,
  div: (i, h, t) => `<${t}><div>${i + 1}</div><div>${h}</div></${t}>`,
}
const msHtml = (kind, { tag = 'th', mine = true, fit = true, opts = true } = {}) => {
  const head = `<tr><${tag}>cm</${tag}>${MS_HEADS.map((h, i) => MS_HEAD_CELL[kind](i, h, tag)).join('')}</tr>`
  const my = mine ? '<tr><td>내 사이즈</td><td colspan="7">사이즈를 직접 입력해주세요</td></tr>' : ''
  const body = MS_DATA.map((r) => `<tr>${[...r, '-', '-', '-'].map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')
  const fitT = fit ? '<h3>핏/계절감</h3><table><tr><td>핏</td><td>스키니</td><td>슬림</td><td>레귤러</td><td>루즈</td><td>오버 사이즈</td></tr><tr><td>촉감</td><td>부드러움</td><td>약간 부드러움</td><td>보통</td><td>약간 뻣뻣함</td><td>뻣뻣함</td></tr><tr><td>신축성</td><td>없음</td><td>거의 없음</td><td>보통</td><td>약간 있음</td><td>있음</td></tr><tr><td>비침</td><td>있음</td><td>약간 있음</td><td>보통</td><td>거의 없음</td><td>없음</td></tr><tr><td>두께</td><td>얇음</td><td>약간 얇음</td><td>보통</td><td>약간 두꺼움</td><td>두꺼움</td></tr><tr><td>계절</td><td>봄</td><td>여름</td><td>가을</td><td>겨울</td></tr></table>' : ''
  const optH = opts ? MS_DATA.map((r) => `<button>${r[0]}</button>`).join('') : ''
  return `<html><body><h1>오버핏 맨투맨</h1>${optH}<table>${head}${my}${body}</table>${fitT}</body></html>`
}

test('가짜 HTML(무신사 스크린샷 구조): 열 번호+항목명 머리글, 내 사이즈 줄, - 열, 핏/계절감 표가 있어도 0 (S)~4 (2XL)의 정확한 값을 읽는다', () => {
  for (const kind of ['span', 'br', 'div'])
    for (const tag of ['th', 'td'])
      for (const opts of [true, false])
        for (const mine of [true, false]) {
          const page = parsePage(fakeDocument(msHtml(kind, { tag, opts, mine })), '')
          const id = `${kind}/${tag}/opts=${opts}/mine=${mine}`
          assert.deepEqual(Object.keys(page.sizeChart.measures), ['0(S)', '1(M)', '2(L)', '3(XL)', '4(2XL)'], id)
          assert.deepEqual(page.sizeChart.measures['0(S)'], { topLength: 67, shoulder: 50.5, chest: 119, arm: 60.5 }, id)
          assert.deepEqual(page.sizeChart.measures['4(2XL)'], { topLength: 75, shoulder: 56.5, chest: 139, arm: 66.5 }, id)
          assert.deepEqual(page.sizeChartMeta.candidates.filter((c) => c.reason === 'selected').map((c) => c.cols), [8], id)
        }
})

test('가짜 HTML(무신사 스크린샷 구조): 핏/계절감 표는 사이즈표 후보로 선택되지 않고 진단에 번호 접두·건너뛴 줄·- 열 수가 남는다', () => {
  const doc = fakeDocument(msHtml('span'))
  const meta = parsePage(doc, '').sizeChartMeta
  const fitCand = meta.candidates.find((c) => c.rows === 6 && c.cols === 6)
  assert.ok(!fitCand || fitCand.reason === 'no-measure-header')
  assert.equal(meta.headerPrefixStripped, 1)
  assert.equal(meta.skippedRows, 1)
  assert.equal(meta.dashColumns, 3)
  const d = collectDiagnostics(doc, '')
  assert.deepEqual([d.chart.headerPrefixStripped, d.chart.skippedRows, d.chart.dashColumns], [1, 1, 3])
  assert.ok(diagnosticLines(d).some((l) => l.includes('열 번호 접두 제거한 후보 1개') && l.includes('건너뛴 줄(내 사이즈 안내 등) 1개') && l.includes("전부 '-'인 열 3개")))
})

test('가짜 HTML(무신사 스크린샷 구조): 열 번호 접두 제거는 1부터 이어지는 번호일 때만 한다', () => {
  assert.deepEqual(stripColumnNumbers(['cm', '1 총장', '2 어깨너비', '3 가슴단면']), { headers: ['cm', '총장', '어깨너비', '가슴단면'], stripped: 3 })
  assert.equal(stripColumnNumbers(['사이즈', '총장', '어깨']).stripped, 0)
  assert.equal(stripColumnNumbers(['사이즈', '1 총장', '어깨']).stripped, 0, '한 칸만 번호면 건드리지 않음')
})

test('가짜 HTML(무신사 스크린샷 구조): 읽은 표로 추천·요약·비교가 동작하고 총장 67이 사이즈로 읽히지 않는다', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70' }).profile
  const r = analyzePage(fakeDocument(msHtml('span')), '', profile)
  assert.equal(r.status, 'ok')
  assert.equal(r.sizeChartMissing, false)
  assert.equal(r.sizeSummary.status, 'ok')
  assert.deepEqual(r.sizeSummary.sizes, ['0 (S)', '1 (M)', '2 (L)', '3 (XL)', '4 (2XL)'])
  assert.ok(r.compareView.sizes.length === 5)
  assert.ok(!r.sizeSummary.sizes.some((x) => ['67', '69', '71'].includes(x)))
})

await atest('content.js(가짜 DOM, vm): 가짜 HTML(무신사 스크린샷 구조) 표는 못 읽었다는 안내 없이 비교표가 나온다', async () => {
  const { texts } = await runContentInFakeDom(msHtml('span'))
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  assert.ok(texts.includes('사이즈표 비교 (내 치수 vs 옷 실측)'))
  assert.ok(!texts.includes(NO_CHART_MESSAGE))
})

// ---- 자동 카테고리 분류 (전부 직접 만든 가짜 HTML·가짜 데이터예요. 실제 무신사·크롬에서 확인한 것이 아니에요) ----
import { classifyCategory, categoryEvidenceLine } from '../src/lib/categoryClassifier.js'
import { recategorizeProduct } from '../src/lib/recategorize.js'
import { shoeChartNotice, chartForNotice } from '../src/lib/shoeChartNotice.js'

const catHtml = ({ title = '', ld = null, options = [], table = null, reviews = true } = {}) => {
  const rv = reviews ? Array.from({ length: 3 }, (_, i) => ({ '@type': 'Review', reviewBody: `키 17${i} 몸무게 7${i} M 사이즈 구매 정사이즈로 잘 맞아요` })) : []
  const product = ld ? { '@type': 'Product', name: title, ...ld, review: rv } : { '@type': 'Product', name: title, review: rv }
  const graph = [product, ...(ld?.crumbs ? [{ '@type': 'BreadcrumbList', itemListElement: ld.crumbs.map((n, i) => ({ '@type': 'ListItem', position: i + 1, name: n })) }] : [])]
  delete product.crumbs
  const opt = options.length ? `<ul>${options.map((o) => `<li><span>${o}</span><span>11.11(수) 이내 발송 예정</span></li>`).join('')}</ul>` : ''
  return `<html><head><script type="application/ld+json">${JSON.stringify({ '@graph': graph })}</script></head><body><h1>${title}</h1>${opt}${table || ''}</body></html>`
}

test('가짜 데이터: 분류 매트릭스 - 상품명·breadcrumb·JSON-LD·옵션·머리글 조합', () => {
  const c = (input) => classifyCategory(input)
  const boots = c({ name: '[xYASE] braided moc boots (grunge taupe)', optionLabels: ['250 (250-255)', '240 (240-245)', '230 (230-235)'] })
  assert.equal(boots.category, 'shoes')
  assert.equal(boots.confidence, 'high')
  assert.equal(c({ name: '[xYASE] braided moc boots (grunge taupe)' }).category, 'shoes', '상품명만으로도 신발')
  assert.equal(c({ name: '와이드 데님 팬츠' }).category, 'bottom')
  assert.equal(c({ name: '오버사이즈 패딩 점퍼' }).category, 'outer')
  assert.equal(c({ name: '리넨 원피스' }).category, 'dress')
  assert.equal(c({ name: '베이직 맨투맨' }).category, 'top')
  assert.equal(c({ name: '', jsonLdCategory: '신발 > 스니커즈' }).category, 'shoes')
  assert.equal(c({ name: 'Daily', breadcrumb: '홈 하의 데님팬츠' }).category, 'bottom')
  assert.equal(c({ name: 'Daily', optionLabels: ['230', '240', '250', '260'] }).category, 'shoes')
  assert.equal(c({ name: 'Daily', optionLabels: ['28', '30', '32', '34'] }).category, 'bottom')
  assert.equal(c({ name: 'Daily', headers: ['사이즈', '발길이', '발볼'] }).category, 'shoes')
  assert.equal(c({ name: 'Daily', headers: ['사이즈', '허리', '허벅지', '밑위'] }).category, 'bottom')
  assert.equal(c({ name: 'Daily', headers: ['사이즈', '어깨', '가슴단면', '총장'] }).category, 'top')
  // 충돌·부족한 근거는 신뢰도 낮음
  assert.equal(c({ name: '슬랙스 팬츠 자켓 세트' }).confidence, 'low')
  assert.equal(c({ name: 'Daily item' }).confidence, 'low')
  assert.equal(c({ name: 'Daily item' }).category, 'top')
  assert.equal(c({ name: 'boots', headers: ['사이즈', '어깨'] }).confidence !== 'high', true)
  // 반환값에는 원문(상품명)이 없다
  assert.ok(!JSON.stringify(boots).includes('xYASE'))
  assert.ok(boots.evidences.every((e) => ['kind', 'category', 'score'].every((k) => k in e) && Object.keys(e).length === 3))
})

test('가짜 HTML: braided moc boots + 옵션 250 (250-255) 페이지는 신발로 분류된다', () => {
  const html = catHtml({ title: '[xYASE] braided moc boots (grunge taupe)', options: ['230 (230-235)', '240 (240-245)', '250 (250-255)'] })
  const p = parsePage(fakeDocument(html), '')
  assert.equal(p.category, 'shoes')
  assert.equal(p.categoryConfidence, 'high')
  assert.ok(p.categoryEvidence.some((e) => e.kind === 'option'))
  assert.ok(!JSON.stringify(p.categoryEvidence).includes('xYASE'))
})

test('가짜 HTML: JSON-LD category와 breadcrumb이 분류 근거로 쓰인다', () => {
  const p = parsePage(fakeDocument(catHtml({ title: 'Daily', ld: { category: '아우터', crumbs: ['홈', '아우터', '코트'] } })), '')
  assert.equal(p.category, 'outer')
  assert.ok(p.categoryEvidence.some((e) => e.kind === 'jsonld') && p.categoryEvidence.some((e) => e.kind === 'breadcrumb'))
  const srv = parseProductHtml(catHtml({ title: 'Daily', ld: { category: '신발' } }), 'https://shop.example/p/1')
  assert.equal(srv.category, 'shoes', '서버 파서도 같은 분류 함수를 쓴다')
  assert.ok(srv.categoryConfidence && srv.categoryEvidence.some((e) => e.kind === 'jsonld'))
})

test('가짜 HTML: 근거가 부족하면 confidence가 low이고 후보 목록과 override 재분석이 동작한다', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70' }).profile
  const html = catHtml({ title: 'Daily piece' })
  const auto = analyzePage(fakeDocument(html), '', profile)
  assert.equal(auto.status, 'ok')
  assert.equal(auto.categoryConfidence, 'low')
  assert.equal(auto.categoryCandidates.length, 5)
  const forced = analyzePage(fakeDocument(html), '', profile, '', { categoryOverride: 'bottom' })
  assert.equal(forced.category, 'bottom')
  assert.equal(forced.categoryLabel, '하의')
  assert.equal(forced.categoryOverridden, true)
  assert.equal(forced.categoryConfidence, 'high')
  // 높은 신뢰도 분류도 사용자가 고른 값이 우선
  const boots = catHtml({ title: 'braided moc boots', options: ['230 (230-235)', '240 (240-245)'] })
  assert.equal(analyzePage(fakeDocument(boots), '', profile).category, 'shoes')
  assert.equal(analyzePage(fakeDocument(boots), '', profile, '', { categoryOverride: 'top' }).category, 'top')
})

test('가짜 데이터: 웹 결과 화면용 recategorizeProduct는 사이즈표를 새 카테고리로 다시 읽는다', () => {
  const base = parseProductHtml(`<html><head><title>Daily</title></head><body><table><tr><th>사이즈</th><th>총장</th><th>어깨</th></tr><tr><td>S</td><td>67</td><td>45</td></tr><tr><td>M</td><td>69</td><td>47</td></tr></table></body></html>`, 'https://shop.example/p/2')
  assert.equal(base.category, 'top')
  assert.equal(base.sizeChart.measures.S.topLength, 67)
  const re = recategorizeProduct(base, 'outer')
  assert.equal(re.category, 'outer')
  assert.equal(re.sizeChart.measures.S.outerLength, 67)
  assert.equal(re.categoryOverridden, true)
  assert.equal(base.category, 'top', '원본은 바꾸지 않는다')
})

test('가짜 HTML: 진단 리포트에 분류 근거 한 줄이 있고 상품명 원문은 없다', () => {
  const d = collectDiagnostics(fakeDocument(catHtml({ title: '[xYASE] braided moc boots (grunge taupe)', options: ['230 (230-235)', '240 (240-245)', '250 (250-255)'] })), '')
  const line = diagnosticLines(d).find((l) => l.startsWith('분류 근거:'))
  assert.ok(line, '분류 근거 줄')
  assert.ok(line.includes('상품명 +3') && line.includes('옵션 +3') && line.includes('신발'))
  assert.ok(!formatReport(d).includes('xYASE') && !formatReport(d).includes('braided'))
  assert.equal(categoryEvidenceLine({ category: 'evil', evidence: [] }), '')
  const forced = collectDiagnostics(fakeDocument(catHtml({ title: 'Daily' })), '', '', { categoryOverride: 'dress' })
  assert.ok(diagnosticLines(forced).some((l) => l.includes('직접 선택') && l.includes('원피스')))
})

await atest('content.js(가짜 DOM, vm): 가짜 HTML에서 분류 신뢰도가 낮으면 종류 칩이 나오고, 누르면 그 종류로 다시 분석한다', async () => {
  const { texts, created } = await runContentInFakeDom(catHtml({ title: 'Daily piece' }))
  assert.ok(texts.includes('종류가 확실하지 않아요'))
  const chips = created.filter((e) => /^cat( on)?$/.test(e.className))
  assert.deepEqual(chips.map((e) => e._text), ['상의', '신발', '원피스', '아우터', '하의'])
  assert.equal(chips.length, 5)
  const shoes = chips.find((e) => e._text === '신발')
  const before = texts.length
  shoes.click()
  for (let i = 0; i < 50 && !texts.slice(before).includes('종류(직접 선택)'); i++) await new Promise((r) => setTimeout(r, 10))
  assert.ok(texts.slice(before).includes('종류(직접 선택)'), '다시 분석한 카드에 직접 선택 표시')
  assert.ok(texts.slice(before).includes('신발'))
})

await atest('content.js(가짜 DOM, vm): 가짜 HTML에서 분류 신뢰도가 높으면 종류 칩이 나오지 않는다', async () => {
  const { texts, created } = await runContentInFakeDom(catHtml({ title: 'braided moc boots', options: ['230 (230-235)', '240 (240-245)', '250 (250-255)'] }))
  assert.ok(!texts.includes('종류가 확실하지 않아요'))
  assert.equal(created.filter((e) => /^cat( on)?$/.test(e.className)).length, 0)
})


// ---------- 신발 전용 사이즈 비교 ----------
import { parseShoeOption, parseShoeOptions, parseShoeFeel, aggregateShoeReviews, reviewAggregateLine, recommendShoe, shoeViewFor, withShoeRecommendation, chartWidthsByMm, shoeSizeToMm, resolveShoeSizeMm, shoeWardrobeFields, SHOE_UNSUPPORTED_NOTE, SHOE_NO_FOOT_NOTE } from '../src/lib/shoeFit.js'

const SHOE_NAME = '[xYASE] braided moc boots (grunge taupe)'
const shoeOpts = ['230 (230-235)', '240 (240-245)', '250 (250-255)']
const shoeCard = (i, opt, feel, nick) =>
  `<li class="sh-card"><div class="u1"><span class="n1">${nick}</span></div><span class="d1">26.10.0${i + 1}</span>` +
  `<div class="pr"><dl><span class="l">상품명</span><span class="v">${SHOE_NAME}</span></dl></div>` +
  `<div class="o1"><span class="l">구매옵션</span><span class="v">${opt}</span></div>` +
  `<div class="m1"><span class="l">만족도</span><span class="v">${feel}</span></div>` +
  `<p class="t1">발이 편하고 예뻐요 배송도 빨랐어요 ${nick}</p><button class="h">도움돼요 1</button></li>`
const SHOE_FEEL = (size, width) => `사이즈 ${size} · 발볼 넓이 ${width} · 착용감 아주 편함 · 발목·종아리 둘레 조금 넉넉 · 착용 편리성 아주 편함`
const shoePage = (cards = []) =>
  `<html><head><title>${SHOE_NAME}</title></head><body><h1>${SHOE_NAME}</h1>` +
  `<ul class="opts">${shoeOpts.map((o, i) => `<li><span>${o}</span><span>${['11.11(수) 이내 발송 예정', '5개 남음', '예약배송'][i]}</span></li>`).join('')}</ul>` +
  `<ul class="rvs">${cards.join('')}</ul></body></html>`
const SHOE_CARDS = [
  shoeCard(0, '250 (250-255)', SHOE_FEEL('정사이즈', '적당함'), '가나'),
  shoeCard(1, '250 (250-255)', SHOE_FEEL('정사이즈', '적당함'), '다라'),
  shoeCard(2, '250 (250-255)', SHOE_FEEL('반 사이즈 작아요', '좁음'), '마바'),
  shoeCard(3, '240 (240-245)', SHOE_FEEL('커요', '넓음'), '사아'),
]
const shoeProfile = (extra = {}) => ({ ...buildProfile({ gender: 'male', height: '175', weight: '70', measurements: { footLength: '245' } }).profile, ...extra })

test('가짜 HTML: 신발 옵션 "NNN (NNN-NNN)"은 라벨 원문·범위로 읽고 배송 문구는 무시한다', () => {
  const doc = fakeDocument(shoePage())
  assert.deepEqual(readOptionLabels(doc), ['230', '240', '250'])
  const p = parsePage(doc, '')
  assert.deepEqual(p.shoeOptionLabels, shoeOpts)
  assert.equal(p.category, 'shoes')
  const opts = parseShoeOptions(p.shoeOptionLabels)
  assert.deepEqual(opts.map((o) => [o.label, o.mm, o.lo, o.hi]), [['230 (230-235)', 230, 230, 235], ['240 (240-245)', 240, 240, 245], ['250 (250-255)', 250, 250, 255]])
  assert.equal(parseShoeOption('5개 남음'), null)
  assert.equal(parseShoeOption('예약배송'), null)
  assert.equal(parseShoeOption('250 (250-255)11.11(수) 이내 발송 예정').hi, 255)
})

test('가짜 데이터: 신발 만족도 문구 파싱 - 정사이즈/작아요/커요, 발볼 좁음·적당함·넓음, 여러 항목 "·"', () => {
  const f = parseShoeFeel(SHOE_FEEL('정사이즈', '적당함'))
  assert.equal(f.size, 'true')
  assert.equal(f.width, 'normal')
  assert.deepEqual(f.extras.map((e) => e.label), ['착용감', '발목·종아리 둘레', '착용 편리성'])
  assert.equal(f.extras[1].value, '조금 넉넉')
  assert.equal(parseShoeFeel('사이즈 작아요 · 발볼 넓이 좁음').size, 'small')
  assert.equal(parseShoeFeel('사이즈 반 사이즈 작아요').sizeStep, 0.5)
  assert.equal(parseShoeFeel('사이즈 커요 · 발볼 넓이 넓음').size, 'large')
  assert.equal(parseShoeFeel('사이즈 커요 · 발볼 넓이 넓음').width, 'wide')
  assert.equal(parseShoeFeel('사이즈 정사이즈').width, null)
  assert.equal(parseShoeFeel(''), null)
})

test('가짜 HTML: 신발 리뷰 카드(상품명/구매옵션/만족도, 체형정보 없음)를 읽는다', () => {
  const doc = fakeDocument(shoePage(SHOE_CARDS))
  const v = extractCardView(doc.querySelectorAll('li.sh-card')[0])
  assert.equal(v.structured, true)
  assert.equal(v.productName, SHOE_NAME)
  assert.equal(v.option, '250 (250-255)')
  assert.equal(v.sizePart, '250')
  assert.equal(v.bodyInfo, '')
  assert.equal(v.shoeFeel.size, 'true')
  assert.equal(v.shoeFeel.width, 'normal')
  assert.ok(!v.body.includes('만족도') && !v.body.includes('정사이즈 ·'), '만족도 문구는 본문에 섞이지 않는다')
  const p = parsePage(doc, '')
  assert.equal(p.reviews.length, 4)
  assert.equal(p.reviews[0].size, '250')
  assert.equal(p.reviews[0].view.shoeFeel.width, 'normal')
})

test('가짜 데이터: 신발 추천·리뷰 집계 - 발길이 여유 mm, 발볼 넓음이면 한 단계 위, 작아요 다수면 한 단계 위', () => {
  const options = parseShoeOptions(shoeOpts)
  const r = recommendShoe({ options, footLength: 245, preferredFit: 'regular' })
  assert.equal(r.recommended.label, '250 (250-255)')
  assert.deepEqual(r.rows.map((x) => x.ease), [-15, -5, 5])
  assert.ok(r.heuristicNote.includes('휴리스틱'))
  const wide = recommendShoe({ options, footLength: 235, footWidth: 'wide' })
  assert.equal(recommendShoe({ options, footLength: 235 }).recommended.mm, 240)
  // 새 규칙: 발 235의 허용 구간은 230~245mm라 250(+15)은 부적합이에요. 발볼이 넓어도 구간 밖으로는 올리지 않고 이유를 남겨요.
  assert.equal(wide.recommended.mm, 240)
  assert.ok(wide.notes.some((t) => t.includes('허용 구간(230~245mm) 밖이라 올리지 않았어요')))
  const noFoot = recommendShoe({ options, footLength: null })
  assert.equal(noFoot.recommended, null)
  assert.ok(noFoot.notes[0].includes('발길이'))
  // 리뷰 집계
  const mk = (size, fit, w) => ({ size, view: { shoeFeel: { size: fit, width: w, extras: [] } } })
  const reviews = [mk('250', 'true', 'normal'), mk('250', 'true', 'normal'), mk('250', 'small', 'narrow'), mk('240', 'large', 'wide')]
  const agg = aggregateShoeReviews(reviews)
  assert.equal(reviewAggregateLine(agg.find((a) => a.mm === 250)), '250 구매 리뷰 3건 중 정사이즈 2 · 작아요 1, 발볼 적당 2 · 좁음 1')
  const small = [mk('250', 'small'), mk('250', 'small'), mk('250', 'true')]
  // 새 규칙: 발 250의 허용 구간은 245~260mm. 250(0)이 기본 추천이고 260(+10, 여유)은 허용이라 올릴 수 있어요.
  const bumped = recommendShoe({ options: parseShoeOptions([...shoeOpts, '260 (260-265)']), footLength: 250, reviews: small })
  assert.equal(bumped.recommended.mm, 260)
  assert.ok(bumped.reasons.some((t) => t.includes('작다고')))
  // 발 245에서는 260(+15)이 구간 밖이라 리뷰가 작다고 해도 올리지 않아요.
  const blocked = recommendShoe({ options: parseShoeOptions([...shoeOpts, '260 (260-265)']), footLength: 245, reviews: small })
  assert.equal(blocked.recommended.mm, 250)
  assert.ok(blocked.notes.some((t) => t.includes('허용 구간(240~255mm) 밖')))
})

test('가짜 데이터: 신발 사이즈표(발길이/발볼) 변형을 shoeViewFor가 함께 쓴다', () => {
  const html = `<html><head><title>러닝화</title></head><body><h1>러닝 스니커즈</h1><table><tr><th>사이즈</th><th>발길이</th><th>발볼</th></tr><tr><td>240</td><td>240</td><td>95</td></tr><tr><td>250</td><td>250</td><td>98</td></tr><tr><td>260</td><td>260</td><td>100</td></tr></table></body></html>`
  const p = parsePage(fakeDocument(html), '')
  assert.equal(p.category, 'shoes')
  const v = shoeViewFor(p, shoeProfile())
  assert.deepEqual(v.rows.map((r) => r.mm), [240, 250, 260])
  assert.equal(v.recommended.mm, 250)
})

test('가짜 HTML: analyzePage는 신발이면 shoeView를 주고 옷 실측 비교·요약은 만들지 않는다', () => {
  const doc = fakeDocument(shoePage(SHOE_CARDS))
  const r = analyzePage(doc, '', shoeProfile({ footWidth: 'wide' }))
  assert.equal(r.status, 'ok')
  assert.equal(r.category, 'shoes')
  assert.equal(r.compareView, null)
  assert.equal(r.sizeSummary, null)
  assert.equal(r.reviewViews.isShoes, true)
  assert.equal(r.shoeView.footWidthLabel, '넓은 편')
  assert.equal(r.shoeView.footLengthEstimated, false)
  assert.equal(r.shoeView.rows.length, 3)
  assert.ok(r.shoeView.rows.find((x) => x.mm === 250).reviewLine.startsWith('250 구매 리뷰 3건'))
  assert.equal(r.recommendedLabel, r.shoeView.recommended.label)
  const rv = r.reviewViews.others.concat(r.reviewViews.matched).find((x) => x.shoe?.sizeFeel === '반 사이즈 작아요')
  assert.ok(rv, '리뷰 카드에 사이즈 체감이 담긴다')
  assert.equal(rv.shoe.width, '좁음')
})

test('가짜 데이터: 발볼이 없는 기존 프로필도 로딩되고 분석이 동작하며, 발볼은 선택 필드로 저장된다', () => {
  const old = { gender: 'male', height: 175, weight: 70, preferredFit: 'regular', usual: { top: '', bottom: '' }, measurements: {} }
  assert.equal(isUsableProfile(old), true)
  const r = analyzePage(fakeDocument(shoePage(SHOE_CARDS)), '', old)
  assert.equal(r.status, 'ok')
  assert.equal(r.shoeView.footLengthEstimated, true)
  assert.ok(r.shoeView.notes.some((t) => t.includes('추정')))
  assert.equal(r.shoeView.footWidthLabel, '')
  assert.equal('footWidth' in buildProfile({ gender: 'male', height: '175', weight: '70' }).profile, false)
  assert.equal(buildProfile({ gender: 'male', height: '175', weight: '70', footWidth: 'wide' }).profile.footWidth, 'wide')
  assert.equal('footWidth' in buildProfile({ gender: 'male', height: '175', weight: '70', footWidth: 'huge' }).profile, false)
})

await atest('content.js(가짜 DOM, vm): 가짜 HTML 신발 페이지는 신발 사이즈 비교와 발 정보 비교 탭을 그린다', async () => {
  const { texts } = await runContentInFakeDom(shoePage(SHOE_CARDS))
  assert.ok(texts.includes('신발 사이즈 비교'))
  assert.ok(texts.some((t) => t.includes('여유')))
  assert.ok(texts.some((t) => t.includes('휴리스틱')))
  assert.ok(texts.includes('발 정보 비교'))
  assert.ok(!texts.includes('체형 비교'))
})

await atest('content.js(가짜 DOM, vm): 신발 발 정보 비교 탭을 열어도 카드 어디에도 [object Object]가 없다', async () => {
  const { texts, created } = await runContentInFakeDom(shoePage(SHOE_CARDS))
  const tab = created.find((e) => e.tagName === 'BUTTON' && e.textContent === '발 정보 비교')
  assert.ok(tab, '발 정보 비교 탭이 있어야 해요')
  tab._l.click()
  assert.ok(!texts.some((t) => t.includes('[object Object]')), `[object Object]가 보여요: ${texts.filter((t) => t.includes('[object')).join('|')}`)
  assert.ok(texts.some((t) => t.startsWith('사이즈 ') && t.includes('작아요')), '사이즈 체감 줄')
  assert.ok(texts.some((t) => t.startsWith('발볼 ')), '발볼 줄')
})

await atest('content.js(가짜 DOM, vm): 신발 사이즈표에 발볼 열이 있으면 확장 신발 비교에 발볼 한 줄과 사이즈별 발볼이 나온다', async () => {
  // 이 가짜 DOM의 프로필은 발길이를 키로 추정(265mm)해서, 허용 구간(260~275mm)에 드는 옵션으로 바꿔 써요.
  const table = `<table><tr><th>사이즈</th><th>발길이</th><th>발볼</th></tr>${[[250, 92], [260, 98], [270, 104]].map(([m, w]) => `<tr><td>${m}</td><td>${m}</td><td>${w}</td></tr>`).join('')}</table>`
  const html = shoePage(SHOE_CARDS).replace('230 (230-235)', '250 (250-255)').replace('240 (240-245)', '260 (260-265)').replace('250 (250-255)</span>', '270 (270-275)</span>').replace('<ul class="opts">', `${table}<ul class="opts">`)
  const { texts } = await runContentInFakeDom(html)
  assert.ok(texts.includes('신발 사이즈 비교'))
  assert.ok(texts.some((t) => t.startsWith('발볼 ') && t.endsWith('mm')), '사이즈별 발볼')
  assert.ok(texts.some((t) => t.includes('휴리스틱') && t.includes('발볼') && t.includes('사이즈표')), '발볼 근거 한 줄')
})


// ---- 리뷰 자동 불러오기(30건)·더 불러오기(+10건): 가짜 HTML과 가짜 DOM이에요. 실제 무신사·크롬에서 확인한 것이 아니에요 ----
const LOAD_REVIEW = (i) => `<li>키 ${160 + (i % 25)} 몸무게 ${55 + (i % 20)} 1 (M) 사이즈로 구매 정사이즈예요 후기 번호 ${i}번 잘 맞아요</li>`
// 리뷰 n건과(리뷰 영역 = aria-label '상품 후기'), 있으면 '후기 더보기'(누르면 10건 추가)·'구매하기'·'스냅·후기' 탭을 둔 페이지
function loadPage(n, { more = true, tab = false } = {}) {
  const html = wrapBody(
    `${optionsHtml}${chartTable(OPTION_LIST_LABELS())}` +
      (tab ? `<div role="tablist"><button role="tab" aria-selected="true">상품정보</button><button role="tab" aria-selected="false" class="snap-tab">스냅·후기</button></div>` : '') +
      `<section aria-label="상품 후기"><ul class="rl">${Array.from({ length: n }, (_, i) => LOAD_REVIEW(i)).join('')}</ul>` +
      `${more ? '<button class="more">후기 더보기</button>' : ''}<button class="buy">구매하기</button></section>`,
  )
  const doc = fakeDocument(html)
  const clicks = { more: 0, buy: 0, tab: 0 }
  let added = n
  const moreBtn = doc.querySelector('button.more')
  if (moreBtn) moreBtn.click = () => {
    clicks.more += 1
    doc.$('ul.rl').append(Array.from({ length: 10 }, (_, k) => LOAD_REVIEW(added + k)).join(''))
    added += 10
  }
  doc.querySelector('button.buy').click = () => { clicks.buy += 1 }
  const tabBtn = doc.querySelector('button.snap-tab')
  if (tabBtn) tabBtn.click = () => { clicks.tab += 1 }
  return { doc, clicks }
}
const NO_FROM_TO = (texts) => !texts.some((t) => /건에서 .*건으로/.test(t))

await atest('content.js(가짜 DOM, vm): 내 사이즈 찾기는 리뷰를 30건까지 자동으로 불러오고 진행 건수와 결과 한 줄을 보여준다', async () => {
  const { doc, clicks } = loadPage(11)
  const { texts, created } = await runContentInFakeDom(doc)
  assert.equal(clicks.more, 9, '11 -> 31건(자동) -> 101건(더 모으기), 100건을 넘으면 멈춰요')
  assert.equal(clicks.buy, 0, '구매하기는 누르지 않아요')
  assert.ok(texts.includes('불러온 리뷰 11건') && texts.includes('불러온 리뷰 31건') && texts.includes('불러온 리뷰 101건'), '진행 건수')
  assert.ok(created.some((e) => e.tagName === 'BUTTON' && e.textContent === '중단'), '자동 불러오기 중에도 중단 버튼')
  assert.ok(!texts.includes('리뷰 90건을 더 불러왔어요(총 101건)'), '불러오기 결과 안내 문장은 카드에 두지 않아요')
  assert.ok(NO_FROM_TO(texts))
})

await atest('content.js(가짜 DOM, vm): 리뷰 더 불러오기는 누를 때마다 10건씩 더 불러온다', async () => {
  const { doc, clicks } = loadPage(11)
  const { texts, created } = await runContentInFakeDom(doc)
  const moreBtn = () => created.filter((e) => e.tagName === 'BUTTON' && e.textContent === '리뷰 더 불러오기').at(-1)
  await moreBtn()._l.click()
  assert.equal(clicks.more, 10, '한 번 누르면 더보기 한 번(10건)')
  assert.ok(!texts.includes('리뷰 10건을 더 불러왔어요(총 111건)'), '불러오기 결과 안내 문장은 카드에 두지 않아요')
  await moreBtn()._l.click()
  assert.equal(clicks.more, 11)
  assert.ok(!texts.includes('리뷰 10건을 더 불러왔어요(총 121건)'), '불러오기 결과 안내 문장은 카드에 두지 않아요')
  assert.equal(clicks.buy, 0)
  assert.ok(NO_FROM_TO(texts))
})

await atest('content.js(가짜 DOM, vm): 더보기가 없어 늘지 않으면 "N건에서 N건으로" 대신 리뷰 탭을 열라고 안내하고, 리뷰 탭은 한 번만 누른다', async () => {
  const { doc, clicks } = loadPage(11, { more: false, tab: true })
  const { texts, created } = await runContentInFakeDom(doc)
  assert.equal(clicks.tab, 1, '아직 안 열린 role="tab" 스냅·후기 탭만 한 번 눌러요')
  assert.equal(clicks.buy, 0)
  const msg = '리뷰를 더 불러오지 못했어요(현재 11건) — 리뷰 탭을 열고 다시 눌러 주세요'
  assert.ok(!texts.includes(msg), '불러오기 결과 안내 문장은 카드에 두지 않아요')
  const moreBtn = created.filter((e) => e.tagName === 'BUTTON' && e.textContent === '리뷰 더 불러오기').at(-1)
  await moreBtn._l.click()
  assert.equal(texts.filter((t) => t === msg).length, 0)
  assert.ok(NO_FROM_TO(texts))
})

await atest('content.js(가짜 DOM, vm): 리뷰가 30건 이상이면 30건 자동 단계는 건너뛰고 100건까지 더 모은다', async () => {
  const { doc, clicks } = loadPage(31)
  const { texts } = await runContentInFakeDom(doc)
  assert.equal(clicks.more, 7, '31 -> 101건')
  assert.equal(clicks.buy, 0)
  assert.ok(!texts.includes('리뷰 70건을 더 불러왔어요(총 101건)'), '불러오기 결과 안내 문장은 카드에 두지 않아요')
})

// ---------- 신발 리뷰 수정 ----------
test('가짜 데이터: 발볼 보정 뒤 작아요 다수면 "큰 사이즈가 없다"가 아니라 이미 보정했다고 안내한다', () => {
  const options = parseShoeOptions(shoeOpts)
  const small = (mm, n) => Array.from({ length: n }, () => ({ size: String(mm), view: { shoeFeel: { size: 'small', sizeStep: 0, width: null } } }))
  // 새 규칙: 발 231의 허용 구간은 226~241mm라 230(-1, 애매)이 기본이고, 발볼로 올린 240(+9, 여유)도 허용이에요.
  const r = recommendShoe({ options, footLength: 231, footWidth: 'wide', reviews: small(240, 3) })
  assert.equal(r.recommended.mm, 240)
  assert.ok(r.notes.some((t) => t.includes('이미 한 단계 큰 사이즈')))
  assert.ok(!r.notes.some((t) => t.includes('한 단계 큰 사이즈가 없어')))
  const last = recommendShoe({ options, footLength: 245, reviews: small(250, 3) })
  assert.ok(last.notes.some((t) => t.includes('한 단계 큰 사이즈가 없어')))
})

test('가짜 데이터: 만족도 부정형("작지도 크지도 않음")은 정사이즈로 읽는다', () => {
  assert.equal(parseShoeFeel('사이즈 작지도 크지도 않음').size, 'true')
  assert.equal(parseShoeFeel('사이즈 크지 않아요').size, 'true')
  assert.equal(parseShoeFeel('사이즈 작지 않음').size, 'true')
  assert.equal(parseShoeFeel('사이즈 작아요').size, 'small')
  assert.equal(parseShoeFeel('사이즈 반 사이즈 커요').size, 'large')
})

test('가짜 HTML: 사이즈표·리뷰가 없어도 신발 옵션과 발길이가 있으면 no-data 없이 신발 비교를 만든다', () => {
  const r = analyzePage(fakeDocument(shoePage([])), '', shoeProfile())
  assert.equal(r.status, 'ok')
  assert.ok(r.shoeView && r.shoeView.rows.length === 3)
  assert.equal(r.recommendedSize, String(r.shoeView.recommended.mm))
  // 신발이 아니면 같은 조건에서 여전히 no-data
  const none = analyzePage(fakeDocument('<html><body><h1>Daily piece</h1></body></html>'), '', shoeProfile())
  assert.notEqual(none.status, 'ok')
})

test('가짜 데이터: 웹 신발 추천은 엔진 결과를 신발 추천 사이즈로 통일하고, 신발 값이 없으면 그대로 둔다', () => {
  const sv = shoeViewFor({ shoeOptionLabels: shoeOpts, reviews: [] }, shoeProfile({ footWidth: 'wide' }))
  const base = { recommendedSize: 'M', headline: 'h', body: 'b', perSize: [] }
  const out = withShoeRecommendation(base, sv)
  assert.equal(out.recommendedSize, String(sv.recommended.mm))
  // 헤드라인은 옷용 '추천해요' 문구 대신 '<mm>이 딱 맞아요' 형태라 옵션 라벨 전체가 아니라 mm 숫자로 확인한다 (FEAT-003)
  assert.ok(out.headline.includes(String(sv.recommended.mm)))
  assert.equal(withShoeRecommendation(base, null), base)
  // cm 단위 표(25.0)는 mm 옵션으로 읽을 수 없어 null: 웹은 기존 비교로 돌아간다
  assert.equal(shoeViewFor({ sizeChart: { measures: { '25.0': {}, '25.5': {} } }, reviews: [] }, shoeProfile()), null)
})

// ---- 신발 사이즈표 발볼 열 (명시적인 가짜 표) ----
const widthOpts = (mms) => parseShoeOptions(mms.map(String))
const mmWidths = (pairs) => chartWidthsByMm({ measures: Object.fromEntries(pairs.map(([mm, w]) => [String(mm), { footLength: mm, footWidth: w }])) })
const lvWidths = (pairs) => chartWidthsByMm({ measures: Object.fromEntries(pairs.map(([mm]) => [String(mm), { footLength: mm }])), widthLevels: Object.fromEntries(pairs.map(([mm, l]) => [String(mm), l])) })

// 새 규칙: 발 241의 허용 구간은 236~251mm라 240(-1, 애매)과 250(+9, 여유)이 허용이에요. 아래 발볼 테스트는 이 구간 안에서 한 단계 이동을 확인해요.
test('가짜 표: 발볼 mm 열 - 넓은 발이고 표 안에서 좁은 사이즈면 정확히 한 단계만 위로, 기본 규칙과 겹치지 않는다', () => {
  const options = widthOpts([240, 250, 260, 270])
  const sizeWidths = mmWidths([[240, 92], [250, 98], [260, 102], [270, 104]])
  const r = recommendShoe({ options, footLength: 241, footWidth: 'wide', sizeWidths })
  assert.equal(recommendShoe({ options, footLength: 241, sizeWidths }).recommended.mm, 240, '보통 발은 그대로')
  assert.equal(r.recommended.mm, 250, '한 단계만 올림(두 단계 아님)')
  assert.equal(r.widthBasis, 'chart')
  assert.ok(r.widthLine.includes('휴리스틱') && r.widthLine.includes('92mm'))
  assert.ok(!r.reasons.some((t) => t.includes('발볼이 넓은 편이라')), '기본 규칙 문구는 같이 나오지 않음')
  assert.equal(r.rows[0].widthText, '발볼 92mm')
  // 넓은 발이어도 표 안에서 좁지 않은 사이즈면 올리지 않음 (기본 규칙으로 되돌아가지도 않음)
  const keep = recommendShoe({ options, footLength: 243, footWidth: 'wide', sizeWidths })
  assert.equal(keep.recommended.mm, 250)
  assert.ok(keep.widthLine.includes('바꾸지 않았어요'))
  // 좁은 발 + 표 안에서 넓은 사이즈 + 아래 사이즈의 길이 여유가 충분하면 한 단계 아래
  const wideRow = mmWidths([[230, 90], [240, 92], [250, 104], [260, 106]])
  const dn = recommendShoe({ options: widthOpts([230, 240, 250, 260]), footLength: 240, preferredFit: 'relaxed', footWidth: 'narrow', sizeWidths: wideRow })
  assert.equal(dn.recommended.mm, 240) // 발 240(허용 235~250): 250(+10)이 기본 추천이고, 아래 240(0)이 허용이라 한 단계 내려가요
  assert.ok(dn.widthLine.includes('한 단계 작은'))
  // 길이 여유가 모자라면 내리지 않음
  const tight = recommendShoe({ options: widthOpts([230, 240, 250, 260]), footLength: 245, preferredFit: 'relaxed', footWidth: 'narrow', sizeWidths: wideRow })
  assert.ok(tight.recommended.mm >= 250)
})

test('가짜 표: 발볼 E/2E/3E/4E와 좁음/보통/넓음 단계도 같은 규칙으로 읽는다', () => {
  const options = widthOpts([240, 250, 260])
  const e = recommendShoe({ options, footLength: 241, footWidth: 'wide', sizeWidths: lvWidths([[240, -1], [250, 0], [260, 1]]) })
  assert.equal(e.recommended.mm, 250)
  assert.equal(e.rows[0].widthText, '발볼 D')
  assert.equal(e.rows[2].widthText, '발볼 2E')
  const e4 = recommendShoe({ options, footLength: 241, footWidth: 'wide', sizeWidths: lvWidths([[240, 0], [250, 2], [260, 3]]) })
  assert.equal(e4.recommended.mm, 250, 'E < 3E < 4E: 240은 표 안에서 좁음')
  const htmlOf = (cells) => `<html><head><title>러닝화</title></head><body><h1>러닝 스니커즈</h1><table><tr><th>사이즈</th><th>발길이</th><th>발볼</th></tr>${[240, 250, 260].map((mm, i) => `<tr><td>${mm}</td><td>${mm}</td><td>${cells[i]}</td></tr>`).join('')}</table></body></html>`
  for (const cells of [['D', 'E', '2E'], ['좁음', '보통', '넓음']]) {
    const p = parsePage(fakeDocument(htmlOf(cells)), '')
    assert.equal(p.category, 'shoes', cells.join())
    assert.equal(p.sizeChart.measures['240'].footWidth, undefined, '글자 발볼을 mm 숫자로 읽지 않음')
    assert.deepEqual(Object.values(p.sizeChart.widthLevels), [-1, 0, 1], cells.join())
    const v = shoeViewFor(p, shoeProfile({ footWidth: 'wide', measurements: { footLength: '241' } }))
    assert.equal(v.widthBasis, 'chart')
    assert.ok(v.rows.every((r) => r.widthText))
  }
  const mmPage = parsePage(fakeDocument(htmlOf(['92', '98', '104'])), '')
  assert.deepEqual(Object.values(mmPage.sizeChart.measures).map((m) => m.footWidth), [92, 98, 104])
  assert.equal(mmPage.sizeChart.widthLevels, undefined)
})

test('가짜 표: 발볼 열이 없으면 기존 규칙(넓은 발이면 한 단계 위) 그대로, 발볼 값이 한 개뿐이어도 기본 규칙', () => {
  const options = widthOpts([240, 250, 260])
  const none = recommendShoe({ options, footLength: 241, footWidth: 'wide', sizeWidths: {} })
  assert.equal(none.recommended.mm, 250)
  assert.equal(none.widthBasis, 'foot')
  assert.equal(none.widthLine, '')
  assert.ok(none.reasons.some((t) => t.includes('발볼이 넓은 편이라')))
  assert.equal(recommendShoe({ options, footLength: 241, footWidth: 'wide' }).recommended.mm, 250, 'sizeWidths 생략도 같음')
  assert.equal(recommendShoe({ options, footLength: 241, footWidth: 'wide', sizeWidths: mmWidths([[240, 90]]) }).widthBasis, 'foot')
  const normal = recommendShoe({ options, footLength: 241, footWidth: 'normal', sizeWidths: {} })
  assert.equal(normal.recommended.mm, 240)
  assert.equal(normal.widthBasis, null)
  // 발볼 열은 있지만 모든 사이즈가 같으면 기본 규칙을 겹쳐 쓰지 않음
  const flat = recommendShoe({ options, footLength: 241, footWidth: 'wide', sizeWidths: mmWidths([[240, 98], [250, 98], [260, 98]]) })
  assert.equal(flat.recommended.mm, 240)
  assert.equal(flat.widthBasis, 'chart')
  // 발볼 입력이 없으면 입력을 권하는 한 줄
  assert.ok(recommendShoe({ options, footLength: 241, sizeWidths: mmWidths([[240, 92], [250, 98], [260, 104]]) }).widthLine.includes('입력하면'))
})

test('가짜 표: 발볼로 올린 뒤 리뷰 "작아요"가 많아도 한 번 더 올리지 않고, 웹 본문에도 발볼 줄이 들어간다', () => {
  const options = widthOpts([240, 250, 260, 270])
  const sizeWidths = mmWidths([[240, 92], [250, 98], [260, 102], [270, 104]])
  const mk = (size, fit) => ({ size, view: { shoeFeel: { size: fit, extras: [] } } })
  const reviews = [mk('250', 'small'), mk('250', 'small'), mk('250', 'small')]
  const r = recommendShoe({ options, footLength: 241, footWidth: 'wide', sizeWidths, reviews })
  assert.equal(r.recommended.mm, 250)
  assert.ok(r.notes.some((t) => t.includes('이미 한 단계')))
  const out = withShoeRecommendation({ recommendedSize: 'M', headline: 'h', body: 'b' }, r)
  assert.ok(out.body.includes('사이즈표 발볼 기준'))
})

await atest('content.js(가짜 DOM, vm): 가짜 HTML에서 종류 칩으로 신발을 고르면 신발 사이즈 비교가 나온다 (사이즈표·리뷰 없음)', async () => {
  const { texts, created } = await runContentInFakeDom(catHtml({ title: 'Daily piece', options: ['230 (230-235)', '240 (240-245)', '250 (250-255)'] }))
  const chips = created.filter((e) => /^cat( on)?$/.test(e.className))
  const shoes = chips.find((e) => e._text === '신발')
  assert.ok(shoes, '신발 칩')
  const before = texts.length
  shoes.click()
  for (let i = 0; i < 50 && !texts.slice(before).includes('신발 사이즈 비교'); i++) await new Promise((r) => setTimeout(r, 10))
  assert.ok(texts.slice(before).includes('신발 사이즈 비교'))
})

test('신발: US/UK/EU 사이즈 이름을 대략적인 mm로 환산한다 (성별 필요, 휴리스틱)', () => {
  assert.equal(shoeSizeToMm('US 9', { gender: 'male' }).mm, 270)
  assert.equal(shoeSizeToMm('US 8', { gender: 'female' }).mm, 250)
  assert.equal(shoeSizeToMm('UK 8.5', { gender: 'male' }).mm, 275)
  assert.equal(shoeSizeToMm('EU 42').mm, 270)
  assert.equal(shoeSizeToMm('42').system, 'EU')
  assert.equal(shoeSizeToMm('9 US', { productName: "나이키 남성 에어맥스" }).mm, 270)
  assert.equal(shoeSizeToMm('US 9'), null, '성별을 모르면 환산하지 않는다')
  assert.equal(shoeSizeToMm('US 30', { gender: 'male' }), null)
  for (const n of ['S', 'M', 'L', 'FREE', 'F', '', null]) assert.equal(shoeSizeToMm(n, { gender: 'male' }), null)
  assert.equal(resolveShoeSizeMm('270 (270-275)').converted, false)
  assert.equal(resolveShoeSizeMm('EU 42').converted, true)
})

test('신발 옷장 항목: 판정이 조용히 비지 않고 이유(verdictStatus)가 남는다. 예전 항목 모양은 그대로', () => {
  const shoe = (size, extra = {}) => ({ name: '러닝화', mall: 'shop', category: 'shoes', url: 'https://shop.example/s', sizeChart: { measures: { [size]: { length: 1 } } }, ...extra })
  const prof = { gender: 'male', height: 175, weight: 70, footLength: 265 }
  const un = makeWardrobeItem({ product: shoe('M'), size: 'M', profile: prof })
  assert.equal(un.verdictStatus, 'unsupported')
  assert.equal(un.verdictNote, SHOE_UNSUPPORTED_NOTE)
  assert.deepEqual(un.verdicts, [])
  assert.equal(makeWardrobeItem({ product: shoe('FREE'), size: 'FREE' }).verdictStatus, 'unsupported')
  const us = makeWardrobeItem({ product: shoe('US 9'), size: 'US 9', profile: prof })
  assert.equal(us.verdictStatus, 'converted')
  assert.equal(us.measures.footLength, 270)
  assert.equal(us.verdicts[0].part, 'footLength')
  assert.ok(us.verdictNote.includes('270mm'))
  const mm = makeWardrobeItem({ product: shoe('270'), size: '270', profile: prof })
  assert.equal(mm.verdicts.length, 1)
  assert.equal(mm.verdictStatus, undefined)
  const noFoot = shoeWardrobeFields({ product: shoe('270'), size: '270', profile: null })
  assert.equal(noFoot.status, 'unsupported')
  // 신발이 아니면 새 필드가 없다 (예전 모양)
  const top = makeWardrobeItem({ product: { name: 't', mall: 'm', category: 'top', url: 'u' }, size: 'M' })
  assert.ok(!('verdictStatus' in top) && !('verdictNote' in top))
  // 예전에 저장된 항목(필드 없음)도 그대로 비교·표시에 쓰인다
  assert.equal(findSimilar({ id: 'x', category: 'shoes', measures: { footLength: 270 } }, [{ id: 'old', product: { category: 'shoes' }, measures: { footLength: 265 }, verdicts: [] }]).diffs[0].diff, 5)
})

test('신발 옷장 가져오기·자동 전달: verdictStatus를 검사하고 위조하지 않는다', () => {
  const env = (item) => ({ app: 'fitcheck', kind: 'wardrobe-item', v: 1, item: { product: { name: '남성 러닝화', mall: 'shop', category: 'shoes', url: 'https://shop.example/s' }, ...item } })
  const a = parseImportText(JSON.stringify(env({ size: 'M', verdicts: [] })))
  assert.equal(a.item.verdictStatus, 'unsupported')
  assert.equal(a.item.verdictNote, SHOE_UNSUPPORTED_NOTE)
  const b = parseImportText(JSON.stringify(env({ size: 'US 9', verdicts: [] })))
  assert.equal(b.item.verdictStatus, 'converted')
  assert.equal(b.item.measures.footLength, 270)
  // 받은 설명 글·잘못된 상태 값은 믿지 않는다
  const c = parseImportText(JSON.stringify(env({ size: 'M', verdicts: [], verdictStatus: 'unsupported', verdictNote: '<img src=x>' })))
  assert.equal(c.item.verdictNote, SHOE_UNSUPPORTED_NOTE)
  assert.equal(parseImportText(JSON.stringify(env({ size: 'M', verdicts: [], verdictStatus: 'hacked' }))).ok, false)
  // 판정이 있으면 unsupported를 붙이지 않는다
  const d = parseImportText(JSON.stringify(env({ size: '270', verdictStatus: 'unsupported', verdicts: [{ part: 'footLength', label: '발길이', verdict: '적당', key: 'regular', ease: 8 }] })))
  assert.ok(!('verdictStatus' in d.item))
  // 확장 → 웹 전달 봉투(왕복)에도 유지된다
  const out = buildExportEnvelope({ status: 'ok', name: '러닝화', exportData: { mall: 's', category: 'shoes', url: 'https://shop.example/s', size: 'FREE', measures: null, verdicts: [] }, reviewViews: {} })
  assert.equal(out.item.verdictStatus, 'unsupported')
  assert.equal(parseEnvelopeData(out).item.verdictStatus, 'unsupported')
  // 신발이 아닌 옷은 새 필드가 생기지 않는다
  assert.ok(!('verdictStatus' in sanitizeItem(fakeEnvelope().item)))
})


// ---- 신발 사이즈표 ↔ 사용자가 고른 종류 (직접 만든 가짜 HTML·가짜 DOM이에요. 실제 무신사·크롬에서 확인한 것이 아니에요) ----
const SC_REVIEWS = Array.from({ length: 3 }, (_, i) => ({ '@type': 'Review', reviewBody: `키 17${i} 몸무게 7${i} 250 사이즈 구매 정사이즈로 잘 맞아요` }))
const scPage = (title, opts, table = '') =>
  `<html><head><script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'Product', name: title, review: SC_REVIEWS }] })}</script></head><body><h1>${title}</h1><ul>${opts.map((o) => `<li><span>${o}</span></li>`).join('')}</ul>${table}</body></html>`
const SC_SHOE_OPTS = ['230 (230-235)', '240 (240-245)', '250 (250-255)']
const SC_FOOT_TABLE = '<table><tr><th>사이즈</th><th>발길이</th><th>가슴</th></tr><tr><td>230</td><td>230</td><td>50</td></tr><tr><td>240</td><td>240</td><td>52</td></tr><tr><td>250</td><td>250</td><td>54</td></tr></table>'
const scProfile = buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular', measurements: {} }).profile

test('shoeChartNotice: 신발 상품에서 신발이 아닌 종류를 고르면 안내와 되돌리기 칩, 옷 상품에서 신발을 고르면 설명, 같은 종류는 없음', () => {
  const shoe = { category: 'shoes', sizeChart: { unit: 'mm', measures: { 250: { footLength: 250 } } }, shoeOptionLabels: SC_SHOE_OPTS }
  const n = shoeChartNotice(shoe, 'top')
  assert.deepEqual(n, { kind: 'shoe-chart-not-shoes', message: '신발 사이즈표라 이 종류로는 실측 비교를 하지 않아요', actionCategory: 'shoes', actionLabel: '신발로 다시 보기' })
  assert.equal(shoeChartNotice(shoe, 'shoes'), null)
  assert.equal(shoeChartNotice(shoe, null), null)
  const cloth = { category: 'top', sizeChart: { unit: 'cm', measures: { M: { chest: 50 } } } }
  const c = shoeChartNotice(cloth, 'shoes')
  assert.equal(c.kind, 'clothing-chart-as-shoes')
  assert.equal(c.actionCategory, 'top')
  assert.ok(c.message.includes('옷 사이즈표'))
  assert.equal(shoeChartNotice(cloth, 'top'), null)
  // 발길이 열을 빼고, 남는 실측이 없으면 표를 쓰지 않는다
  assert.equal(chartForNotice({ unit: 'mm', category: 'shoes', measures: { 250: { footLength: 250 } } }, n), null)
  const mixed = chartForNotice({ unit: 'cm', measures: { M: { footLength: 250, chest: 50 } } }, n)
  assert.deepEqual(mixed.measures, { M: { chest: 50 } })
  assert.equal(chartForNotice({ unit: 'cm', measures: { M: { chest: 50 } } }, c), null)
})

test('가짜 HTML: 신발 상품을 상의로 고르면 발길이는 부위 판정에서 빠지고 안내가 나오며, 신발로 되돌리면 신발 비교로 돌아온다', () => {
  const doc = () => fakeDocument(scPage('Daily item', SC_SHOE_OPTS, SC_FOOT_TABLE))
  const auto = analyzePage(doc(), '', scProfile)
  assert.equal(auto.category, 'shoes')
  assert.equal(auto.categoryNotice, null)
  assert.ok(auto.shoeView, '신발이면 신발 비교')
  const top = analyzePage(doc(), '', scProfile, '', { categoryOverride: 'top' })
  assert.equal(top.category, 'top')
  assert.equal(top.categoryOverridden, true)
  assert.equal(top.categoryNotice.message, '신발 사이즈표라 이 종류로는 실측 비교를 하지 않아요')
  assert.equal(top.categoryNotice.actionLabel, '신발로 다시 보기')
  assert.equal(top.shoeView, null)
  assert.ok(!JSON.stringify(top.compareView).includes('발길이'), '비교 표에 발길이가 없다')
  assert.ok(!top.exportData.verdicts.some((v) => v.part === 'footLength'), '판정에 발길이가 없다')
  assert.ok(!(top.exportData.measures && 'footLength' in top.exportData.measures))
  const back = analyzePage(doc(), '', scProfile, '', { categoryOverride: top.categoryNotice.actionCategory })
  assert.equal(back.category, 'shoes')
  assert.equal(back.categoryNotice, null)
  assert.ok(back.shoeView)
  // 옵션만 있는 신발 페이지도 같다
  const optOnly = analyzePage(fakeDocument(scPage('Daily item', SC_SHOE_OPTS)), '', scProfile, '', { categoryOverride: 'outer' })
  assert.equal(optOnly.categoryNotice.kind, 'shoe-chart-not-shoes')
  assert.ok(!JSON.stringify(optOnly.compareView).includes('발길이'))
  assert.equal(optOnly.sizeChartMissing, true)
})

test('가짜 HTML: 옷 상품을 신발로 고르면 설명이 나오고 옷 사이즈표는 신발 비교에 쓰지 않는다', () => {
  const html = scPage('Daily item', [], '<table><tr><th>사이즈</th><th>가슴</th><th>총장</th></tr><tr><td>S</td><td>50</td><td>67</td></tr><tr><td>M</td><td>52</td><td>69</td></tr></table>')
  const auto = analyzePage(fakeDocument(html), '', scProfile)
  assert.equal(auto.category, 'top')
  const forced = analyzePage(fakeDocument(html), '', scProfile, '', { categoryOverride: 'shoes' })
  assert.equal(forced.category, 'shoes')
  assert.equal(forced.categoryNotice.kind, 'clothing-chart-as-shoes')
  assert.equal(forced.categoryNotice.actionCategory, 'top')
  assert.equal(forced.compareView, null)
})

test('웹 recategorizeProduct: 신발 상품을 상의로 고르면 발길이를 빼고 안내하며, 신발로 되돌리면 안내가 사라진다', () => {
  const base = parsePage(fakeDocument(scPage('Daily item', SC_SHOE_OPTS, SC_FOOT_TABLE)), '')
  assert.equal(base.category, 'shoes')
  const top = recategorizeProduct(base, 'top')
  assert.equal(top.category, 'top')
  assert.equal(top.categoryNotice.actionCategory, 'shoes')
  const cmp = compareSizes({ chart: top.sizeChart, bodyValues: {}, category: 'top' })
  assert.ok(!JSON.stringify(cmp).includes('footLength') && !JSON.stringify(cmp).includes('발길이'))
  assert.ok(!generateFitComment(scProfile, top).perSize.some((p) => p.verdicts.some((v) => v.part === 'footLength')))
  const back = recategorizeProduct(base, top.categoryNotice.actionCategory)
  assert.equal(back.category, 'shoes')
  assert.equal(back.categoryNotice, null)
  assert.equal(back.sizeChart.unit, base.sizeChart.unit)
  assert.ok(shoeViewFor(back, scProfile))
  const cloth = parsePage(fakeDocument(scPage('Daily item', [], '<table><tr><th>사이즈</th><th>가슴</th></tr><tr><td>S</td><td>50</td></tr><tr><td>M</td><td>52</td></tr></table>')), '')
  const asShoes = recategorizeProduct(cloth, 'shoes')
  assert.equal(asShoes.categoryNotice.kind, 'clothing-chart-as-shoes')
  assert.equal(asShoes.sizeChart, null)
})

await atest('content.js(가짜 DOM, vm): 신발 페이지를 상의로 바꾸면 안내와 되돌리기 칩이 보이고, 칩을 누르면 신발로 돌아간다', async () => {
  const { texts, created } = await runContentInFakeDom(scPage('Daily item', SC_SHOE_OPTS))
  const waitFor = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)) }
  const chip = (label) => created.filter((e) => e.tagName === 'BUTTON' && /^cat( on)?$/.test(e.className) && e._text === label).at(-1)
  const NOTICE = '신발 사이즈표라 이 종류로는 실측 비교를 하지 않아요'
  assert.ok(chip('신발'), '처음에는 신발로 분류')
  assert.ok(!texts.includes(NOTICE), '처음에는 안내가 없다')
  const topChip = created.find((e) => e.tagName === 'BUTTON' && /^cat( on)?$/.test(e.className) && e._text && e._text !== '신발')
  assert.ok(topChip, '신발이 아닌 종류 칩')
  const before = texts.length
  topChip.click()
  await waitFor(() => texts.slice(before).includes(NOTICE))
  const after = texts.slice(before)
  assert.ok(after.includes(NOTICE), '안내 한 줄')
  assert.ok(!after.some((t) => t.includes('발길이') && /적당|넉넉|타이트/.test(t)), '발길이 판정이 나오지 않는다')
  const revert = chip('신발로 다시 보기')
  assert.ok(revert, '되돌리기 칩')
  const mark = texts.length
  revert.click()
  await waitFor(() => texts.slice(mark).some((t) => t.includes('내 발길이') || t.includes('발길이를 알 수 없어요')))
  assert.ok(!texts.slice(mark).includes(NOTICE), '되돌린 뒤에는 안내가 없다')
  assert.ok(texts.slice(mark).some((t) => t.includes('발길이')), '신발 비교로 돌아왔다')
})

// ---- 웹 화면 서버 렌더 테스트: 컴포넌트를 실제로 그려 보고 핵심 글자·구조를 확인한다 (실제 브라우저·쇼핑몰 확인은 아님) ----
import { loadComponents, render, textOf } from './lib/renderJsx.mjs'

const WEB = await loadComponents()
const webProfile = shoeProfile({ footWidth: 'wide', measurements: { footLength: '233' } })
const WIDTH_TABLE = `<table><tr><th>사이즈</th><th>발길이</th><th>발볼</th></tr><tr><td>240</td><td>240</td><td>92</td></tr><tr><td>250</td><td>250</td><td>98</td></tr><tr><td>260</td><td>260</td><td>102</td></tr></table>`
const webShoeProduct = () => ({
  ...parsePage(fakeDocument(`<html><head><title>러닝 스니커즈</title></head><body><h1>러닝 스니커즈</h1>${WIDTH_TABLE}</body></html>`), ''),
  mall: 'shop', url: 'https://shop.example/shoe',
})
const noop = () => {}

test('웹 렌더: ShoeCompare - 발볼 근거 한 줄, 추천 배지, 행 구성', () => {
  const product = webShoeProduct()
  assert.equal(product.category, 'shoes')
  const view = shoeViewFor(product, webProfile)
  assert.ok(view.widthLine)
  const html = render(WEB.ShoeCompare, { view, selectedSize: null, onSelect: noop })
  const txt = textOf(html)
  assert.ok(html.includes('class="card tone-measure shoe-compare"'))
  assert.ok(txt.includes('신발 사이즈 비교') && txt.includes('내 발길이 233mm') && txt.includes('발볼 넓은 편'))
  assert.ok(html.includes('shoe-width-line') && txt.includes('사이즈표 발볼 기준, 휴리스틱'), '발볼 근거 한 줄')
  assert.ok(txt.includes(view.widthLine))
  assert.equal((html.match(/class="size-tab/g) || []).length, 3)
  assert.ok(html.includes('tab-badge') && txt.includes('추천'))
  assert.ok(txt.includes('휴리스틱'))
  assert.equal(render(WEB.ShoeCompare, { view: null }), '')
})

test('웹 렌더: ShoeCompare - 발길이를 모르면 안내, 발볼 근거 줄은 없다', () => {
  const view = { footLength: null, footWidthLabel: '', rows: [], reasons: [], notes: ['발길이를 입력하면 추천해요'], widthLine: '', heuristicNote: '휴리스틱 기준이에요' }
  const html = render(WEB.ShoeCompare, { view, selectedSize: null })
  assert.ok(textOf(html).includes('발길이를 알 수 없어요') && textOf(html).includes('발길이를 입력하면 추천해요'))
  assert.ok(!html.includes('shoe-width-line') && !html.includes('size-tab'))
})

test('웹 렌더: CategoryPicker - 안내 한 줄과 신발로 되돌리는 버튼', () => {
  const base = webShoeProduct()
  const top = recategorizeProduct(base, 'top')
  assert.ok(top.categoryNotice)
  const html = render(WEB.CategoryPicker, { product: top, onPick: noop })
  const txt = textOf(html)
  assert.ok(html.includes('category-notice') && txt.includes('신발 사이즈표라 이 종류로는 실측 비교를 하지 않아요'))
  assert.ok(/<button[^>]*class="chip small"[^>]*>신발로 다시 보기<\/button>/.test(html), '되돌리기 버튼')
  assert.ok(txt.includes('직접 고른 종류예요'))
  assert.ok(html.includes('aria-pressed="true"'))
  // 안내가 없으면(신발로 되돌린 뒤) 줄도 버튼도 없다
  const back = recategorizeProduct(base, 'shoes')
  const html2 = render(WEB.CategoryPicker, { product: back, onPick: noop })
  assert.ok(!html2.includes('category-notice') && !textOf(html2).includes('신발로 다시 보기'))
  // 신뢰도 높고 직접 고르지 않았으면 아무것도 그리지 않는다
  assert.equal(render(WEB.CategoryPicker, { product: { category: 'top', categoryConfidence: 'high' }, onPick: noop }), '')
})

test('웹 렌더: Wardrobe - 지원하지 않는 신발 사이즈는 이유를 보여주고, mm 신발과 옷은 판정을 보여준다', () => {
  const mk = (size, extra = {}) => makeWardrobeItem({
    product: { name: '러닝화', mall: 'shop', category: 'shoes', url: `https://shop.example/s-${size}`, sizeChart: { measures: { [size]: { length: 1 } } } },
    size, profile: { gender: 'male', height: 175, weight: 70, footLength: 265 }, now: 1, ...extra,
  })
  const un = mk('M')
  assert.equal(un.verdictStatus, 'unsupported')
  const html = render(WEB.Wardrobe, { items: [{ ...un, id: 'a' }], onDelete: noop, onBack: noop })
  const txt = textOf(html)
  assert.ok(html.includes('wd-unsupported'))
  assert.ok(txt.includes(SHOE_UNSUPPORTED_NOTE), '이유 문구')
  assert.ok(txt.includes('사이즈 이름이 mm가 아니라서 내 발길이와 비교하지 못했어요'))
  assert.ok(!txt.includes('부위별 판정 없음'))
  // 비슷한 옷 카드(결과 화면용)에서도 같은 이유가 보인다
  const peer = { ...un, id: 'p', measures: { footLength: 265 }, product: { ...un.product, url: 'https://shop.example/other' } }
  const target = { ...mk('L'), id: 'current', measures: { footLength: 270 }, product: { ...un.product, url: 'https://shop.example/cur' } }
  const sim = textOf(render(WEB.SimilarInWardrobe, { target, wardrobe: [peer] }))
  assert.ok(sim.includes('내 옷장 속 비슷한 옷') && sim.includes(SHOE_UNSUPPORTED_NOTE), '비슷한 옷 카드에도 이유가 보인다')
  // 빈 옷장
  assert.ok(textOf(render(WEB.Wardrobe, { items: [], onDelete: noop, onBack: noop })).includes('아직 담은 옷이 없어요'))
})

test('웹 렌더: ResultView(옷) - 사이즈표 비교·사이즈표가 나오고 신발 비교는 없다', () => {
  const clothing = { ...PRODUCTS['https://shop-a.example.com/goods/12345'], source: 'demo' }
  const html = render(WEB.ResultView, { product: clothing, profile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop })
  const txt = textOf(html)
  assert.ok(txt.includes(clothing.name) && txt.includes('A몰') && txt.includes('데모'))
  assert.ok(txt.includes('사이즈표 비교') && !txt.includes('사이즈표 요약'))
  assert.ok(!txt.includes('체형 비교'), '체형 비교 카드는 없앴어요')
  assert.ok(!html.includes('shoe-compare') && !txt.includes('신발 사이즈 비교'))
  assert.ok(/옷장에 담기 \((S|M|L)\)/.test(txt) && txt.includes('다른 옷 찾기'))
})

test('웹 렌더: ResultView(신발) - 신발 비교와 발볼 근거, 옷 전용 카드는 없다', () => {
  const product = webShoeProduct()
  const html = render(WEB.ResultView, { product, profile: webProfile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop })
  const txt = textOf(html)
  assert.ok(html.includes('shoe-compare') && txt.includes('신발 사이즈 비교') && txt.includes('내 발길이 233mm'))
  assert.ok(html.includes('shoe-width-line'), '발볼 근거 한 줄')
  assert.ok(!txt.includes('사이즈표 요약') && !txt.includes('체형 비교'), '신발에는 옷 전용 카드가 없다')
  assert.ok(/옷장에 담기 \(\d{3}\)/.test(txt), '추천 mm가 담기 버튼에 들어간다')
  assert.ok(txt.includes('다른 옷 찾기'))
})


// ---- 신발 후속 리뷰 수정 (v1) ----
test('리뷰 수정: 렌더 도우미는 가짜 window/localStorage를 남기지 않는다', () => {
  assert.equal(typeof window, 'undefined')
  assert.equal(typeof localStorage, 'undefined')
})

test('리뷰 수정: esbuild는 devDependencies에 고정되어 있다', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.match(pkg.devDependencies.esbuild, /^\d+\.\d+\.\d+$/)
})

test('리뷰 수정: 발볼로 내린 뒤 "작아요" 리뷰가 많아도 다시 올리지 않고 안내만 한다', () => {
  const sizeWidths = mmWidths([[230, 90], [240, 92], [250, 104], [260, 106]])
  const mkR = (size, fit) => ({ size, view: { shoeFeel: { size: fit, width: 'normal', extras: [] } } })
  const reviews = [mkR('240', 'small'), mkR('240', 'small'), mkR('240', 'small')]
  // 새 규칙: 발 240(허용 235~250)에서 relaxed 기본 추천 250(+10)이 발볼로 240(0)까지 내려가요.
  const r = recommendShoe({ options: widthOpts([230, 240, 250, 260]), footLength: 240, preferredFit: 'relaxed', footWidth: 'narrow', sizeWidths, reviews })
  assert.equal(r.recommended.mm, 240)
  assert.ok(r.widthLine.includes('한 단계 작은'))
  assert.ok(r.notes.some((t) => t.includes('작다는 의견이 많지만') && t.includes('다시 올리지 않았어요')))
  assert.ok(!r.reasons.some((t) => t.includes('한 단계 큰')))
})

test('리뷰 수정: 가져오기에서 mm 신발은 발길이 모름 이유, 읽을 수 없는 이름은 미지원 이유', () => {
  const env = (item) => ({ app: 'fitcheck', kind: 'wardrobe-item', v: 1, item: { product: { name: '남성 러닝화', mall: 'shop', category: 'shoes', url: 'https://shop.example/s' }, verdicts: [], ...item } })
  const mm = parseImportText(JSON.stringify(env({ size: '250' })))
  assert.equal(mm.item.verdictStatus, 'unsupported')
  assert.equal(mm.item.verdictNote, SHOE_NO_FOOT_NOTE)
  const un = parseImportText(JSON.stringify(env({ size: 'FREE' })))
  assert.equal(un.item.verdictNote, SHOE_UNSUPPORTED_NOTE)
})

const wardrobeShoe = (size, profile, extra = {}) => makeWardrobeItem({
  product: { name: '러닝화', mall: 'shop', category: 'shoes', url: `https://shop.example/f-${size}`, sizeChart: { measures: { [size]: { length: 1 } } } },
  size, profile, now: 1, ...extra,
})

test('웹 렌더: Wardrobe - 발길이를 모르는 mm 신발에는 "mm가 아니라서" 문구가 붙지 않는다', () => {
  const item = { ...wardrobeShoe('250', null), id: 'n' }
  assert.equal(item.verdictNote, SHOE_NO_FOOT_NOTE)
  const txt = textOf(render(WEB.Wardrobe, { items: [item], onDelete: noop, onBack: noop }))
  assert.ok(txt.includes(SHOE_NO_FOOT_NOTE))
  assert.ok(!txt.includes('mm가 아니라서'))
})

test('웹 렌더: Wardrobe - 환산한 사이즈는 판정과 함께 환산 안내가 보인다', () => {
  const item = { ...wardrobeShoe('US 9', { gender: 'male', height: 175, weight: 70, footLength: 265 }), id: 'c' }
  assert.equal(item.verdictStatus, 'converted')
  assert.ok(item.verdicts.length > 0)
  const html = render(WEB.Wardrobe, { items: [item], onDelete: noop, onBack: noop })
  const txt = textOf(html)
  assert.ok(html.includes('wd-converted'))
  assert.ok(txt.includes('발길이') && txt.includes(item.verdictNote) && txt.includes('휴리스틱'))
})

test('웹 렌더: TryOnPanel 신발 분기 - 미지원/발길이 모름/환산 안내를 구분해 보여준다', () => {
  const shoe = { name: '러닝화', mall: 'shop', category: 'shoes', url: 'https://shop.example/t', sizeChart: { measures: {} } }
  const tx = (selectedSize, profile) => textOf(render(WEB.TryOnPanel, { product: shoe, profile, verdicts: [], selectedSize, captureRef: { current: null } }))
  const base = tx('270', null)
  assert.ok(base.includes('신발은 사진 합성') && !base.includes('AI 합성하기'))
  const un = tx('M', { gender: 'male', height: 175, weight: 70, footLength: 265 })
  assert.ok(un.includes(SHOE_UNSUPPORTED_NOTE) && un.includes('mm로 읽거나 환산하지 못해'))
  const nf = tx('270', null)
  assert.ok(nf.includes(SHOE_NO_FOOT_NOTE) && nf.includes('발길이를 몰라') && !nf.includes('환산하지 못해'))
  const cv = tx('US 9', { gender: 'male', height: 175, weight: 70, footLength: 265 })
  assert.ok(cv.includes('약 270mm') && !cv.includes('환산하지 못해'))
})

// ---------- 신발 허용 구간 (발 기준 -5 ~ +10mm, 휴리스틱) ----------
import { classifyEase as classifyEaseShoe, EASE_RULES as EASE_RULES_SHOE, SHOE_WINDOW } from '../src/lib/fitEngine.js'
import { shoeOptionVerdict, shoeCardText, shoeComment } from '../src/lib/shoeFit.js'

const winOpts = (mms) => parseShoeOptions(mms.map(String))
const verdictsOf = (r) => Object.fromEntries(r.rows.map((x) => [x.mm, x.verdict]))
const MIXED_MSG_RE = /^이 상품에는 내 발\(\d+mm\)에 맞는 사이즈가 없어요\. 가장 가까운 사이즈 \d+도 [\d.]+mm (작아요|커요)\.$/

test('신발 구간: 발 270에서 260 부적합, 265 애매, 270·275 딱 맞음, 280 여유, 285 이상 부적합, 추천 270', () => {
  const r = recommendShoe({ options: winOpts([260, 265, 270, 275, 280, 285, 290]), footLength: 270 })
  assert.deepEqual(verdictsOf(r), { 260: '부적합', 265: '애매', 270: '딱 맞음', 275: '딱 맞음', 280: '여유', 285: '부적합', 290: '부적합' })
  assert.deepEqual(r.rows.map((x) => x.verdictKey), ['unfit', 'iffy', 'fit', 'fit', 'roomy', 'unfit', 'unfit'])
  assert.deepEqual(r.rows.map((x) => x.level), [0, 1, 2, 2, 3, 4, 4])
  assert.deepEqual(r.rows.map((x) => x.fit), [false, true, true, true, true, false, false])
  assert.deepEqual(r.rows.map((x) => x.unfit), ['small', null, null, null, null, 'large', 'large'])
  assert.equal(r.recommended.mm, 270)
  assert.equal(r.noFit, null)
  assert.deepEqual(r.window, { min: 265, max: 280 })
  assert.ok(r.windowText.includes('265~280mm') && r.windowText.includes('휴리스틱'))
  assert.ok(!r.reasons.some((t) => t.includes('가장 가까워요')))
})

test('신발 구간: 선호 핏 목표 여유 slim 0 / regular 2 / relaxed 8, 동률이면 더 큰 사이즈', () => {
  const options = winOpts([265, 270, 275, 280])
  assert.equal(recommendShoe({ options, footLength: 270, preferredFit: 'slim' }).recommended.mm, 270)
  assert.equal(recommendShoe({ options, footLength: 270, preferredFit: 'regular' }).recommended.mm, 270)
  assert.equal(recommendShoe({ options, footLength: 270, preferredFit: 'relaxed' }).recommended.mm, 280)
  // 발 272.5, slim(목표 0): 270(-2.5)과 275(+2.5)가 동률이면 큰 쪽(275)을 골라요 (발가락 공간이 남는 쪽).
  assert.equal(recommendShoe({ options: winOpts([270, 275]), footLength: 272.5, preferredFit: 'slim' }).recommended.mm, 275)
})

test('신발 구간: 발 270 + 230/240/250은 전부 부적합, 추천 없음, 안내문이 정확히 같다', () => {
  const r = recommendShoe({ options: parseShoeOptions(shoeOpts), footLength: 270 })
  assert.deepEqual(r.rows.map((x) => x.verdict), ['부적합', '부적합', '부적합'])
  assert.equal(r.recommended, null)
  assert.ok(r.rows.every((x) => !x.recommended))
  assert.equal(r.noFit.direction, 'small')
  assert.equal(r.noFit.message, '이 상품에는 내 발(270mm)에 맞는 사이즈가 없어요. 가장 큰 사이즈 250도 20mm 작아요.')
  assert.deepEqual(r.rows.map((x) => x.ease), [-40, -30, -20])
  const txt = JSON.stringify([r.reasons, r.notes])
  assert.ok(!txt.includes('가장 가까워요') && !txt.includes('추천해요'))
  const out = withShoeRecommendation({ recommendedSize: 'M', headline: 'h', body: 'b' }, r)
  assert.equal(out.recommendedSize, null)
  assert.equal(out.headline, '맞는 사이즈가 없어요')
  assert.ok(out.body.includes(r.noFit.message))
  // 카드 글도 옷용 문구('무난해요', '슬림 핏 기준') 없이 신발 판정에서 만든다
  const t = shoeCardText(r)
  assert.equal(t.summary, r.noFit.message)
  assert.ok(!JSON.stringify(t).includes('무난'))
})

test('신발 구간: 모두 너무 큰 경우와 섞인 경우의 안내문', () => {
  const big = recommendShoe({ options: winOpts([290, 300, 310]), footLength: 270 })
  assert.equal(big.recommended, null)
  assert.equal(big.noFit.direction, 'large')
  assert.equal(big.noFit.message, '이 상품에는 내 발(270mm)에 맞는 사이즈가 없어요. 가장 작은 사이즈 290도 20mm 커요.')
  // 작은 쪽과 큰 쪽만 있고 사이가 비면 가장 가까운 쪽을 알려요: 발 270, 255(-15) / 290(+20)
  const mixed = recommendShoe({ options: winOpts([255, 290]), footLength: 270 })
  assert.equal(mixed.recommended, null)
  assert.equal(mixed.noFit.direction, 'mixed')
  assert.equal(mixed.noFit.message, '이 상품에는 내 발(270mm)에 맞는 사이즈가 없어요. 가장 가까운 사이즈 255도 15mm 작아요.')
  assert.ok(MIXED_MSG_RE.test(mixed.noFit.message))
  assert.equal(withShoeRecommendation({ recommendedSize: 'M' }, big).recommendedSize, null)
})

test('신발 구간: 범위 옵션은 허용 구간과 겹치면 허용(대표값 lo, 구간 아래면 구간 하한으로 판정)', () => {
  const o265 = parseShoeOption('265 (265-270)')
  const a = shoeOptionVerdict(o265, 270)
  assert.equal(a.verdict.label, '애매')
  assert.equal(a.ease, -5)
  assert.equal(a.fit, true)
  // 250 (250-255) vs 발 258: 구간 253~268과 겹침 -> 하한 253으로 판정(애매)
  const o250 = parseShoeOption('250 (250-255)')
  const b = shoeOptionVerdict(o250, 258)
  assert.equal(b.verdict.label, '애매')
  assert.equal(b.ease, -5)
  assert.equal(b.fit, true)
  // 발 270이면 구간 265~280과 겹치지 않아 부적합, 표시 여유는 lo - foot = -20
  const c = shoeOptionVerdict(o250, 270)
  assert.equal(c.verdict.label, '부적합')
  assert.equal(c.ease, -20)
  assert.equal(c.fit, false)
  assert.equal(c.unfit, 'small')
  const r = recommendShoe({ options: [o250, o265, parseShoeOption('280 (280-285)')], footLength: 270 })
  assert.deepEqual(verdictsOf(r), { 250: '부적합', 265: '애매', 280: '여유' })
  assert.equal(r.rows[0].fit, false)
})

test('신발 구간: 발볼·리뷰 보정은 한 단계 이동한 결과가 허용 사이즈일 때만 적용하고, 막히면 이유를 남긴다', () => {
  const options = winOpts([270, 275, 280, 285])
  // 발 270: 275(+5)가 기본(목표 2에서 270과 275 중 270이 가깝지만 relaxed로 8에 가까운 280을 고르게 함)
  const base = recommendShoe({ options, footLength: 270, preferredFit: 'relaxed' })
  assert.equal(base.recommended.mm, 280)
  // 발볼 넓음: 285(+15)는 구간 밖이라 올리지 않는다
  const wide = recommendShoe({ options, footLength: 270, preferredFit: 'relaxed', footWidth: 'wide' })
  assert.equal(wide.recommended.mm, 280)
  assert.ok(wide.notes.some((t) => t.includes('허용 구간(265~280mm) 밖이라 올리지 않았어요')))
  // 리뷰 '작아요' 과반도 285로 올리지 않는다
  const mk = (size, fit) => ({ size, view: { shoeFeel: { size: fit, extras: [] } } })
  const small = recommendShoe({ options, footLength: 270, preferredFit: 'relaxed', reviews: [mk('280', 'small'), mk('280', 'small'), mk('280', 'true')] })
  assert.equal(small.recommended.mm, 280)
  assert.ok(small.notes.some((t) => t.includes('허용 구간(265~280mm) 밖이라 올리지 않았어요')))
  assert.ok(!small.reasons.some((t) => t.includes('작다고')))
  // 구간 안이면 올린다: 270 -> 275
  const up = recommendShoe({ options, footLength: 270, preferredFit: 'slim', footWidth: 'wide' })
  assert.equal(up.recommended.mm, 275)
  // 리뷰 '커요' 과반: 한 단계 아래가 구간 밖이면 내리지 않는다 (발 270 옵션 260/270: 260은 부적합)
  const large = recommendShoe({ options: winOpts([260, 270]), footLength: 270, reviews: [mk('270', 'large'), mk('270', 'large'), mk('270', 'large')] })
  assert.equal(large.recommended.mm, 270)
  assert.ok(large.notes.some((t) => t.includes('내리지 않았어요')))
})

test('신발 구간: 같은 판정 함수를 fitEngine·옷장·사이즈표 추천이 함께 쓴다', () => {
  assert.deepEqual(EASE_RULES_SHOE.footLength, { tight: -5, snug: 0, regular: 5, relaxed: 10 })
  assert.deepEqual({ ...SHOE_WINDOW }, { minEase: -5, fitMaxEase: 5, maxEase: 10 })
  const labels = [-6, -5, -0.1, 0, 5, 5.1, 10, 10.1].map((e) => classifyEaseShoe('footLength', e).label)
  assert.deepEqual(labels, ['부적합', '애매', '애매', '딱 맞음', '딱 맞음', '여유', '여유', '부적합'])
  // 보정 오프셋은 ease에서 빼서 적용
  assert.equal(classifyEaseShoe('footLength', 3, 4).label, '애매')
  // 옷 사이즈표 경로(partVerdicts)도 같은 판정
  const pv = partVerdicts({ footLength: 270 }, { footLength: 280 }, 'shoes')
  assert.equal(pv[0].verdict, '여유')
  assert.equal(pv[0].key, 'roomy')
  assert.equal(partVerdicts({ footLength: 270 }, { footLength: 250 }, 'shoes')[0].key, 'unfit')
  const chart = { measures: { 250: { footLength: 250 }, 270: { footLength: 270 }, 290: { footLength: 290 } } }
  const rs = recommendSize({ footLength: 270 }, chart, 'shoes', 'regular')
  assert.equal(rs.bestSize, '270')
  assert.deepEqual(rs.perSize.map((x) => x.verdicts[0].verdict), ['부적합', '딱 맞음', '부적합'])
  // 옷장 판정
  const prof = { gender: 'male', height: 175, weight: 70, measurements: { footLength: 270 } }
  const wf = (size) => shoeWardrobeFields({ product: { name: '러닝화' }, size, profile: prof }).verdicts[0]
  assert.equal(wf('265').verdict, '애매')
  assert.equal(wf('270').verdict, '딱 맞음')
  assert.equal(wf('280').verdict, '여유')
  assert.equal(wf('250 (250-255)').verdict, '부적합')
  assert.equal(wf('250 (250-255)').key, 'unfit')
  assert.equal(wf('250 (250-255)').ease, -20)
})

test('신발 구간: US/EU 환산 후 옷장 판정도 같은 구간을 쓴다', () => {
  const prof = { gender: 'male', height: 175, weight: 70, measurements: { footLength: 270 } }
  const mk = (size) => makeWardrobeItem({ product: { name: '러닝화', mall: 'm', category: 'shoes', url: 'https://shop.example/u', sizeChart: { measures: { [size]: { length: 1 } } } }, size, profile: prof })
  assert.equal(mk('US 9').verdicts[0].verdict, '딱 맞음') // 270
  assert.equal(mk('US 10').verdicts[0].verdict, '여유') // 280 (+10)
  assert.equal(mk('US 11').verdicts[0].verdict, '부적합') // 290
  assert.equal(mk('US 7').verdicts[0].verdict, '부적합') // 250
  assert.equal(mk('EU 42').verdicts[0].verdict, '딱 맞음') // 270
  assert.equal(mk('EU 40').verdicts[0].verdict, '부적합') // 255
})

test('신발 구간: 옷장 담기 시 맞는 사이즈가 없는 신발은 판정이 부적합', () => {
  const product = { name: '러닝화', mall: 'm', category: 'shoes', url: 'https://shop.example/n', sizeChart: { measures: { 250: { footLength: 250 } } } }
  const item = makeWardrobeItem({ product, size: '250 (250-255)', profile: { gender: 'male', height: 175, weight: 70, measurements: { footLength: 270 } } })
  assert.equal(item.verdicts[0].verdict, '부적합')
  assert.equal(item.verdicts[0].key, 'unfit')
  // 가져오기도 새 키를 거부하지 않는다
  const imp = parseImportText(JSON.stringify({ app: 'fitcheck', kind: 'wardrobe-item', v: 1, item: { product: { name: '러닝화', mall: 'm', category: 'shoes', url: 'https://shop.example/n' }, size: '250', verdicts: item.verdicts } }))
  assert.equal(imp.ok, true)
  assert.equal(imp.item.verdicts[0].key, 'unfit')
})

test('신발 구간: analyzePage 카드 글은 옷용 문구 대신 신발 판정에서 만든다 (맞는 사이즈 없음 / 있음)', () => {
  const noFit = analyzePage(fakeDocument(shoePage([])), '', shoeProfile({ measurements: { footLength: '270' } }))
  assert.equal(noFit.status, 'ok')
  assert.equal(noFit.recommendedSize, null)
  assert.equal(noFit.shoeView.recommended, null)
  assert.equal(noFit.summary, '이 상품에는 내 발(270mm)에 맞는 사이즈가 없어요. 가장 큰 사이즈 250도 20mm 작아요.')
  assert.equal(noFit.headline, '맞는 사이즈가 없어요')
  const all = JSON.stringify([noFit.summary, noFit.reasons, noFit.headline, noFit.body])
  assert.ok(!all.includes('무난') && !all.includes('슬림 핏 기준') && !all.includes('가장 가까워요'))
  assert.ok(noFit.reasons.some((t) => t.includes('265~280mm')))
  const ok = analyzePage(fakeDocument(shoePage([])), '', shoeProfile({ measurements: { footLength: '245' } }))
  assert.equal(ok.recommendedSize, '250')
  // 요약 한 줄은 '<라벨> 추천' 대신 신발 근거 한 줄(발길이 출처 · 옵션 수 · 리뷰 수)로 바뀌었다 (FEAT-003). 추천 사이즈는 recommendedLabel/큰 사이즈 칸이 보여준다.
  assert.ok(ok.summary.includes('발길이 직접 입력 · 사이즈 옵션 3개 · 리뷰 '))
  assert.equal(ok.recommendedLabel, '250 (250-255)')
  assert.ok(!ok.reasons.some((t) => t.includes('무난')))
})

test('웹 렌더: ShoeCompare - 판정 색 클래스, 부적합 흐리게, 구간 안내, 맞는 사이즈 없음 안내(추천 배지 없음)', () => {
  const view = recommendShoe({ options: winOpts([260, 265, 270, 280, 285]), footLength: 270 })
  const html = render(WEB.ShoeCompare, { view, selectedSize: null, onSelect: noop })
  const txt = textOf(html)
  for (const c of ['v-unfit', 'v-iffy', 'v-fit', 'v-roomy']) assert.ok(html.includes(c), c)
  assert.equal((html.match(/row-unfit/g) || []).length, 2)
  for (const l of ['부적합', '애매', '딱 맞음', '여유']) assert.ok(txt.includes(l), l)
  assert.ok(txt.includes('265~280mm') && txt.includes('휴리스틱'))
  assert.equal((html.match(/tab-badge/g) || []).length, 1)
  const none = recommendShoe({ options: parseShoeOptions(shoeOpts), footLength: 270 })
  const h2 = render(WEB.ShoeCompare, { view: none, selectedSize: null, onSelect: noop })
  const t2 = textOf(h2)
  assert.ok(t2.includes('이 상품에는 내 발(270mm)에 맞는 사이즈가 없어요. 가장 큰 사이즈 250도 20mm 작아요.'))
  assert.ok(h2.includes('shoe-nofit'))
  assert.ok(!h2.includes('tab-badge') && !t2.includes('가장 가까워요') && !t2.includes('추천해요'))
})

await atest('content.js(가짜 DOM, vm): 맞는 사이즈가 없으면 안내문을 보여주고 추천/가장 가까워요 문구를 쓰지 않는다 (가짜 데이터)', async () => {
  // 이 가짜 DOM 프로필은 발길이를 키 175로 추정(265mm)하고, 옵션 230/240/250은 모두 구간(260~275) 밖이에요.
  const { texts } = await runContentInFakeDom(shoePage(SHOE_CARDS))
  assert.ok(texts.includes('이 상품에는 내 발(265mm)에 맞는 사이즈가 없어요. 가장 큰 사이즈 250도 15mm 작아요.'))
  assert.ok(texts.some((t) => t.includes('허용 구간은 260~275mm')))
  assert.ok(texts.includes('부적합'))
  assert.ok(!texts.some((t) => t.includes('가장 가까워요') || t.includes('무난') || (/추천$/.test(t) && t !== '핏체크 · 내 체형 추천')))
  assert.ok(texts.includes('맞는 사이즈가 없어요'))
})

// ---------- 신발 추천 이유 글 (FEAT-003) ----------
// 가짜 상품 페이지: 사이즈는 선택 목록(select/option)으로 둬요 (li 안의 맨 숫자는 '리뷰 250' 오인 방지로 읽지 않아요)
const OPT_PAGE = (name, opts) => `<html><head><title>${name}</title></head><body><h1>${name}</h1><select class="opts">${opts.map((o) => `<option>${o}</option>`).join('')}</select></body></html>`
const CLOTHING_PHRASES = ['슬림 핏 기준', '비슷한 체형의 후기가 없어요', '무난해요']

test('신발 글: shoeComment 헤드라인(딱 맞음/여유/애매)·확신도·옷용 문구 없음', () => {
  const mk = (opts, foot, extra = {}) => recommendShoe({ options: winOpts(opts), footLength: foot, ...extra })
  const fit = shoeComment(mk([260, 270, 290], 270))
  assert.equal(fit.headline, '270이 딱 맞아요')
  assert.equal(fit.confidence, 'medium')
  assert.ok(fit.summary.startsWith('발길이 직접 입력 · 사이즈 옵션 3개 · 리뷰 0건'))
  assert.ok(fit.reasons.some((t) => t.includes('265~280mm')))
  assert.equal(shoeComment(mk([280], 270)).headline, '280이 여유 있게 맞아요')
  assert.equal(shoeComment(mk([265], 270)).headline, '265가 작게 맞을 수 있어요(애매)')
  // 키로 추정한 발길이는 확신도 낮음 + 추정 안내
  const est = shoeComment(mk([270], 270, { footLengthEstimated: true }))
  assert.equal(est.confidence, 'low')
  assert.ok(est.reasons.some((t) => t.includes('키로 추정')))
  // 맞는 사이즈가 없으면 해당 없음
  const none = shoeComment(mk([230, 240, 250], 270))
  assert.equal(none.headline, '맞는 사이즈가 없어요')
  assert.equal(none.confidenceLabel.text, '해당 없음')
  assert.equal(none.confidence, 'low')
  for (const c of [fit, est, none]) assert.ok(!CLOTHING_PHRASES.some((p) => JSON.stringify(c).includes(p)))
  // withShoeRecommendation은 옷용 근거(evidence)와 추천을 신발 결과로 덮어쓴다
  const out = withShoeRecommendation({ recommendedSize: 'M', headline: 'h', body: 'b', evidence: { x: 1 }, confidence: 'high', note: 'n', perSize: [] }, mk([230, 240, 250], 270))
  assert.equal(out.recommendedSize, null)
  assert.equal(out.evidence, null)
  assert.equal(out.confidence, 'low')
  assert.equal(out.headline, '맞는 사이즈가 없어요')
})

test('신발 글: analyzePage 확신도·요약이 신발 결과이고 옷 카드 글은 그대로다', () => {
  const ok = analyzePage(fakeDocument(OPT_PAGE('러닝 스니커즈', ['260', '270', '290'])), '', shoeProfile({ measurements: { footLength: '270' } }))
  assert.equal(ok.headline, '270이 딱 맞아요')
  assert.equal(ok.confidence, 'medium')
  assert.equal(ok.recommendedSize, '270')
  assert.ok(!CLOTHING_PHRASES.some((p) => JSON.stringify([ok.summary, ok.reasons, ok.headline, ok.body, ok.note]).includes(p)))
  assert.equal(ok.reviewViews.isShoes, true)
  const none = analyzePage(fakeDocument(OPT_PAGE('러닝 스니커즈', ['230', '240', '250'])), '', shoeProfile({ measurements: { footLength: '270' } }))
  assert.equal(none.confidenceLabel.text, '해당 없음')
  assert.equal(none.recommendedSize, null)
  // 옷 상품은 기존 옷용 판정 글을 그대로 쓴다 (회귀)
  const cloth = analyzePage(fakeDocument(EXT_HTML), 'https://shop.example/p/1', profile)
  assert.equal(cloth.status, 'ok')
  assert.ok(!cloth.reviewViews.isShoes)
  assert.ok(cloth.confidenceLabel.text.startsWith('확신도'))
})

await atest('content.js(가짜 DOM, vm): 발 270 + 옵션 230/240/250이면 옷용 문구 없이 맞는 사이즈가 없어요 안내, 큰 사이즈 칸 없음 (가짜 데이터)', async () => {
  const { texts, created } = await runContentInFakeDom(OPT_PAGE('러닝 스니커즈', ['230', '240', '250']), {}, { footLength: '270' })
  assert.ok(texts.includes('맞는 사이즈가 없어요'))
  assert.ok(texts.includes('해당 없음'))
  assert.ok(!texts.some((t) => CLOTHING_PHRASES.some((p) => t.includes(p))))
  assert.ok(!created.some((e) => e.className === 'size'), '추천이 없으면 큰 사이즈 칸을 만들지 않는다')
})

await atest('content.js(가짜 DOM, vm): 발 270 + 옵션 260/270/290이면 270이 딱 맞아요 헤드라인과 신발 근거 한 줄 (가짜 데이터)', async () => {
  const { texts } = await runContentInFakeDom(OPT_PAGE('러닝 스니커즈', ['260', '270', '290']), {}, { footLength: '270' })
  assert.ok(texts.includes('270이 딱 맞아요'))
  assert.ok(texts.some((t) => t.startsWith('발길이 직접 입력 · 사이즈 옵션 3개')))
  assert.ok(!texts.some((t) => CLOTHING_PHRASES.some((p) => t.includes(p))))
})

test('웹 렌더: ResultView(신발) 추천 이유 글은 신발 결과이고, 맞는 사이즈가 없으면 사이즈 칸 없이 안내 + 옷장 판정 부적합', () => {
  const mkProduct = (opts) => ({ ...parsePage(fakeDocument(OPT_PAGE('러닝 스니커즈', opts)), ''), mall: 'shop', url: 'https://shop.example/s' })
  const prof = shoeProfile({ measurements: { footLength: '270' } })
  const props = { calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop }
  const okHtml = render(WEB.ResultView, { product: mkProduct(['260', '270', '290']), profile: prof, ...props })
  const okTxt = textOf(okHtml)
  assert.ok(okTxt.includes('270이 딱 맞아요'))
  assert.ok(okHtml.includes('reco-size'))
  assert.ok(!CLOTHING_PHRASES.some((p) => okTxt.includes(p)))
  const noHtml = render(WEB.ResultView, { product: mkProduct(['230', '240', '250']), profile: prof, ...props })
  const noTxt = textOf(noHtml)
  assert.ok(noTxt.includes('맞는 사이즈가 없어요') && noTxt.includes('해당 없음'))
  assert.ok(!noHtml.includes('reco-size'), '추천이 없으면 추천 사이즈 칸이 없다')
  assert.ok(!CLOTHING_PHRASES.some((p) => noTxt.includes(p)))
  // 옷장에 담으면 판정은 부적합 (FEAT-001의 같은 구간 판정)
  const item = makeWardrobeItem({ product: mkProduct(['230', '240', '250']), size: '250', profile: prof })
  assert.equal(item.verdicts[0].verdict, '부적합')
})

// ---------- 상품 대상 성별 ----------
import { classifyTargetGender, targetGenderNotice, genderFromText } from '../src/lib/targetGender.js'
import { shoeGender } from '../src/lib/shoeFit.js'

const tgOpts = (a) => a.map(String)
const tgPage = (name, opts, extraHead = '') =>
  `<html><head><title>${name}</title>${extraHead}</head><body><h1>${name}</h1>` +
  // 가짜 상품 페이지: 사이즈는 선택 목록(select/option)으로 둬요 (li 안의 맨 숫자는 '리뷰 250' 오인 방지로 읽지 않아요)
  `<select class="opts">${opts.map((o) => `<option>${o}</option>`).join('')}</select></body></html>`
const SHOE_ISH = '러닝 스니커즈'

test('대상 성별: 여성 표기 이름 → female, 남성 → male, Unisex/공용/남녀 → unisex', () => {
  assert.equal(classifyTargetGender({ name: '우먼스 에어 스니커즈' }).gender, 'female')
  assert.equal(classifyTargetGender({ name: 'W Air Max (WMNS)' }).gender, 'female')
  assert.equal(classifyTargetGender({ name: '남성 데님 팬츠' }).gender, 'male')
  assert.equal(classifyTargetGender({ name: 'Men Classic Shirt' }).gender, 'male')
  assert.equal(classifyTargetGender({ name: 'Unisex Hoodie' }).gender, 'unisex')
  assert.equal(classifyTargetGender({ name: '남녀공용 후드' }).gender, 'unisex')
  assert.equal(classifyTargetGender({ name: '공용 러닝화' }).gender, 'unisex')
  assert.equal(classifyTargetGender({ name: '남성 여성 겸용 티셔츠' }).gender, 'unisex')
  assert.equal(classifyTargetGender({ name: 'Men & Women Tee' }).gender, 'unisex')
})

test('대상 성별: women이 men을 포함해도 혼동하지 않는다', () => {
  assert.equal(genderFromText("Women's Runner"), 'female')
  assert.equal(genderFromText("Men's Runner"), 'male')
  assert.equal(genderFromText('womens sneaker'), 'female')
  assert.equal(genderFromText('mens sneaker'), 'male')
  assert.equal(genderFromText('Fitment Element Cement'), null)
  assert.equal(classifyTargetGender({ name: 'Women Jacket' }).scores.male, 0)
})

test('대상 성별: 신발 옵션 220~250 → 여성, 260~290 → 남성, 옷은 옵션 범위를 근거로 쓰지 않는다', () => {
  const f = classifyTargetGender({ isShoes: true, optionLabels: tgOpts([220, 230, 240, 250]) })
  assert.equal(f.gender, 'female')
  assert.equal(f.optionRangeText, '220~250')
  assert.deepEqual(f.evidences.map((e) => e.kind), ['option'])
  const m = classifyTargetGender({ isShoes: true, optionLabels: tgOpts([260, 270, 280, 290]) })
  assert.equal(m.gender, 'male')
  assert.equal(classifyTargetGender({ isShoes: true, optionLabels: tgOpts([230, 240, 250, 260, 270]) }).gender, null, '넓은 범위는 모름')
  assert.equal(classifyTargetGender({ isShoes: false, optionLabels: tgOpts([220, 230, 240, 250]) }).gender, null)
  assert.equal(classifyTargetGender({ isShoes: true, optionLabels: ['250 (250-255)'] }).gender, null, '옵션 1개는 범위 근거가 아니다')
})

test('대상 성별: 근거가 충돌하면 모름, 근거가 없으면 null, 결과에 상품명 원문은 없다', () => {
  const conflict = classifyTargetGender({ name: '남성 스니커즈', isShoes: true, optionLabels: tgOpts([230, 240, 250]) })
  assert.equal(conflict.gender, null)
  assert.equal(conflict.confidence, null)
  assert.ok(conflict.evidences.length === 2)
  const none = classifyTargetGender({ name: '클래식 스니커즈', isShoes: true, optionLabels: [] })
  assert.equal(none.gender, null)
  assert.equal(classifyTargetGender().gender, null)
  // 이름 + 옵션이 같은 쪽이면 더 높은 확신
  const both = classifyTargetGender({ name: '여성용 스니커즈', isShoes: true, optionLabels: tgOpts([230, 240, 250]) })
  assert.equal(both.gender, 'female')
  assert.equal(both.confidence, 'high')
  const secret = '아주특별한상품명여성'
  const r = classifyTargetGender({ name: secret, breadcrumb: '신발 여성', jsonLdGender: 'female' })
  assert.ok(!JSON.stringify(r).includes(secret) && !JSON.stringify(r).includes('신발 여성'))
  assert.deepEqual(r.evidences.map((e) => `${e.kind}:${e.score}`), ['name:3', 'breadcrumb:2', 'jsonld:3'])
})

test('대상 성별: parsePage가 이름·옵션·JSON-LD로 product.targetGender를 채운다 (가짜 HTML)', () => {
  const f = parsePage(fakeDocument(tgPage(SHOE_ISH, ['230', '240', '250'])), '')
  assert.equal(f.category, 'shoes')
  assert.equal(f.targetGender.gender, 'female')
  assert.equal(f.targetGender.optionRangeText, '230~250')
  const ld = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: '빈티지 자켓', audience: { '@type': 'PeopleAudience', suggestedGender: 'female' } })}</script>`
  const j = parsePage(fakeDocument(tgPage('빈티지 자켓', [], ld)), '')
  assert.equal(j.targetGender.gender, 'female')
  assert.equal(j.targetGender.isShoes, false)
  const u = parsePage(fakeDocument(tgPage('Unisex 러닝 스니커즈', ['230', '240', '250'])), '')
  assert.equal(u.targetGender.gender, 'unisex')
  const n = parsePage(fakeDocument(tgPage('빈티지 자켓', [])), '')
  assert.equal(n.targetGender.gender, null)
})

test('대상 성별: 프로필 성별과 다를 때만 안내 문구, 신발은 mm 기준 문구 포함', () => {
  const tg = { gender: 'female', optionRangeText: '230~250', isShoes: true }
  const n = targetGenderNotice(tg, 'male')
  assert.equal(n.mismatch, true)
  assert.equal(n.gender, 'female')
  assert.ok(n.text.startsWith('여성용으로 보이는 상품이에요(옵션 230~250)'))
  assert.ok(n.text.includes('판정은 발길이(mm) 기준이에요'))
  assert.equal(targetGenderNotice(tg, 'female'), null)
  assert.equal(targetGenderNotice({ gender: 'unisex' }, 'male'), null)
  assert.equal(targetGenderNotice({ gender: null }, 'male'), null)
  assert.equal(targetGenderNotice(tg, ''), null)
  const clothes = targetGenderNotice({ gender: 'male', optionRangeText: '', isShoes: false }, 'female')
  assert.equal(clothes.text, '남성용으로 보이는 상품이에요.')
  // shoeViewFor: 프로필 남성 + 여성용 상품
  const prod = parsePage(fakeDocument(tgPage(SHOE_ISH, ['230', '240', '250'])), '')
  const v = shoeViewFor(prod, shoeProfile())
  assert.equal(v.targetGender.mismatch, true)
  assert.ok(v.targetGender.text.includes('여성용으로 보이는 상품이에요(옵션 230~250)'))
  assert.equal(shoeViewFor(prod, shoeProfile({ gender: 'female' })).targetGender, null)
  // 판정은 성별과 무관: 같은 발길이면 같은 추천/판정
  const a = shoeViewFor(prod, shoeProfile({ gender: 'male' }))
  const b = shoeViewFor(prod, shoeProfile({ gender: 'female' }))
  assert.deepEqual(a.rows, b.rows)
})

test('대상 성별: US/UK 환산은 상품 대상 성별을 우선 쓴다', () => {
  assert.equal(shoeGender('male', '', 'female'), 'female')
  assert.equal(shoeGender('female', '', 'male'), 'male')
  assert.equal(shoeGender('male', '', 'unisex'), 'male')
  assert.equal(shoeGender('male', '', null), 'male')
  assert.equal(shoeGender(null, '여성 부츠', null), 'female')
  assert.equal(shoeSizeToMm('US 8', { gender: 'male', targetGender: 'female' }).mm, 250)
  assert.equal(shoeSizeToMm('US 8', { gender: 'male' }).mm, 260)
  const w = shoeWardrobeFields({ product: { name: 'x', targetGender: { gender: 'female' } }, size: 'US 8', profile: shoeProfile({ gender: 'male' }) })
  assert.equal(w.measures.footLength, 250)
})

test('웹 렌더: ShoeCompare·ResultView(옷)에 대상 성별 안내 한 줄이 나온다', () => {
  const product = { ...parsePage(fakeDocument(tgPage(SHOE_ISH, ['230', '240', '250'])), ''), mall: 'shop', url: 'https://shop.example/s' }
  const view = shoeViewFor(product, shoeProfile())
  const html = render(WEB.ShoeCompare, { view, selectedSize: null, onSelect: noop })
  assert.ok(html.includes('target-gender'))
  assert.ok(textOf(html).includes('여성용으로 보이는 상품이에요(옵션 230~250)'))
  const same = render(WEB.ShoeCompare, { view: shoeViewFor(product, shoeProfile({ gender: 'female' })), selectedSize: null, onSelect: noop })
  assert.ok(!same.includes('target-gender'))
  const clothing = { ...PRODUCTS['https://shop-a.example.com/goods/12345'], source: 'demo', name: '여성 크롭 니트', targetGender: classifyTargetGender({ name: '여성 크롭 니트' }) }
  const rv = render(WEB.ResultView, { product: clothing, profile: shoeProfile({ gender: 'male' }), calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop })
  assert.ok(rv.includes('target-gender') && textOf(rv).includes('여성용으로 보이는 상품이에요.'))
  assert.ok(!textOf(rv).includes('판정은 발길이'))
  const rv2 = render(WEB.ResultView, { product: clothing, profile: shoeProfile({ gender: 'female' }), calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop })
  assert.ok(!rv2.includes('target-gender'))
})

await atest('content.js(가짜 DOM, vm): 프로필 남성 + 여성용 신발이면 카드 상단에 안내 한 줄이 나온다 (가짜 데이터)', async () => {
  const { texts } = await runContentInFakeDom(tgPage(SHOE_ISH, ['230', '240', '250']))
  assert.ok(texts.some((t) => t.startsWith('여성용으로 보이는 상품이에요(옵션 230~250)') && t.includes('판정은 발길이(mm) 기준이에요')))
  const unisex = await runContentInFakeDom(tgPage('Unisex 러닝 스니커즈', ['230', '240', '250']))
  assert.ok(!unisex.texts.some((t) => t.includes('로 보이는 상품이에요')))
})


// ---------- 사이즈표: 머리글 표와 본문 표가 나뉜 구조 (무신사 스크린샷 모양의 가짜 HTML, 실제 무신사 DOM이 아님) ----------
{
  const th2 = (n, name) => `<th><span>${n}</span><br><span>${name}</span></th>`
  const td = (c) => `<td>${c}</td>`
  const clothHead = `<tr><th>cm</th>${['총장', '어깨너비', '가슴단면', '소매길이', '밑단단면', '소매부리단면', '암홀'].map((n, i) => th2(i + 1, n)).join('')}</tr>`
  const clothData = [['0 (S)', 67, 50.5, 59.5, 60.5], ['1 (M)', 69, 52, 62, 62], ['2 (L)', 71, 53.5, 64.5, 63.5], ['3 (XL)', 73, 55, 67, 65], ['4 (2XL)', 75, 56.5, 69.5, 66.5]]
    .map((r) => `<tr>${[...r, '-', '-', '-'].map(td).join('')}</tr>`)
    .join('')
  const myRow = '<tr><td colspan="1">내 사이즈</td><td colspan="7">사이즈를 직접 입력해주세요</td></tr>'
  const fitTable = '<table><tr><th>핏</th><td>오버사이즈</td></tr><tr><th>계절감</th><td>봄 가을</td></tr></table>'
  const clothOpts = `<ul>${['0 (S)', '1 (M)', '2 (L)', '3 (XL)', '4 (2XL)'].map((o) => `<li>${o}</li>`).join('')}</ul>`
  const readCloth = (inner) => parsePage(fakeDocument(wrapBody(`<h1>코튼 재킷 아우터</h1>${clothOpts}${inner}`)), '')
  const splitCloth = `<div class="sz"><div class="head"><table><thead>${clothHead}</thead></table></div><div class="body"><table><tbody>${myRow}${clothData}</tbody></table></div></div>${fitTable}`
  const expectCloth = (p) => {
    assert.ok(p.sizeChart, '사이즈표를 읽어야 해요')
    assert.deepEqual(p.sizeChart.rows.map((r) => r[0]), ['0(S)', '1(M)', '2(L)', '3(XL)', '4(2XL)'])
    assert.equal(p.sizeChart.measures['0(S)'].outerLength ?? p.sizeChart.measures['0(S)'].topLength, 67)
    assert.equal(p.sizeChart.measures['0(S)'].shoulder, 50.5)
    assert.equal(p.sizeChart.measures['0(S)'].chest, 119) // 가슴단면 59.5 -> 둘레 119
    assert.equal(p.sizeChart.measures['0(S)'].arm, 60.5)
    assert.equal(p.sizeChart.measures['4(2XL)'].outerLength ?? p.sizeChart.measures['4(2XL)'].topLength, 75)
    assert.equal(p.sizeChartMeta.flipped, 0)
    assert.notEqual(p.sizeChartMeta.namesFrom, 'options')
  }

  test('가짜 HTML(무신사 스크린샷 구조): 머리글 표와 본문 표가 따로 있어도 하나로 이어 옷 사이즈표를 읽는다', () => {
    expectCloth(readCloth(splitCloth))
  })
  test('가짜 HTML(무신사 스크린샷 구조): <th><span>1</span><span>총장</span></th> 열 번호를 떼고, 내 사이즈 줄이 없어도 읽는다', () => {
    const noMy = `<table>${clothHead}</table><table>${clothData}</table>`
    expectCloth(readCloth(noMy))
  })
  test('가짜 HTML(무신사 스크린샷 구조): 한 표에 모두 있고 내 사이즈 줄이 끼어 있어도 읽는다', () => {
    expectCloth(readCloth(`<table>${clothHead}${myRow}${clothData}</table>${fitTable}`))
  })
  test('가짜 HTML(무신사 스크린샷 구조): 뒤에 오는 핏/계절감 표는 사이즈표로 오인하지 않는다', () => {
    const p = readCloth(splitCloth)
    assert.ok(!p.sizeChart.headers.some((h) => /계절|오버/.test(h)))
  })

  const shoeHead = `<tr><th>cm</th>${[['신발 길이'], ['신발 너비'], ['발 길이'], ['굽/솔 높이']].map(([n], i) => th2(i + 1, n)).join('')}</tr>`
  const shoeData = [['230 (230-235)', 25.3, 8, '-', 2], ['240 (240-245)', 26.3, 8.3, '-', 2], ['250 (250-255)', 27.3, 8.6, '-', 2]].map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')
  const shoeMy = '<tr><td>내 사이즈</td><td colspan="4">사이즈를 직접 입력해주세요</td></tr>'
  const shoeOpts = `<ul>${['230 (230-235)', '240 (240-245)', '250 (250-255)'].map((o) => `<li>${o}</li>`).join('')}</ul>`
  const readShoe = (inner) => parsePage(fakeDocument(wrapBody(`<h1>러닝화 스니커즈</h1>${shoeOpts}${inner}`)), '')
  const expectShoe = (p) => {
    assert.ok(p.sizeChart, '신발 사이즈표를 읽어야 해요')
    assert.equal(p.category, 'shoes')
    const m = p.sizeChart.measures
    const key = Object.keys(m)
    assert.equal(key.length, 3)
    assert.deepEqual(key.map((k) => m[k].shoeLength), [253, 263, 273])
    assert.deepEqual(key.map((k) => m[k].footWidth), [80, 83, 86])
    assert.deepEqual(key.map((k) => m[k].heelHeight), [2, 2, 2])
    assert.ok(key.every((k) => m[k].footLength == null), '신발 길이는 발길이로 쓰지 않아요')
    assert.ok(key.every((k) => k.startsWith('230') || k.startsWith('240') || k.startsWith('250')))
    assert.notEqual(p.sizeChartMeta.namesFrom, 'options')
    assert.equal(p.sizeChartMeta.flipped, 0)
  }
  test('가짜 HTML(무신사 스크린샷 구조): 신발 cm 표(머리글 표 + 본문 표)를 신발 길이 253/263/273, 너비 80/83/86mm로 읽는다', () => {
    expectShoe(readShoe(`<div><table>${shoeHead}</table><table>${shoeMy}${shoeData}</table></div>`))
  })
  test('가짜 HTML(무신사 스크린샷 구조): 신발 표 한 개일 때도 같은 값, 뒤집어 읽지 않는다', () => {
    const p = readShoe(`<table>${shoeHead}${shoeMy}${shoeData}</table>`)
    expectShoe(p)
    const rep = formatReport(collectDiagnostics(fakeDocument(wrapBody(`<h1>러닝화</h1>${shoeOpts}<table>${shoeHead}${shoeMy}${shoeData}</table>`)), ''))
    assert.ok(!rep.includes('뒤집어 읽음'))
  })
  test('가짜 HTML(무신사 스크린샷 구조): 진단 리포트에 표별 줄/칸/colspan, 이어 붙이기 결과, 칸 글자가 있고 페이지의 다른 글은 없다', () => {
    const secret = 'ZZ비밀리뷰글'
    const html = wrapBody(`<h1>러닝화</h1>${shoeOpts}<table>${shoeHead}</table><table>${shoeMy}${shoeData}</table><p>${secret} 닉네임 키 170</p>`)
    const d = collectDiagnostics(fakeDocument(html), '')
    assert.equal(d.chartShape.merged, 1)
    assert.equal(d.chartShape.tables[1].colspan, 3)
    const rep = formatReport(d)
    assert.match(rep, /표 1: 1줄 x 5칸, thead (?:예|아니요), tbody (?:예|아니요), colspan 0개/)
    assert.match(rep, /이어 붙이기: 시도 1회, 성공 1회/)
    assert.match(rep, /신발 길이/)
    assert.ok(!rep.includes(secret))
  })
  test('가짜 HTML(무신사 스크린샷 구조): 표 구조가 아닌 div 나열도 화면 위치(가짜 rect)로 줄·칸을 맞춰 읽는다', () => {
    const cellsH = ['cm', '1', '신발 길이', '2', '신발 너비', '3', '발 길이', '4', '굽/솔 높이']
    const doc = fakeDocument(
      wrapBody(`<h1>러닝화 스니커즈</h1>${shoeOpts}<div id="g">${[...cellsH, '230 (230-235)', '25.3', '8', '-', '2', '240 (240-245)', '26.3', '8.3', '-', '2', '250 (250-255)', '27.3', '8.6', '-', '2'].map((t) => `<span>${t}</span>`).join('')}</div>`),
    )
    const spans = doc.querySelectorAll('#g span')
    const pos = new Map()
    // 머리글: 5열, 번호(y=0)와 이름(y=14)이 두 줄. 본문은 y=40, 60, 80
    const xs = [0, 100, 200, 300, 400]
    pos.set(spans[0], { left: xs[0], top: 7, width: 30, height: 14 })
    ;[1, 3, 5, 7].forEach((i, c) => {
      pos.set(spans[i], { left: xs[c + 1] + 20, top: 0, width: 10, height: 14 })
      pos.set(spans[i + 1], { left: xs[c + 1], top: 14, width: 50, height: 14 })
    })
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) pos.set(spans[9 + r * 5 + c], { left: xs[c], top: 40 + r * 20, width: 50, height: 14 })
    const withRects = (fn) => {
      setRectProvider((el) => pos.get(el) || { left: 0, top: 0, width: 0, height: 0 })
      try {
        return fn()
      } finally {
        setRectProvider(null)
      }
    }
    // 위치 제공자가 없으면 위치 기반 후보는 만들지 않는다
    assert.notEqual(parsePage(doc, '').sizeChartMeta?.selectedKind, 'geometry')
    const p = withRects(() => parsePage(doc, ''))
    expectShoe(p)
    assert.equal(p.sizeChartMeta.selectedKind, 'geometry')
  })
}

// ---- 후기 이상치 자동 제외 (직접 만든 가짜 데이터·가짜 HTML이에요. 실제 사이트·후기에서 확인한 것이 아니고 정확도를 잰 것도 아니에요) ----
import { screenReviews, aggregateFit } from '../src/lib/fitEngine.js'
import { OUTLIER, REASON_LABEL, hasContradiction } from '../src/lib/reviewOutliers.js'

const OUT_CHART = {
  rows: [['S'], ['M'], ['L']],
  measures: { S: { shoulder: 44, chest: 100 }, M: { shoulder: 46, chest: 106 }, L: { shoulder: 48, chest: 112 } },
}
const OUT_PRODUCT = { sizeChart: OUT_CHART, optionLabels: [], category: 'top' }
const outRv = (id, extra = {}) => ({ id, nick: `n${id}`, gender: 'male', height: 175, weight: 70, size: 'M', fit: 'true', text: '무난해요', ...extra })
const reasonOf = (res, id) => res.excluded.find((r) => r.id === id)?.excluded.reasons

test('이상치: 불가능한 값(키·몸무게·BMI 범위 밖)은 제외되고 경계값은 남는다', () => {
  const res = screenReviews(
    [
      outRv(1, { height: 230 }), outRv(2, { height: 130 }), outRv(3, { weight: 20 }), outRv(4, { weight: 180 }),
      outRv(5, { height: 150, weight: 100 }), // BMI 44.4
      outRv(6, { height: 200, weight: 50 }), // BMI 12.5
      outRv(7, { height: 140, weight: 35 }), outRv(8, { height: 210, weight: 150 }), // 경계값(BMI 17.9 / 34.0)
    ],
    OUT_PRODUCT,
  )
  assert.deepEqual(reasonOf(res, 1), ['height'])
  assert.deepEqual(reasonOf(res, 2), ['height'])
  assert.deepEqual(reasonOf(res, 3), ['weight'])
  assert.deepEqual(reasonOf(res, 4), ['weight'])
  assert.deepEqual(reasonOf(res, 5), ['bmi'])
  assert.deepEqual(reasonOf(res, 6), ['bmi'])
  assert.deepEqual(res.kept.map((r) => r.id), [7, 8])
  assert.deepEqual([res.counts.height, res.counts.weight, res.counts.bmi], [2, 2, 2])
  assert.equal(res.excluded[0].excluded.text, `제외됨(${REASON_LABEL.height})`)
  assert.equal(res.excludedTotal, 6)
})

test('이상치: 한 후기에 작아요·커요가 같이 있거나 구매 사이즈가 상품에 없으면 제외, 안 작아요·표에 있는 이름은 남는다', () => {
  assert.equal(hasContradiction({ text: '어깨는 작아요 그런데 기장은 커요' }), true)
  assert.equal(hasContradiction({ text: '안 작아요 커요' }), false, '"안 작아요"는 반대 뜻이라 모순이 아니다')
  assert.equal(hasContradiction({ text: '작아요' }), false)
  assert.equal(hasContradiction({ text: '어깨가 넉넉하고 기장은 짧아요' }), false, '부위 말(넉넉·짧아요)은 세지 않는다')
  assert.equal(hasContradiction({ view: { body: '크게 나오는데 작은 편이에요' } }), true, 'view.body도 읽는다')
  const res = screenReviews(
    [outRv(1, { text: '작아요 근데 커요', fit: 'small' }), outRv(2, { size: 'XXL' }), outRv(3, { size: 'm' }), outRv(4, { size: null })],
    OUT_PRODUCT,
  )
  assert.deepEqual(reasonOf(res, 1), ['contradiction'])
  assert.deepEqual(reasonOf(res, 2), ['unknownSize'])
  assert.deepEqual(res.kept.map((r) => r.id), [3, 4])
  // 사이즈표도 옵션도 모르면 이름 비교를 하지 않는다
  assert.equal(screenReviews([outRv(1, { size: 'XXL' })], { sizeChart: null, optionLabels: [], category: 'top' }).excludedTotal, 0)
  // FREE/F, 신발 옵션 범위 안의 mm는 같은 사이즈로 본다
  assert.equal(screenReviews([outRv(1, { size: 'F' })], { optionLabels: ['FREE'] }).excludedTotal, 0)
  assert.equal(screenReviews([outRv(1, { size: '252' }), outRv(2, { size: '260' })], { optionLabels: ['250 (250-255)'], category: 'shoes' }).excludedTotal, 1)
})

test('이상치: 같은 사이즈 5건 이상이면 여유분이 중앙값 ± 3×MAD 밖인 후기를 제외한다 (MAD가 0이어도 동작)', () => {
  // 몸이 같은 4명(MAD=0) + 마르고 큰 1명: 가슴 여유분이 14cm쯤 달라진다
  const same = [1, 2, 3, 4].map((i) => outRv(i))
  const res = screenReviews([...same, outRv(5, { height: 185, weight: 48 })], OUT_PRODUCT)
  assert.deepEqual(reasonOf(res, 5), ['statistical'])
  assert.equal(res.statApplied, true)
  assert.equal(res.kept.length, 4)
  assert.equal(res.counts.statistical, 1)
  // MAD가 0이어도 작은 차이(허용 3×최소 MAD 안)는 남는다
  const near = screenReviews([...same, outRv(5, { height: 176, weight: 70 })], OUT_PRODUCT)
  assert.equal(near.excludedTotal, 0)
  // MAD가 있는 분포: 몸무게 63~77kg가 고르게 퍼진 5명은 모두 남고, 150kg에 가까운 사람만 걸린다
  const spread = [63, 67, 70, 73, 77].map((w, i) => outRv(10 + i, { weight: w }))
  assert.equal(screenReviews(spread, OUT_PRODUCT).excludedTotal, 0)
  const withBig = screenReviews([...spread, outRv(99, { height: 175, weight: 120 })], OUT_PRODUCT)
  assert.deepEqual(reasonOf(withBig, 99), ['statistical'])
  assert.equal(withBig.kept.length, 5)
  // 사이즈가 다르면 따로 센다: M 4건 + L 1건이면 어느 쪽도 5건이 안 된다
  const split = screenReviews([...same, outRv(5, { size: 'L', height: 185, weight: 48 })], OUT_PRODUCT)
  assert.equal(split.excludedTotal, 0)
  assert.equal(split.statApplied, false)
})

test('이상치: 같은 사이즈 후기가 5건 미만이면 통계 필터를 쓰지 않는다 (불가능한 값은 그대로 적용)', () => {
  const four = [1, 2, 3].map((i) => outRv(i)).concat([outRv(4, { height: 185, weight: 48 })])
  const res = screenReviews(four, OUT_PRODUCT)
  assert.equal(res.excludedTotal, 0)
  assert.equal(res.statApplied, false)
  assert.equal(OUTLIER.minSample, 5)
  const withImpossible = screenReviews([...four, outRv(5, { height: 300 })], OUT_PRODUCT)
  assert.deepEqual(withImpossible.excluded.map((r) => r.id), [5], '5건이어도 통계가 아니라 불가능한 값으로만 제외된다(M 4건 + 불가능 1건)')
  assert.deepEqual(reasonOf(withImpossible, 5), ['height'])
})

test('이상치: 성별을 모르거나 신발이거나 사이즈표가 없으면 통계 필터를 건너뛴다', () => {
  const group = (extra) => [1, 2, 3, 4].map((i) => outRv(i, extra)).concat([outRv(5, { height: 185, weight: 48, ...extra })])
  assert.equal(screenReviews(group({ gender: null }), OUT_PRODUCT).excludedTotal, 0)
  assert.equal(screenReviews(group({}), { ...OUT_PRODUCT, category: 'shoes' }).excludedTotal, 0)
  assert.equal(screenReviews(group({}), { sizeChart: null, optionLabels: ['S', 'M', 'L'], category: 'top' }).excludedTotal, 0)
  assert.equal(screenReviews(group({}), OUT_PRODUCT).excludedTotal, 1, '같은 데이터가 조건을 갖추면 걸린다(위 세 건의 비교 기준)')
})

test('이상치: 비슷한 체형·같은 사이즈 다수와 반대 평가인 후기는 제외하지 않고 가중치만 줄인다 (5건 미만이면 생략)', () => {
  const crowd = [1, 2, 3, 4, 5].map((i) => outRv(i, { fit: 'small' }))
  const odd = outRv(6, { fit: 'large' })
  const res = screenReviews([...crowd, odd], OUT_PRODUCT)
  assert.equal(res.excludedTotal, 0, '제외는 아니다')
  assert.equal(res.labelReduced, 1)
  const kept = res.kept.find((r) => r.id === 6)
  assert.equal(kept.labelReduced, true)
  assert.equal(kept.labelWeight, OUTLIER.labelWeight)
  assert.ok(res.kept.filter((r) => r.id !== 6).every((r) => r.labelWeight == null))
  // 집계에서 그 후기의 몫이 줄어든다
  const bySize = aggregateFit(res.kept.map((r) => ({ ...r, similarity: 100 })))
  assert.equal(bySize.M.large, OUTLIER.labelWeight)
  assert.equal(bySize.M.small, 5)
  // 5건 미만이면 생략
  const few = screenReviews([...crowd.slice(0, 3), odd], OUT_PRODUCT)
  assert.equal(few.labelReduced, 0)
  assert.ok(few.kept.every((r) => r.labelWeight == null))
  // 정사이즈 평가는 '반대'가 아니다
  const tru = screenReviews([...crowd, outRv(7, { fit: 'true' })], OUT_PRODUCT)
  assert.equal(tru.labelReduced, 0)
  // 몸이 많이 다른 후기끼리는 이웃이 아니므로 반대여도 줄이지 않는다
  const far = screenReviews([...crowd, outRv(8, { fit: 'large', height: 160, weight: 52 })], OUT_PRODUCT)
  assert.equal(far.labelReduced, 0)
})

test('이상치: 추천·후기 집계(generateFitComment)에서 제외되고, 제외된 후기는 excludedReviews에 사유와 함께 남는다', () => {
  const base = PRODUCTS['https://shop-a.example.com/goods/12345']
  const good = [1, 2, 3, 4, 5].map((i) => ({ id: i, nick: `g${i}`, gender: 'male', height: 175, weight: 70, size: 'M', fit: 'true', text: '딱 맞아요' }))
  const bogus = [
    { id: 91, nick: '모순', gender: 'male', height: 175, weight: 70, size: 'L', fit: 'large', text: '어깨는 작아요 팔은 커요' },
    { id: 92, nick: '없는사이즈', gender: 'male', height: 175, weight: 70, size: 'XXL', fit: 'large', text: '엄청 커요' },
    { id: 93, nick: '키이상', gender: 'male', height: 99, weight: 70, size: 'L', fit: 'large', text: '커요' },
  ]
  const withBogus = generateFitComment(profile, { ...base, reviews: [...good, ...bogus] })
  const clean = generateFitComment(profile, { ...base, reviews: good })
  assert.equal(withBogus.evidence.reviewExcluded, 3)
  assert.equal(withBogus.evidence.reviewMatched, 5, '제외된 후기는 비슷한 체형 수에 들어가지 않는다')
  assert.deepEqual(withBogus.matched.map((r) => r.id).sort(), [1, 2, 3, 4, 5])
  assert.ok(![...withBogus.matched, ...withBogus.otherReviews].some((r) => r.id >= 90), '유사도·다른 후기 목록에도 없다')
  assert.deepEqual(withBogus.excludedReviews.map((r) => r.id), [91, 92, 93])
  assert.ok(withBogus.excludedReviews.every((r) => /^제외됨\(.+\)$/.test(r.excluded.text)))
  assert.equal(withBogus.recommendedSize, clean.recommendedSize)
  assert.equal(withBogus.evidence.reviewVotes, clean.evidence.reviewVotes)
  assert.equal(withBogus.confidence, clean.confidence)
  assert.deepEqual(withBogus.outliers.counts, { height: 1, weight: 0, bmi: 0, contradiction: 1, unknownSize: 1, statistical: 0 })
  assert.equal(clean.evidence.reviewExcluded, 0)
  assert.equal(clean.excludedReviews.length, 0)
  assert.ok(describeEvidence(withBogus.evidence, withBogus.confidence).summary.includes('제외한 후기 3건'))
  assert.ok(!describeEvidence(clean.evidence, clean.confidence).summary.includes('제외한 후기'))
})

// 가짜 HTML: 리뷰 3건 중 1건이 '작아요'와 '커요'를 함께 말한다
const OUT_BAD_BODY = '어깨는 작아요 기장은 커요 애매합니다 엄청 가볍고 따뜻해서 만족해요 겨울에 입기 좋아요.'
const OUT_HTML = RB_HTML([rbCard(0), rbCard(1), rbCard(2)].map((c, i) => c.replace('26.10.08', `26.10.0${i + 1}`).replace('지루한플럼반바지', `닉${'abc'[i]}`).split(RB_BODY).join(i === 1 ? OUT_BAD_BODY : `${RB_BODY} ${'정말 만족'.repeat(i)}`)).join(''))

test('이상치: 진단 리포트에 사유별 제외 수가 있고 후기 글·닉네임은 없다 (가짜 HTML)', () => {
  const doc = fakeDocument(OUT_HTML)
  const d = collectDiagnostics(doc, 'https://shop.example/products/1', '0.1.0')
  assert.equal(d.outliers.excludedTotal, 1)
  assert.equal(d.outliers.counts.contradiction, 1)
  assert.equal(d.outliers.statApplied, false)
  const rep = formatReport(d)
  assert.match(rep, /후기 이상치: 제외 1건\(키가 범위 밖 0, 몸무게가 범위 밖 0, BMI가 범위 밖 0, 작아요·커요 동시 언급 1, 구매 사이즈가 상품에 없음 0, 같은 사이즈 후기와 체형 차이가 큼 0\), 가중치 낮춤 0건, 통계 필터 생략/)
  assert.ok(!rep.includes('애매합니다') && !rep.includes('닉b') && !rep.includes('지루한플럼'))
  const clean = collectDiagnostics(fakeDocument(RB_FULL), '', '')
  assert.equal(clean.outliers.excludedTotal, 0)
  assert.ok(formatReport(clean).includes('후기 이상치: 제외 0건'))
})

await atest('이상치: 확장 카드(가짜 DOM, vm)의 전체 리뷰 탭에 제외됨(사유)가 보이고, 제외된 후기는 비슷한 체형 목록에 없다', async () => {
  const analyzed = analyzePage(fakeDocument(OUT_HTML), 'https://shop.example/products/1', buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular' }).profile, '0.1.0')
  assert.equal(analyzed.status, 'ok')
  assert.equal(analyzed.reviewViews.excludedTotal, 1)
  assert.equal(analyzed.reviewViews.excluded[0].excluded.text, '제외됨(작아요·커요 동시 언급)')
  assert.ok(![...analyzed.reviewViews.matched, ...analyzed.reviewViews.others].some((r) => r.excluded))
  const { texts, created } = await runContentInFakeDom(OUT_HTML)
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  assert.ok(texts.some((t) => t.includes('제외 1건')), '리뷰 원문 제목에 제외 수')
  const tabs = created.filter((e) => e.className.split(' ').includes('rtab'))
  const panel = created.find((e) => e.className === 'tp')
  tabs[1]._l.click()
  const flat = (n) => [n._text, ...(n.children || []).flatMap(flat)]
  const shown = flat(panel).join('|')
  assert.ok(shown.includes('제외됨(작아요·커요 동시 언급)'), '전체 리뷰 탭에 제외됨(사유)')
  assert.ok(created.some((e) => e.className === 'tag excl' && e.textContent === '제외됨(작아요·커요 동시 언급)'))
  assert.ok(created.some((e) => e.className === 'rv excl'), '제외된 리뷰 카드는 구분 클래스')
  tabs[0]._l.click()
  assert.ok(!flat(panel).join('|').includes('제외됨('), '비슷한 체형 탭에는 제외된 후기가 없다')
})

test('이상치: 웹 결과 화면(서버 렌더)에 제외된 후기가 사유와 함께 표시되고 유사도 비교에는 쓰이지 않는다', () => {
  const clothing = { ...PRODUCTS['https://shop-a.example.com/goods/12345'], source: 'demo' }
  const bad = { id: 91, nick: '모순닉', gender: 'male', height: 175, weight: 70, size: 'M', fit: 'small', text: '어깨는 작아요 팔은 커요' }
  const html = render(WEB.ResultView, { product: { ...clothing, reviews: [...clothing.reviews, bad] }, profile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop })
  const txt = textOf(html)
  assert.ok(txt.includes('제외된 후기 1건') && txt.includes('제외됨(작아요·커요 동시 언급)') && txt.includes('모순닉'), '숨기지 않고 사유와 함께 보여준다')
  assert.ok(html.includes('class="excluded-tag"') && html.includes('review-excluded'))
  assert.ok(/전체 7건/.test(txt), '전체 건수에는 제외된 후기도 센다')
  const plain = textOf(render(WEB.ResultView, { product: clothing, profile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop }))
  assert.ok(!plain.includes('제외된 후기') && !plain.includes('제외됨('))
})

// ---- 후기 학습 (FEAT-002): 가짜 데이터만 씁니다. 실제 쇼핑몰·실측 정확도 확인이 아니에요 ----
const LRN_CHART = {
  measures: {
    S: { shoulder: 44, chest: 95, arm: 60 },
    M: { shoulder: 46, chest: 105, arm: 61 },
    L: { shoulder: 48, chest: 120, arm: 62 },
  },
}
const LRN_BODIES = [[172, 68], [174, 70], [175, 70], [176, 72], [178, 74]]
// M(가슴 여유 4~10cm)을 산 10명은 '작아요', L(여유 19~25cm)을 산 10명은 '잘 맞아요'. 닉네임·본문·사진은 개인정보 검사용 표식이에요.
const lrnReviews = () => [
  ...LRN_BODIES.flatMap(([h, w], i) => [0, 1].map((k) => ({ id: `m${i}${k}`, nick: `닉네임M${i}${k}`, gender: 'male', height: h, weight: w, size: 'M', fit: 'small', text: `SECRETTEXT-M-${i}-${k}`, view: { photos: [`https://img.example/p-m${i}${k}.jpg`], body: `SECRETBODY-M-${i}-${k}` } }))),
  ...LRN_BODIES.flatMap(([h, w], i) => [0, 1].map((k) => ({ id: `l${i}${k}`, nick: `닉네임L${i}${k}`, gender: 'male', height: h, weight: w, size: 'L', fit: 'true', text: `SECRETTEXT-L-${i}-${k}`, view: { photos: [`https://img.example/p-l${i}${k}.jpg`], body: `SECRETBODY-L-${i}-${k}` } }))),
]
const lrnProduct = (extra = {}) => ({ name: '학습용 가짜 상품', category: 'top', sizeChart: LRN_CHART, reviews: lrnReviews(), optionLabels: ['S', 'M', 'L'], url: 'https://www.musinsa.com/products/1', ...extra })
const memAdapter = (map = new Map(), limit = Infinity) => ({
  async get(k) { return map.has(k) ? JSON.parse(map.get(k)) : null },
  async set(k, v) { const t = JSON.stringify(v); if (t.length > limit) return false; map.set(k, t); return true },
  async remove(k) { map.delete(k) },
})
// 직접 만든 샘플: 라벨 small/true/large별 가슴 여유분
const synth = (cat, brand, label, n, chest, day = 20000, tag = '') => Array.from({ length: n }, (_, i) => ({ id: `${cat}-${brand}-${label}-${tag}${i}`, cat, brand, label, w: 1, e: { chest }, d: day }))
const chestVerdictKey = (r, size) => r.perSize.find((p) => p.size === size).verdicts.find((v) => v.part === 'chest').key

test('학습: 후기가 샘플로 바뀌고 개인 식별 정보(닉네임·본문·사진·키·몸무게)는 담기지 않는다', () => {
  const samples = toSamples(lrnProduct())
  assert.equal(samples.length, 20)
  assert.deepEqual(Object.keys(samples[0]).sort(), ['brand', 'cat', 'd', 'e', 'id', 'label', 'w'])
  assert.equal(samples[0].cat, 'top')
  assert.equal(samples[0].brand, 'musinsa.com')
  assert.equal(samples.filter((x) => x.label === 'small').length, 10)
  assert.ok(samples.every((x) => x.w === 1 && Object.values(x.e).every((v) => Number.isInteger(v * 2))), '가중치 1, 여유분은 0.5cm 단위')
  const json = JSON.stringify(samples)
  for (const bad of ['닉네임', 'SECRETTEXT', 'SECRETBODY', 'img.example', '학습용 가짜 상품', 'musinsa.com/products', 'height', 'weight', 'gender', 'size']) assert.ok(!json.includes(bad), `${bad} 없음`)
  assert.equal(new Set(samples.map((x) => x.id)).size, 20, '중복 방지 id는 후기마다 다르다')
  assert.deepEqual(toSamples({ ...lrnProduct(), category: 'shoes' }), [], '신발은 만들지 않는다')
  assert.deepEqual(toSamples({ ...lrnProduct(), sizeChart: null }), [], '사이즈표가 없으면 만들지 않는다')
})

test('학습: 이상치로 제외된 후기는 샘플이 되지 않고, 가중치 낮춘 후기는 labelWeight를 쓴다', () => {
  const base = lrnProduct()
  const bad = { gender: 'male', height: 300, weight: 70, size: 'M', fit: 'small', text: '불가능한 키' }
  const contra = { gender: 'male', height: 175, weight: 70, size: 'M', fit: 'small', text: '어깨는 작아요 기장은 커요' }
  assert.equal(toSamples({ ...base, reviews: [...base.reviews, bad, contra] }).length, 20, '제외된 후기 2건은 쓰지 않는다')
  // M 사이즈 비슷한 체형 다수가 '작아요'인데 혼자 '커요'인 후기: 제외는 아니고 가중치만 줄어든다
  const odd = { id: 'odd', gender: 'male', height: 175, weight: 70, size: 'M', fit: 'large', text: '라벨 이상치' }
  const withOdd = toSamples({ ...base, reviews: [...base.reviews, odd] })
  assert.equal(withOdd.length, 21)
  assert.deepEqual(withOdd.filter((x) => x.w !== 1).map((x) => [x.label, x.w]), [['large', 0.4]])
})

test('학습: 표본 0건이면 prior 그대로, 라벨당 3건 미만이면 유지, 표본이 늘수록 prior에서 더 멀어지고 한계를 넘지 않는다', () => {
  assert.deepEqual(trainModel([], EASE_RULES).categories, {})
  assert.equal(resolveLearned(trainModel([], EASE_RULES), 'top').applied, false)
  const few2 = [...synth('top', null, 'small', 2, 12), ...synth('top', null, 'true', 2, 20)]
  assert.deepEqual(trainModel(few2, EASE_RULES).categories.top.rules, {}, '라벨당 2건은 추정하지 않는다')
  const snug = (n) => trainModel([...synth('top', null, 'small', n, 8), ...synth('top', null, 'true', n, 14)], EASE_RULES).categories.top.rules.chest.snug
  const [s3, s10, s100] = [snug(3), snug(10), snug(100)]
  assert.ok(s3 > EASE_RULES.chest.snug && s3 < s10 && s10 < s100, `${s3} < ${s10} < ${s100}`)
  assert.ok(s100 <= EASE_RULES.chest.snug + LEARN.maxShift, '이동 한계')
  const rule = trainModel([...synth('top', null, 'small', 10, 8), ...synth('top', null, 'true', 10, 14)], EASE_RULES).categories.top.rules.chest
  assert.ok(rule.tight < rule.snug && rule.snug < rule.regular && rule.regular < rule.relaxed, '경계 순서 유지')
  assert.equal(EASE_RULES.chest.snug, 4, 'EASE_RULES 원본은 바뀌지 않는다')
})

test('학습: 견고 통계 - 라벨 묶음의 극단값 한 건이 경계를 크게 흔들지 않는다', () => {
  const clean = [...synth('top', null, 'small', 9, 12), ...synth('top', null, 'true', 9, 20)]
  const dirty = [...clean, { ...synth('top', null, 'small', 1, 90, 20000, 'x')[0] }]
  const a = trainModel(clean, EASE_RULES).categories.top.rules.chest.snug
  const b = trainModel(dirty, EASE_RULES).categories.top.rules.chest.snug
  assert.ok(Math.abs(a - b) < 0.3, `${a} vs ${b}`)
})

test('학습: 브랜드 오프셋은 표본 수로 축소되고, 표본이 모자란 브랜드는 0이다', () => {
  const rows = (n, brand) => synth('top', brand, 'small', n, 14, 20000, brand)
  const m = trainModel([...rows(3, 'few'), ...rows(30, 'many'), ...rows(2, 'tiny')], EASE_RULES)
  const b = m.brands.top
  assert.ok(b.many.offset > b.few.offset && b.few.offset > 0, `${b.many.offset} > ${b.few.offset} > 0`)
  assert.ok(b.many.offset <= LEARN.maxBrandOffset)
  assert.equal(b.tiny, undefined, '2건은 오프셋을 만들지 않는다')
  assert.equal(resolveLearned(m, 'top', 'tiny').offset, 0)
  assert.equal(resolveLearned(m, 'top', 'many').offset, b.many.offset)
  // 같은 여유분에서 '작아요'가 몰리면(오프셋 +) 같은 여유분이 더 타이트하게 판정된다
  assert.ok(classifyEase('chest', 10, b.many.offset).level < classifyEase('chest', 10, 0).level) // 둘레 +10 = 적당·넉넉 경계
})

test('학습: 스키마 버전이 다른 학습값 묶음은 쓰이지 않고, 저장된 다른 버전은 폐기된다', async () => {
  const m = trainModel([...synth('top', null, 'small', 10, 12), ...synth('top', null, 'true', 10, 20)], EASE_RULES)
  assert.ok(validateModel(m))
  assert.equal(validateModel({ ...m, schemaVersion: LEARN_SCHEMA_VERSION + 1 }), null)
  assert.equal(resolveLearned({ ...m, schemaVersion: 0 }, 'top'), null)
  const baseline = generateFitComment(profile, lrnProduct())
  const stale = generateFitComment(profile, lrnProduct(), {}, { ...m, schemaVersion: 0 })
  assert.deepEqual(stale, baseline, '버전이 다른 묶음은 무시하고 기존 결과와 같다')
  // 저장소: 샘플 스키마가 다르면 전부 폐기
  const map = new Map([[LEARN_KEY, JSON.stringify({ schemaVersion: 0, samples: synth('top', null, 'small', 5, 12), model: m })]])
  const st = await loadLearning(memAdapter(map))
  assert.deepEqual([st.samples.length, st.model], [0, null])
  assert.ok(!map.has(LEARN_KEY), '폐기하면 저장소에서도 지운다')
  // 모델만 다른 버전이면 샘플로 다시 만든다
  const map2 = new Map([[LEARN_KEY, JSON.stringify({ schemaVersion: LEARN_SCHEMA_VERSION, samples: [...synth('top', null, 'small', 10, 12), ...synth('top', null, 'true', 10, 20)], model: { ...m, schemaVersion: 0 } })]])
  const st2 = await loadLearning(memAdapter(map2))
  assert.equal(st2.samples.length, 20)
  assert.ok(st2.model.categories.top.rules.chest, '샘플로 다시 학습')
})

await atest('학습 저장: 중복 후기는 한 번만 쌓이고, 저장 내용에 개인 식별 정보가 없다', async () => {
  const map = new Map()
  const ad = memAdapter(map)
  const r1 = await learnFromProduct(ad, lrnProduct())
  assert.deepEqual([r1.added, r1.total], [20, 20])
  const r2 = await learnFromProduct(ad, lrnProduct())
  assert.deepEqual([r2.added, r2.total], [0, 20], '같은 상품을 다시 분석해도 늘지 않는다')
  const stored = map.get(LEARN_KEY)
  for (const bad of ['닉네임', 'SECRETTEXT', 'SECRETBODY', 'img.example', '학습용 가짜 상품']) assert.ok(!stored.includes(bad), `${bad} 저장 안 됨`)
  assert.equal(JSON.parse(stored).schemaVersion, LEARN_SCHEMA_VERSION)
  await resetLearning(ad)
  assert.equal((await loadLearning(ad)).samples.length, 0, '초기화하면 샘플이 없다')
  assert.equal(map.size, 0)
})

await atest('학습 저장: 샘플 상한을 넘으면 오래된 샘플부터 버리고, 용량이 모자라면 줄여서 저장한다', async () => {
  const ad = memAdapter()
  const old = synth('top', null, 'small', 300, 12, 100, 'old')
  const mid = synth('top', null, 'true', 300, 20, 200, 'new')
  await addSamples(ad, old)
  const r = await addSamples(ad, mid)
  assert.equal(r.samples.length, LEARN.maxSamples)
  assert.equal(r.dropped, 100)
  assert.ok(r.samples.every((x) => x.d === 200 || x.id.includes('old')))
  assert.equal(r.samples.filter((x) => x.d === 100).length, 200, '날짜가 오래된 것부터 100건 빠졌다')
  assert.equal(mergeSamples([{ id: 'a', d: 1 }], [{ id: 'a', d: 2 }, { id: 'b', d: 3 }], 10).samples.length, 2, '같은 id는 합쳐진다')
  // 저장소 용량 제한(쓰기 실패)이 있으면 절반으로 줄여 다시 시도
  const tiny = memAdapter(new Map(), 30000)
  const big = synth('top', null, 'small', 300, 12, 300, 'q')
  const t = await addSamples(tiny, big)
  assert.ok(t.saved && t.samples.length < 300 && t.samples.length > 0, `저장됨 ${t.samples.length}`)
  assert.ok(t.dropped > 0)
  // 글자 수 상한
  const sized = await addSamples(memAdapter(), Array.from({ length: 400 }, (_, i) => ({ id: `z${i}`, cat: 'top', brand: null, label: i % 2 ? 'small' : 'true', w: 1, e: { shoulder: 1.5, chest: 12, waist: 8, hip: 9, thigh: 7, arm: 2, topLength: 2, outerLength: 2, inseam: 2, dressLength: 2, pad: 'x'.repeat(300) }, d: i })))
  assert.ok(JSON.stringify(sized).length <= LEARN.maxBytes + 2000 && sized.samples.length < 400, '글자 수 상한')
})

await atest('학습 저장: localStorage 어댑터와 chrome.storage.local 어댑터가 같은 함수로 같은 결과를 낸다', async () => {
  const ls = new Map()
  const localLike = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => void ls.set(k, String(v)), removeItem: (k) => void ls.delete(k) }
  const cs = new Map()
  const area = {
    get: (k, cb) => cb(cs.has(k) ? { [k]: JSON.parse(cs.get(k)) } : {}),
    set: (o, cb) => { for (const [k, v] of Object.entries(o)) cs.set(k, JSON.stringify(v)); cb() },
    remove: (k, cb) => { cs.delete(k); cb() },
  }
  const a = localAdapter(localLike)
  const b = chromeAdapter(area, {})
  const ra = await learnFromProduct(a, lrnProduct())
  const rb = await learnFromProduct(b, lrnProduct())
  assert.deepEqual(ra, rb)
  assert.equal(ls.get(LEARN_KEY), cs.get(LEARN_KEY), '저장 내용이 같다')
  await resetLearning(a)
  await resetLearning(b)
  assert.deepEqual([ls.size, cs.size], [0, 0])
  // 쓰기 실패(용량 초과)는 예외 없이 false
  assert.equal(await localAdapter({ setItem() { throw new Error('quota') } }).set('k', 1), false)
})

await atest('학습 판정: 학습값이 없으면 기존 결과와 같고, 있으면 같은 여유분의 판정이 달라진다', async () => {
  const product = lrnProduct()
  const baseline = generateFitComment(profile, product, {})
  assert.deepEqual(generateFitComment(profile, product, {}, null), baseline)
  assert.deepEqual(generateFitComment(profile, product, {}, emptyModel()), baseline, '빈 묶음도 같다')
  assert.equal('learning' in baseline, false)
  const ad = memAdapter()
  const { model } = await learnFromProduct(ad, product)
  const learned = generateFitComment(profile, product, {}, model)
  const keyOf = (r) => r.perSize.find((p) => p.size === 'M').verdicts.find((v) => v.part === 'chest')
  assert.equal(chestVerdictKey(baseline, 'M'), 'regular')
  assert.equal(chestVerdictKey(learned, 'M'), 'tight', '같은 여유분(+7.5cm)이 학습값으로 더 타이트하게 판정')
  assert.equal(keyOf(baseline).ease, keyOf(learned).ease, '여유분 계산 자체는 같다')
  assert.equal(learned.learning.used, true)
  assert.equal(learned.learning.text, '학습값 사용 중(샘플 20건)')
  assert.ok(learned.note.includes('이 브라우저에 모은 후기'))
  // 다른 종류의 학습값은 이 상품에 적용되지 않는다
  const other = generateFitComment(profile, { ...product, category: 'bottom' }, {}, model)
  assert.equal(other.learning.used, false)
  assert.deepEqual(other.perSize.map((p) => p.score), generateFitComment(profile, { ...product, category: 'bottom' }, {}).perSize.map((p) => p.score))
  // 브랜드 오프셋: 같은 종류라도 브랜드 오프셋이 있는 브랜드만 달라진다
  const bm = trainModel([...synth('top', 'brand-a', 'small', 20, 14, 20000, 'a'), ...synth('top', 'brand-b', 'true', 20, 8, 20000, 'b')], EASE_RULES)
  const withBrand = (brand) => generateFitComment(profile, lrnProduct({ url: '', brand }), {}, bm)
  assert.notEqual(withBrand('brand-a').perSize.map((p) => p.score).join(), withBrand('brand-c').perSize.map((p) => p.score).join(), '브랜드 오프셋이 점수에 반영')
  assert.equal(brandKeyOf({ brand: ' Brand A ' }), 'branda')
})

test('학습 표시: 학습값이 있을 때만 상태 한 줄이 나온다', () => {
  assert.equal(learningStatus(null, 'top'), null)
  assert.equal(learningStatus(emptyModel(), 'top'), null)
  const m = trainModel([...synth('top', null, 'small', 10, 12), ...synth('top', null, 'true', 10, 20)], EASE_RULES)
  assert.equal(learningStatus(m, 'top').text, '학습값 사용 중(샘플 20건)')
  assert.ok(learningStatus(m, 'bottom').text.startsWith('학습값 모으는 중'))
})

await atest('학습 표시: 확장 카드(가짜 DOM, vm)는 학습값으로 분석하지만 관리 칸은 보이지 않는다', async () => {
  const html = VIEW_HTML(chartTable(OPTION_LIST_LABELS()))
  const first = analyzePage(fakeDocument(html), 'https://shop.example/products/1', buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular' }).profile, '0.1.0')
  assert.equal(first.status, 'ok')
  assert.equal(first.learning, null, '학습값이 없으면 표시도 없다')
  const cat = first.category
  const samples = [...synth(cat, null, 'small', 10, 12), ...synth(cat, null, 'true', 10, 20)]
  const store = new Map([[LEARN_KEY, JSON.stringify({ schemaVersion: LEARN_SCHEMA_VERSION, samples, model: trainModel(samples, EASE_RULES) })]])
  const { texts, created } = await runContentInFakeDom(html, {}, {}, store)
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  // 학습값은 그대로 쓰지만 관리 칸(사용 중 표시·초기화 버튼)은 사용자에게 보이지 않아요.
  assert.ok(!texts.some((t) => t.includes('학습값 사용 중')) && !created.some((e) => e.textContent === '학습값 초기화'))
})

test('학습 표시: 웹 결과 화면(서버 렌더)에 학습값 사용 중 표시와 초기화 버튼이 있고, 없으면 나오지 않는다', () => {
  const clothing = { ...PRODUCTS['https://shop-a.example.com/goods/12345'], source: 'demo' }
  const samples = [...synth(clothing.category, null, 'small', 10, 12), ...synth(clothing.category, null, 'true', 10, 20)]
  const props = { product: clothing, profile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop }
  const withModel = textOf(render(WEB.ResultView, { ...props, learningModel: trainModel(samples, EASE_RULES), onResetLearning: noop }))
  assert.ok(withModel.includes('학습값 사용 중(샘플 20건)') && withModel.includes('학습값 초기화') && withModel.includes('이 브라우저에만 저장돼요'))
  const without = textOf(render(WEB.ResultView, props))
  assert.ok(!without.includes('학습값'))
})


// ---- 사이즈표 모음 DB (전부 직접 만든 가짜 데이터예요. 실제 쇼핑몰 데이터가 아니고 검색 점수의 정확도는 측정하지 않았어요) ----
const chartMemAdapter = (initial = {}) => {
  const m = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]))
  return {
    m,
    async get(k) { return m.has(k) ? JSON.parse(m.get(k)) : null },
    async set(k, v) { m.set(k, JSON.stringify(v)); return true },
    async remove(k) { m.delete(k) },
  }
}
const CHART = { unit: 'cm', headers: ['사이즈', '가슴단면'], rows: [['S', 50], ['M', 53]], measures: { S: { chest: 100 }, M: { chest: 106 } } }
const rec = (o = {}) => ({ brand: 'Nike', model: 'Nike Club Fleece Hoodie 후드 티셔츠', code: 'BV2654-010', category: 'top', gender: 'male', url: 'https://shop.example/p/1?utm=a#x', sizeChart: CHART, ...o })

test('사이즈표 DB: 정규화(대소문자·공백·특수문자)와 브랜드 별칭(한글/영문)', () => {
  assert.equal(normalizeText('  Club-Fleece_HOODIE!! '), 'club fleece hoodie')
  assert.equal(normalizeCode(' bv2654-010 '), 'BV2654010')
  assert.equal(brandKeyOfName('나이키'), brandKeyOfName('NIKE'))
  assert.equal(brandKeyOfName('뉴발란스'), brandKeyOfName('New  Balance'))
  assert.equal(brandKeyOfName('The North Face'), brandKeyOfName('노스페이스'))
  assert.notEqual(brandKeyOfName('나이키'), brandKeyOfName('아디다스'))
  assert.equal(brandKeyOfName(''), null)
  assert.ok(modelSimilarity(modelTokens('후드 티셔츠'), modelTokens('후드  티셔츠!')) === 1)
  assert.equal(modelSimilarity(modelTokens('모델 1000'), modelTokens('모델 2000')), 0.5, '숫자 토큰은 같아야만 겹쳐요')
})

await atest('사이즈표 DB: 한글 브랜드로 저장하고 영문 별칭으로 찾는다 (점수·근거 포함)', async () => {
  const db = createSizeChartDb(chartMemAdapter())
  await db.put(rec({ brand: '나이키' }))
  const r = await db.search({ brand: 'nike', model: 'club fleece hoodie' })
  assert.equal(r.length, 1)
  assert.ok(r[0].score >= 60 && r[0].score < 90)
  assert.ok(r[0].reasons.some((x) => x.includes('브랜드 일치')) && r[0].reasons.some((x) => x.includes('모델명 유사도')))
  assert.deepEqual(r[0].entry.sizeChart.rows, CHART.rows)
  assert.deepEqual(await db.search({}), [], '질의가 비면 빈 배열')
})

await atest('사이즈표 DB: 품번 정확 일치가 최고 점수, 유사 모델명은 그보다 낮다', async () => {
  const db = createSizeChartDb(chartMemAdapter())
  await db.put(rec({ url: 'https://shop.example/p/1' }))
  await db.put(rec({ model: 'Nike Club Fleece Hoodie Black', code: 'ZZ9999-001', url: 'https://shop.example/p/2' }))
  await db.put(rec({ brand: 'Adidas', model: '삼선 트랙 팬츠', code: 'AD1234', category: 'bottom', url: 'https://shop.example/p/3' }))
  const byCode = await db.search({ code: 'bv2654 010' })
  assert.equal(byCode.length, 1)
  assert.ok(byCode[0].score >= 90 && byCode[0].reasons[0] === '품번 정확 일치')
  const byModel = await db.search({ brand: '나이키', model: 'Nike Club Fleece Hoodie Black', category: 'top', gender: 'male' })
  assert.equal(byModel[0].entry.code, 'ZZ9999-001', '모델명이 더 가까운 쪽이 먼저')
  assert.ok(byModel.length === 2 && byModel[0].score > byModel[1].score)
  const both = await db.search({ brand: 'nike', model: 'Nike Club Fleece Hoodie Black', code: 'BV2654-010' })
  assert.equal(both[0].entry.code, 'BV2654-010', '품번 일치가 모델명 일치보다 앞')
  assert.ok(both[0].score > both[1].score)
  assert.ok(!(await db.search({ brand: 'nike', model: 'Club Fleece Hoodie' })).some((x) => x.entry.brandKey === brandKeyOfName('adidas')), '다른 브랜드·모델은 후보에서 빠짐')
})

await atest('사이즈표 DB: 카테고리·성별이 다르면 점수가 내려간다', async () => {
  const db = createSizeChartDb(chartMemAdapter())
  await db.put(rec({ url: 'https://shop.example/p/1', code: '' }))
  const q = { brand: 'nike', model: 'Club Fleece Hoodie' }
  const base = (await db.search({ ...q, category: 'top', gender: 'male' }))[0].score
  const catBad = await db.search({ ...q, category: 'shoes', gender: 'male' })
  const genBad = await db.search({ ...q, category: 'top', gender: 'female' })
  assert.ok(catBad[0].score <= base - 30, `카테고리 불일치 ${catBad[0].score} vs ${base}`)
  assert.ok(genBad[0].score <= base - 20, `성별 불일치 ${genBad[0].score} vs ${base}`)
  assert.ok(catBad[0].reasons.some((x) => x.includes('카테고리 불일치')) && genBad[0].reasons.some((x) => x.includes('성별 불일치')))
  // 품번이 맞아도 카테고리·성별이 다르면 같은 품번의 일치 상품보다 낮다
  await db.put(rec({ url: 'https://shop.example/p/9', code: 'KEEP-123', category: 'shoes', gender: 'female' }))
  const c = await db.search({ code: 'KEEP-123', category: 'top', gender: 'male' })
  assert.ok(c[0].score >= 90 && c[0].score < 100)
})

await atest('사이즈표 DB: 같은 상품(주소 또는 브랜드+품번)은 중복 저장하지 않고 갱신한다', async () => {
  const db = createSizeChartDb(chartMemAdapter())
  const a = await db.put(rec(), 1000)
  assert.deepEqual([a.saved, a.updated], [true, false])
  // 같은 주소(쿼리·해시만 다름) -> 갱신
  const b = await db.put(rec({ url: 'https://shop.example/p/1?other=1', sizeChart: { ...CHART, rows: [['S', 51], ['M', 54], ['L', 57]] } }), 2000)
  assert.deepEqual([b.saved, b.updated, b.total], [true, true, 1])
  // 주소가 달라도 브랜드(별칭)+품번이 같으면 같은 상품
  const c = await db.put(rec({ brand: '나이키', url: 'https://other.example/x', code: 'bv2654 010' }), 3000)
  assert.deepEqual([c.updated, c.total], [true, 1])
  const l = await db.list()
  assert.equal(l.length, 1)
  assert.equal(l[0].updatedAt, 3000)
  assert.equal(l[0].url, 'https://other.example/x', '주소는 쿼리 없이 저장')
  // 다른 상품은 따로
  await db.put(rec({ url: 'https://shop.example/p/2', code: 'OTHER1' }), 4000)
  assert.equal((await db.list()).length, 2)
})

await atest('사이즈표 DB: 건수·글자 수 상한을 넘으면 오래 갱신되지 않은 항목부터 정리한다', async () => {
  const db = createSizeChartDb(chartMemAdapter(), { limits: { maxEntries: 5 } })
  for (let i = 0; i < 8; i++) await db.put(rec({ url: `https://shop.example/p/${i}`, code: `C${i}XYZ`, model: `모델 ${i}` }), 1000 + i)
  const l = await db.list()
  assert.equal(l.length, 5)
  assert.deepEqual(l.map((e) => e.code), ['C7XYZ', 'C6XYZ', 'C5XYZ', 'C4XYZ', 'C3XYZ'], '가장 오래된 3건이 빠짐')
  const small = createSizeChartDb(chartMemAdapter(), { limits: { maxBytes: 1500 } })
  for (let i = 0; i < 10; i++) await small.put(rec({ url: `https://shop.example/p/${i}`, code: `C${i}XYZ` }), 1000 + i)
  const sl = await small.list()
  assert.ok(sl.length >= 1 && sl.length < 10 && sl[0].code === 'C9XYZ')
})

await atest('사이즈표 DB: 스키마 버전이 다르면 폐기하고, 비우기는 저장값을 지운다', async () => {
  const ad = chartMemAdapter({ [SIZE_CHART_DB_KEY]: { schemaVersion: SIZE_CHART_DB_VERSION + 1, entries: [{ id: 'x', sizeChart: CHART, model: 'old' }] } })
  const db = createSizeChartDb(ad)
  assert.deepEqual(await db.list(), [])
  assert.equal(ad.m.has(SIZE_CHART_DB_KEY), false, '버전이 다른 값은 저장소에서도 지움')
  await db.put(rec())
  assert.equal(ad.m.has(SIZE_CHART_DB_KEY), true)
  await db.clear()
  assert.equal(ad.m.has(SIZE_CHART_DB_KEY), false)
  assert.deepEqual(await db.search({ brand: 'nike', model: 'hoodie' }), [])
})

await atest('사이즈표 DB: 어댑터만 바꿔도 같은 인터페이스로 동작한다 (localStorage / chrome.storage / 직접 만든 어댑터)', async () => {
  const mem = new Map()
  const ls = localAdapter({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) })
  const area = { d: {}, get(k, cb) { cb({ [k]: this.d[k] }) }, set(o, cb) { Object.assign(this.d, JSON.parse(JSON.stringify(o))); cb() }, remove(k, cb) { delete this.d[k]; cb() } }
  const custom = (() => { const calls = []; const a = chartMemAdapter(); return { calls, get: (k) => (calls.push('get'), a.get(k)), set: (k, v) => (calls.push('set'), a.set(k, v)), remove: (k) => (calls.push('remove'), a.remove(k)) } })()
  for (const adapter of [ls, chromeAdapter(area, {}), custom]) {
    const db = createSizeChartDb(adapter)
    assert.deepEqual(Object.keys(db).sort(), ['clear', 'list', 'put', 'search'])
    assert.equal((await db.put(rec())).saved, true)
    assert.equal((await db.search({ code: 'BV2654-010' }))[0].score >= 90, true)
    await db.clear()
    assert.equal((await db.list()).length, 0)
  }
  assert.ok(mem.size === 0 && !('x' in area.d) && custom.calls.includes('set'))
})

test('사이즈표 DB: 사이즈표가 없거나 상품 단서가 없으면 저장 입력이 되지 않고, 후기·체형 필드는 버린다', () => {
  assert.equal(chartRecordFromProduct({ name: 'x', category: 'top', sizeChart: null }), null)
  assert.equal(toEntry(rec({ sizeChart: { rows: [] } })), null)
  assert.equal(toEntry({ sizeChart: CHART }), null, '주소·품번·모델명이 없음')
  const withExtra = chartRecordFromProduct({ name: '재킷', category: 'outer', url: 'https://shop.example/p/5', reviews: [{ text: 'SECRETREVIEW' }], height: 175, sizeChart: CHART, targetGender: { gender: 'male' } })
  // 저장 시각을 고정해요. 현재 시각의 숫자에 175가 들어가면 값이 새지 않아도 실패해요
  const e = toEntry({ ...withExtra, reviews: [{ text: 'SECRETREVIEW' }], profile: { height: 175 } }, 1000)
  const json = JSON.stringify(e)
  assert.ok(!json.includes('SECRETREVIEW') && !json.includes('175') && !/reviews|profile/.test(json))
  assert.equal(e.gender, 'male')
})

test('가짜 HTML: JSON-LD Product의 브랜드와 품번을 사이즈표 모음용으로 읽는다 (학습의 brand와는 별개)', () => {
  const ld = '<script type="application/ld+json">{"@type":"Product","name":"x","brand":{"name":"스투시"},"mpn":"ST-1234"}</script>'
  const p = parsePage(fakeDocument(wrapBody(ld + chartTable(OPTION_LIST_LABELS()))), 'https://shop.example/products/7')
  assert.deepEqual([p.chartBrand, p.chartCode], ['스투시', 'ST-1234'])
  assert.equal(p.brand, undefined)
  const none = parsePage(fakeDocument(wrapBody(chartTable(OPTION_LIST_LABELS()))), 'https://shop.example/products/7')
  assert.deepEqual([none.chartBrand, none.chartCode], ['', ''])
})

await atest('사이즈표 DB: 확장(가짜 DOM, vm)이 사이즈표를 읽은 상품만 저장하고 후기 글은 저장하지 않는다', async () => {
  const html = VIEW_HTML(chartTable(OPTION_LIST_LABELS()))
  const store = new Map()
  const { texts, created } = await runContentInFakeDom(html, {}, {}, store)
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  assert.ok(store.has(SIZE_CHART_DB_KEY), '사이즈표를 읽었으니 저장')
  const saved = JSON.parse(store.get(SIZE_CHART_DB_KEY))
  assert.equal(saved.schemaVersion, SIZE_CHART_DB_VERSION)
  assert.equal(saved.entries.length, 1)
  assert.deepEqual(saved.entries[0].sizeChart.headers.slice(1), ['총장', '어깨', '가슴', '소매'])
  const raw = store.get(SIZE_CHART_DB_KEY)
  for (const piece of ['ZQOTHER', '소재가 부드럽고', 'onerror', '"height"', '"weight"']) assert.ok(!raw.includes(piece), piece)
  assert.ok(!created.some((e) => e.textContent === '사이즈표 모음 비우기'), '관리 버튼은 카드에 보이지 않아요(웹 사이즈표 탭에서 관리)')
  // 사이즈표를 못 읽은 상품은 저장하지 않고 버튼도 없다
  const noChartStore = new Map()
  const nc = await runContentInFakeDom(wrapBody(NOCHART_HTML), {}, {}, noChartStore)
  assert.equal(noChartStore.has(SIZE_CHART_DB_KEY), false)
  assert.ok(!nc.created.some((e) => e.textContent === '사이즈표 모음 비우기'))
})

test('사이즈표 DB: 웹 화면(서버 렌더)에 목록·점수 근거·저장 위치 안내·비우기 버튼이 있다', async () => {
  const db = createSizeChartDb(chartMemAdapter())
  await db.put(rec({ brand: '나이키' }), 1000)
  const entries = await db.list()
  const html = render(WEB.SizeChartLibrary, { db, initialEntries: entries, onBack: noop })
  const text = textOf(html)
  assert.ok(text.includes('사이즈표 모음 1') && text.includes('Nike Club Fleece Hoodie') && text.includes('BV2654-010'))
  assert.ok(text.includes('사이즈표 모음 비우기') && text.includes('검색'))
  assert.ok(!text.includes('아직 저장된 사이즈표가 없어요'))
  const empty = textOf(render(WEB.SizeChartLibrary, { db, initialEntries: [], onBack: noop }))
  assert.ok(empty.includes('아직 저장된 사이즈표가 없어요'))
  assert.ok(/<button[^>]*disabled[^>]*>사이즈표 모음 비우기/.test(render(WEB.SizeChartLibrary, { db, initialEntries: [], onBack: noop })))
})

// ---- 브랜드 지역 · 사이즈 체계 · 지역 오프셋 · 자세한 근거 (모두 직접 만든 가짜 입력이에요. 실제 사이트/규격 원문 확인이나 정확도 측정이 아니에요) ----
test('브랜드 지역: 근거별로 점수를 합산하고, 근거가 없거나 엇갈리면 unknown', () => {
  const kinds = (r) => r.evidence.map((e) => e.kind)
  const dict = classifyBrandRegion({ brand: '유니클로' })
  assert.deepEqual([dict.region, kinds(dict)], ['jp', ['brandDict']])
  assert.equal(dict.estimated, true)
  assert.equal(classifyBrandRegion({ name: 'Nike Club Fleece Hoodie' }).region, 'us', '브랜드 칸이 비면 상품명 앞쪽 별칭')
  assert.equal(classifyBrandRegion({ originLabel: '일본 브랜드' }).region, 'jp')
  assert.equal(classifyBrandRegion({ optionLabels: ['US 8', 'US 9'] }).region, 'us')
  assert.equal(classifyBrandRegion({ optionLabels: ['JP 26', 'JP 27'] }).region, 'jp')
  assert.equal(classifyBrandRegion({ optionLabels: ['EU 40', 'EU 41'] }).region, 'eu')
  assert.equal(classifyBrandRegion({ optionLabels: ['250', '260', '270'] }).evidence[0].kind, 'sizeNotation')
  assert.equal(classifyBrandRegion({ priceCurrency: 'jpy', url: 'https://shop.example/p/1' }).evidence[0].kind, 'currency')
  const both = classifyBrandRegion({ priceCurrency: 'JPY', url: 'https://item.example.co.jp/p/1' })
  assert.deepEqual([both.region, both.scores.jp], ['jp', REGION_SCORE.currency + REGION_SCORE.domain])
  assert.equal(classifyBrandRegion({ priceText: '12,000엔' }).evidence[0].region, 'jp')
  // 합산: 브랜드 사전(미국 3) + 사이즈 표기(미국 2) → 미국, 근거 2개
  const sum = classifyBrandRegion({ brand: 'Nike', optionLabels: ['US 9'] })
  assert.deepEqual([sum.region, sum.scores.us, sum.evidence.length, sum.confidence], ['us', 5, 2, 'high'])
  // 근거 없음 / 약한 근거 하나(도메인만) / 동점 → unknown
  const none = classifyBrandRegion({ brand: '무명브랜드', name: '아무 상품', url: 'https://shop.example/p/1' })
  assert.deepEqual([none.region, none.evidence.length], ['unknown', 0])
  assert.equal(classifyBrandRegion({}).region, 'unknown')
  assert.equal(classifyBrandRegion({ url: 'https://shop.example.co.kr/p/1' }).region, 'unknown', '도메인만으로는 판단하지 않아요')
  assert.equal(classifyBrandRegion({ brand: 'Nike', originLabel: '일본 브랜드' }).region, 'jp', '쇼핑몰 표시가 사전보다 높은 점수')
  assert.equal(classifyBrandRegion({ brand: 'Nike', priceCurrency: 'JPY', optionLabels: ['JP 26'], originLabel: '' }).region, 'unknown', '3점 대 3점이면 판단하지 않아요')
  // 사전의 모든 항목은 추정 표시를 달고 있어요
  assert.ok(Object.values(BRAND_REGION_DICT).every((v) => v.estimated === true))
})

test('브랜드 지역: 화면 한 줄에 (추정)과 근거가 들어가고, 키는 판단 못 하면 null', () => {
  const line = regionLine(classifyBrandRegion({ brand: '유니클로', url: 'https://www.uniqlo.co.jp/p/1' }))
  assert.ok(line.startsWith('브랜드 지역: 일본(추정) 근거: ') && line.includes('브랜드 사전(추정)') && line.includes('도메인'), line)
  assert.ok(regionLine(classifyBrandRegion({})).includes('알 수 없음'))
  assert.equal(regionKeyOf({ brand: 'Nike' }), 'us')
  assert.equal(regionKeyOf({ brand: '무명' }), null)
  assert.ok(REGION_HYPOTHESIS_NOTE.includes('검증 전 가설') && !/\d+\s*cm/.test(REGION_HYPOTHESIS_NOTE), '가설 문구에 고정 수치가 없다')
})

test('사이즈 체계 변환표: 모든 값에 근사/출처 확인 필요 플래그가 있고, 없는 값은 만들지 않는다', () => {
  const kr = representativeMeasure({ category: 'top', gender: 'male', label: '100' })
  assert.deepEqual(kr.measures, { chest: 100 })
  assert.deepEqual([kr.approximate, kr.needsSource, kr.flag], [true, true, SIZE_SYSTEM_FLAG])
  assert.equal(SIZE_SYSTEM_FLAG, '근사/출처 확인 필요')
  assert.equal(representativeMeasure({ category: 'top', gender: null, label: '100' }), null, '성별을 모르면 숫자 호칭을 풀지 않는다')
  assert.equal(representativeMeasure({ category: 'top', gender: 'female', label: '100' }), null)
  assert.equal(representativeMeasure({ category: 'top', gender: 'male', label: 'M' }), null, '알파벳은 근거를 확인하지 못해 비워 둔다')
  assert.equal(representativeMeasure({ category: 'top', gender: 'male', label: '97' }), null)
  assert.deepEqual(representativeMeasure({ category: 'bottom', label: '30' }).measures, { waist: 76.2 })
  assert.deepEqual(representativeMeasure({ category: 'shoes', label: '260' }).measures, { footLength: 260 })
  assert.ok([representativeMeasure({ category: 'bottom', label: '30' }), representativeMeasure({ category: 'shoes', label: '260' })].every((m) => m.approximate && m.needsSource && m.flag === SIZE_SYSTEM_FLAG))
  const hint = sizeSystemHint({ category: 'top', gender: 'male', optionLabels: ['95', '100', '100', 'XL'] })
  assert.deepEqual(hint.lines.length, 2)
  assert.ok(hint.title.includes(SIZE_SYSTEM_FLAG) && hint.note.includes('추천 계산에는 쓰지 않았어요'))
  assert.equal(sizeSystemHint({ category: 'top', gender: 'male', optionLabels: ['S', 'M'] }), null)
  assert.ok(readFileSync(resolvePath(import.meta.dirname, '../docs/사이즈체계_출처확인.md'), 'utf8').includes('확인 TODO'), '출처 확인 문서가 있다')
})

test('지역 오프셋: 같은 지역 표본이 충분하면 모델에 쌓이고, 부족하면 0, 브랜드 오프셋이 있으면 브랜드가 우선', () => {
  const reg = (region, n, tag, label = 'small') => Array.from({ length: n }, (_, i) => ({ id: `r-${region}-${tag}${i}`, cat: 'top', brand: `${tag}${i % 10}`, region, label, w: 1, e: { chest: 10 }, d: 20000 }))
  const few = trainModel(reg('us', LEARN.regionMin - 1, 'f'), EASE_RULES)
  assert.equal(few.regions, undefined, '표본이 모자라면 지역 오프셋을 만들지 않는다')
  assert.equal(resolveLearned(few, 'top', null, 'us').offset, 0)
  const some = trainModel(reg('us', 10, 'a'), EASE_RULES)
  const many = trainModel(reg('us', 60, 'b'), EASE_RULES)
  const o10 = some.regions.top.us.offset
  const o60 = many.regions.top.us.offset
  assert.ok(o10 > 0 && o60 > o10 && o60 <= LEARN.maxRegionOffset, `0 < ${o10} < ${o60} <= ${LEARN.maxRegionOffset}`)
  const r = resolveLearned(many, 'top', 'nobrand', 'us')
  assert.deepEqual([r.offset, r.offsetSource, r.regionSamples], [o60, 'region', 60])
  assert.deepEqual([resolveLearned(many, 'top', null, 'jp').offset, resolveLearned(many, 'top', null, null).offset], [0, 0], '다른 지역·지역 모름은 보정 0')
  assert.equal(resolveLearned(many, 'bottom', null, 'us').offset, 0, '다른 종류에는 적용 안 됨')
  // 브랜드 오프셋(3건 이상 브랜드)이 있으면 지역 값을 더하지 않고 브랜드 값을 쓴다
  const mixed = trainModel([...reg('us', 30, 'c'), ...synth('top', 'zbrand', 'true', 6, 8, 20000, 'zb').map((x) => ({ ...x, region: 'us' }))], EASE_RULES)
  const m = resolveLearned(mixed, 'top', 'zbrand', 'us')
  assert.equal(m.offset, m.brandOffset)
  assert.notEqual(m.offset, m.regionOffset)
  assert.ok(m.regionOffset > 0, '지역 값은 따로 계산돼 있다')
  // 지역을 모르는 샘플은 지역 집계에 들어가지 않는다
  assert.equal(trainModel(synth('top', 'q', 'small', 30, 14), EASE_RULES).regions, undefined)
})

await atest('지역 오프셋: 샘플에 지역이 담기고, 지역 학습값이 같은 지역 상품의 판정만 바꾼다 (되돌리면 실패)', async () => {
  const withNike = toSamples(lrnProduct({ brand: 'Nike' }))
  assert.ok(withNike.length > 0 && withNike.every((x) => x.region === 'us'))
  assert.ok(toSamples(lrnProduct()).every((x) => !('region' in x)), '지역을 모르면 담지 않는다')
  const model = trainModel(Array.from({ length: 40 }, (_, i) => ({ id: `u${i}`, cat: 'top', brand: `b${i % 20}`, region: 'us', label: 'small', w: 1, e: { chest: 16 }, d: 20000 })), EASE_RULES)
  const us = generateFitComment(profile, lrnProduct({ brand: 'Nike', url: '' }), {}, model)
  const none = generateFitComment(profile, lrnProduct({ brand: '무명', url: 'https://shop.example/p/1' }), {}, model)
  const baseline = generateFitComment(profile, lrnProduct({ brand: 'Nike', url: '' }), {}, null)
  assert.equal(us.evidence.offsetSource, 'region')
  assert.ok(us.evidence.offsetValue > 0)
  assert.equal(none.evidence.offsetSource, null)
  assert.equal(none.evidence.offsetValue, 0)
  assert.notEqual(us.perSize.map((p) => p.score).join(), none.perSize.map((p) => p.score).join(), '같은 지역 상품만 점수가 달라진다')
  assert.equal(baseline.evidence.offsetSource, null)
  assert.equal(us.regionInfo.region, 'us')
})

await atest('자세한 근거 줄: 후기 건수·제외, 학습값 샘플 수, 브랜드/지역 보정, 부위별 여유분, 브랜드 지역이 나오고 정확도처럼 보이는 문구는 없다', async () => {
  const model = trainModel([...synth('top', null, 'small', 10, 12), ...synth('top', null, 'true', 10, 20)], EASE_RULES)
  const base = lrnProduct()
  const bad = { gender: 'male', height: 300, weight: 70, size: 'M', fit: 'small', text: '불가능한 키' }
  const r = generateFitComment(profile, { ...base, brand: 'Nike', reviews: [...base.reviews, bad] }, {}, model)
  const d = describeEvidence(r.evidence, r.confidence).details
  const all = d.join('\n')
  assert.ok(d.some((l) => l.startsWith('후기 근거: 불러온 후기 21건 중 이상치 제외 1건')), all)
  assert.ok(d.includes('학습값: 사용(이 종류 샘플 20건, 이 브라우저에 모은 후기 기준)'), all)
  assert.ok(d.some((l) => l.startsWith('브랜드·지역 보정: 없음(0cm')), all)
  assert.ok(d.some((l) => l.startsWith('브랜드 지역: 미국(추정) 근거: ')), all)
  assert.ok(d.some((l) => l.startsWith('부위별 여유분 판정: ') && /가슴 \+?-?\d/.test(l)), all)
  assert.ok(!d.some((x) => x.includes('센 값이고')), '반복 고지 줄은 빼요')
  assert.ok(!/정확도 \d|\d+\s*%\s*정확/.test(all))
  // 학습값이 없으면 학습 줄은 나오지 않고 후기·부위·지역 줄은 나온다
  const plain = describeEvidence(generateFitComment(profile, base, {}, null).evidence, 'low').details.join('\n')
  assert.ok(plain.includes('후기 근거') && plain.includes('부위별 여유분 판정') && !plain.includes('학습값'))
  assert.deepEqual(describeEvidence({}, 'low').details, [])
})

await atest('지역·근거 표시: 확장 카드(가짜 DOM, vm)에 브랜드 지역(추정)과 자세한 근거가 나오고, 사이즈표가 없으면 변환표 참고값이 플래그와 함께 나온다', async () => {
  const ld = '<script type="application/ld+json">{"@type":"Product","name":"x","brand":{"name":"나이키"},"offers":{"priceCurrency":"USD"}}</script>'
  const { texts } = await runContentInFakeDom(wrapBody(ld + VIEW_HTML(chartTable(OPTION_LIST_LABELS()))))
  assert.ok(!texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  assert.ok(texts.includes('브랜드 지역') && texts.some((t) => t.startsWith('미국(추정) 근거: ') && t.includes('브랜드 사전(추정)') && t.includes('통화 USD')), '지역 근거 줄')
  assert.ok(texts.includes('추천에 쓰인 근거 (자세히)'))
  assert.ok(texts.includes('후기 근거') && texts.some((t) => t.startsWith('불러온 후기 ')))
  assert.ok(texts.includes('부위별 여유분 판정'))
  assert.ok(!texts.some((t) => t.includes('검증 전 가설')), '가설 긴 안내는 카드에서 뺐어요(지역 줄의 "(추정)"으로 충분)')
  const unknown = await runContentInFakeDom(VIEW_HTML(chartTable(OPTION_LIST_LABELS())))
  assert.ok(unknown.texts.some((t) => t.startsWith('알 수 없음')), '근거가 없으면 알 수 없음')
  // 판단 결과 자체는 analyzePage에도 담겨요
  const out = analyzePage(fakeDocument(wrapBody(ld + VIEW_HTML(chartTable(OPTION_LIST_LABELS())))), 'https://shop.example/products/1', buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular' }).profile, '0.1.0')
  assert.equal(out.regionInfo.region, 'us')
  assert.ok(out.details.length >= 3)
})

test('지역·근거 표시: 웹 결과 화면(서버 렌더)에 브랜드 지역(추정)·자세한 근거·가설 안내가 나오고, 사이즈표가 없으면 변환표 참고값이 나온다', () => {
  const clothing = { ...PRODUCTS['https://shop-a.example.com/goods/12345'], source: 'demo', brand: 'Nike' }
  const props = { product: clothing, profile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop }
  const text = textOf(render(WEB.ResultView, props))
  assert.ok(text.includes('브랜드 지역: 미국(추정) 근거: 브랜드 사전(추정): 미국'), '지역 줄')
  assert.ok(text.includes('후기 근거: 불러온 후기') && text.includes('부위별 여유분 판정:'))
  assert.ok(!text.includes('검증 전 가설'), '가설 긴 안내는 결과 화면에서 뺐어요')
  const noChart = textOf(render(WEB.FitComment, { result: generateFitComment(profile, { name: '셔츠', category: 'top', optionLabels: ['95', '100'], reviews: [], sizeChart: null, targetGender: { gender: 'male' } }, {}, null) }))
  assert.ok(noChart.includes('사이즈 표기 참고값(근사/출처 확인 필요)') && noChart.includes('100 → 가슴둘레 호칭 약 100cm'))
})

import { reviewBodyEstimate } from '../src/lib/reviewBodyEstimate.js'

test('후기 추정: 내 체형과 가장 비슷한 후기 한 건의 역산값을 그대로 쓰고, 직접 잰 부위는 건드리지 않고, 어깨·기장도 후기로 역산한다 (가짜 데이터)', () => {
  const chart = { L: { shoulder: 48, chest: 108 }, M: { shoulder: 46, chest: 100 } }
  const base = { shoulder: 45.5, chest: 97.5, topLength: 68 }
  const run = (reviews, measured = new Set(), measuresOf = (s) => chart[s]) => reviewBodyEstimate({ values: base, measured, reviews, measuresOf, rules: EASE_RULES })
  // 정사이즈 가슴 둘레 여유 (4+8)/2=6 → L(108) 역산 102. 후기 1건만 있어도 그 값을 써요.
  assert.equal(run([{ size: 'L', fit: 'true', similarity: 100 }]).values.chest, 102)
  // 여러 건이면 유사도가 가장 높은 한 건: M(100)-6=94이 아니라 L(108)-6=102 (유사도 90 vs 70)
  const r = run([{ size: 'M', fit: 'true', similarity: 70 }, { size: 'L', fit: 'true', similarity: 90 }])
  assert.equal(r.values.chest, 102)
  assert.equal(r.reviewParts.chest.n, 2)
  assert.equal(r.reviewParts.chest.similarity, 90)
  const measured = run([{ size: 'L', fit: 'true', similarity: 100 }], new Set(['chest']))
  assert.equal(measured.values.chest, 97.5, '직접 잰 가슴은 그대로')
  assert.ok(!measured.reviewParts.chest)
  // '작아요'는 더 큰 몸으로 역산해요
  assert.ok(run([{ size: 'L', fit: 'small', similarity: 100 }]).values.chest > 102)
  // 어깨·기장도 후기로 역산해요: L(어깨 48, 총장 72)을 정사이즈로 샀다면 어깨는 48-3=45, 기장은 72-0=72
  const all = run([{ size: 'L', fit: 'true', similarity: 100 }], new Set(), () => ({ shoulder: 48, chest: 108, topLength: 72 }))
  assert.equal(all.values.shoulder, 45)
  assert.equal(all.values.topLength, 72)
  assert.ok(all.reviewParts.shoulder && all.reviewParts.topLength)
})

test('단계형 추천: 키·몸무게만이면 비슷한 체형 후기 2건을 우선하고, 가슴을 직접 재면 실측 비교를 우선한다 (가짜 데이터)', () => {
  const product = {
    name: '스웻셔츠', mall: 'shop', category: 'top',
    sizeChart: { measures: { M: { shoulder: 47, chest: 104 }, L: { shoulder: 49, chest: 112 } } },
    reviews: [
      { id: 1, nick: 'a', rating: 5, text: '정사이즈', gender: 'male', height: 175, weight: 70, size: 'L', fit: 'true' },
      { id: 2, nick: 'b', rating: 5, text: '정사이즈', gender: 'male', height: 176, weight: 70, size: 'L', fit: 'true' },
    ],
    notes: [],
  }
  const simple = { gender: 'male', height: 175, weight: 70, preferredFit: 'regular', usual: { top: '', bottom: '' }, measurements: {} }
  const r = generateFitComment(simple, product)
  assert.equal(r.detailed, false)
  assert.equal(r.recommendedSize, 'L', '키·몸무게만이면 후기 우선')
  assert.ok(r.reviewParts.chest, '가슴은 후기로 보정')
  assert.ok(r.note.includes('비슷한 체형 후기를 우선'))
  const cmp = compareSizes({ chart: product.sizeChart, bodyValues: r.bodyValues, measured: r.measured, category: 'top', reviewParts: r.reviewParts })
  assert.equal(cmp.sizes[0].rows.find((x) => x.part === 'chest').bodyKind, 'review', '비교 표에 (후기 추정)')
  const det = generateFitComment({ ...simple, measurements: { chest: 96 } }, product)
  assert.equal(det.detailed, true)
  assert.equal(det.recommendedSize, 'M', '가슴을 재면 실측 비교 우선')
  assert.equal(det.bodyValues.chest, 96)
})


// ---- 중고 판매글 분석 (번개장터·후르츠패밀리). 아래 글·HTML은 전부 직접 만든 가짜예요. 실제 사이트에서 확인한 것이 아니에요 ----
const usedProfile = buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular' }).profile
const U_TITLE = '[M] 나이키 Club Fleece Hoodie 후드 티셔츠'

test('중고 판매글 파서: 오버사이즈 어깨(68)와 어깨선 기준이 아닌 소매 길이(89=화장)도 읽는다', () => {
  const r = parseListingText('Maison Margiela 소매 배색 포인트 니트\n총장(상의)\n56 cm\n어깨 너비\n68 cm\n가슴 단면\n64 cm\n소매 길이\n89 cm', { title: 'Maison Margiela 소매 배색 포인트 니트' })
  assert.equal(r.counts.droppedCount, 0)
  assert.ok(r.counts.measureCount === 4, JSON.stringify(r.counts))
})

test('옷장 상품 보기 주소: 후기 전체보기에서 보내도 상품 메인 주소로 저장된다', () => {
  const env = (url) => sanitizeItem({ product: { name: '니트', mall: 'musinsa.com', category: 'top', url }, size: 'M', measures: { chest: 100 }, verdicts: [] })
  assert.equal(env('https://www.musinsa.com/review/goods/1234567?sort=new').product.url, 'https://www.musinsa.com/products/1234567')
  assert.equal(env('https://www.musinsa.com/products/1234567').product.url, 'https://www.musinsa.com/products/1234567')
})

test('서버가 사이즈표를 못 읽은 상품: 직접 붙여넣은 사이즈표로 판정한다', () => {
  const chart = buildSizeChart(manualChartRows('어깨 가슴 총장', 'M 46 106 68\nL 48 112 70\n잘못된 줄'), 'top')
  assert.ok(chart && chart.rows.length === 2)
  const base = { url: 'https://shop.example/p/9', source: 'live', name: '셔츠', category: 'top', sizeChart: null, reviews: [], notes: [] }
  const before = generateFitComment(profile, base)
  const after = generateFitComment(profile, { ...base, sizeChart: chart })
  assert.equal(before.perSize.length, 0)
  assert.ok(after.perSize.length === 2 && ['M', 'L'].includes(after.recommendedSize))
  assert.deepEqual(manualChartRows('어깨 가슴', 'M 1'), []) // 개수가 안 맞는 줄은 버려요
})

test('사이즈표 열 이름: 총길이·상의길이·옷길이도 옷 총장으로 읽어 어깨·가슴·팔길이와 함께 반영한다', () => {
  for (const h of ['총길이', '총 길이', '상의길이', '옷길이', '총기장', '총장']) {
    const c = buildSizeChart([[['사이즈', '어깨', '가슴', '팔길이', h], ['M', '57', '58', '62', '71'], ['L', '59', '60', '63', '73']]], 'top')
    assert.deepEqual(c.measures.M, { shoulder: 57, chest: 116, arm: 62, topLength: 71 }, h)
  }
})

test('후기 전체보기 주소(쿼리 포함)는 상품 메인 주소로 바뀐다', () => {
  assert.equal(productUrlOfReviewPage('https://www.musinsa.com/review/goods/996501?gf=A'), 'https://www.musinsa.com/products/996501')
  assert.equal(productUrlOfReviewPage('https://www.musinsa.com/products/996501'), null)
})

test('판정 보정: 브랜드 오프셋은 폭 부위에만, 80cm 넘는 소매는 화장으로 환산', () => {
  const body = { chest: 105.6, topLength: 73.8, arm: 62 }
  const m = { chest: 122, topLength: 68.5, arm: 62 }
  const plain = partVerdicts(body, m, 'top', {}, null)
  const shifted = partVerdicts(body, m, 'top', {}, { offset: 8, rules: {} })
  const by = (r, k) => r.find((x) => x.part === k)
  assert.equal(by(shifted, 'topLength').verdict, by(plain, 'topLength').verdict, '브랜드 오프셋이 기장 판정을 밀면 안 돼요')
  assert.equal(by(shifted, 'arm').level, by(plain, 'arm').level)
  assert.equal(by(shifted, 'chest').verdict, by(plain, 'chest').verdict, '보정이 라벨을 밀면 안 돼요')
  const c = buildSizeChart([[['사이즈', '어깨', '가슴', '소매길이'], ['M', '50', '61', '91']]], 'top')
  assert.equal(c.measures.M.arm, 66, '91 - 어깨 50/2')
})

test('중고 가격 비교: 새 상품 최저가와 견준 문장', () => {
  assert.match(usedVsNewText(60000, 100000), /약 40% 저렴/)
  assert.match(usedVsNewText(120000, 100000), /비싸요/)
  assert.equal(usedVsNewText(0, 100000), '')
})

test('중고 분석 → 옷장 항목: 판매 사이즈·실측·판정이 담기고, 주소가 없으면 겹치지 않는 가짜 주소, 판정 없거나 신발이면 담지 않는다', () => {
  const prof = { gender: 'male', height: 175, weight: 70, preferredFit: 'regular', shape: {} }
  const r = analyzeUsedListing({ title: '[L] 나이키 후드티', text: '[L] 나이키 후드티\n가슴단면 55 총장 70 어깨 47 소매 60', photos: ['https://img.example/a.jpg'] }, prof)
  const a = usedWardrobeItem(r, { profile: prof, now: 1 })
  const b = usedWardrobeItem(r, { profile: prof, now: 2 })
  assert.equal(a.size, 'L')
  assert.equal(a.product.category, 'top')
  assert.equal(a.measures.chest, 110)
  assert.ok(a.verdicts.length >= 3 && a.verdicts.every((v) => v.key && v.label && v.verdict))
  assert.ok(a.product.url.startsWith('used:') && a.product.url !== b.product.url)
  assert.equal(a.product.image, 'https://img.example/a.jpg')
  assert.equal(usedWardrobeItem(r, { url: 'https://m.bunjang.co.kr/products/1' }).product.url, 'https://m.bunjang.co.kr/products/1')
  assert.ok(usedWardrobeItem(r, { url: 'javascript:alert(1)' }).product.url.startsWith('used:'))
  assert.equal(usedWardrobeItem(analyzeUsedListing({ title: '그냥 옷', text: '그냥 옷' }, prof)), null)
  assert.equal(JSON.stringify(a).includes('나이키 후드티\n'), false) // 판매글 본문은 저장하지 않아요
  const env = buildUsedExportEnvelope(r, { url: 'https://m.bunjang.co.kr/products/1' })
  assert.equal(env.item.size, 'L')
  assert.equal(env.item.product.url, 'https://m.bunjang.co.kr/products/1')
  assert.equal(parseImportText(JSON.stringify(env)).ok, true) // 웹 옷장 가져오기를 통과해요
})

test('중고 판매글 파서: 사이즈 표기(알파벳·숫자·FREE·신발 mm·허리 인치)와 브랜드·모델·품번을 읽는다', () => {
  const a = parseListingText('사이즈: L\n품번: BV2654-010', { title: '나이키 Club Fleece 후드 L' })
  assert.deepEqual(a.sizes.map((x) => x.label), ['L'])
  assert.equal(a.brand.key, 'nike')
  assert.equal(a.code, 'BV2654-010')
  assert.ok(a.model.includes('Club Fleece') && !/\bL$/.test(a.model))
  assert.deepEqual(parseListingText('셔츠 100사이즈').sizes.map((x) => [x.label, x.kind]), [['100', 'kr-top']])
  assert.deepEqual(parseListingText('프리사이즈 FREE size 가디건').sizes.map((x) => x.label), ['FREE'])
  const shoe = parseListingText('뉴발란스 530 270mm 새상품', { title: '뉴발란스 530 270' })
  assert.equal(shoe.category, 'shoes')
  assert.ok(shoe.sizes.some((x) => x.label === '270' && x.kind === 'mm'))
  const jeans = parseListingText('리바이스 501 청바지 W32 허리 40 허벅지 30')
  assert.ok(jeans.sizes.some((x) => x.label === '32' && x.kind === 'inch') && jeans.category === 'bottom')
  assert.ok(!parseListingText('S급 상태 좋아요 직거래').sizes.length, 'S급은 사이즈가 아니라 상태')
  assert.equal(parseListingText('번호: 없음').code, '')
})

test('중고 판매글 파서: 실측 줄(가슴·총장·어깨·소매), 단면이면 ×2, cm 생략, 둘레는 그대로', () => {
  const p = parseListingText('가슴단면 55cm 총장 70 어깨 47 소매 60', { title: '후드 티셔츠' }).measuresBySize.default
  assert.equal(p.chest.cm, 110)
  assert.equal(p.chest.kind, 'section')
  assert.equal(p.topLength.cm, 70, 'cm 생략도 읽어요')
  assert.equal(p.shoulder.cm, 47)
  assert.equal(p.arm.cm, 60)
  const circ = parseListingText('가슴둘레 108 어깨 46', { title: '셔츠' }).measuresBySize.default
  assert.equal(circ.chest.cm, 108)
  assert.equal(circ.chest.kind, 'circ')
  const trail = parseListingText('가슴 55(단면) 총장 70', { title: '티셔츠' }).measuresBySize.default
  assert.equal(trail.chest.cm, 110, '뒤에 붙은 (단면)도 인식')
  const bare = parseListingText('단면 55 총장 70', { title: '맨투맨' }).measuresBySize.default
  assert.equal(bare.chest.cm, 110)
  assert.equal(bare.chest.inferred, true, '부위 없는 단면은 가슴으로 짐작한 값이라 표시')
  const bottom = parseListingText('허리 40 밑위 30 허벅지 30 총장 100', { title: '청바지' }).measuresBySize.default
  assert.equal(bottom.waist.cm, 80)
  assert.equal(bottom.thigh.cm, 60)
  assert.equal(bottom.rise.cm, 30)
  assert.equal(bottom.inseam.cm, 100)
  assert.equal(parseListingText('허리 30인치', { title: '청바지' }).measuresBySize.default.waist.cm, 76.2)
})

test('중고 판매글 파서: 비현실적인 값은 버리고 단면/둘레가 애매한 값도 버리며 건수를 센다', () => {
  const r = parseListingText('가슴 5 어깨 200 소매 999 총장 3 허리 72 가슴단면 55', { title: '티셔츠' })
  const d = r.measuresBySize.default
  assert.deepEqual(Object.keys(d).sort(), ['chest', 'waist'].sort())
  assert.equal(d.chest.cm, 110)
  assert.equal(d.waist.cm, 72, '72는 허리 둘레로만 가능한 값')
  assert.ok(r.counts.droppedCount >= 4)
  const amb = parseListingText('가슴 72', { title: '티셔츠' })
  assert.deepEqual(amb.measuresBySize, {}, '72는 단면(×2=144)일 수도 둘레일 수도 있어 쓰지 않아요')
  assert.equal(amb.counts.ambiguousCount, 1)
  assert.deepEqual(parseListingText('상품 가격 100 제품 55', { title: '티셔츠' }).measuresBySize, {}, '상품·제품의 "품"은 가슴으로 읽지 않아요')
})

test('중고 판매글 파서: 사이즈별 실측(M: …, L: …)은 사이즈별로 나눠 읽는다', () => {
  const r = parseListingText('M 가슴 55 총장 70\nL 가슴 58 총장 72', { title: '후드 티셔츠' })
  assert.deepEqual(r.namedSizes, ['M', 'L'])
  assert.equal(r.measuresBySize.M.chest.cm, 110)
  assert.equal(r.measuresBySize.L.chest.cm, 116)
  assert.equal(r.measuresBySize.L.topLength.cm, 72)
})

const dbWith = async (...recs) => {
  const db = createSizeChartDb(chartMemAdapter())
  for (const r of recs) await db.put(r)
  return db
}

test('중고 분석 판정 규칙: 핵심 부위가 없으면 판정하지 않고, 선호 핏에 따라 타이트/넉넉을 다르게 본다', () => {
  assert.equal(usedVerdictFrom([], 'regular'), null)
  assert.equal(usedVerdictFrom([{ part: 'topLength', level: 0 }], 'regular'), null, '총장만으로는 판정 안 함')
  assert.equal(usedVerdictFrom([{ part: 'chest', level: 0 }], 'regular'), 'small')
  assert.equal(usedVerdictFrom([{ part: 'chest', level: 1 }], 'regular'), 'small')
  assert.equal(usedVerdictFrom([{ part: 'chest', level: 1 }], 'slim'), 'fit')
  assert.equal(usedVerdictFrom([{ part: 'chest', level: 4 }], 'regular'), 'large')
  assert.equal(usedVerdictFrom([{ part: 'chest', level: 4 }], 'relaxed'), 'fit')
  assert.equal(usedVerdictFrom([{ part: 'chest', level: 2 }, { part: 'shoulder', level: 3 }], 'regular'), 'fit')
})

await atest('중고 분석 우선순위 1: 판매글 실측이 있으면 사이즈표 DB가 있어도 실측을 쓴다 (후기 없음 카드)', async () => {
  const db = await dbWith(rec({ brand: '나이키', model: 'Nike Club Fleece Hoodie 후드 티셔츠', sizeChart: { ...CHART, measures: { S: { chest: 80 }, M: { chest: 82 } } } }))
  const listing = { title: U_TITLE, text: `${U_TITLE}\n품번 BV2654-010\n가슴단면 51 총장 70 어깨 47 소매 60` }
  const matches = await findChartMatches(db, usedSearchQuery(listing))
  assert.ok(matches[0].score >= 90, '품번이 같아 DB 후보도 있음')
  const r = analyzeUsedListing(listing, usedProfile, { chartMatches: matches })
  assert.equal(r.status, 'used')
  assert.equal(r.basis, 'listing')
  assert.equal(r.verdict, 'fit')
  assert.equal(r.verdictLabel, '맞음')
  assert.equal(r.approx, false)
  assert.ok(['low', 'medium'].includes(r.confidence), '확신도 높음은 주지 않아요')
  assert.equal(r.confidence, 'medium')
  assert.equal(r.noReviewNote, USED_NO_REVIEW_NOTE)
  assert.equal(r.priority.find((x) => x.id === 'chart-db').state, 'skipped')
  assert.ok(r.details.some((l) => l.startsWith('판매글에서 읽은 실측: 가슴 51 · ')), '단면 그대로(환산 표시 없음)')
  assert.ok(r.details.some((l) => l.startsWith('가슴: 옷 51cm − 내 ')), '단면으로 보여줘요')
  assert.ok(r.reasons.includes(USED_NO_REVIEW_NOTE))
  // 작은 실측이면 '작음', 큰 실측이면 '큼'
  assert.equal(analyzeUsedListing({ title: '티셔츠', text: '티셔츠 가슴단면 44 어깨 40' }, usedProfile).verdictLabel, '작음')
  assert.equal(analyzeUsedListing({ title: '티셔츠', text: '티셔츠 가슴단면 66 어깨 58' }, usedProfile).verdictLabel, '큼')
})

await atest('중고 분석 우선순위 2: 판매글 실측이 없고 DB 점수가 기준 이상이면 DB 사이즈표를 쓰고 근사로 표시한다', async () => {
  const db = await dbWith(rec({ brand: '나이키', model: 'Nike Club Fleece Hoodie 후드 티셔츠' }))
  const listing = { title: U_TITLE, text: `${U_TITLE}\n품번 BV2654-010\n상태 좋아요` }
  const r = analyzeUsedListing(listing, usedProfile, { chartMatches: await findChartMatches(db, usedSearchQuery(listing)) })
  assert.equal(r.basis, 'chart-db')
  assert.equal(r.approx, true)
  assert.equal(r.verdictLabel, '맞음', 'M 가슴 106 vs 내 97.5')
  assert.ok(r.basisLabel.includes('근사'))
  assert.ok(r.details.some((l) => l.startsWith('사이즈표 DB(근사/추정): 점수 ') && l.includes('품번 정확 일치')))
  assert.equal(r.priority.find((x) => x.id === 'listing').state, 'none')
  // 점수가 기준 아래면 쓰지 않아요
  const weak = [{ score: USED_DB_MIN_SCORE - 1, reasons: ['모델명 유사도 40%(+24)'], entry: { id: 'x', brand: 'a', model: 'b', category: 'top', sizeChart: CHART } }]
  const r2 = analyzeUsedListing({ title: U_TITLE, text: U_TITLE }, usedProfile, { chartMatches: weak })
  assert.notEqual(r2.basis, 'chart-db')
  assert.ok(r2.priority.find((x) => x.id === 'chart-db').text.includes('기준'))
  // 판매 사이즈를 모르면 DB 기준 추천 사이즈만 알려주고 판정은 하지 않아요
  const r3 = analyzeUsedListing({ title: '나이키 Club Fleece Hoodie 후드 티셔츠', text: '나이키 Club Fleece Hoodie 후드 티셔츠 품번 BV2654-010' }, usedProfile, { chartMatches: await findChartMatches(db, usedSearchQuery({ title: '나이키 Club Fleece Hoodie 후드 티셔츠', text: '나이키 Club Fleece Hoodie 후드 티셔츠 품번 BV2654-010' })) })
  assert.equal(r3.verdict, null)
  assert.ok(r3.recommended)
  assert.equal(r3.confidence, 'low')
})

test('중고 분석 우선순위 3: 실측도 DB도 없으면 사이즈 표기 기본값으로만 가늠하고 확신도는 낮음·근사/추정으로 표시한다', () => {
  const r = analyzeUsedListing({ title: '뉴발란스 530 270', text: '뉴발란스 530 270mm 사이즈' }, usedProfile)
  assert.equal(r.basis, 'default')
  assert.equal(r.approx, true)
  assert.equal(r.confidence, 'low')
  assert.equal(r.verdictLabel, '맞음')
  assert.ok(r.details.some((l) => l.startsWith('사이즈 표기 참고값(근사/출처 확인 필요)')))
  assert.ok(r.details.some((l) => l.startsWith('브랜드 지역: 미국(추정)')))
  const small = analyzeUsedListing({ title: '뉴발란스 530 250', text: '뉴발란스 530 250mm' }, usedProfile)
  assert.equal(small.verdictLabel, '작음')
  const big = analyzeUsedListing({ title: '뉴발란스 530 290', text: '뉴발란스 530 290mm' }, usedProfile)
  assert.equal(big.verdictLabel, '큼')
  // 국내 호칭(95/100/105)은 미국 브랜드로 추정되면 쓰지 않고, 근거가 없으면 판정하지 않아요
  assert.equal(analyzeUsedListing({ title: '나이키 후드티 100', text: '나이키 후드티 100사이즈' }, usedProfile).basis, 'none')
  const kr = analyzeUsedListing({ title: '무신사 스탠다드 셔츠 100', text: '셔츠 100사이즈 남성' }, usedProfile)
  assert.equal(kr.basis, 'default')
  const none = analyzeUsedListing({ title: '후드티', text: '후드티 상태 좋아요' }, usedProfile)
  assert.equal(none.basis, 'none')
  assert.equal(none.verdict, null)
  assert.equal(none.verdictLabel, null)
  assert.ok(none.headline.includes('근거가 부족'))
})

const BUNJANG_HTML = `<html><head><meta property="og:title" content="[L] 나이키 후드 티셔츠 ">
<meta property="og:description" content="새상품 직거래 가능"><meta property="og:image" content="https://img.example.com/a.jpg"></head>
<body><div class="product-description"><p>가슴단면 51</p><p>총장 70 어깨 47 소매 60</p></div><div class="comments">댓글 영역</div>
<img src="https://img.example.com/b.jpg"><img src="data:image/png;base64,AAA"><img src="http://insecure.example/c.jpg"></body></html>`
const FRUITS_HTML = `<html><head><script type="application/ld+json">{"@type":"Product","name":"Stussy 스투시 후드 M","description":"M 사이즈\\n가슴 단면 56 총장 71","image":["https://cdn.example.com/f1.jpg"],"offers":{"price":"85000","priceCurrency":"KRW"}}</script></head><body><h1>Stussy 후드</h1></body></html>`

test('중고 판매글 읽기: 번개장터·후르츠패밀리 주소를 알아보고, og 태그·JSON-LD·본문 영역에서 제목·본문·가격·사진을 읽는다 (가짜 HTML)', () => {
  assert.equal(usedSiteOf('https://m.bunjang.co.kr/products/1').id, 'bunjang')
  assert.equal(usedSiteOf('https://bunjang.co.kr/products/1').id, 'bunjang')
  assert.equal(usedSiteOf('https://www.fruitsfamily.com/products/1').id, 'fruitsfamily')
  assert.equal(usedSiteOf('https://www.musinsa.com/products/1'), null)
  assert.equal(usedSiteOf('https://evil-bunjang.co.kr.example.com/'), null, '비슷한 이름의 다른 도메인은 거부')
  assert.ok(USED_SITES_NOTE.includes('추정') && USED_SITES_NOTE.includes('확인하지 못했어요'))
  const b = readListing(fakeDocument(BUNJANG_HTML))
  assert.equal(b.title, '[L] 나이키 후드 티셔츠')
  assert.equal(b.description, '새상품 직거래 가능')
  assert.ok(b.bodyText.includes('가슴단면 51') && b.bodyText.includes('총장 70'))
  assert.ok(!b.bodyText.includes('댓글'))
  assert.deepEqual(b.photos, ['https://img.example.com/a.jpg', 'https://img.example.com/b.jpg'], 'https 사진만, data:·http는 버림')
  const f = readListing(fakeDocument(FRUITS_HTML))
  assert.equal(f.title, 'Stussy 스투시 후드 M')
  assert.equal(f.price.amount, 85000)
  assert.equal(f.price.currency, 'KRW')
  assert.deepEqual(f.photos, ['https://cdn.example.com/f1.jpg'])
  assert.ok(listingText(f).includes('가슴 단면 56'))
  assert.equal(isUsedListingPage(fakeDocument(BUNJANG_HTML), 'https://m.bunjang.co.kr/products/1'), true)
  assert.equal(isUsedListingPage(fakeDocument(BUNJANG_HTML), 'https://shop.example/p/1'), false)
  assert.equal(isUsedListingPage(fakeDocument('<html><body>x</body></html>'), 'https://m.bunjang.co.kr/'), false, '제목이 없으면 판매글로 보지 않아요')
})

// 후루츠패밀리 상품 페이지의 구조만 흉내 냈어요(2026-12-23에 본 class 이름, 글은 지어낸 것): 판매글 옆 '비슷한 상품', 아래 '다른 상품' 목록이 모두 main 안에 있어요.
const fruitsPage = ({ desc = '총장: 65cm<br>어깨: 44cm<br>가슴: 52cm<br>색이 예쁜 옷이에요', other }) => `<html><head><meta property="og:title" content="빈티지 셔츠 자켓"><meta property="product:price:amount" content="30000"></head><body><div><main class="App-content"><section class="Product container">
<div class="Product-row"><div class="Product-col"><div class="SimilarProductList-container"><span class="SimilarProductList-title">비슷한 상품</span><a class="SimilarProductList-item">${other}</a></div></div>
<div class="Product-col Product-col--description"><h1>빈티지 셔츠 자켓</h1><div class="Product-details"><p class="Product-description">${desc}</p>
<section class="Product-measurement"><h4>실측</h4><div>총장(상의)</div><div>65 cm</div><div>어깨 너비</div><div>44 cm</div><div>가슴 단면</div><div>52 cm</div></section></div></div></div>
<section class="Product-other-products"><h5>판매자의 다른 상품</h5><ul class="HorizontalProductsList"><li class="HorizontalProductsList-item"><div class="ProductsListItem"><p class="ProductsListItem-title">${other}</p><div class="ProductsListItem-info">${other}</div></div></li></ul></section>
</section></main></div></body></html>`

test('중고 판매글: 후루츠패밀리의 다른 상품 목록에 적힌 사이즈·실측을 이 판매글 것으로 읽지 않는다', () => {
  const url = 'https://fruitsfamily.com/product/1'
  const run = (o) => {
    const doc = fakeDocument(fruitsPage(o))
    return { sizes: parseListingText(listingText(readListing(doc)), { title: readListing(doc).title }).sizes.map((s) => s.label), out: analyzePage(doc, url, usedProfile) }
  }
  const heads = ['바라쿠다 L사이즈 새상품', '패딩 2xl 사이즈', '새상품'].map((other) => {
    const { sizes, out } = run({ other })
    assert.deepEqual(sizes, [], other)
    assert.equal(out.basis, 'listing')
    assert.equal(out.counts.measureCount, 3)
    assert.equal(out.confidence, 'medium', "실측 칸의 '가슴 단면'까지 읽어요")
    return out.headline
  })
  assert.equal(new Set(heads).size, 1, `추천 목록이 바뀌어도 결과 문장은 같아야 해요: ${heads}`)
  // 판매글에 적힌 사이즈는 그대로 읽어요
  assert.deepEqual(run({ other: '바라쿠다 L사이즈', desc: 'M 사이즈예요<br>총장: 65cm<br>어깨: 44cm<br>가슴: 52cm' }).sizes, ['M'])
  // 이 판매글에 실측이 없으면 다른 상품의 실측으로 판정하지 않아요
  assert.equal(readListing(fakeDocument(fruitsPage({ other: 'L 사이즈 가슴단면 60', desc: '색이 예쁜 옷이에요' }).replace(/<section class="Product-measurement">[\s\S]*?<\/section>/, ''))).bodyText, '')
  // 판매글에 실측이 더 적은데 다른 상품 글에 실측이 많아도 그쪽을 고르지 않아요
  const more = run({ other: 'XL 사이즈 가슴단면 60 총장 80 어깨 55 소매 65' })
  assert.deepEqual([more.sizes, more.out.counts.measureCount], [[], 3])
})

test('중고 판매글: analyzePage가 중고 사이트 주소면 판매글 결과 카드를 만들고, 진단에는 건수만 담는다', () => {
  const out = analyzePage(fakeDocument(BUNJANG_HTML), 'https://m.bunjang.co.kr/products/1', usedProfile, '0.1.0')
  assert.equal(out.status, 'used')
  assert.equal(out.site.name, '번개장터')
  assert.equal(out.basis, 'listing')
  assert.equal(out.verdictLabel, '맞음')
  assert.equal(out.reviewViews, undefined, '후기 구역 없음')
  assert.deepEqual(out.counts, { measureCount: 4, sizeCount: 1, droppedCount: 0, ambiguousCount: 0, photoCount: 2 })
  const report = formatReport(out.diagnostics)
  assert.ok(report.includes('중고 판매글 읽기: 실측 4개, 사이즈 표기 1개, 버린 값 0개, 사진 2개, 사용한 근거 판매글 실측, 알려진 중고 사이트 주소 예'))
  for (const secret of ['나이키', '후드', '가슴단면', 'img.example.com', '직거래']) assert.ok(!report.includes(secret), `리포트에 판매글 글이 없어야 해요: ${secret}`)
  // 읽을 글이 없으면 no-data(진단 포함, 리뷰 불러오기 대상 아님 표시)
  const empty = analyzePage(fakeDocument('<html><body>x</body></html>'), 'https://fruitsfamily.com/x', usedProfile, '0.1.0')
  assert.equal(empty.status, 'no-data')
  assert.equal(empty.usedSite, true)
  assert.ok(formatReport(empty.diagnostics).includes('사용한 근거 없음'))
  // 중고 사이트가 아닌 주소에서는 기존 흐름 그대로
  assert.notEqual(analyzePage(fakeDocument(BUNJANG_HTML), 'https://shop.example/p/1', usedProfile, '0.1.0').status, 'used')
  // 중고 분석이 아닐 때 진단 리포트에는 중고 줄이 없다
  assert.ok(!formatReport(collectDiagnostics(fakeDocument(BUNJANG_HTML), 'https://shop.example/p/1', '0.1.0')).includes('중고 판매글 읽기'))
})

await atest('중고 판매글 content.js(가짜 DOM, vm): 번개장터·후르츠패밀리 가짜 HTML이 결과 카드로 그려지고 후기 불러오기는 하지 않는다', async () => {
  const b = await runContentInFakeDom(BUNJANG_HTML, { location: { href: 'https://m.bunjang.co.kr/products/1' } })
  assert.ok(!b.texts.some((t) => t.includes('분석 중 문제가 생겼어요')), b.texts.join('|'))
  assert.ok(b.texts.includes('맞음'), '판정 글자')
  assert.ok(b.texts.some((t) => t.includes('후기 없이 계산했어요')))
  assert.ok(b.texts.some((t) => t.startsWith('근거: 판매글 실측')))
  assert.ok(b.texts.includes('판매글에서 읽은 실측') && b.texts.some((t) => t.startsWith('가슴 51') && !t.includes('둘레')))
  assert.ok(b.texts.includes('문제가 있나요? 진단 리포트'))
  assert.ok(!b.texts.some((t) => t.includes('리뷰 불러오는 중')), '중고 판매글은 후기 불러오기를 하지 않아요')
  assert.ok(!b.texts.some((t) => t.includes('리뷰 원문')))
  const f = await runContentInFakeDom(FRUITS_HTML, { location: { href: 'https://www.fruitsfamily.com/products/9' } })
  assert.ok(f.texts.includes('맞음') || f.texts.includes('작음') || f.texts.includes('큼'))
  assert.ok(f.texts.some((t) => t.startsWith('후르츠패밀리')) || f.texts.some((t) => t.includes('후르츠패밀리')))
  assert.ok(!f.texts.some((t) => t.includes('분석 중 문제가 생겼어요')))
  // 같은 HTML이라도 중고 사이트 주소가 아니면 중고 카드가 아니에요
  const other = await runContentInFakeDom(BUNJANG_HTML)
  assert.ok(!other.texts.some((t) => t.includes('후기 없이 계산했어요')))
})

await atest('중고 판매글 content.js(가짜 DOM, vm): 이 브라우저의 사이즈표 모음에 비슷한 상품이 있으면 DB 근거로 쓴다', async () => {
  const store = new Map([[SIZE_CHART_DB_KEY, JSON.stringify({ schemaVersion: SIZE_CHART_DB_VERSION, entries: [toEntry(rec({ brand: '나이키', model: 'Nike Club Fleece Hoodie 후드 티셔츠' }))].map((e) => ({ ...e, id: 'e1' })) })]])
  const html = `<html><head><meta property="og:title" content="[M] 나이키 Club Fleece Hoodie 후드 티셔츠"><meta property="og:description" content="품번 BV2654-010 새상품"></head><body></body></html>`
  const { texts } = await runContentInFakeDom(html, { location: { href: 'https://bunjang.co.kr/products/5' } }, {}, store)
  assert.ok(texts.some((t) => t.startsWith('근거: 사이즈표 DB(근사) (근사/추정)')), texts.filter((t) => t.includes('근거')).join('|'))
  assert.ok(texts.includes('사이즈표 DB(근사/추정)') && texts.some((t) => t.startsWith('점수 ')))
})

await atest('중고 판매글 웹: 중고 상품 분석 화면이 후기 없는 결과와 우선순위 근거를 보여주고, 꺼진 기능(사진 찾기)과 개발용 안내는 숨기며 App에 연결돼 있다', async () => {
  const result = analyzeUsedListing({ title: U_TITLE, text: `${U_TITLE}\n가슴단면 51 총장 70 어깨 47` }, usedProfile)
  const html = render(WEB.UsedListing, { profile: usedProfile, db: null, imageSearcher: createImageSearcher(null), onBack: noop, initialResult: result })
  const text = textOf(html)
  assert.ok(text.includes('중고 상품 분석') && text.includes('중고 판매글'))
  assert.ok(text.includes('맞음') && text.includes('근거: 판매글 실측'))
  assert.ok(text.includes(USED_NO_REVIEW_NOTE) && text.includes('근거 우선순위: ① 판매글 실측'))
  assert.ok(!text.includes(IMAGE_SEARCH_DISABLED_TEXT) && !text.includes(LABEL_OCR_DISABLED_TEXT) && !text.includes('확인하지 못했어요'), '사용자 화면에 준비 중·미확인 안내 없음')
  assert.ok(!/aria-label="사진 주소"/.test(html), '공급자가 없으면 사진 찾기 칸 자체를 숨겨요')
  const noResult = textOf(render(WEB.UsedListing, { profile: usedProfile, db: null, imageSearcher: createImageSearcher(null), onBack: noop }))
  assert.ok(!noResult.includes('추천 이유'))
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.ok(app.includes('<UsedListing') && app.includes('중고 상품 분석') && app.includes('createImageSearcher(null)'))
})

test('중고 판매글 manifest: 번개장터·후르츠패밀리가 content_scripts matches에 있고 검사를 통과한다 (도메인은 추정)', () => {
  const m = EXT_MANIFEST.content_scripts.find((c) => c.js.includes('content.js')).matches
  for (const x of ['*://bunjang.co.kr/*', '*://www.bunjang.co.kr/*', '*://m.bunjang.co.kr/*', '*://fruitsfamily.com/*', '*://www.fruitsfamily.com/*']) assert.ok(m.includes(x), x)
  assert.deepEqual(checkManifest(EXT_MANIFEST), [])
  for (const s of USED_SITES) for (const h of s.hosts) assert.ok(m.includes(`*://${h}/*`), `${h}가 usedListing 사이트 목록과 manifest에 둘 다 있어야 해요`)
  const build = readFileSync(new URL('./buildExtension.mjs', import.meta.url), 'utf8')
  assert.ok(build.includes('번개장터') && build.includes('추정'), '도메인이 추정이라는 설명이 빌드 스크립트에 있어요')
})

await atest('사진 역검색·라벨 글자 인식 자리: 기본은 비활성이고, 공급자를 꽂으면 후보가 사이즈표 DB 검색에 쓰인다 (가짜 공급자)', async () => {
  const off = createImageSearcher(null)
  assert.equal(off.enabled, false)
  assert.deepEqual(await off.search(['https://a.example/1.jpg']), { status: 'disabled', candidates: [], message: IMAGE_SEARCH_DISABLED_TEXT })
  const calls = []
  const fake = createImageSearcher({ async searchByImage(arg) { calls.push(arg); return [{ brand: '나이키', model: 'Nike Club Fleece Hoodie 후드 티셔츠', code: 'BV2654-010', extra: 'x'.repeat(500) }, {}] } })
  const found = await fake.search(['https://a.example/1.jpg', 'http://insecure.example/2.jpg', 'https://a.example/1.jpg'])
  assert.deepEqual(calls[0].urls, ['https://a.example/1.jpg'], 'https 중복 없는 주소만 공급자에 보내요')
  assert.equal(found.status, 'ok')
  assert.equal(found.candidates.length, 1)
  assert.deepEqual(Object.keys(found.candidates[0]).sort(), ['brand', 'code', 'model'])
  assert.equal((await fake.search([])).status, 'no-photo')
  assert.equal((await createImageSearcher({ searchByImage: async () => { throw new Error('x') } }).search(['https://a.example/1.jpg'])).status, 'error')
  // 글에는 단서가 없고 사진 후보만 있어도 DB에서 찾고 '사진 검색 후보'로 표시해요
  const db = await dbWith(rec({ brand: '나이키', model: 'Nike Club Fleece Hoodie 후드 티셔츠' }))
  const listing = { title: '후드티 M', text: '후드티 M 사이즈' }
  assert.equal((await findChartMatches(db, usedSearchQuery(listing))).length, 0)
  const matches = await findChartMatches(db, usedSearchQuery(listing), found.candidates)
  assert.equal(matches[0].viaPhoto, true)
  const r = analyzeUsedListing(listing, usedProfile, { chartMatches: matches })
  assert.equal(r.basis, 'chart-db')
  assert.ok(r.details.some((l) => l.includes('사진 검색 후보로 찾음')))
  // 라벨 글자 인식
  const reader = createLabelReader(null)
  assert.equal(reader.enabled, false)
  assert.equal((await reader.read('https://a.example/tag.jpg')).status, 'disabled')
  const on = createLabelReader({ textFromImage: async () => 'SIZE M\nSTYLE NO BV2654-010' })
  const read = await on.read('https://a.example/tag.jpg')
  assert.equal(read.status, 'ok')
  assert.deepEqual(read.fields.sizes, ['M'])
  assert.equal(read.fields.code, 'BV2654-010')
  assert.equal((await createLabelReader({ textFromImage: async () => '' }).read('x')).status, 'empty')
  assert.equal((await createLabelReader({ textFromImage: async () => { throw new Error('x') } }).read('x')).status, 'error')
})

test('중고 판매글: 읽기·분석 모듈은 네트워크를 쓰지 않는다 (소스 검사)', () => {
  for (const f of ['usedListing.js', 'usedAnalyze.js', 'imageSearch.js', 'labelOcr.js']) {
    const src = readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8')
    assert.ok(!/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket)\b\s*\(/.test(src), f)
  }
})

// ---- 성공 기준 지표 측정 (eval:fit). 전부 직접 만든 가짜·합성 데이터이고, 실제 정확도를 잰 것이 아니에요 ----
const recs = (spec) => spec.flatMap(([n, actual, predicted, high]) => Array.from({ length: n }, () => ({ actual, predicted, high, priorPredicted: 'true', priorHigh: false, learnedApplied: true })))

test('평가 지표: Wilson 구간은 알려진 값과 맞고 경계(0건, 전부 적중)를 처리한다', () => {
  const w = wilson(9, 10)
  assert.ok(Math.abs(w.lo - 0.5958) < 0.002 && Math.abs(w.hi - 0.9821) < 0.002, `${w.lo} ${w.hi}`)
  assert.equal(wilson(0, 0), null)
  assert.equal(wilson(20, 20).hi, 1)
  assert.ok(wilson(0, 20).lo === 0 && wilson(0, 20).hi > 0)
  assert.ok(wilson(90, 100).hi - wilson(90, 100).lo < wilson(9, 10).hi - wilson(9, 10).lo, '표본이 많을수록 구간이 좁다')
})

test('평가 지표: 확신 높음 적중률과 적용 범위, 기준선(항상 정사이즈), 혼동행렬', () => {
  // 확신 높음 5건(4건 적중), 그 밖 5건. 실제 라벨: true 5건
  const L = summarizeLabels(recs([
    [3, 'true', 'true', true], [1, 'small', 'true', true], [1, 'large', 'large', true], // 높음 5건 중 4건 적중
    [1, 'true', 'true', false], [2, 'small', 'small', false], [1, 'true', 'large', false], [1, 'large', 'small', false],
  ]))
  assert.equal(L.n, 10)
  assert.equal(L.high.k, 4)
  assert.equal(L.high.n, 5)
  assert.equal(L.high.rate, 0.8)
  assert.equal(L.coverage.rate, 0.5)
  assert.equal(L.accuracy.rate, 0.7)
  assert.equal(L.baselineAll.rate, 0.5) // 실제 true가 5건
  assert.equal(L.baselineHigh.rate, 0.6) // 높음 5건 중 true 3건
  assert.equal(L.matrix.small.true, 1)
  assert.equal(L.matrix.large.small, 1)
  assert.equal(L.precisionRecall.small.support, 3)
  assert.ok(L.high.ci.lo < 0.8 && L.high.ci.hi > 0.8)
})

test('평가 지표: 확신 높음 판정 기준(경계에서 떨어진 정도, 부위 수)과 라벨 예측', () => {
  // 경계(단면 기준, 둘레 부위는 2배): 가슴 둘레 -2/4/10/16, 어깨 -1/2/5/8
  assert.equal(predictFromEase({ chest: 0, shoulder: 0 }).label, 'small')
  assert.equal(predictFromEase({ chest: 7, hip: 7 }).label, 'true')
  assert.equal(predictFromEase({ chest: 30, hip: 30 }).label, 'large')
  assert.equal(predictFromEase({ chest: 7, hip: 7 }).high, true)
  assert.equal(predictFromEase({ chest: 5, hip: 7 }).high, false, '경계(snug 4)에서 1cm라 확신 낮음')
  assert.equal(predictFromEase({ chest: 7 }).high, false, '비교 부위가 1개면 확신 높음이 아님')
  assert.equal(predictFromEase({ chest: 30, hip: 7 }).label, 'true', '한 부위만 크면 large가 아님')
  assert.equal(predictFromEase({}).label, null)
  // 학습값(rules·offset)이 판정 경계를 옮긴다
  assert.equal(predictFromEase({ chest: 9, hip: 7 }).label, 'true')
  assert.equal(predictFromEase({ chest: 9, hip: 7 }, { rules: {}, offset: 5 }).label, 'small')
})

test('평가 지표: ±1 사이즈 판정 (이름 표기 차이, 순서에 없는 사이즈, 경계)', () => {
  const order = ['S', 'M', 'L', 'XL']
  assert.equal(withinSizes(order, 'M', 'L'), true)
  assert.equal(withinSizes(order, 'M', 'M'), true)
  assert.equal(withinSizes(order, 'S', 'L'), false)
  assert.equal(withinSizes(order, 'S', 'M', 0), false)
  assert.equal(withinSizes(['1(S)', '2(M)', '3(L)'], '2(M)', 'L'), true)
  assert.equal(withinSizes(order, 'XXL', 'M'), null)
  assert.equal(withinSizes(order, null, 'M'), null)
  assert.deepEqual(sizeOrderOf({ rows: [['s'], ['m']], measures: { M: {}, L: {} } }), ['S', 'M', 'L'])
  const S = summarizeSizes([{ hit: true, exact: true, priorHit: true, baselineHit: false }, { hit: true, exact: false, priorHit: false, baselineHit: true }, { hit: false, exact: false, priorHit: false, baselineHit: false }])
  assert.equal(S.within1.k, 2)
  assert.equal(S.exact.k, 1)
  assert.equal(S.baselineWithin1.k, 1)
})

test('평가 분할: 시드 고정, 모든 단위가 정확히 한 묶음에만 들어가고 크기가 고르다', () => {
  const a = assignFolds(103, 5, 7)
  assert.deepEqual(a, assignFolds(103, 5, 7))
  assert.notDeepEqual(a, assignFolds(103, 5, 8))
  assert.equal(a.length, 103)
  const sizes = [0, 1, 2, 3, 4].map((f) => a.filter((x) => x === f).length)
  assert.equal(sizes.reduce((x, y) => x + y, 0), 103)
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, sizes.join())
  const data = makeDemoDataset(5, { products: 6, reviewsPer: 20 })
  const r = evaluateReviews(data.products, { folds: 4, seed: 5 })
  const all = r.folds.flatMap((f) => f.test)
  assert.equal(new Set(all).size, all.length, '떼어 둔 후기가 겹치지 않는다')
  assert.equal(all.length, r.eligible, '모든 후기가 한 번씩 평가된다')
  assert.equal(r.label.n, r.eligible)
  assert.ok(r.folds.every((f) => f.trainSamples < 120), '떼어 둔 후기는 학습에서 빠진다')
  // 상품 단위 분할: 한 상품의 후기는 한 묶음에만 있다
  const byProduct = evaluateReviews(data.products, { folds: 3, seed: 5, groupBy: 'product' })
  const foldOfProduct = new Map()
  for (const f of byProduct.folds) {
    for (const key of f.test) {
      const pi = key.split(':')[0]
      assert.ok(!foldOfProduct.has(pi) || foldOfProduct.get(pi) === f.fold, '상품이 두 묶음에 걸침')
      foldOfProduct.set(pi, f.fold)
    }
  }
})

test('평가 입력: 평가할 수 없는 후기(라벨·체형·성별·사이즈 없음)는 걸러낸다', () => {
  const p = { category: 'top', sizeChart: { measures: { M: { chest: 100 } } } }
  const ok = { size: 'M', fit: 'true', height: 175, weight: 70, gender: 'male' }
  assert.equal(eligibleReview(p, ok), true)
  assert.equal(eligibleReview(p, { ...ok, fit: undefined }), false)
  assert.equal(eligibleReview(p, { ...ok, gender: undefined }), false)
  assert.equal(eligibleReview(p, { ...ok, height: null }), false)
  assert.equal(eligibleReview(p, { ...ok, size: 'XL' }), false, '사이즈표에 없는 사이즈')
  assert.equal(eligibleReview({ ...p, category: 'shoes' }, ok), false)
  assert.equal(eligibleReview({ category: 'top' }, ok), false)
  assert.ok(parseEvalInput({ foo: 1 }).error)
  assert.equal(parseEvalInput({ products: [] }).mode, 'reviews')
  assert.equal(parseEvalInput({ samples: [{ cat: 'top', label: 'true', e: { chest: 1 } }, { bad: 1 }] }).samples.length, 1)
})

test('평가 판정: 달성·미달·보류 (표본 부족이면 판정 보류)', () => {
  const mk = (highHit, highN, sizeHit, sizeN) => {
    const rows = [
      [highHit, 'small', 'small', true], [highN - highHit, 'small', 'true', true], // 확신 높음
      [30, 'true', 'true', false], [20, 'large', 'large', false], [20, 'small', 'small', false],
    ]
    const size = sizeN ? summarizeSizes(Array.from({ length: sizeN }, (_, i) => ({ hit: i < sizeHit, exact: false, priorHit: false, baselineHit: false }))) : { n: 0, reason: '없음' }
    return { label: summarizeLabels(recs(rows)), size }
  }
  assert.equal(judge(mk(57, 60, 57, 60)).status, 'met') // 95%, 95%
  assert.equal(judge(mk(50, 60, 57, 60)).status, 'unmet') // 확신 높음 83%
  assert.equal(judge(mk(57, 60, 50, 60)).status, 'unmet') // ±1 83%
  const fewHigh = judge(mk(9, 10, 57, 60))
  assert.equal(fewHigh.status, 'hold', '확신 높음 판정이 10건이면 보류')
  assert.ok(fewHigh.checks.find((c) => c.id === 'high').text.includes('판정 보류'))
  const noSize = judge(mk(57, 60, 0, 0))
  assert.equal(noSize.status, 'hold', '사이즈 평가가 없으면 보류')
  assert.ok(noSize.checks.find((c) => c.id === 'size').text.includes('판정 보류'))
  // 90% 이상이어도 ‘항상 정사이즈’ 기준선을 못 넘으면 달성이 아님
  const baselineHeavy = { label: summarizeLabels(recs([[95, 'true', 'true', true], [5, 'true', 'small', true], [30, 'true', 'true', false]])), size: summarizeSizes(Array.from({ length: 40 }, () => ({ hit: true, exact: false, priorHit: false, baselineHit: false }))) }
  assert.equal(judge(baselineHeavy).checks.find((c) => c.id === 'baseline').state, 'fail')
  assert.equal(judge(baselineHeavy).status, 'unmet')
  // 후기 50건 미만이면 경고
  assert.ok(judge({ label: summarizeLabels(recs([[10, 'true', 'true', true]])), size: { n: 0, reason: 'x' } }).warnings.some((w) => w.includes('적어요')))
})

test('평가 샘플 모드(여유분 기반): 경계가 뚜렷한 샘플은 확신 높음이 모두 적중하고 ±1은 평가하지 않는다', () => {
  const mk = (label, e, n) => Array.from({ length: n }, () => ({ cat: 'top', brand: null, label, w: 1, e }))
  const samples = [...mk('small', { chest: 0, hip: 0 }, 20), ...mk('true', { chest: 7, hip: 7 }, 20), ...mk('large', { chest: 30, hip: 30 }, 20)]
  const r = evaluateSamples(samples, { folds: 5 })
  assert.equal(r.label.n, 60)
  assert.equal(r.label.high.rate, 1)
  assert.equal(r.label.high.n, r.label.coverage.k)
  assert.ok(r.label.coverage.rate > 0.9)
  assert.equal(r.size.within1, undefined)
  const j = judge(r)
  assert.equal(j.status, 'hold')
  assert.ok(j.checks.find((c) => c.id === 'size').text.includes('판정 보류'))
  const text = formatEvalReport(r).join('\n')
  assert.ok(text.includes('평가할 수 없어요') && text.includes('여유분 기반 평가'))
})

test('eval:fit --demo: 맨 위와 맨 아래에 합성 표시, 판정 문구에도 실제 달성이 아님을 적고, 같은 시드면 결과가 같다', () => {
  const a = runEvalCli(['--demo'])
  assert.equal(a.code, 0)
  assert.ok(a.lines[0].includes(DEMO_NOTE), '맨 위')
  assert.ok(a.lines[a.lines.length - 1].includes(DEMO_NOTE), '맨 아래')
  const verdict = a.lines.find((l) => l.startsWith('[3] 목표 판정'))
  assert.ok(verdict.includes('실제 달성이 아님'), verdict)
  assert.deepEqual(a.lines, runEvalCli(['--demo']).lines)
  assert.notDeepEqual(a.lines, runEvalCli(['--demo', '--seed', '3']).lines)
  const text = a.lines.join('\n')
  for (const key of ['확신 높음', '적용 범위', '전체 정확도', '혼동행렬', 'precision', '±1', '항상 정사이즈', '학습값 없는 현재 규칙', '95% 구간']) assert.ok(text.includes(key), key)
  // 합성이 아닌 입력의 보고서에는 합성 문구가 붙지 않는다
  const real = runEvalCli(['--file', 'x.json'], { readFile: () => JSON.stringify({ products: makeDemoDataset(2, { products: 4, reviewsPer: 20 }).products }) })
  assert.ok(!real.lines.join('\n').includes('합성'))
  assert.ok(!real.lines.join('\n').includes('실제 달성'))
  // 파일에 synthetic 표시가 있으면 합성 문구를 붙인다
  const marked = runEvalCli(['--file', 'x.json'], { readFile: () => JSON.stringify(makeDemoDataset(2, { products: 4, reviewsPer: 20 })) })
  assert.ok(marked.lines[0].includes(DEMO_NOTE) && marked.lines[marked.lines.length - 1].includes(DEMO_NOTE))
})

test('eval:fit: 데이터가 없으면 측정하지 않았다고 말하고 사용법을 보여준다, 잘못된 입력은 오류', () => {
  const none = runEvalCli([])
  assert.equal(none.code, 0)
  assert.equal(none.lines[0], NO_DATA_MESSAGE)
  assert.ok(none.lines[0].includes('측정하지 않았어요'))
  assert.ok(none.lines.join('\n').includes('--file') && none.lines.join('\n').includes('--demo'))
  assert.ok(!none.lines.join('\n').includes('%'), '수치를 지어내지 않는다')
  assert.equal(runEvalCli(['--file', 'nope.json'], { readFile: () => { throw new Error('ENOENT') } }).code, 1)
  assert.equal(runEvalCli(['--file', 'x'], { readFile: () => '{"a":1}' }).code, 1)
  assert.equal(runEvalCli(['--file', 'x'], { readFile: () => 'not json' }).code, 1)
  assert.equal(runEvalCli(['--folds', '1']).code, 1)
  assert.equal(runEvalCli(['--bogus']).code, 1)
  const empty = runEvalCli(['--file', 'x'], { readFile: () => '{"products":[]}' })
  assert.ok(empty.lines[0].includes('측정하지 않았어요'))
})

test('eval:fit: 표본이 적은 실제(가짜) 파일은 판정 보류와 경고를 출력한다', () => {
  const tiny = makeDemoDataset(1, { products: 2, reviewsPer: 8 })
  const r = runEvalCli(['--file', 'x'], { readFile: () => JSON.stringify({ products: tiny.products }) })
  const text = r.lines.join('\n')
  assert.ok(text.includes('판정 보류'), text)
  assert.ok(text.includes('적어요'))
  assert.ok(text.includes('[95% 구간'))
  assert.ok(!text.includes('목표 달성'))
})

test('학습 샘플 내보내기: 허용 목록 필드만 담고 키·몸무게·성별·사이즈·본문·주소·id는 없다', () => {
  const dirty = [{
    id: 'abc', cat: 'top', brand: 'musinsa.com', region: 'kr', label: 'true', w: 1, e: { chest: 12.5, shoulder: 'x' }, d: 20000,
    height: 175, weight: 70, gender: 'male', size: 'M', text: '키 175 몸무게 70 후기 본문', url: 'https://shop.example/p/1', name: '상품명', nickname: '닉',
  }, { cat: 'top', label: 'bogus', e: { chest: 1 } }, { cat: 'top', label: 'small', e: {} }]
  const out = buildLearnExport(dirty)
  assert.equal(out.kind, EXPORT_KIND)
  assert.equal(out.count, 1)
  assert.deepEqual(out.samples[0], { cat: 'top', brand: 'musinsa.com', region: 'kr', label: 'true', w: 1, e: { chest: 12.5 }, d: 20000 })
  const json = JSON.stringify(out)
  for (const bad of ['height', 'weight', 'gender', '"size"', '"text"', 'url', 'nickname', '"id"', '175', '후기 본문', 'shop.example', '상품명']) assert.ok(!json.includes(bad), bad)
  // 실제 학습 샘플 변환 결과를 내보내도 같다
  const clothing = PRODUCTS['https://shop-a.example.com/goods/12345']
  const exported = buildLearnExport(toSamples(clothing, { now: 0 }))
  const allowed = new Set(['cat', 'brand', 'region', 'label', 'w', 'e', 'd'])
  assert.ok(exported.samples.every((s) => Object.keys(s).every((k) => allowed.has(k))))
  assert.equal(buildLearnExport(null).count, 0)
  // 내보낸 파일은 그대로 평가 입력이 된다
  assert.equal(parseEvalInput(JSON.parse(json)).mode, 'samples')
})

test('학습 샘플 내보내기: 웹 결과 화면에는 내보내기 연결이 있을 때만 버튼이 나온다', () => {
  const clothing = { ...PRODUCTS['https://shop-a.example.com/goods/12345'], source: 'demo' }
  const samples = [...synth(clothing.category, null, 'small', 10, 12), ...synth(clothing.category, null, 'true', 10, 20)]
  const props = { product: clothing, profile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop, learningModel: trainModel(samples, EASE_RULES), onResetLearning: noop }
  assert.ok(textOf(render(WEB.ResultView, { ...props, onExportLearning: noop })).includes('학습 샘플 내보내기(JSON)'))
  assert.ok(!textOf(render(WEB.ResultView, props)).includes('학습 샘플 내보내기'))
})

test('평가 모듈: 네트워크를 쓰지 않고, README·문서는 실제 측정 수치가 없다고 밝힌다', () => {
  for (const f of ['../scripts/lib/fitEval.mjs', '../scripts/lib/evalCli.mjs', '../scripts/evalFit.mjs', '../src/lib/learnExport.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8')
    assert.ok(!/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket)\b\s*\(/.test(src) && !/node:https?|node:net/.test(src), f)
  }
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts['eval:fit'], 'node scripts/evalFit.mjs')
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  // README는 프로그램 소개만 담고, 측정 수치가 없다는 고지는 링크된 평가 문서(아래 검사)에 있어요.
  assert.ok(readme.includes('eval:fit') && readme.includes('docs/평가_핏정확도.md'))
  const doc = readFileSync(new URL('../docs/평가_핏정확도.md', import.meta.url), 'utf8')
  for (const key of ['라벨 잡음', '표본 수', '편향', 'Wilson', '합성 데이터, 실제 정확도 아님', '확장 내보내기는 추후', '실제 데이터로 측정한 수치는 아직 없']) assert.ok(doc.includes(key), key)
})

import { TRYON_MODELS } from '../server/hfTryOn.js'

await atest('hfTryOn(자체 서버 TRYON_URL): 같은 Leffa API를 그 주소로 부르고, 롱코트는 dresses로, 일반 아우터는 upper_body로 그린다 (가짜 fetch)', async () => {
  clearTryOnCache()
  const B = 'http://gpu.local:7860'
  const calls = []
  const f = async (url, opts = {}) => {
    calls.push({ url, opts })
    if (url === `${B}/config`) return resp({})
    if (url === `${B}/upload`) return resp([`/tmp/up${calls.length}.png`])
    if (url === `${B}/call/leffa_predict_vt`) return resp({ event_id: 'e1' })
    if (url === `${B}/call/leffa_predict_vt/e1`) return resp(`event: complete\ndata: ${JSON.stringify([{ path: '/tmp/o.png' }])}\n\n`, { type: 'text/event-stream' })
    if (url === `${B}/file=/tmp/o.png`) return resp(new Uint8Array([9]), { type: 'image/png' })
    return resp('nf', { status: 404, type: 'text/plain' })
  }
  assert.equal(selfHostOrigin('http://gpu.local:7860/x?y=1'), B)
  assert.equal(selfHostOrigin('ftp://a'), null)
  const run = (garmentName) => runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'outer', garmentName, model: 'leffa', baseUrl: B, fetchImpl: f })
  const r = await run('롱코트')
  assert.ok(r.model.includes('자체 서버'))
  const body = (n) => JSON.parse(calls.filter((c) => c.url === `${B}/call/leffa_predict_vt`)[n].opts.body).data
  assert.deepEqual(body(0).slice(6, 8), ['dress_code', 'dresses'], '긴 아우터는 전신 길이로')
  await run('울 자켓')
  assert.deepEqual(body(1).slice(6, 8), ['viton_hd', 'upper_body'])
  assert.ok(calls.every((c) => !String(c.url).includes('hf.space')), 'Hugging Face로 가지 않는다')
})

await atest('hfTryOn(Leffa, 가짜 fetch): 하의는 dress_code·lower_body로 leffa_predict_vt를 부르고, 이유 없는 거절(null)은 토큰 안내로 바꾼다', async () => {
  clearTryOnCache()
  const LB = 'https://franciszzj-leffa.hf.space'
  const api = `${LB}/gradio_api`
  const calls = []
  const mk = (sse) => async (url, opts = {}) => {
    calls.push({ url, opts })
    if (url === `${LB}/config`) return resp({ api_prefix: '/gradio_api' })
    if (url === `${api}/upload`) return resp([`/tmp/gradio/up${calls.length}.png`])
    if (url === `${api}/call/leffa_predict_vt`) return resp({ event_id: 'lf1' })
    if (url === `${api}/call/leffa_predict_vt/lf1`) return resp(sse, { type: 'text/event-stream' })
    if (url === `${api}/file=/tmp/gradio/lf.png`) return resp(new Uint8Array([9]), { type: 'image/png' })
    return resp('nf', { status: 404, type: 'text/plain' })
  }
  assert.equal(isTryOnSupported('bottom'), false, '기본(IDM-VTON)은 하의 미지원 그대로')
  assert.equal(isTryOnSupported('bottom', 'leffa') && isTryOnSupported('dress', 'leffa'), true)
  assert.equal(isTryOnSupported('shoes', 'leffa'), false)
  assert.equal(TRYON_MODELS.leffa.space, 'franciszzj/Leffa')
  const ok = `event: complete\ndata: ${JSON.stringify([{ path: '/tmp/gradio/lf.png' }, { path: '/tmp/m.png' }, { path: '/tmp/d.png' }])}\n\n`
  const r = await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'bottom', model: 'leffa', fetchImpl: mk(ok) })
  assert.equal(r.image, 'data:image/png;base64,CQ==')
  assert.ok(r.model.startsWith('Leffa'))
  const { data } = JSON.parse(calls.find((c) => c.url === `${api}/call/leffa_predict_vt`).opts.body)
  assert.deepEqual(data.slice(2), ['False', 30, 2.5, 42, 'dress_code', 'lower_body', 'False'])
  assert.ok(data[0].path && data[1].path, '두 사진을 먼저 올린 경로')
  await assert.rejects(
    runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', model: 'leffa', fetchImpl: mk('event: error\ndata: null\n\n') }),
    (e) => e.code === 'LEFFA_REJECTED' && e.message.includes('IDM-VTON'),
  )
  // 운영자의 HF_TOKEN은 제3자 Space(Leffa)로 보내지 않아요
  calls.length = 0
  clearTryOnCache()
  await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'dress', model: 'leffa', token: 'hf_secret', fetchImpl: mk(ok) })
  assert.ok(calls.length > 0 && calls.every((c) => !c.opts.headers?.Authorization), 'Leffa 요청에는 Authorization이 없어요')
  await assert.rejects(runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'shoes', model: 'leffa', fetchImpl: mk(ok) }), (e) => e.code === 'UNSUPPORTED')
})

test('웹 렌더: 확장에서 담은 옷장 항목은 부위별 여유 게이지·실측·후기 핏 분포·리뷰를 자세히 보기에 그린다 (가짜 데이터)', () => {
  const item = {
    id: 'x1', savedAt: 1, product: { name: '스웻셔츠', mall: 'musinsa', category: 'top', image: null, url: 'https://shop.example/x1' },
    size: 'L', measures: { shoulder: 49, chest: 112, topLength: 70 },
    verdicts: [{ part: 'chest', label: '가슴', verdict: '적당', key: 'regular', ease: 10.5 }, { part: 'shoulder', label: '어깨', verdict: '넉넉', key: 'relaxed', ease: 3.5 }],
    reviews: [
      { nick: 'a', text: '좋아요', photos: ['https://img.example.com/1.jpg'], height: 175, weight: 70, size: 'L', fitLabel: '잘 맞아요', similarity: 95 },
      { nick: 'b', text: '커요', photos: [], height: 176, weight: 71, size: 'L', fitLabel: '커요', similarity: 90 },
    ],
  }
  const html = render(WEB.Wardrobe, { items: [item], onDelete: noop, onBack: noop })
  const txt = textOf(html)
  assert.ok(txt.includes('자세히 보기 · 리뷰 2건'))
  assert.ok(html.includes('fv-gauge') && txt.includes('+5.3cm') && txt.includes('+3.5cm'), '여유 게이지(가슴은 단면)')
  assert.ok(html.includes('class="on l2"') && html.includes('class="on l3"'), '판정 칸 위치')
  assert.ok(txt.includes('L 실측') && txt.includes('가슴 56cm') && txt.includes('총장 70cm'), '실측 칩(가슴은 단면)')
  assert.ok(txt.includes('담은 후기 핏 평가') && txt.includes('정사이즈 50%') && txt.includes('커요 50%'), '핏 분포(확장 fitLabel 기준)')
  assert.ok(txt.includes('사진 모아보기'), '리뷰 탭')
})

test('웹 렌더: 결과 화면은 onTryOn이 있으면 가상 피팅 바로가기를, 없으면 가상 피팅 카드를 보여주고, 카드는 AI 입어 보기(상의·아우터만)를 쓴다', () => {
  const clothing = { ...PRODUCTS['https://shop-a.example.com/goods/12345'], source: 'demo' }
  const props = { product: clothing, profile, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop }
  const linked = textOf(render(WEB.ResultView, { ...props, onTryOn: noop }))
  assert.ok(linked.includes('가상 피팅') && linked.includes('내 사진에 이 옷'))
  assert.ok(!linked.includes('입어 보기'), '패널은 탭으로 옮겨요')
  const inline = textOf(render(WEB.ResultView, props))
  assert.ok(inline.includes('입어 보기') && inline.includes('Hugging Face'), 'onTryOn이 없으면 결과 화면에 카드')
  const top = render(WEB.TryOnPanel, { product: clothing, profile, verdicts: [], selectedSize: 'M', captureRef: { current: null } })
  assert.ok(/<button[^>]*disabled[^>]*>입어 보기<\/button>/.test(top), '사진이 없으면 입어 보기 비활성')
  assert.ok(!top.includes('Leffa') && !top.includes('IDM-VTON'), '모델 이름은 보여주지 않아요')
  const bottom = textOf(render(WEB.TryOnPanel, { product: { ...clothing, category: 'bottom' }, profile, verdicts: [], selectedSize: 'M', captureRef: { current: null } }))
  assert.ok(bottom.includes('상의·아우터만') && !bottom.includes('입어 보기'))
})

import { measureFromPose, anchorLayout, ellipseCircumference, rowWidth, perspectiveWidth } from '../src/lib/photoBody.js'
import { checkPose as checkScopePose } from '../src/lib/poseCheck.js'

// 가짜 정면 전신: 400×1000 사진, 키 175cm. 눈 y=100, 발뒤꿈치 y=900 → 사진 속 키 800/0.935 ≈ 855.6px → 0.2045cm/px
function fakePose({ shoulderPx = 170, chestPx = 230, waistPx = 200, hipPx = 250, vis = 1, armGap = 600 } = {}) {
  const W = 400
  const H = 1000
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: vis }))
  const set = (i, x, y) => { lm[i] = { x: x / W, y: y / H, visibility: vis } }
  set(2, 190, 100); set(5, 210, 100)
  set(11, 200 - shoulderPx / 2, 250); set(12, 200 + shoulderPx / 2, 250)
  set(23, 160, 550); set(24, 240, 550)
  set(25, 165, 715); set(26, 235, 715)
  set(27, 170, 880); set(28, 230, 880); set(29, 170, 900); set(30, 230, 900)
  // 팔: 기본은 몸통에서 멀리(잘라내지 않음). armGap을 주면 팔 중심선 사이 거리를 그만큼으로
  const ax = armGap / 2
  set(13, 200 - ax, 400); set(14, 200 + ax, 400); set(15, 200 - ax, 560); set(16, 200 + ax, 560)
  const mask = new Float32Array(W * H)
  // 몸통 높이별 너비: 가슴(어깨~골반 33%), 허리(62%), 엉덩이(108%) 근처를 그 너비로 칠해요
  const widthAt = (y) => { const t = (y - 250) / 300; return t < 0.47 ? chestPx : t < 0.85 ? waistPx : hipPx }
  for (let y = 250; y < 600; y++) { const w = widthAt(y); for (let x = Math.round(200 - w / 2); x < Math.round(200 + w / 2); x++) mask[y * W + x] = 1 }
  // 다리: 골반 관절 아래로 두 다리(너비 70px, 가운데 비움)
  for (let y = 600; y < 890; y++) for (const c of [160, 240]) for (let x = c - 35; x < c + 35; x++) mask[y * W + x] = 1
  return { landmarks: lm, width: W, height: H, mask, maskW: W, maskH: H }
}

test('사진 체형 추정(가짜 관절·윤곽): 키로 축척을 잡아 어깨·둘레를 재고 공식값과 섞어 ±12% 안으로 묶는다', () => {
  assert.ok(Math.abs(ellipseCircumference(30, 1) - Math.PI * 30) < 0.01, '원이면 πd')
  const m = new Float32Array([0, 1, 1, 1, 0, 0, 1, 0])
  assert.equal(rowWidth(m, 8, 1, 0, 2), 3)
  assert.equal(rowWidth(m, 8, 1, 0, 4), null, '사람 밖')
  const formula = { shoulder: 45.5, chest: 97.5, waist: 80, hip: 94 }
  const r = measureFromPose({ ...fakePose(), heightCm: 175, formula })
  assert.equal(r.ok, true)
  const cmPerPx = 175 / (800 / 0.935)
  assert.ok(Math.abs(r.raw.shoulder - 170 * cmPerPx * 1.27) <= 0.5, `어깨 ${r.raw.shoulder}`)
  assert.ok(Math.abs(r.raw.chest - ellipseCircumference(perspectiveWidth(230 * cmPerPx, 0.72, r.distanceCm), 0.72) * 1.08) <= 0.5, `가슴 ${r.raw.chest}`)
  assert.ok(r.raw.waist < r.raw.chest && r.raw.hip > r.raw.waist, '허리는 가장 좁고 엉덩이는 넓게')
  for (const k of ['shoulder', 'chest', 'waist', 'hip']) {
    assert.ok(r.values[k] >= formula[k] * 0.88 - 0.5 && r.values[k] <= formula[k] * 1.12 + 0.5, `${k} ±12%`)
  }
  assert.deepEqual(r.warnings, [])
  // 넓은 사람은 공식보다 크게, 좁은 사람은 작게
  const big = measureFromPose({ ...fakePose({ shoulderPx: 190, chestPx: 190 }), heightCm: 175, formula })
  const small = measureFromPose({ ...fakePose({ shoulderPx: 150, chestPx: 150 }), heightCm: 175, formula })
  assert.ok(big.values.shoulder > r.values.shoulder && small.values.shoulder < r.values.shoulder)
  assert.ok(big.values.chest > small.values.chest)
  // 팔이 붙어 몸통이 너무 넓으면 허리는 빼고, 가슴은 비우지 않고 어깨너비로 짐작해 안내
  const arms = measureFromPose({ ...fakePose({ chestPx: 300, waistPx: 290 }), heightCm: 175, formula })
  assert.equal(arms.raw.waist, undefined)
  assert.ok(Math.abs(arms.raw.chest - ellipseCircumference(perspectiveWidth(170 * 0.95 * cmPerPx, 0.72, arms.distanceCm), 0.72) * 1.08) <= 0.5, `가슴 ${arms.raw.chest}`)
  assert.ok(arms.warnings.some((w) => w.includes('가슴은 어깨너비로 짐작')))
  // 팔이 허리 옆에 붙어 윤곽에 섞이면(허리 윤곽 280px) 두 팔 중심선 안쪽까지만 몸통으로 봐요
  const merged = measureFromPose({ ...fakePose({ waistPx: 250, armGap: 260 }), heightCm: 175, formula })
  const armHalfCm = (0.055 * (800 / 0.935) / 2) * cmPerPx
  assert.ok(Math.abs(merged.raw.waist - ellipseCircumference(perspectiveWidth(260 * cmPerPx - 2 * armHalfCm, 0.75, merged.distanceCm), 0.75)) <= 0.5, `허리 ${merged.raw.waist}`)
  // 팔에 20% 넘게 가리면 그 부위는 빼고, 허리가 가슴·엉덩이보다 넓으면(헐렁한 옷) 허리를 빼요
  const hidden = measureFromPose({ ...fakePose({ waistPx: 280, armGap: 200 }), heightCm: 175, formula })
  assert.equal(hidden.raw.waist, undefined)
  assert.ok(hidden.warnings.some((w) => w.includes('팔')))
  const loose = measureFromPose({ ...fakePose({ chestPx: 200, waistPx: 240, hipPx: 220 }), heightCm: 175, formula })
  assert.equal(loose.raw.waist, undefined)
  assert.ok(loose.warnings.some((w) => w.includes('헐렁한 옷')))
  // 발이 안 보이면 실패, 키가 없으면 실패
  assert.equal(measureFromPose({ ...fakePose({ vis: 0.2 }), heightCm: 175, formula }).ok, false)
  assert.equal(measureFromPose({ ...fakePose(), heightCm: 0, formula }).ok, false)
  // 미리보기 배치: 상의는 어깨 사이 가운데, 하의는 골반 기준
  const top = anchorLayout(r.anchors, 'top')
  assert.ok(Math.abs(top.leftPct + top.widthPct / 2 - 50) < 0.01 && top.widthPct > (170 / 400) * 100)
  const bottom = anchorLayout(r.anchors, 'bottom')
  assert.ok(bottom.topPct > top.topPct)
})

test('사진 체형 추정: 상체만 나오면 상체 치수만, 하체만 나오면 하체 치수만 재고 팔길이·다리길이도 잰다 (가짜 관절)', () => {
  const formula = { shoulder: 45.5, chest: 97.5, waist: 80, hip: 94, arm: 60, leg: 79 }
  const hide = (pose, idx) => { for (const i of idx) pose.landmarks[i] = { ...pose.landmarks[i], visibility: 0 }; return pose }
  const full = measureFromPose({ ...fakePose(), heightCm: 175, formula })
  assert.equal(full.scope, 'full')
  const cmPerPx = 175 / (800 / 0.935)
  const armPx = Math.hypot(115 - -100, 400 - 250) + 160 // 어깨(115,250)→팔꿈치(-100,400)→손목(-100,560)
  assert.ok(Math.abs(full.raw.arm - armPx * cmPerPx) <= 1, `팔길이 ${full.raw.arm}`)
  assert.ok(Math.abs(full.raw.leg - 330 * cmPerPx * 0.924) <= 1, `다리길이 ${full.raw.leg}`)
  for (const k of ['arm', 'leg']) assert.ok(full.values[k] >= formula[k] * 0.88 - 0.5 && full.values[k] <= formula[k] * 1.12 + 0.5, `${k} ±12%`)
  // 상체만: 발목·발뒤꿈치가 안 보여도 성공, 하체 치수는 없다
  const up = measureFromPose({ ...hide(fakePose(), [27, 28, 29, 30]), heightCm: 175, formula })
  assert.equal(up.ok, true)
  assert.equal(up.scope, 'upper')
  assert.ok(['shoulder', 'chest', 'arm'].every((k) => Number.isFinite(up.raw[k])), JSON.stringify(up.raw))
  assert.ok(!['waist', 'hip', 'thigh', 'leg'].some((k) => k in up.raw), '상체만이면 허리·엉덩이·하체는 없다')
  assert.ok(up.warnings.some((w) => w.includes('상체만')))
  // 하체만: 눈·어깨·팔이 안 보여도 성공, 상체 치수는 없다
  const low = measureFromPose({ ...hide(fakePose(), [2, 5, 11, 12, 13, 14, 15, 16]), heightCm: 175, formula })
  assert.equal(low.ok, true)
  assert.equal(low.scope, 'lower')
  assert.ok(['waist', 'hip', 'thigh', 'leg'].every((k) => Number.isFinite(low.raw[k])), JSON.stringify(low.raw))
  assert.ok(!('shoulder' in low.raw) && !('chest' in low.raw) && !('arm' in low.raw))
  assert.ok(low.warnings.some((w) => w.includes('하체만')))
  // 범위를 고르면 그쪽만 재고, 그쪽이 안 보이면 실패
  const onlyUp = measureFromPose({ ...fakePose(), heightCm: 175, formula, want: 'upper' })
  assert.equal(onlyUp.scope, 'upper')
  assert.equal(onlyUp.raw.shoulder, full.raw.shoulder)
  assert.ok(!('hip' in onlyUp.raw) && !('leg' in onlyUp.raw))
  const onlyLow = measureFromPose({ ...fakePose(), heightCm: 175, formula, want: 'lower' })
  assert.equal(onlyLow.raw.hip, full.raw.hip)
  assert.ok(!('chest' in onlyLow.raw) && !('arm' in onlyLow.raw))
  assert.equal(measureFromPose({ ...hide(fakePose(), [27, 28]), heightCm: 175, formula, want: 'lower' }).ok, false)
  const noFeet = hide(fakePose(), [27, 28]).landmarks
  assert.equal(checkScopePose(noFeet).code, 'feet')
  assert.notEqual(checkScopePose(noFeet, 'upper').code, 'feet')
  assert.notEqual(checkScopePose(hide(fakePose(), [2, 5, 11, 12]).landmarks, 'lower').code, 'upper')
  // 잰 위치(선)와 추정 거리를 함께 돌려주고, 가까울수록 너비를 더 줄여 보정해요
  assert.ok(['shoulder', 'chest', 'waist', 'hip', 'arm', 'leg'].every((k) => full.marks[k]?.length >= 2), Object.keys(full.marks).join())
  assert.ok(full.distanceCm > 50 && full.distanceCm < 500, String(full.distanceCm))
  assert.ok(perspectiveWidth(35, 0.72, 80) < perspectiveWidth(35, 0.72, 250) && perspectiveWidth(35, 0.72, 250) <= 35)
  // 다리를 벌려 골반 바로 아래가 비어도(다리 중심이 골반~무릎 선) 허벅지를 재고, 두 다리가 붙으면 절반으로 짐작해요
  const legPose = (spread, w) => {
    const q = fakePose()
    for (const [i, x, y] of [[25, 160 - spread, 770], [26, 240 + spread, 770]]) q.landmarks[i] = { x: x / 400, y: y / 1000, visibility: 1 }
    for (let y = 600; y < 890; y++) {
      q.mask.fill(0, y * 400, (y + 1) * 400)
      for (const dir of [-1, 1]) { const c = 200 + dir * (40 + (spread * (y - 550)) / 220); for (let x = Math.round(c - w / 2); x < c + w / 2; x++) q.mask[y * 400 + x] = 1 }
    }
    return measureFromPose({ ...q, heightCm: 175, formula })
  }
  assert.ok(legPose(80, 60).raw.thigh > 0, '벌린 다리')
  const touching = legPose(0, 90)
  assert.ok(touching.raw.thigh > 0 && touching.warnings.some((w) => w.includes('절반')), '붙은 다리')
  // 상체도 하체도 안 보이면 실패
  assert.equal(measureFromPose({ ...hide(fakePose(), [11, 12, 27, 28]), heightCm: 175, formula }).ok, false)
})

// ---- 입어 보기 1단계-A: 치수 → 옷 윤곽 (fitGeometry, AI 없음) ----
// 모듈이 아직 없을 때(develop)도 다른 테스트는 돌도록, 없으면 빈 객체로 두고 아래 테스트만 실패해요.
const FG = await import('../src/lib/fitGeometry.js').catch(() => ({}))

// 평균 체형(키 175cm) 가짜 관절: 500×1000 사진, 0.2cm/px. 팔은 몸 옆으로 내린 자세예요.
const FIT_CM_PER_PX = 0.2
function fitJoints() {
  return {
    shoulderL: { x: 161, y: 250 }, shoulderR: { x: 339, y: 250 },
    elbowL: { x: 148, y: 400 }, elbowR: { x: 352, y: 400 },
    wristL: { x: 145, y: 530 }, wristR: { x: 355, y: 530 },
    hipL: { x: 205, y: 550 }, hipR: { x: 295, y: 550 },
    neckL: { x: 215, y: 218 }, neckR: { x: 285, y: 218 },
  }
}
const FIT_BODY = { shoulder: 43, chest: 95, arm: 58, topLength: 68.3, outerLength: 71.8 }
const FIT_CHART = {
  S: { shoulder: 44, chest: 100, topLength: 66, arm: 58 },
  M: { shoulder: 46, chest: 106, topLength: 69, arm: 60 },
  L: { shoulder: 48, chest: 112, topLength: 72, arm: 62 },
}
const fitOf = (measures, extra = {}) => FG.fitOutline({ measures, body: FIT_BODY, joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, category: 'top', name: '긴팔 티셔츠', ...extra })
const span = (a, b) => Math.abs(b.x - a.x)
const along = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)

test('사진 체형 추정: 축척(cmPerPx)과 픽셀 관절·목 옆점 추정을 함께 돌려준다 (기존 값은 그대로)', () => {
  const r = measureFromPose({ ...fakePose({ armGap: 260 }), heightCm: 175, formula: { shoulder: 45.5, chest: 97.5, waist: 80, hip: 94 } })
  assert.ok(r.ok)
  assert.ok(Math.abs(r.cmPerPx - 175 / (800 / 0.935)) < 0.001, String(r.cmPerPx))
  const j = r.joints
  assert.deepEqual([j.shoulderL.x, j.shoulderL.y, j.shoulderR.x, j.hipL.y], [115, 250, 285, 550], '픽셀 좌표 그대로')
  assert.ok(j.elbowL && j.wristR, '팔꿈치·손목')
  // 목 옆점: 어깨 관절보다 위, 두 어깨 사이 안쪽
  for (const n of [j.neckL, j.neckR]) assert.ok(n.y < 250 && n.x > 115 && n.x < 285, JSON.stringify(n))
  assert.ok(j.neckL.x < 200 && j.neckR.x > 200, '좌우가 어깨와 같은 쪽')
  // 기존 반환값은 그대로
  assert.ok(r.values.shoulder > 0 && r.anchors.shoulderL && r.marks.shoulder && r.distanceCm > 0)
  // 안 보이는 관절은 null
  const hidden = fakePose({ armGap: 260 })
  hidden.landmarks[13] = { ...hidden.landmarks[13], visibility: 0.1 }
  assert.equal(measureFromPose({ ...hidden, heightCm: 175 }).joints.elbowL, null)
})

test('옷 윤곽(fitGeometry): 평균 체형에서 S<M<L이면 기장·어깨·몸판 폭·소매 끝이 모두 커진다', () => {
  const [s, m, l] = ['S', 'M', 'L'].map((k) => fitOf(FIT_CHART[k]))
  for (const f of [s, m, l]) assert.ok(f.ok, f.reason)
  assert.ok(s.parts.hemY < m.parts.hemY && m.parts.hemY < l.parts.hemY, '밑단이 아래로')
  assert.ok(span(s.parts.seamL, s.parts.seamR) < span(m.parts.seamL, m.parts.seamR) && span(m.parts.seamL, m.parts.seamR) < span(l.parts.seamL, l.parts.seamR), '어깨선 폭')
  assert.ok(span(s.parts.hemL, s.parts.hemR) < span(m.parts.hemL, m.parts.hemR) && span(m.parts.hemL, m.parts.hemR) < span(l.parts.hemL, l.parts.hemR), '몸판 폭')
  const reach = (f) => along(f.parts.sleeveEndL, fitJoints().shoulderL)
  assert.ok(reach(s) < reach(m) && reach(m) < reach(l), '소매 끝이 손 쪽으로')
  // 부위별 차이(cm) = 옷 − 몸. M: 어깨 +3, 가슴 둘레 +11(라벨은 기존 비교 표처럼 단면 +5.5), 팔길이 +2, 총장은 표준 기장(키×0.39)과의 차이
  assert.equal(m.deltas.shoulder.ease, 3)
  assert.equal(m.deltas.chest.ease, 11)
  assert.equal(m.deltas.arm.ease, 2)
  assert.equal(m.deltas.length.ease, 0.7)
  assert.ok(m.labels.some((t) => t.text === '어깨 +3cm'), m.labels.map((t) => t.text).join())
  assert.ok(s.outline.length >= 10 && s.outline.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), '닫힌 다각형')
  // 윤곽은 사진 좌표: 밑단 = 목 옆점 + 총장/cmPerPx
  assert.ok(Math.abs(m.parts.hemY - (218 + 69 / FIT_CM_PER_PX)) < 0.5, String(m.parts.hemY))
})

test('옷 윤곽(fitGeometry): cmPerPx를 두 배로 하면 관절에서 잰 픽셀 길이는 절반이다', () => {
  const a = fitOf(FIT_CHART.L)
  const b = fitOf(FIT_CHART.L, { cmPerPx: FIT_CM_PER_PX * 2 })
  const near = (x, y) => Math.abs(x - y) < 0.6
  assert.ok(near(b.parts.hemY - 218, (a.parts.hemY - 218) / 2), '기장')
  // 옷이 몸보다 넓은 부위(어깨 48 > 43)는 어깨 가운데에서 잰 폭이 절반
  assert.ok(near(span(b.parts.seamL, b.parts.seamR), span(a.parts.seamL, a.parts.seamR) / 2), '어깨선')
  const shL = fitJoints().shoulderL
  assert.ok(near(along(b.parts.sleeveEndL, shL), along(a.parts.sleeveEndL, shL) / 2), '소매')
})

test('옷 윤곽(fitGeometry): 사이즈표에 없는 부위는 그리지 않고 \'정보 없음\'으로 둔다', () => {
  const f = fitOf({ shoulder: 46, chest: 106 })
  assert.ok(f.ok)
  assert.deepEqual([...f.missing].sort(), ['arm', 'length'])
  assert.ok(!f.paths.some((p) => p.part === 'hem' || p.part === 'sleeve'), f.paths.map((p) => p.part).join())
  assert.ok(f.paths.some((p) => p.part === 'shoulder') && f.paths.some((p) => p.part === 'side'))
  assert.ok(f.labels.some((t) => t.part === 'length' && t.text === '총장 정보 없음'))
  assert.ok(f.labels.some((t) => t.part === 'arm' && t.text === '팔길이 정보 없음'))
  assert.equal(f.deltas.length, undefined)
  // 아무 치수도 없으면 그릴 게 없어요
  assert.equal(fitOf({}).ok, false)
  // 관절(어깨·골반)이 없거나 축척이 없으면 못 그려요
  assert.equal(FG.fitOutline({ measures: FIT_CHART.M, body: FIT_BODY, joints: { ...fitJoints(), hipL: null }, cmPerPx: 0.2, category: 'top' }).ok, false)
  assert.equal(FG.fitOutline({ measures: FIT_CHART.M, body: FIT_BODY, joints: fitJoints(), cmPerPx: 0, category: 'top' }).ok, false)
  assert.equal(fitOf(FIT_CHART.M, { category: 'bottom' }).ok, false, '1단계는 상의·아우터만')
})

test('옷 윤곽(fitGeometry): 반팔은 소매를 짧게 그리되 팔길이와 비교하지 않고, 민소매는 소매를 그리지 않는다', () => {
  const short = fitOf({ shoulder: 46, chest: 106, topLength: 69, arm: 22 }, { name: '오버핏 반팔 티셔츠' })
  assert.ok(short.paths.some((p) => p.part === 'sleeve'), '반팔 소매는 그려요')
  assert.equal(short.deltas.arm, undefined, '팔길이(58cm)와 비교하지 않아요')
  assert.ok(short.labels.some((t) => t.part === 'arm' && t.text === '소매 22cm (반팔)'), short.labels.map((t) => t.text).join())
  assert.ok(!short.missing.includes('arm'))
  // 반팔 소매 끝은 팔꿈치보다 어깨 쪽
  const shL = fitJoints().shoulderL
  assert.ok(along(short.parts.sleeveEndL, shL) < along(fitJoints().elbowL, shL))
  // 반팔인데 소매 57cm(화장·긴팔 값)면 반팔 소매로 그리지 않고 정보 없음
  const odd = fitOf({ shoulder: 44, chest: 102, topLength: 67, arm: 57 }, { name: '베이식 코튼 반팔 티셔츠' })
  assert.ok(odd.missing.includes('arm') && !odd.paths.some((p) => p.part === 'sleeve'))
  const sleeveless = fitOf({ shoulder: 40, chest: 100, topLength: 66, arm: 20 }, { name: '민소매 나시' })
  assert.ok(!sleeveless.paths.some((p) => p.part === 'sleeve'))
  assert.ok(!sleeveless.labels.some((t) => t.part === 'arm'), '민소매는 소매 라벨도 없어요')
})

test('옷 윤곽(fitGeometry): 몸보다 작은 사이즈는 윤곽을 몸 안으로 깎지 않고 \'끼일 수 있음\'으로 표시한다', () => {
  const tight = fitOf({ shoulder: 41, chest: 90, topLength: 64, arm: 56 })
  const fit = fitOf({ shoulder: 43, chest: 95, topLength: 64, arm: 56 })
  assert.ok(tight.deltas.chest.tight && tight.deltas.shoulder.tight)
  assert.ok(Math.abs(span(tight.parts.hemL, tight.parts.hemR) - span(fit.parts.hemL, fit.parts.hemR)) < 0.5, '몸 폭에서 멈춰요')
  assert.ok(Math.abs(span(tight.parts.seamL, tight.parts.seamR) - span(fit.parts.seamL, fit.parts.seamR)) < 0.5)
  assert.ok(tight.labels.some((t) => t.text === '가슴 −2.5cm · 끼일 수 있음'), tight.labels.map((t) => t.text).join())
  assert.ok(tight.labels.some((t) => t.text === '어깨 −2cm · 끼일 수 있음'))
  assert.equal(tight.labels.find((t) => t.part === 'chest').key, 'tooTight', '기존 판정 색(작을 수 있음)')
})

test('옷 윤곽(fitGeometry): 아우터는 안에 입을 옷(LAYER_ALLOWANCE)만큼 몸을 키워 비교한다', () => {
  const m = { shoulder: 44, chest: 99, outerLength: 72, arm: 60 } // 가슴 여유 +4cm: 자켓 겹쳐 입기(+6)보다 작아요
  const outer = fitOf(m, { category: 'outer', name: '울 블레이저 자켓' })
  const top = fitOf({ ...m, topLength: 72 }, { category: 'top', name: '긴팔 셔츠' })
  assert.ok(outer.ok && top.ok)
  assert.equal(outer.deltas.chest.ease, 4, '라벨의 숫자는 몸 기준 그대로')
  assert.ok(outer.deltas.chest.tight, '겹쳐 입으면 끼일 수 있어요')
  assert.ok(!top.deltas.chest.tight, '상의로는 넉넉해요')
  assert.ok(span(outer.parts.hemL, outer.parts.hemR) > span(top.parts.hemL, top.parts.hemR), '아우터 윤곽은 안에 입은 옷 폭까지는 넓어요')
  // 아우터 기장은 outerLength를 써요
  assert.ok(Math.abs(outer.parts.hemY - (218 + 72 / FIT_CM_PER_PX)) < 0.5)
  // 패딩은 겹쳐 입기 여유가 더 커요 (가슴 +12)
  const padding = fitOf({ ...m, chest: 105 }, { category: 'outer', name: '숏 패딩', body: { ...FIT_BODY, layer: { chest: 12, shoulder: 2 } } })
  assert.ok(padding.deltas.chest.tight, '+10cm여도 패딩 기준이면 끼일 수 있어요')
})

test('핏 윤곽 미리보기 그림(overlayShapes): 점선 경로·부위 라벨·정보 없음 문장을 사진 좌표로 만든다', () => {
  const f = fitOf({ shoulder: 46, chest: 106, topLength: 69 })
  const o = FG.overlayShapes(f, 500, 1000)
  assert.ok(o.paths.length >= 4 && o.paths.every((p) => /^M[\d.\s,LZ-]+$/.test(p.d)), o.paths.map((p) => p.d).join(' | '))
  assert.ok(o.labels.every((t) => t.x >= 0 && t.x + t.w <= 500 && t.y >= 0 && t.y + t.h <= 1000), '사진 안에')
  assert.ok(o.labels.some((t) => t.text === '어깨 +3cm' && t.key))
  assert.equal(o.missingText, '팔길이 정보 없음')
  assert.ok(o.stroke > 0 && o.font > 0)
})

test('핏 윤곽 미리보기 화면: 웹 컴포넌트가 점선 SVG와 라벨, 사이즈 칩을 그린다', () => {
  const f = fitOf(FIT_CHART.M)
  const html = render(WEB.FitOverlay, { fit: f, width: 500, height: 1000 })
  assert.ok(/<svg[^>]*viewBox="0 0 500 1000"/.test(html), html.slice(0, 200))
  assert.ok(html.includes('stroke-dasharray') && html.includes('어깨 +3cm') && html.includes('총장 +0.7cm') && html.includes('가슴 +5.5cm'))
  const chips = render(WEB.FitSizeChips, { sizes: ['S', 'M', 'L'], value: 'M', onChange: () => {} })
  assert.ok(/aria-checked="true"[^>]*>M</.test(chips), chips)
})

test('모바일 입어 보기: 카드가 사이즈표 실측·추천 사이즈·몸 값을 넘기고, 앱은 숫자만 남겨 시트가 핏 윤곽을 그린다', () => {
  const profile = buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular', measurements: {} }).profile
  const doc = fakeDocument(EXT_HTML)
  const r = analyzePage(doc, 'https://shop.example/p/1', profile)
  const direct = generateFitComment(profile, parsePage(doc, 'https://shop.example/p/1'))
  assert.ok(['top', 'outer'].includes(r.category), r.category)
  assert.equal(r.fitBody.chest, direct.bodyValues.chest, '카드의 부위별 판정과 같은 몸 값')
  assert.ok(Object.values(r.fitBody).every((v) => typeof v === 'number' || typeof v === 'object'))
  const content = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.match(content, /chrome\.fitcheckTryOn\(\{ garment: r\.image, category: r\.category, name: r\.name \|\| '', sizes: r\.exportData\?\.sizeChart\?\.measures \|\| null, size: r\.recommendedSize \|\| null, body: r\.fitBody \|\| null \}\)/)
  const app = readFileSync(new URL('../mobile/App.js', import.meta.url), 'utf8')
  assert.ok(app.includes('sizes: cleanSizes(p.sizes)') && app.includes('body: cleanNumbers(p.body, FIT_BODY_KEYS, true)'), '쇼핑몰 값은 숫자만 남겨요')
  assert.ok(/size\.length > 20 \|\| BAD_KEY\.has\(size\)/.test(app) && /o\[k\] > 0 && o\[k\] < 300/.test(app))
  const tryon = readFileSync(new URL('../mobile/tryon.js', import.meta.url), 'utf8')
  assert.ok(tryon.includes("from '../src/lib/fitGeometry.js'") && tryon.includes('fitOutline(') && tryon.includes('overlayShapes('))
  // 윤곽은 '입혀 보기'(외부 AI)를 누르기 전에 그려요: 사진을 보여줄 때 updateFit, runHfTryOn은 버튼에서만
  assert.ok(/  check\(\)\n\}/.test(tryon) && /  showCheck\(\)\n  updateFit\(\)/.test(tryon))
  assert.equal(tryon.match(/runHfTryOn\(/g).length, 1)
  const build = readFileSync(new URL('./buildMobile.mjs', import.meta.url), 'utf8')
  assert.ok(build.includes('<section class="fit" hidden><h2>핏 윤곽 미리보기</h2>') && build.includes('--v-tooTight:#d23b3b'))
})


test('핏 윤곽(리뷰 반영): 옷장 사이즈표 measures가 비면 담은 사이즈 실측으로 그리고, 모바일은 분석 중 칩을 눌러도 다시 분석하지 않는다', () => {
  // 옷장 사이즈표 measures가 빈 경우는 아래 '사이즈표에 없는 담은 사이즈' 테스트가 tryOnFit으로 확인해요
  const tryon = readFileSync(new URL('../mobile/tryon.js', import.meta.url), 'utf8')
  assert.ok(tryon.includes('if (posing?.for !== target) posing =') && tryon.includes('await posing.promise'), '같은 사진은 한 번만 분석')
  assert.ok(!/\bposeRun\b/.test(tryon))
  assert.match(tryon, /try \{\n    const body = \{ \.\.\.bodyValuesForProfile/, '윤곽 계산 오류는 문장으로 알려요')
})


// ---- 입어 보기 1단계-B: 옷 윤곽 → 마스크 → IDM-VTON (fitMask) ----
// 모듈이 아직 없을 때(develop)도 다른 테스트는 돌도록, 없으면 빈 객체로 두고 아래 테스트만 실패해요.
const FM = await import('../src/lib/fitMask.js').catch(() => ({}))
// 가짜 사람 윤곽(500×1000, fitJoints와 같은 자세): 머리, 몸통(x 190~310, y 205~620), 몸 옆으로 내린 두 팔
function fakePersonMask() {
  const w = 500
  const h = 1000
  const mask = new Float32Array(w * h)
  const on = (x0, x1, y0, y1) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * w + x] = 1
  }
  on(215, 285, 90, 205) // 머리·목
  on(165, 335, 205, 260) // 어깨
  on(190, 310, 260, 620) // 몸통
  on(130, 170, 240, 545) // 왼팔
  on(330, 370, 240, 545) // 오른팔
  on(195, 305, 620, 980) // 다리
  return { mask, maskW: w, maskH: h }
}
const maskOf = (measures, extra = {}) => {
  const fit = fitOf(measures, extra)
  return FM.fitMaskPixels({ fit, joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, width: 500, height: 1000, person: fakePersonMask(), category: extra.category || 'top', ...(extra.mask || {}) })
}
const maskAt = (m, x, y) => m.data[Math.round(y) * m.width + Math.round(x)]
const lowestRow = (m) => {
  for (let y = m.height - 1; y >= 0; y--) for (let x = 0; x < m.width; x++) if (m.data[y * m.width + x]) return y
  return -1
}
const rowSpan = (m, y) => {
  let l = -1
  let r = -1
  for (let x = 0; x < m.width; x++) if (m.data[y * m.width + x]) { if (l < 0) l = x; r = x }
  return l < 0 ? 0 : r - l + 1
}

test('핏 마스크(fitMask): 다각형 채우기는 픽셀 가운데 기준으로 안쪽만 칠한다', () => {
  const out = FM.fillPolygon(new Uint8Array(10 * 10), 10, 10, [{ x: 2, y: 2 }, { x: 6, y: 2 }, { x: 6, y: 5 }, { x: 2, y: 5 }])
  assert.equal(out.reduce((s, v) => s + v, 0), 12, '4×3 칸')
  assert.equal(out[2 * 10 + 2], 1)
  assert.equal(out[5 * 10 + 2], 0, '아래 변 밖')
  // 사진 밖으로 나간 점은 잘라요
  const big = FM.fillPolygon(new Uint8Array(4 * 4), 4, 4, [{ x: -5, y: -5 }, { x: 9, y: -5 }, { x: 9, y: 9 }, { x: -5, y: 9 }])
  assert.equal(big.reduce((s, v) => s + v, 0), 16)
})

test('핏 마스크(fitMask): S<M<L이면 마스크의 밑단이 내려가고 어깨·몸판 폭과 소매가 커진다', () => {
  const [s, m, l] = ['S', 'M', 'L'].map((k) => maskOf(FIT_CHART[k]))
  for (const x of [s, m, l]) assert.ok(x.ok, x.reason)
  assert.ok(lowestRow(s) < lowestRow(m) && lowestRow(m) < lowestRow(l), `밑단 ${lowestRow(s)} ${lowestRow(m)} ${lowestRow(l)}`)
  // 밑단 = 목 옆점 + 총장 / cmPerPx (몸통 사람 영역은 골반 관절선(550)까지라 밑단을 넘지 않아요)
  assert.ok(Math.abs(lowestRow(m) - (218 + 69 / FIT_CM_PER_PX)) <= 1, String(lowestRow(m)))
  const fm = fitOf(FIT_CHART.M)
  const yMid = Math.round((fm.parts.armpitR.y + fm.parts.hemY) / 2)
  assert.ok(rowSpan(s, yMid) < rowSpan(m, yMid) && rowSpan(m, yMid) < rowSpan(l, yMid), '몸판 폭')
  assert.ok(s.area < m.area && m.area < l.area)
  // 소매 끝 근처: L 소매 끝은 칠하고, S는 거기까지 오지 않아요
  const fl = fitOf(FIT_CHART.L)
  const endL = fl.parts.sleeveEndL
  assert.equal(maskAt(l, endL.x, endL.y - 2), 1)
  assert.equal(maskAt(s, endL.x, endL.y + 3), 0)
  assert.deepEqual(m.applied, ['length', 'shoulder', 'chest', 'arm'])
  // 머리·다리·배경은 그대로 둬요
  assert.equal(maskAt(m, 250, 120), 0, '머리')
  assert.equal(maskAt(m, 250, 900), 0, '다리')
  assert.equal(maskAt(m, 20, 400), 0, '배경')
})

test('핏 마스크(fitMask): 몸보다 작은 사이즈도 지금 입은 상의 자리(몸통)는 덮어 몸을 깎지 않는다', () => {
  const tight = maskOf({ shoulder: 38, chest: 84, topLength: 50, arm: 50 })
  assert.ok(tight.ok, tight.reason)
  const P = fakePersonMask()
  // 앞 목선 아래 ~ 골반 관절선(550)의 몸통 픽셀은 모두 칠해요 (총장 50cm면 윤곽 밑단은 y 468이에요)
  const neckFront = fitOf({ shoulder: 38, chest: 84, topLength: 50, arm: 50 }).outline.at(-1)
  let missed = 0
  for (let y = Math.ceil(neckFront.y); y <= 550; y++) for (let x = 190; x < 310; x++) if (P.mask[y * 500 + x] && !maskAt(tight, x, y)) missed++
  assert.equal(missed, 0)
  assert.ok(lowestRow(tight) >= 550 && lowestRow(tight) <= 550 + Math.round(FM.MASK.MARGIN_CM / FIT_CM_PER_PX), String(lowestRow(tight)))
  // 사람 윤곽이 없으면 옷 윤곽만으로 만들어요
  const noPerson = FM.fitMaskPixels({ fit: fitOf(FIT_CHART.M), joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, width: 500, height: 1000, person: null })
  assert.ok(noPerson.ok && noPerson.area > 0 && noPerson.parts.person.every((v) => v === 0))
})

test('핏 마스크(fitMask): 총장·관절이 모자라거나 상의·아우터가 아니면 마스크를 만들지 않고 이유를 준다', () => {
  const noLength = maskOf({ shoulder: 46, chest: 106, arm: 60 })
  assert.equal(noLength.ok, false)
  assert.match(noLength.reason, /총장/)
  assert.equal(FM.fitMaskPixels({ fit: { ok: false, reason: '어깨와 골반이 보이는 정면 사진이 필요해요.' }, joints: fitJoints(), cmPerPx: 0.2, width: 500, height: 1000 }).reason, '어깨와 골반이 보이는 정면 사진이 필요해요.')
  assert.equal(FM.fitMaskPixels({ fit: fitOf(FIT_CHART.M), joints: fitJoints(), cmPerPx: 0.2, width: 500, height: 1000, category: 'bottom' }).ok, false)
  assert.equal(FM.fitMaskPixels({ fit: fitOf(FIT_CHART.M), joints: fitJoints(), cmPerPx: 0, width: 500, height: 1000 }).ok, false)
  // 소매 정보가 없으면 팔 관절선 둘레를 덮고(맨팔로 그리지 않게), 반영한 치수에서 소매는 빼요
  const noArm = maskOf({ shoulder: 46, chest: 106, topLength: 69 })
  const MASK_ARM_PX = FM.MASK.ARM_BAND_CM / FIT_CM_PER_PX
  assert.ok(noArm.ok, noArm.reason)
  assert.deepEqual(noArm.applied, ['length', 'shoulder', 'chest'])
  assert.equal(maskAt(noArm, 146, 470), 1, '긴팔: 손목 쪽 팔도 덮어요')
  // 팔 띠는 손목 아래로도 띠 반지름만큼 덮어요(아래쪽을 평평하게 자르지 않아요)
  const wrL = fitJoints().wristL
  assert.equal(noArm.parts.arm[Math.round(wrL.y + 0.8 * MASK_ARM_PX) * 500 + Math.round(wrL.x)], 1, '손목 아래 둥근 끝')
  // '1/2 하프집업'은 긴팔이에요: 윤곽과 같은 규칙으로 팔 띠를 손목까지 덮어요
  const halfZip = FG.fitOutline({ measures: { shoulder: 46, chest: 106, topLength: 69 }, body: FIT_BODY, joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, category: 'top', name: '1/2 하프집업 맨투맨' })
  assert.equal(halfZip.shortSleeve, false)
  const hz = FM.fitMaskPixels({ fit: halfZip, joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, width: 500, height: 1000, person: fakePersonMask() })
  assert.ok(hz.ok, hz.reason)
  assert.equal(hz.parts.arm[Math.round(wrL.y) * 500 + Math.round(wrL.x)], 1, '손목까지')
  // 손목만 사진 밖이면 팔 띠를 어깨→팔꿈치 방향으로 이어요(fitGeometry와 같은 어림)
  const noWristJ = { ...fitJoints(), wristL: null, wristR: null }
  const fitNoWrist = FG.fitOutline({ measures: { shoulder: 46, chest: 106, topLength: 69 }, body: FIT_BODY, joints: noWristJ, cmPerPx: FIT_CM_PER_PX, category: 'top', name: '긴팔 티셔츠' })
  const bandNoWrist = FM.fitMaskPixels({ fit: fitNoWrist, joints: noWristJ, cmPerPx: FIT_CM_PER_PX, width: 500, height: 1000, person: fakePersonMask() })
  assert.ok(bandNoWrist.ok, bandNoWrist.reason)
  // 팔꿈치 아래(손목 쪽)까지 띠가 이어져요
  const elL = fitJoints().elbowL
  assert.equal(bandNoWrist.parts.arm[Math.round(elL.y + 60) * 500 + Math.round(elL.x)], 1)
  // 그런데 팔이 안 보이면 소매 자리를 못 정해요
  const hidden = { ...fitJoints(), elbowL: null, wristL: null }
  const fitHidden = FG.fitOutline({ measures: { shoulder: 46, chest: 106, topLength: 69 }, body: FIT_BODY, joints: hidden, cmPerPx: FIT_CM_PER_PX, category: 'top', name: '긴팔 티셔츠' })
  const r = FM.fitMaskPixels({ fit: fitHidden, joints: hidden, cmPerPx: FIT_CM_PER_PX, width: 500, height: 1000, person: fakePersonMask() })
  assert.equal(r.ok, false)
  assert.match(r.reason, /팔/)
})

test('옷 윤곽·마스크: 손목만 사진 밖이면 어깨→팔꿈치 방향으로 소매를 이어 그리고 어림(armJoints)으로 표시한다', () => {
  const noWrist = { ...fitJoints(), wristL: null, wristR: null }
  const f = FG.fitOutline({ measures: FIT_CHART.M, body: FIT_BODY, joints: noWrist, cmPerPx: FIT_CM_PER_PX, category: 'top', name: '긴팔 티셔츠' })
  assert.ok(f.ok && f.parts.sleeveEndL && f.parts.sleeveEndR, '소매를 그려요')
  assert.ok(f.approx.includes('armJoints'))
  // 팔꿈치 아래로 이어져요 (긴팔 60cm)
  assert.ok(f.parts.sleeveEndL.y > fitJoints().elbowL.y)
  const m = FM.fitMaskPixels({ fit: f, joints: noWrist, cmPerPx: FIT_CM_PER_PX, width: 500, height: 1000, person: fakePersonMask() })
  assert.ok(m.ok && m.applied.includes('arm'), m.reason)
  // 지금 입은 옷의 어깨 윗부분(목 옆점 높이 ~ 앞 목선)도 덮고, 목은 남겨요
  assert.equal(maskAt(m, 175, 222), 1, '어깨 위')
  assert.equal(maskAt(m, 250, 222), 0, '목')
})

test('핏 마스크(fitMask): 결과 문구는 반영한 사이즈 실측만 적고, 마스크 그림은 불투명 흑백이다', () => {
  assert.equal(FM.fitMaskNote({ size: 'M', measures: FIT_CHART.M, category: 'top', applied: ['length', 'shoulder', 'chest', 'arm'] }), '이 그림은 M 사이즈 실측(총장 69cm·어깨 46cm·소매 60cm)을 반영했어요')
  assert.equal(FM.fitMaskNote({ size: 'L', measures: { outerLength: 72.5, topLength: 70, shoulder: 48 }, category: 'outer', applied: ['length', 'shoulder', 'chest'] }), '이 그림은 L 사이즈 실측(총장 72.5cm·어깨 48cm)을 반영했어요')
  assert.equal(FM.fitMaskNote({ size: 'M', measures: {}, applied: [] }), '')
  assert.equal(FM.NO_FIT_NOTE, '치수 반영 없이 합성했어요')
  assert.deepEqual([...FM.maskRgba(Uint8Array.from([1, 0]))], [255, 255, 255, 255, 0, 0, 0, 255])
})

await atest('hfTryOn: 마스크를 주면 사람 그림의 레이어로 올리고 자동 마스크를 끈다 (IDM-VTON)', async () => {
  clearTryOnCache()
  const { calls, fetchImpl } = fakeHf()
  await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', maskImage: PNG_1PX, fetchImpl })
  const uploads = calls.filter((c) => c.url.endsWith('/upload'))
  assert.equal(uploads.length, 3)
  assert.equal(uploads[2].opts.body.get('files').name, 'mask.png')
  const { data } = JSON.parse(calls.find((c) => c.url.endsWith('/call/tryon')).opts.body)
  assert.equal(data[0].layers.length, 1)
  assert.equal(data[0].layers[0].orig_name, 'mask.png')
  assert.equal(data[3], false, '자동 마스크 끔')
})

await atest('hfTryOn: 결과에 마스크를 실제로 썼는지(maskApplied)를 알려 준다 — IDM은 true, 마스크 없음·Leffa는 false', async () => {
  clearTryOnCache()
  const idm = await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', maskImage: PNG_1PX, fetchImpl: fakeHf().fetchImpl })
  assert.equal(idm.maskApplied, true)
  clearTryOnCache()
  const none = await runHfTryOn({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', fetchImpl: fakeHf().fetchImpl })
  assert.equal(none.maskApplied, false)
  // 화면은 이 값으로 '치수 반영' 문구를 정해요(서버가 Leffa로 보내 마스크를 안 썼으면 반영했다고 쓰지 않아요)
  const panel = readFileSync(new URL('../src/components/TryOnPanel.jsx', import.meta.url), 'utf8')
  assert.ok(panel.includes('const applied = Boolean(maskImage && data.maskApplied)'))
  const tryon = readFileSync(new URL('../mobile/tryon.js', import.meta.url), 'utf8')
  assert.ok(tryon.includes('const applied = Boolean(maskImage && r.maskApplied)'))
})

await atest('서버 /api/tryon: 마스크(PNG data URI)를 Space까지 넘기고, https 주소 마스크는 받지 않는다', async () => {
  clearTryOnCache()
  const { EventEmitter } = await import('node:events')
  const call = async (body) => {
    const { calls, fetchImpl } = fakeHf()
    const origFetch = globalThis.fetch
    globalThis.fetch = fetchImpl
    try {
      const mw = createApiMiddleware({}, { imageSearch: { status: () => ({}) }, priceSearch: { status: () => ({}) } })
      const req = new EventEmitter()
      Object.assign(req, { url: '/api/tryon', method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost' } })
      const out = { status: 0, body: '' }
      const res = { setHeader() {}, set statusCode(v) { out.status = v }, get statusCode() { return out.status }, end(b) { out.body = b; out.done?.() } }
      const done = new Promise((r) => { out.done = r })
      const run = mw(req, res, () => {})
      req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
      await run
      await done
      return { calls, status: out.status }
    } finally {
      globalThis.fetch = origFetch
    }
  }
  const withMask = await call({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', model: 'auto', maskImage: PNG_1PX })
  assert.equal(withMask.status, 200)
  const sent = JSON.parse(withMask.calls.find((c) => c.url.endsWith('/call/tryon')).opts.body).data
  assert.equal(sent[0].layers.length, 1, '마스크가 Space 입력에 들어가요')
  assert.equal(sent[3], false)
  clearTryOnCache()
  const urlMask = await call({ personImage: PNG_1PX, garmentImage: PNG_1PX, category: 'top', model: 'auto', maskImage: 'https://evil.example/mask.png' })
  const sent2 = JSON.parse(urlMask.calls.find((c) => c.url.endsWith('/call/tryon')).opts.body).data
  assert.equal(sent2[0].layers.length, 0, 'https 마스크는 버리고 자동 마스크')
  assert.equal(sent2[3], true)
})

test('입어 보기 마스크 스위치: 기본은 꺼져 있어 마스크를 만들지도 보내지도 않고, 켜면 고른 사이즈 마스크가 요청에 실린다', () => {
  // 공개 IDM-VTON 실험(2026-12-21)에서 사이즈 순서 일치 2/9 → 기본 끔. 시험할 때만 SEND_FIT_MASK를 true로 바꿔 빌드해요.
  assert.equal(FM.SEND_FIT_MASK, false)
  let made = 0
  const make = () => { made += 1; return { maskImage: 'data:image/png;base64,AAAA', size: 'L', note: '이 그림은 L 사이즈 실측(총장 70cm)을 반영했어요' } }
  const off = FM.tryOnMask(make)
  assert.deepEqual(off, { maskImage: null, size: null, note: '' })
  assert.equal(made, 0, '꺼져 있으면 마스크를 계산하지도 않아요')
  // 요청 본문: 웹·모바일과 같은 펼치기 식 — 끄면 PR #14 직후 develop과 같은 키만
  const body = ({ maskImage }) => ({ personImage: 'p', garmentImage: 'g', category: 'top', garmentName: 'n', model: 'auto', ...(maskImage ? { maskImage } : {}) })
  assert.deepEqual(Object.keys(body(off)), ['personImage', 'garmentImage', 'category', 'garmentName', 'model'])
  const on = FM.tryOnMask(make, true)
  assert.equal(made, 1)
  assert.equal(body(on).maskImage, 'data:image/png;base64,AAAA')
  assert.equal(on.size, 'L')
  // 웹·모바일은 스위치를 넘기지 않고 기본값(SEND_FIT_MASK)을 따라요 — 화면에 켜는 버튼 없음
  const panel = readFileSync(new URL('../src/components/TryOnPanel.jsx', import.meta.url), 'utf8')
  assert.ok(panel.includes('tryOnMask(() => sizeMask(padded))'), '웹')
  const tryon = readFileSync(new URL('../mobile/tryon.js', import.meta.url), 'utf8')
  assert.ok(tryon.includes('tryOnMask(sizeMask)'), '모바일')
  assert.ok(!/tryOnMask\([^)]*,\s*true/.test(panel + tryon), '화면 코드에서 강제로 켜지 않아요')
  assert.ok(!/SEND_FIT_MASK|tryOnMask/.test(readFileSync(new URL('./buildMobile.mjs', import.meta.url), 'utf8')), '시트 HTML에 스위치 없음')
  // 꺼져 있으면 모바일 버튼 글자도 develop과 같이 늘 '입혀 보기'
  assert.match(tryon, /if \(!SEND_FIT_MASK \|\| \$\('\.out'\)\.hidden\) go\.textContent = '입혀 보기'/)
})

test('입어 보기(웹·모바일): 고른 사이즈의 마스크를 함께 보내고, 못 만들면 마스크 없이 보내며 결과 아래에 반영 여부를 적는다', () => {
  const panel = readFileSync(new URL('../src/components/TryOnPanel.jsx', import.meta.url), 'utf8')
  assert.ok(panel.includes("from '../lib/fitMask.js'") && panel.includes('fitMaskPixels(') && panel.includes('fitMaskDataUrl('))
  assert.match(panel, /JSON\.stringify\(\{ personImage: padded\.dataUrl, garmentImage, category: product\.category, garmentName: product\.name, model: 'auto', \.\.\.\(maskImage \? \{ maskImage \} : \{\}\) \}\)/)
  assert.ok(panel.includes('NO_FIT_NOTE') && panel.includes('fitMaskNote('))
  // 한 번 누르면 한 번만 불러요(자동 반복 없음)
  assert.equal(panel.match(/fetch\(apiUrl\('\/api\/tryon'\)/g).length, 1)
  const tryon = readFileSync(new URL('../mobile/tryon.js', import.meta.url), 'utf8')
  assert.ok(tryon.includes("from '../src/lib/fitMask.js'") && tryon.includes('fitMaskPixels(') && tryon.includes('fitMaskDataUrl('))
  assert.match(tryon, /runHfTryOn\(\{ personImage: photo, garmentImage: job\.garment, category: job\.category, garmentName: job\.name, \.\.\.\(maskImage \? \{ maskImage \} : \{\}\) \}\)/)
  assert.equal(tryon.match(/runHfTryOn\(/g).length, 1)
  assert.ok(tryon.includes('NO_FIT_NOTE') && tryon.includes('fitMaskNote('))
  const build = readFileSync(new URL('./buildMobile.mjs', import.meta.url), 'utf8')
  assert.ok(build.includes('<p class="fitnote"></p>'), '결과 아래 치수 반영 문구 자리')
})

// ---- 입어 보기 평가 스크립트(evalTryOnFit): PNG 읽기·쓰기, 옷 영역 찾기, cm 오차·IoU·사이즈 순서 (가짜 그림) ----
const PNGLIB = await import('./lib/png.mjs').catch(() => ({}))
const TEV = await import('./lib/tryOnFitEval.mjs').catch(() => ({}))

test('평가(png): RGBA PNG를 쓰고 다시 읽으면 같은 픽셀이다', () => {
  const data = Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 128, 10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 0])
  const back = PNGLIB.decodePng(PNGLIB.encodePng({ width: 3, height: 2, data }))
  assert.deepEqual([back.width, back.height], [3, 2])
  assert.deepEqual([...back.data], [...data])
  assert.throws(() => PNGLIB.decodePng(Buffer.from('not a png')))
})

test('평가(tryOnFitEval): 결과에 그린 옷 영역을 찾아 사이즈표 윤곽과 cm 오차·IoU·사이즈 순서를 잰다', () => {
  const W = 500
  const H = 1000
  const person = new Uint8ClampedArray(W * H * 4).fill(128)
  const paint = (outline) => {
    const m = FM.fillPolygon(new Uint8Array(W * H), W, H, outline)
    const img = new Uint8ClampedArray(person)
    for (let i = 0; i < W * H; i++) if (m[i]) img.set([200, 40, 50, 255], i * 4)
    return { m, img }
  }
  const fits = Object.fromEntries(['S', 'M', 'L'].map((k) => [k, fitOf(FIT_CHART[k])]))
  const J = fitJoints()
  const search = { x0: 0, x1: W - 1, y0: 150, y1: 900 }
  const seed = { x: 250, y: 450, r: 20 }
  const expected = paint(fits.M.outline).m
  const run = (k) => {
    const detected = TEV.garmentRegion({ result: paint(fits[k].outline).img, person, width: W, height: H, color: [200, 50, 60], search, seed })
    return TEV.compareRun({ expected, detected, width: W, height: H, fit: fits.M, joints: J, cmPerPx: FIT_CM_PER_PX })
  }
  const same = run('M')
  assert.ok(same.found && same.iou > 0.99, String(same.iou))
  assert.deepEqual([same.errCm.hem, same.errCm.shoulder, same.errCm.sleeve], [0, 0, 0])
  // L을 그렸는데 M 윤곽과 비교하면 밑단이 3cm(총장 72 − 69) 길게 나와요
  const longer = run('L')
  assert.ok(Math.abs(longer.errCm.hem - 3) <= 0.4, String(longer.errCm.hem))
  assert.ok(longer.errCm.shoulder > 0 && longer.errCm.sleeve > 0 && longer.iou < 0.95)
  // 옷이 안 그려지면(결과 = 입력) 재지 않아요
  const none = TEV.compareRun({ expected, detected: TEV.garmentRegion({ result: person, person, width: W, height: H, color: [200, 50, 60], search, seed }), width: W, height: H, fit: fits.M, joints: J, cmPerPx: FIT_CM_PER_PX })
  assert.equal(none.found, false)
  // 사이즈 순서: 커지면 맞음, 같으면(마스크 없음처럼 한 장) 틀림
  const vals = { S: { hem: 60, shoulder: 44, sleeve: 50 }, M: { hem: 63, shoulder: 46, sleeve: 52 }, L: { hem: 66, shoulder: 48, sleeve: 54 } }
  assert.equal(TEV.sizeOrder(['S', 'M', 'L'], vals).rate, 1)
  assert.equal(TEV.sizeOrder(['S', 'M', 'L'], { S: vals.S, M: vals.S, L: vals.S }).rate, 0)
  // 사이즈표 윤곽 자체가 안 커지는 쌍(같은 치수·몸 폭에 맞춘 값)은 순서에서 빼요
  const flat = TEV.sizeOrder(['S', 'M'], { S: vals.S, M: { ...vals.S, hem: 63 } }, { expected: { S: vals.S, M: { ...vals.S, hem: 63 } } })
  assert.deepEqual([flat.ok, flat.n], [1, 1], '어깨·소매는 기대값이 같아 세지 않고 밑단만')
  assert.ok(same.expectedCm && same.expectedCm.hem === same.valueCm.hem)
  assert.deepEqual(TEV.dominantColor({ width: 10, height: 10, data: new Uint8ClampedArray(400).map((_, i) => (i % 4 === 3 ? 255 : i % 4 === 0 ? 31 : i % 4 === 1 ? 58 : 104)) }), [31, 58, 104])
})

// ---- 입어 보기 실험: 옷 그림을 사이즈 윤곽대로 사진에 붙이기 (garmentPaste, AI 없음) ----
const GP = await import('../src/lib/garmentPaste.js').catch(() => ({}))
const SCI = await import('../src/lib/sizeCompareImage.js').catch(() => ({}))
const GP_W = 400
const GP_H = 500
// 펼친 긴팔 그림: 흰 바탕, 빨간 몸판·소매, 왼쪽 소매 끝만 초록, 밑단 띠 파랑, 뒷목 안쪽 어두운 색
function flatGarment() {
  const data = new Uint8ClampedArray(GP_W * GP_H * 4).fill(255)
  const poly = (color, pts) => {
    const m = FM.fillPolygon(new Uint8Array(GP_W * GP_H), GP_W, GP_H, pts.map(([x, y]) => ({ x, y })))
    for (let i = 0; i < m.length; i++) if (m[i]) data.set([...color, 255], i * 4)
  }
  poly([200, 40, 50], [[160, 60], [110, 80], [30, 340], [70, 355], [112, 180], [112, 430], [288, 430], [288, 180], [330, 355], [370, 340], [290, 80], [240, 60]])
  poly([20, 160, 60], [[39, 310], [30, 340], [70, 355], [78, 325]])
  poly([30, 50, 200], [[112, 410], [112, 430], [288, 430], [288, 410]])
  poly([90, 10, 20], [[160, 60], [180, 72], [200, 76], [220, 72], [240, 60]])
  return { width: GP_W, height: GP_H, data }
}
const gpPhoto = () => {
  const p = fakePersonMask()
  const data = new Uint8ClampedArray(500 * 1000 * 4)
  for (let i = 0; i < p.mask.length; i++) data.set(p.mask[i] ? [240, 240, 240, 255] : [128, 128, 128, 255], i * 4)
  // 맨팔(살색): 팔꿈치 아래
  for (let y = 380; y < 545; y++) for (const [a, b] of [[130, 170], [330, 370]]) for (let x = a; x < b; x++) data.set([200, 140, 110, 255], (y * 500 + x) * 4)
  return { width: 500, height: 1000, data }
}
const pasteOf = (measures, extra = {}) =>
  GP.pasteGarment({ photo: gpPhoto(), garment: flatGarment(), fit: fitOf(measures, extra), joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, person: fakePersonMask(), ...(extra.paste || {}) })
const gpNear = (r, x, y, c) => {
  const i = (Math.round(y) * 500 + Math.round(x)) * 4
  return Math.hypot(...c.map((v, k) => r.data[i + k] - v)) < 30
}

test('옷 붙이기(garmentPaste): 붙인 옷의 밑단·소매 끝이 사이즈 윤곽과 맞고 S<M<L로 커진다', () => {
  const area = []
  for (const k of ['S', 'M', 'L']) {
    const fit = fitOf(FIT_CHART[k])
    const r = pasteOf(FIT_CHART[k])
    assert.ok(r.ok, r.reason)
    const on = Uint8Array.from(r.alpha, (v) => (v >= 0.5 ? 1 : 0))
    const expected = FM.fillPolygon(new Uint8Array(500 * 1000), 500, 1000, fit.outline)
    const opt = { fit, joints: fitJoints(), cmPerPx: FIT_CM_PER_PX }
    const [e, d] = [TEV.measureRegion(expected, 500, 1000, opt), TEV.measureRegion(on, 500, 1000, opt)]
    assert.ok(Math.abs(e.hemY - d.hemY) * FIT_CM_PER_PX <= 0.5, `${k} 밑단 ${e.hemY} ${d.hemY}`)
    for (const i of [0, 1]) assert.ok(Math.abs(e.sleeves[i] - d.sleeves[i]) * FIT_CM_PER_PX <= 1.5, `${k} 소매 ${e.sleeves} ${d.sleeves}`)
    // 소매 폭은 옷 그림을, 목선은 둥근 목을 따르므로(윤곽은 어림 폭·V자) 완전히 겹치지는 않아요
    assert.ok(TEV.iou(expected, on) > 0.8, `${k} IoU ${TEV.iou(expected, on)}`)
    area.push(on.reduce((s, v) => s + v, 0))
  }
  assert.ok(area[0] < area[1] && area[1] < area[2], area.join())
})

test('옷 붙이기(garmentPaste): 몸판과 소매를 나눠 옮겨 밑단 띠는 밑단에, 왼 소매 끝 색은 왼 소매 끝에 온다', () => {
  const fit = fitOf(FIT_CHART.M)
  const r = pasteOf(FIT_CHART.M)
  const P = fit.parts
  const mx = (P.hemL.x + P.hemR.x) / 2
  assert.ok(gpNear(r, mx, P.hemY - 5, [30, 50, 200]), '밑단 띠')
  assert.ok(gpNear(r, mx, (P.armpitL.y + P.hemY) / 2, [200, 40, 50]), '몸판')
  const back = (end, el) => ({ x: end.x + (el.x - end.x) * 0.08, y: end.y + (el.y - end.y) * 0.08 })
  const l = back(P.sleeveEndL, fitJoints().elbowL.x < 250 ? fitJoints().elbowL : fitJoints().elbowR)
  const rr = back(P.sleeveEndR, fitJoints().elbowL.x < 250 ? fitJoints().elbowR : fitJoints().elbowL)
  assert.ok(gpNear(r, l.x, l.y, [20, 160, 60]), '왼 소매 끝은 초록')
  assert.ok(gpNear(r, rr.x, rr.y, [200, 40, 50]), '오른 소매 끝은 빨강')
  // 뒷목 안쪽(어두운 색)은 목에 가려지므로 붙이지 않아요
  for (let i = 0; i < r.data.length; i += 4) assert.ok(Math.hypot(r.data[i] - 90, r.data[i + 1] - 10, r.data[i + 2] - 20) > 20)
  // 옷에서 먼 곳(얼굴·배경·바지)은 사진 그대로예요
  const photo = gpPhoto()
  for (const [x, y] of [[250, 120], [20, 500], [250, 900]]) assert.ok(gpNear(r, x, y, [...photo.data.subarray((y * 500 + x) * 4, (y * 500 + x) * 4 + 3)]))
})

test('옷 붙이기(garmentPaste): 반팔이면 몸판에 겹친 맨팔이 옷 앞에 남는다', () => {
  // 몸판이 팔까지 덮을 만큼 넓은 반팔
  const wide = { shoulder: 50, chest: 190, topLength: 72, arm: 20 }
  const extra = { name: '반팔 티셔츠' }
  const fit = fitOf(wide, extra)
  assert.ok(fit.parts.armpitL.x < 145, '몸판이 팔을 덮는 상황')
  const r = pasteOf(wide, extra)
  assert.ok(r.ok, r.reason)
  assert.ok(gpNear(r, 150, 480, [200, 140, 110]), '팔이 앞')
  assert.ok(gpNear(r, 250, 480, [200, 40, 50]), '몸통은 옷')
})

test('옷 붙이기(garmentPaste): 밑단이 사진 밖이면 그리지 않고 전신에 가까운 사진이 필요하다고 알린다', () => {
  const hemY = fitOf(FIT_CHART.M).parts.hemY
  // 사진 아래쪽을 잘라 밑단 아래로 room(cm)만 남겨요
  const cut = (room, measures = FIT_CHART.M) => {
    const height = Math.round(hemY + room / FIT_CM_PER_PX)
    const p = fakePersonMask()
    return pasteOf(measures, { paste: { photo: { width: 500, height, data: gpPhoto().data.slice(0, 500 * height * 4) }, person: { ...p, mask: p.mask.slice(0, 500 * height), maskH: height } } })
  }
  for (const room of [-10, -4, 0, 0.6]) {
    const r = cut(room)
    assert.equal(r.ok, false, `여유 ${room}cm`)
    assert.match(r.reason, /전신에 가까운 사진이 필요해요/)
  }
  for (const room of [1.4, 2, 7]) assert.ok(cut(room).ok, `여유 ${room}cm`)
  // 같은 사진이라도 짧은 사이즈는 그려요 (S는 M보다 3cm 짧아요)
  assert.ok(cut(-1, FIT_CHART.S).ok)
})

test('옷 붙이기(garmentPaste): 총장·소매가 없거나 옷을 못 찾으면 붙이지 않고 이유를 준다', () => {
  assert.match(pasteOf({ shoulder: 46, chest: 104, arm: 60 }).reason, /총장/)
  assert.match(pasteOf({ shoulder: 46, chest: 104, topLength: 69 }).reason, /소매/)
  const blank = { width: 50, height: 50, data: new Uint8ClampedArray(10000).fill(255) }
  assert.equal(pasteOf(FIT_CHART.M, { paste: { garment: blank } }).ok, false)
  assert.equal(pasteOf(FIT_CHART.M, { paste: { fit: { ok: false, reason: 'x' } } }).reason, 'x')
})

test('옷 붙이기(garmentPaste): 넓은 몸판·투명 바탕 흰옷·가슴 무늬·다른 색 목 시보리에서도 옷 색이 깨지지 않는다', () => {
  // 몸판이 어깨 솔기보다 넓어도 색이 빈(NaN → 검정) 픽셀이 없어요
  const wide = pasteOf({ shoulder: 44, chest: 160, topLength: 69, arm: 60 })
  assert.ok(wide.ok, wide.reason)
  for (let p = 0; p < wide.alpha.length; p++) if (wide.alpha[p] > 0.99) assert.ok(wide.data[p * 4] + wide.data[p * 4 + 1] + wide.data[p * 4 + 2] > 60, `검은 픽셀 ${p % 500},${Math.floor(p / 500)}`)
  // 투명 바탕의 흰옷
  const white = flatGarment()
  for (let i = 0; i < white.data.length; i += 4) {
    if (white.data[i] === 255 && white.data[i + 1] === 255) white.data[i + 3] = 0
    else white.data.set([250, 250, 250], i)
  }
  assert.ok(GP.garmentFeatures(white).ok, GP.garmentFeatures(white).reason)
  // 가슴 무늬와 파란 목 시보리(뒷목 안쪽 아래): 목선은 뒷목 안쪽이 끝나는 곳이고 시보리는 남아요
  const g = flatGarment()
  for (let y = 120; y < 200; y++) for (let x = 170; x < 230; x++) g.data.set([20, 160, 60], (y * GP_W + x) * 4)
  for (let x = 170; x < 230; x++) for (let y = 60, n = 0; n < 8; y++) if (g.data[(y * GP_W + x) * 4] === 200) { g.data.set([30, 50, 200], (y * GP_W + x) * 4); n++ }
  const f = GP.garmentFeatures(g)
  assert.ok(f.front[200] >= 74 && f.front[200] <= 79, String(f.front[200]))
})

test('옷 붙이기(garmentPaste): 그림자를 켜도 옷 앞의 맨팔은 어두워지지 않는다', () => {
  const r = pasteOf({ shoulder: 50, chest: 190, topLength: 72, arm: 20 }, { name: '반팔 티셔츠', paste: { shade: 0.8 } })
  assert.ok(gpNear(r, 150, 480, [200, 140, 110]), [...r.data.subarray((480 * 500 + 150) * 4, (480 * 500 + 150) * 4 + 3)].join())
})

// 어깨 모양(도, cm): 어깨 안쪽 아래 점에서 부채꼴로 옷의 바깥 경계를 따라가요 (AI 다듬기 4차 보고서의 지표와 같은 방법)
// turn: 앞뒤 2.5cm의 방향이 가장 크게 꺾인 각도, horn: 어깨~그 아래 12cm 윤곽이 두 점을 이은 선보다 안으로 파인 깊이
function shoulderShape(alpha, w, joints, cmPerPx) {
  const cm = 1 / cmPerPx
  const h = alpha.length / w
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && alpha[Math.floor(y) * w + Math.floor(x)] >= 0.5
  let turn = 0
  let horn = 0
  for (const [sh, sg] of [[joints.shoulderL, Math.sign(joints.shoulderL.x - joints.shoulderR.x)], [joints.shoulderR, Math.sign(joints.shoulderR.x - joints.shoulderL.x)]]) {
    const edge = []
    for (let a = -100; a <= 40; a += 0.5) {
      const d = [sg * Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]
      let r = 0
      while (r < 32 * cm && on(sh.x - sg * 5 * cm + d[0] * r, sh.y + 9 * cm + d[1] * r)) r += 0.5
      edge.push([sh.x - sg * 5 * cm + d[0] * r, sh.y + 9 * cm + d[1] * r])
    }
    // 1px 간격으로 다시 나누고 0.35cm만큼만 매끈하게(픽셀 계단 없애기)
    const line = [edge[0]]
    for (let i = 1, left = 1; i < edge.length; i++) {
      const [a, b] = [edge[i - 1], edge[i]]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (; left <= l; left++) line.push([0, 1].map((k) => a[k] + ((b[k] - a[k]) * left) / l))
      left -= l
    }
    const sig = 0.35 * cm
    const c = line.map((_, i) => {
      const sum = [0, 0, 0]
      for (let k = -Math.ceil(sig * 3); k <= Math.ceil(sig * 3); k++) {
        const g = Math.exp(-0.5 * (k / sig) ** 2)
        const q = line[Math.max(0, Math.min(line.length - 1, i + k))]
        sum[0] += q[0] * g
        sum[1] += q[1] * g
        sum[2] += g
      }
      return [sum[0] / sum[2], sum[1] / sum[2]]
    })
    const L = Math.round(2.5 * cm)
    for (let i = L; i < c.length - L; i++) {
      if (c[i][1] < sh.y - 3.5 * cm || c[i][1] > sh.y + 8 * cm || (c[i][0] - sh.x) * sg < -3 * cm) continue
      const [a, b] = [[c[i][0] - c[i - L][0], c[i][1] - c[i - L][1]], [c[i + L][0] - c[i][0], c[i + L][1] - c[i][1]]]
      turn = Math.max(turn, (Math.atan2((a[0] * b[1] - a[1] * b[0]) * sg, a[0] * b[0] + a[1] * b[1]) * 180) / Math.PI)
    }
    const near = c.filter(([x, y]) => y > sh.y - 2.5 * cm && y < sh.y + 12 * cm && (x - sh.x) * sg > -6 * cm)
    for (let i = 0; i < near.length; i += 4) {
      for (let j = i + 12; j < near.length; j += 4) {
        const v = [near[j][0] - near[i][0], near[j][1] - near[i][1]]
        for (let k = i; k < j; k++) horn = Math.max(horn, (((near[k][0] - near[i][0]) * v[1] - (near[k][1] - near[i][1]) * v[0]) * -sg) / Math.hypot(...v) / cm)
      }
    }
  }
  return { turn, horn }
}
const GP_XXL = { shoulder: 54, chest: 124, topLength: 76, arm: 64 }
const GP_TEE_XXL = { shoulder: 55, chest: 118, topLength: 76, arm: 23 }
const GP_SHAPES = [['S', FIT_CHART.S], ['L', FIT_CHART.L], ['XXL', GP_XXL], ['반팔 S', { shoulder: 45, chest: 100, topLength: 64, arm: 19 }, '반팔 티셔츠'], ['반팔 XXL', GP_TEE_XXL, '반팔 티셔츠']]
// 어깨가 둥근 사람 윤곽(fakePersonMask는 어깨가 네모라 몸을 덮으면 옷도 네모가 돼요)
const gpRoundPerson = () => {
  const p = fakePersonMask()
  const m = new Uint8Array(500 * 1000)
  for (let y = 90; y < 215; y++) m.fill(1, y * 500 + 215, y * 500 + 285)
  const half = [[285, 205], [325, 228], [345, 243], [358, 262], [366, 300], [372, 400], [370, 545], [335, 545], [335, 400], [325, 300], [312, 320], [305, 620], [305, 980]]
  FM.fillPolygon(m, 500, 1000, [...half, ...half.map(([x, y]) => [500 - x, y]).reverse()].map(([x, y]) => ({ x, y })))
  return { ...p, mask: Float32Array.from(m) }
}

test('옷 붙이기(garmentPaste): 어깨가 각지지 않고, 큰 사이즈도 어깨 끝에 뿔이 없다', () => {
  for (const [k, m, name] of GP_SHAPES) {
    const r = pasteOf(m, { ...(name ? { name } : {}), paste: { person: gpRoundPerson() } })
    assert.ok(r.ok, r.reason)
    const s = shoulderShape(r.alpha, r.width, fitJoints(), FIT_CM_PER_PX)
    // 실제로 입은 티셔츠 3장이 22~29도예요
    assert.ok(s.turn <= 32, `${k} 꺾임 ${s.turn.toFixed(1)}도`)
    assert.ok(s.horn <= 0.2, `${k} 뿔 ${s.horn.toFixed(2)}cm`)
  }
})

test('옷 붙이기(garmentPaste): 어깨를 둥글게 해도 어깨 폭·목 옆점·소매 끝은 사이즈 윤곽 그대로다', () => {
  for (const [k, m, name] of GP_SHAPES) {
    const extra = name ? { name } : {}
    const fit = fitOf(m, extra)
    const r = pasteOf(m, { ...extra, paste: { person: null } }) // 몸을 덮으려고 넓히는 것은 빼고 봐요
    const on = Uint8Array.from(r.alpha, (v) => (v >= 0.5 ? 1 : 0))
    const expected = FM.fillPolygon(new Uint8Array(500 * 1000), 500, 1000, fit.outline)
    const { errCm } = TEV.compareRun({ expected, detected: on, width: 500, height: 1000, fit, joints: fitJoints(), cmPerPx: FIT_CM_PER_PX })
    // 재는 줄에서 윤곽은 직선이라, 볼록한 옷이 2~3cm 넓게 나와요 (고치기 전은 3.2cm까지)
    assert.ok(Math.abs(errCm.shoulder) <= 3, `${k} 어깨 폭 ${errCm.shoulder}cm`)
    assert.ok(Math.abs(errCm.sleeve) <= 1.5, `${k} 소매 끝 ${errCm.sleeve}cm`)
    // 목 옆점: 바로 바깥 열의 옷 윗선이 목 옆점에서 COVER_CM 안에 있어요
    for (const [neck, dir] of [[fit.parts.neckL, -1], [fit.parts.neckR, 1]]) {
      const x = Math.round(neck.x) + dir * 3
      let y = 0
      while (y < 1000 && !on[y * 500 + x]) y++
      assert.ok(Math.abs(y - neck.y) * FIT_CM_PER_PX <= GP.PASTE.COVER_CM + GP.PASTE.COVER_MARGIN_CM, `${k} 목 옆점 ${neck.y} ${y}`)
    }
  }
})

test('옷 붙이기(garmentPaste): 주름을 옮겨도 지금 입은 옷의 밑단 선은 새 옷에 남지 않고, 위쪽 주름은 남는다', () => {
  // 밑단이 y 560인 흰 티: 밑단 바로 위가 어둡고(접힌 선), 가슴 아래(y 400)에 주름이 있어요. 그 아래는 검은 바지예요
  const photo = gpPhoto()
  for (let y = 260; y < 980; y++) {
    const v = y >= 560 ? 40 : (y >= 535 && y < 556) || (y >= 395 && y < 405) ? 190 : 240
    for (let x = 190; x < 310; x++) photo.data.set([v, v, v, 255], (y * 500 + x) * 4)
  }
  // 흰 신발을 밑단으로 착각하지 않아요
  for (let y = 940; y < 980; y++) for (let x = 195; x < 305; x++) photo.data.set([240, 240, 240, 255], (y * 500 + x) * 4)
  const r = pasteOf(GP_XXL, { paste: { photo, shade: 0.8 } })
  assert.ok(r.ok, r.reason)
  // 몸판 가운데 띠의 줄별 빨강 평균
  const row = (y) => {
    let s = 0
    for (let x = 225; x < 275; x++) s += r.data[(y * 500 + x) * 4]
    return s / 50
  }
  const around = Array.from({ length: 30 }, (_, i) => row(545 + i)) // 옛 밑단 ±3cm. 새 밑단 띠는 578부터예요
  const step = Math.max(...around) - Math.min(...around)
  assert.ok(step <= 2, `옛 밑단 자리의 밝기 차이 ${step.toFixed(1)}`)
  assert.ok(row(380) - row(400) > 8, `주름 ${row(380).toFixed(1)} ${row(400).toFixed(1)}`)
})

test('옷 붙이기(garmentPaste): 팔을 옆으로 벌려도 소매 끝 무늬가 눌리지 않고, 어깨에서 몸판과 소매가 벌어지지 않는다', () => {
  const green = (r) => {
    let n = 0
    for (let i = 0; i < r.data.length; i += 4) if (Math.hypot(r.data[i] - 20, r.data[i + 1] - 160, r.data[i + 2] - 60) < 30) n++
    return n
  }
  const measures = { ...FIT_CHART.M, arm: 26 }
  const down = green(pasteOf(measures, { paste: { person: null } }))
  for (const rise of [-140, -90, -60, 0, 40]) { // 팔 끝이 어깨보다 올라간 높이(px)
    const J = fitJoints()
    for (const [s, dir] of [['L', -1], ['R', 1]]) {
      const sh = J[`shoulder${s}`]
      J[`elbow${s}`] = { x: sh.x + dir * 72, y: sh.y - rise / 2 }
      J[`wrist${s}`] = { x: sh.x + dir * 144, y: sh.y - rise }
    }
    const fit = fitOf(measures, { joints: J })
    const r = pasteOf(measures, { paste: { fit, joints: J, person: null } })
    assert.ok(r.ok, r.reason)
    assert.ok(green(r) > down * 0.5, `소매 끝 ${rise}: ${green(r)} / ${down}`)
    // 어깨 솔기 둘레의 열마다: 옷 윗선부터 솔기 높이까지 빈 곳이 없어요
    for (const seam of [fit.parts.seamL, fit.parts.seamR]) {
      for (let x = Math.round(seam.x) - 25; x <= seam.x + 25; x++) {
        let y = 0
        while (y < 999 && r.alpha[y * 500 + x] < 0.5) y++
        for (; y < seam.y + 5; y++) assert.ok(r.alpha[y * 500 + x] >= 0.5, `틈 ${rise}: ${x},${y}`)
      }
    }
  }
})

test('옷 붙이기(garmentPaste): 지금 입은 소매가 상한보다 더 튀어나와도 상한까지는 덮는다', () => {
  // 위팔 옆으로 4cm 튀어나온 옛 소매. 상한을 넘었다고 아예 덮지 않으면 850px쯤 드러나요
  const person = gpRoundPerson()
  for (let y = 270; y < 320; y++) for (let k = 0; k < 20; k++) person.mask[y * 500 + 133 - k] = person.mask[y * 500 + 366 + k] = 1
  const r = pasteOf(GP_SHAPES[3][1], { name: '반팔 티셔츠', paste: { person } })
  let bare = 0
  for (let y = 270; y < 320; y++) for (let x = 0; x < 500; x++) if (person.mask[y * 500 + x] && r.alpha[y * 500 + x] < 0.5) bare++
  assert.ok(bare < 500, `드러난 픽셀 ${bare}`)
})

test('옷 붙이기(garmentPaste): 바탕과 색이 비슷한 옷도 찾고, 여러 벌·접은 옷·소매가 붙은 옷·앞이 열린 아우터는 이유를 준다', () => {
  // 연회색 바탕(228)의 거의 흰 옷: 허용값 40으로는 바탕과 구분되지 않아 좁혀서 다시 찾아요
  const recolor = (g, f) => {
    for (let i = 0; i < g.data.length; i += 4) g.data.set(f([...g.data.subarray(i, i + 3)], (i / 4) % GP_W, Math.floor(i / 4 / GP_W)), i)
    return g
  }
  const isBg = (c) => c.every((v) => v === 255)
  const pale = recolor(flatGarment(), (c) => (isBg(c) ? [228, 228, 228] : [246, 246, 246]))
  assert.ok(GP.garmentFeatures(pale).ok, GP.garmentFeatures(pale).reason)
  // 작은 로고는 지우고, 큰 덩어리가 또 있으면 여러 벌이에요
  const box = (x0, y0, x1, y1, color) => recolor(flatGarment(), (c, x, y) => (x >= x0 && x < x1 && y >= y0 && y < y1 ? color : c))
  assert.ok(GP.garmentFeatures(box(5, 5, 45, 20, [0, 0, 0])).ok)
  assert.match(GP.garmentFeatures(box(125, 440, 390, 495, [0, 0, 0])).reason, /여러 벌/)
  // 한쪽에 다른 옷이 겹치면 좌우가 달라요
  assert.match(GP.garmentFeatures(box(302, 200, 398, 440, [0, 0, 0])).reason, /왼쪽과 오른쪽/)
  // 소매와 몸판 사이가 막히면(겨드랑이가 밑단 근처) 그리지 않아요
  assert.match(GP.garmentFeatures(recolor(flatGarment(), (c, x, y) => (y > 150 && y < 400 && x > 40 && x < 360 ? [200, 40, 50] : c))).reason, /붙어 있어/)
  // 앞이 열려 안감(밝은 색)이 보이는 아우터. 상의로 보면 무늬일 수 있어 그대로 그려요. 가는 지퍼 선은 열린 것으로 보지 않아요
  const open = () => box(175, 80, 225, 430, [225, 200, 160])
  assert.match(GP.garmentFeatures(open(), { category: 'outer' }).reason, /앞이 열린/)
  assert.ok(GP.garmentFeatures(open(), { category: 'top' }).ok)
  assert.ok(GP.garmentFeatures(box(199, 80, 202, 430, [20, 20, 20]), { category: 'outer' }).ok)
  assert.match(pasteOf(FIT_CHART.M, { paste: { garment: open(), category: 'outer' } }).reason, /앞이 열린/)
  // 같은 옷 두 벌 사이에 옅은 그림자가 있어도(허용값을 좁히면 이어져요) 여러 벌로 봐요
  const one = flatGarment()
  const two = { width: GP_W * 2, height: GP_H, data: new Uint8ClampedArray(GP_W * 2 * GP_H * 4).fill(255) }
  for (let y = 0; y < GP_H; y++) {
    const row = one.data.subarray(y * GP_W * 4, (y + 1) * GP_W * 4)
    two.data.set(row, y * GP_W * 2 * 4)
    two.data.set(row, (y * 2 + 1) * GP_W * 4)
    if (y > 100 && y < 420) for (let x = 200; x < 600; x++) if (two.data[(y * GP_W * 2 + x) * 4] === 255) two.data.set([238, 238, 238], (y * GP_W * 2 + x) * 4)
  }
  assert.match(GP.garmentFeatures(two).reason, /여러 벌/)
})

// 무늬 크기 지키기(fabricSheet, 기본 꺼짐)
const FS = await import('../src/lib/fabricSheet.js').catch(() => ({}))
const GP_STRIPE_PX = 16
// 몸판·소매에 가로 줄무늬(반복 16px). 밑단 띠·뒷목·소매 끝 초록은 그대로예요
const stripedGarment = () => {
  const g = flatGarment()
  for (let i = 0; i < GP_W * GP_H; i++) if (g.data[i * 4] === 200 && Math.floor(i / GP_W) % GP_STRIPE_PX < 6) g.data.set([240, 230, 210], i * 4)
  return g
}
const fabricOf = (garment, lengthCm = 69) => GP.garmentFabric({ garment, features: GP.garmentFeatures(garment), lengthCm })
// 몸판 가운데 세로줄에서 줄무늬가 시작하는 자리들의 평균 간격(cm)
const stripeCm = (r, x = 250) => {
  const starts = []
  const pale = (y) => r.data[(y * 500 + x) * 4 + 1] > 135
  for (let y = 330; y < 520; y++) if (pale(y) && !pale(y - 1)) starts.push(y)
  return ((starts.at(-1) - starts[0]) / (starts.length - 1)) * FIT_CM_PER_PX
}

test('무늬 크기 지키기(fabricSheet): 켜면 S와 XXL의 줄 간격(cm)이 원래 옷 그림과 같고, 끄면 사이즈만큼 늘어난다', () => {
  const garment = stripedGarment()
  const fabric = fabricOf(garment)
  const lm = GP.garmentFeatures(garment).lm
  const want = (GP_STRIPE_PX * 69) / (lm.hemY - lm.top + 1)
  const [on, off] = [fabric, null].map((f) => [FIT_CHART.S, GP_XXL].map((m) => stripeCm(pasteOf(m, { paste: { garment, fabric: f } }))))
  for (const cm of on) assert.ok(Math.abs(cm / want - 1) < 0.02, `켬 ${on} 원래 ${want}`)
  assert.ok(off[1] / off[0] > 1.1, `끔 ${off}`)
})

test('무늬 크기 지키기(fabricSheet): 켜도 옷 모양(알파)은 꺼짐과 완전히 같고, 밑단 띠·소매 끝은 옷 끝에 그대로 붙어 있다', () => {
  const garment = stripedGarment()
  const fabric = fabricOf(garment)
  assert.ok(Math.abs(fabric.trimCm.hem - 20 * fabric.srcCm) < 0.6, `밑단 띠 ${fabric.trimCm.hem}`)
  for (const [k, m, name] of GP_SHAPES) {
    const opt = (f) => ({ ...(name ? { name } : {}), paste: { garment, fabric: f, person: gpRoundPerson() } })
    const [on, off] = [pasteOf(m, opt(fabric)), pasteOf(m, opt(null))]
    assert.ok(on.ok && off.ok, on.reason || off.reason)
    assert.deepEqual(on.alpha, off.alpha, `${k} 옷 모양`)
    const fit = fitOf(m, name ? { name } : {})
    assert.ok(gpNear(on, 250, fit.parts.hemY - 5, [30, 50, 200]), `${k} 밑단 띠`)
    // 원단에 바탕(흰색)이나 빈 색(검정)이 섞이지 않아요: 몸판 안쪽은 두 줄 색 사이에만 있어요
    for (let y = 330; y < 480; y++) for (let x = 215; x < 285; x++) {
      const i = (y * 500 + x) * 4
      if (on.alpha[y * 500 + x] === 1) assert.ok(on.data[i] >= 195 && on.data[i] <= 245 && on.data[i + 2] >= 45 && on.data[i + 2] <= 215, `${k} ${x},${y} ${on.data.slice(i, i + 3)}`)
    }
  }
})

test('무늬 크기 지키기(fabricSheet): 기준 총장은 사이즈표 총장의 가운데 값이고, 없으면 원단을 만들지 않아 기존 방식과 픽셀까지 같다', () => {
  assert.equal(FS.referenceLengthCm(FIT_CHART), 69)
  assert.equal(FS.referenceLengthCm({ S: { topLength: 64 }, XXL: { topLength: 76 } }), 70, '짝수면 가운데 둘의 평균')
  assert.equal(FS.referenceLengthCm({ S: { outerLength: 70, topLength: 60 } }, 'outer'), 70)
  assert.equal(FS.referenceLengthCm({ S: { topLength: 66 }, M: { topLength: 690 }, L: { topLength: 72 } }), 69, '단위가 틀린 값은 빼요')
  for (const c of [null, {}, { M: { shoulder: 46 } }, { M: { topLength: 0 } }, { M: null }]) assert.equal(FS.referenceLengthCm(c), null)
  const garment = stripedGarment()
  const features = GP.garmentFeatures(garment)
  for (const lengthCm of [null, undefined, NaN, 0, 700]) assert.equal(GP.garmentFabric({ garment, features, lengthCm }), null)
  assert.equal(GP.garmentFabric({ garment, features: { ok: false }, lengthCm: 69 }), null)
  const read = { garment, features }
  assert.equal(FM.KEEP_FABRIC_SCALE, false, '기본 꺼짐')
  assert.equal(SCI.fabricFor(read, FIT_CHART, 'top'), null, '꺼져 있으면 만들지 않아요')
  assert.equal(SCI.fabricFor(read, { M: { shoulder: 46 } }, 'top', true), null, '총장이 없으면 만들지 않아요')
  const made = SCI.fabricFor(read, FIT_CHART, 'top', true)
  assert.ok(made)
  assert.equal(SCI.fabricFor(read, FIT_CHART, 'top', true), made, '사이즈를 바꿔도 다시 만들지 않아요')
  assert.deepEqual(pasteOf(GP_XXL, { paste: { garment, fabric: null } }).data, pasteOf(GP_XXL, { paste: { garment } }).data)
})

test('무늬 크기 지키기(fabricSheet): 반복이 없는 그림도 크기를 지키고, 고른 색 밑단은 옷 끝에 붙여 두며, 원단 계산은 붙이기 한 장보다 크게 오래 걸리지 않는다', () => {
  // 민무늬 옷 가슴에 초록 네모(60×60px)
  const garment = flatGarment()
  for (let y = 200; y < 260; y++) for (let x = 170; x < 230; x++) garment.data.set([20, 160, 60], (y * GP_W + x) * 4)
  const fabric = fabricOf(garment)
  assert.deepEqual(fabric.sheets.body.period, [])
  const height = (r) => {
    let n = 0
    for (let y = 260; y < 560; y++) if (gpNear(r, 250, y, [20, 160, 60])) n++
    return n * FIT_CM_PER_PX
  }
  const [s, xxl] = [FIT_CHART.S, GP_XXL].map((m) => height(pasteOf(m, { paste: { garment, fabric } })))
  assert.ok(Math.abs(s - 60 * fabric.srcCm) < 0.6 && Math.abs(s - xxl) < 0.4, `${s} ${xxl} 원래 ${60 * fabric.srcCm}`)
  // 6차 실험 코드는 원단 계산이 붙이기의 7배를 넘었어요. 컴퓨터 빠르기에 덜 흔들리게 같은 자리에서 잰 붙이기 시간과 견줘요
  const time = (f) => Math.min(...[0, 1, 2].map(() => {
    const t = performance.now()
    f()
    return performance.now() - t
  }))
  const striped = stripedGarment()
  const paste = time(() => pasteOf(GP_XXL, { paste: { garment: striped } }))
  const make = time(() => fabricOf(striped))
  assert.ok(make < paste * 3, `원단 ${make.toFixed(0)}ms 붙이기 ${paste.toFixed(0)}ms`)
})

test('무늬 크기 지키기(fabricSheet): 줄무늬와 같은 색인 밑단 띠는 큰 사이즈에서도 띠 폭 그대로이고, 가는 줄은 이어 채운 곳까지 간격이 같다', () => {
  const lines = (period, wide, hem = null) => {
    const g = flatGarment()
    for (let i = 0; i < GP_W * GP_H; i++) {
      const y = Math.floor(i / GP_W)
      const band = y >= 410 && g.data[i * 4] === 30
      if (band && hem) g.data.set(hem, i * 4)
      else if ((band || g.data[i * 4] === 200) && y % period < wide) g.data.set([240, 230, 210], i * 4)
      else if (band) g.data.set([200, 40, 50], i * 4)
    }
    return g
  }
  const long = { ...GP_XXL, topLength: 80 }
  const hemY = Math.floor(fitOf(long).parts.hemY)
  const pale = (r, y) => r.data[(y * 500 + 250) * 4 + 1] > 135
  const same = lines(16, 6, [240, 230, 210])
  const r = pasteOf(long, { paste: { garment: same, fabric: fabricOf(same) } })
  let n = 0
  while (pale(r, hemY - 3 - n)) n++
  assert.ok(n * FIT_CM_PER_PX < 6, `띠 ${(n * FIT_CM_PER_PX).toFixed(1)}cm`)
  const thin = lines(8, 4)
  const t = pasteOf(long, { paste: { garment: thin, fabric: fabricOf(thin) } })
  const starts = []
  for (let y = 330; y < hemY - 3; y++) if (pale(t, y) && !pale(t, y - 1)) starts.push(y)
  const gaps = starts.slice(1).map((y, i) => y - starts[i])
  assert.ok(gaps.length > 30 && Math.max(...gaps) - Math.min(...gaps) <= 2, gaps.join())
})

test('무늬 크기 지키기(fabricSheet): 팔이 몸 앞을 지나거나 많이 굽어도 소매 원단이 섞이거나 뒤집히지 않고, 몸판이 민무늬여도 소매 무늬를 찾는다', () => {
  // 왼 소매만 초록: 몸 가운데를 넘어가도 초록이어야 해요
  const green = flatGarment()
  for (let i = 0; i < GP_W * GP_H; i++) if (i % GP_W < 112 && green.data[i * 4] === 200) green.data.set([20, 160, 60], i * 4)
  const joints = { ...fitJoints(), elbowL: { x: 170, y: 390 }, wristL: { x: 330, y: 400 } }
  const fit = fitOf(FIT_CHART.M, { joints })
  const [on, off] = [fabricOf(green), null].map((fabric) => pasteOf(FIT_CHART.M, { paste: { garment: green, fabric, fit, joints, person: null } }))
  assert.ok(on.ok, on.reason)
  let [crossed, kept] = [0, 0]
  for (let y = 330; y < 460; y++) for (let x = 256; x < 340; x++) if (gpNear(off, x, y, [20, 160, 60])) {
    crossed++
    if (gpNear(on, x, y, [20, 160, 60])) kept++
  }
  assert.ok(crossed > 200, `가운데를 넘은 소매 ${crossed}`)
  assert.ok(kept > crossed * 0.97, `${kept}/${crossed}`)
  // 아래팔을 위로 접은 팔: 진행 방향의 같은 쪽은 팔 끝까지 같은 부호예요
  const at = FS.armAxis([{ x: 100, y: 0 }, { x: 100, y: 300 }, { x: 160, y: 20 }], { x: 40, y: 8 }, (cm) => cm / FIT_CM_PER_PX)
  assert.equal(at(90, 120, [])[4], at(146, 140, [])[4], '바깥쪽 부호')
  // 민무늬 몸판 + 줄무늬 소매
  const mixed = flatGarment()
  for (let i = 0; i < GP_W * GP_H; i++) if ((i % GP_W < 112 || i % GP_W > 288) && mixed.data[i * 4] === 200 && Math.floor(i / GP_W) % 12 < 5) mixed.data.set([240, 230, 210], i * 4)
  const f = fabricOf(mixed)
  assert.deepEqual(f.sheets.body.period, [])
  for (const s of f.sheets.sleeves) assert.ok(s.period.length > 0, '소매 반복')
})

test('무늬 크기 지키기(fabricSheet): 굽은 팔에서도 소매 무늬가 제자리에 있고, 아주 짧은 소매가 검어지지 않으며, 지퍼·큰 그림을 반복 무늬로 보지 않는다', () => {
  // 소매의 몸 쪽 절반만 초록: 팔을 접거나(소매 띠는 곧음) 옆으로 뻗어도(소매 띠는 굽음) 기존 붙이기와 같은 쪽에 있어요
  const half = flatGarment()
  for (let i = 0; i < GP_W * GP_H; i++) {
    const [x, y] = [i % GP_W, Math.floor(i / GP_W)]
    const mid = 136 - ((y - 80) * 86) / 267
    if (half.data[i * 4] === 200 && x < 112 && x > mid) half.data.set([20, 160, 60], i * 4)
  }
  for (const [name, wristL, arm] of [['접음', { x: 275, y: 390 }, 60], ['옆으로', { x: 20, y: 400 }, 36]]) {
    const joints = { ...fitJoints(), wristL }
    const m = { ...FIT_CHART.M, arm }
    const fit = fitOf(m, { joints })
    const [on, off] = [fabricOf(half), null].map((fabric) => pasteOf(m, { paste: { garment: half, fabric, fit, joints, person: null } }))
    assert.ok(on.ok, on.reason)
    let [n, moved] = [0, 0]
    for (let y = 230; y < 480; y++) for (let x = 60; x < 340; x++) if (gpNear(off, x, y, [20, 160, 60])) {
      n++
      if (!gpNear(on, x, y, [20, 160, 60])) moved++
    }
    assert.ok(n > 1000 && moved < n * 0.3, `${name} ${moved}/${n}`)
  }
  // 캡 소매: 원단으로 쓸 자리가 하나도 없으면 기존 색 그대로예요
  const cap = { width: GP_W, height: GP_H, data: new Uint8ClampedArray(GP_W * GP_H * 4).fill(255) }
  const shape = FM.fillPolygon(new Uint8Array(GP_W * GP_H), GP_W, GP_H, [[160, 60], [110, 80], [86, 150], [108, 160], [112, 140], [112, 430], [288, 430], [288, 140], [292, 160], [314, 150], [290, 80], [240, 60]].map(([x, y]) => ({ x, y })))
  for (let i = 0; i < shape.length; i++) if (shape[i]) cap.data.set([200, 40, 50, 255], i * 4)
  assert.ok(GP.garmentFeatures(cap).ok, GP.garmentFeatures(cap).reason)
  const tee = { shoulder: 46, chest: 106, topLength: 69, arm: 20 }
  const r = pasteOf(tee, { name: '반팔 티셔츠', paste: { garment: cap, fabric: fabricOf(cap), person: null } })
  assert.ok(r.ok, r.reason)
  let dark = 0
  for (let p = 0; p < r.alpha.length; p++) if (r.alpha[p] === 1 && r.data[p * 4] < 150) dark++
  assert.equal(dark, 0, '검은 픽셀')
  // 가운데 지퍼: 큰 사이즈에서도 밑단까지 이어져요. 큰 동그라미 그림은 반복이 아니에요
  const zip = flatGarment()
  const disc = flatGarment()
  for (let i = 0; i < GP_W * GP_H; i++) {
    const [x, y] = [i % GP_W, Math.floor(i / GP_W)]
    for (const g of [zip, disc]) if (y >= 410 && g.data[i * 4] === 30) g.data.set([200, 40, 50], i * 4)
    if (y > 80 && zip.data[i * 4] === 200 && Math.abs(x - 200) <= 2) zip.data.set([240, 230, 210], i * 4)
    if (Math.hypot(x - 200, y - 220) < 70) disc.data.set([240, 230, 210], i * 4)
  }
  const long = { ...GP_XXL, topLength: 80 }
  const z = pasteOf(long, { paste: { garment: zip, fabric: fabricOf(zip) } })
  for (let y = 300; y < Math.floor(fitOf(long).parts.hemY) - 3; y++) assert.ok([248, 249, 250, 251, 252].some((x) => z.data[(y * 500 + x) * 4 + 1] > 120), `지퍼가 끊김 ${y}`)
  const d = fabricOf(disc)
  assert.deepEqual(d.sheets.body.period, [])
  assert.ok(d.sheets.body.flex, '빈 줄에서 늘어나요')
})

test('무늬 크기 지키기(fabricSheet): 밑단 가까운 로고는 큰 사이즈에서도 한 번만 나오고, 세로 줄무늬의 반복 간격은 정확하다', () => {
  // 밑단 띠 없는 옷 + 초록 로고(y0~y1). striped면 가로 줄무늬 위에
  const logo = (y0, y1, striped) => {
    const g = flatGarment()
    for (let i = 0; i < GP_W * GP_H; i++) {
      const [x, y] = [i % GP_W, Math.floor(i / GP_W)]
      if (y >= 410 && g.data[i * 4] === 30) g.data.set([200, 40, 50], i * 4)
      if (striped && g.data[i * 4] === 200 && y % 16 < 6) g.data.set([240, 230, 210], i * 4)
      if (x >= 185 && x < 215 && y >= y0 && y < y1) g.data.set([20, 160, 60], i * 4)
    }
    return g
  }
  for (const [name, y0, y1, striped, topLength] of [['밑단에 걸친 로고', 408, 422, false, 76], ['밑단 위 로고', 370, 403, false, 85], ['줄무늬 위 로고', 380, 406, true, 80]]) {
    const garment = logo(y0, y1, striped)
    const fabric = fabricOf(garment)
    const r = pasteOf({ ...GP_XXL, topLength }, { paste: { garment, fabric } })
    assert.ok(r.ok, r.reason)
    let [runs, n] = [0, 0]
    for (let y = 300; y < 760; y++) if (gpNear(r, 250, y, [20, 160, 60])) {
      n++
      if (!gpNear(r, 250, y - 1, [20, 160, 60])) runs++
    }
    assert.equal(runs, 1, `${name} ${runs}번`)
    assert.ok(Math.abs(n * FIT_CM_PER_PX - (y1 - y0) * fabric.srcCm) < 0.6, `${name} ${n}px`)
  }
  for (const period of [8, 16, 20]) {
    const g = flatGarment()
    for (let i = 0; i < GP_W * GP_H; i++) if (g.data[i * 4] === 200 && (i % GP_W) % period < period / 2) g.data.set([240, 230, 210], i * 4)
    const found = fabricOf(g).sheets.body.period.filter((v) => !v.along)
    assert.ok(found.length > 0, `${period}px 세로 줄`)
    for (const v of found) assert.ok(Math.abs(v.x / period - Math.round(v.x / period)) < 0.005, `${period}px ${v.x}`)
  }
})

test('무늬 크기 지키기(fabricSheet): 주름 그늘·지퍼·어깨 배색은 로고로 보지 않고, 지퍼가 있는 옷의 로고도 한 번만 나온다', () => {
  const draw = (paint) => {
    const g = flatGarment()
    for (let i = 0; i < GP_W * GP_H; i++) {
      const [x, y] = [i % GP_W, Math.floor(i / GP_W)]
      if (y >= 410 && g.data[i * 4] === 30) g.data.set([200, 40, 50], i * 4)
      const c = g.data[i * 4] === 200 && paint(x, y)
      if (c) g.data.set(c, i * 4)
    }
    return g
  }
  // 회색 옷 밑단의 진한 주름 그늘(색조는 같고 어둡기만 함): 밑단 둘레는 그대로 옷 끝에 붙어 있어요
  const shade = fabricOf(draw((x, y) => (y > 380 && [560, 603, 690].some((s) => Math.abs(x + y - s) < 5) ? [118, 119, 121] : [178, 180, 183])))
  assert.ok(shade.sheets.body.flex, '빈 줄에서 늘어나요')
  // 지퍼 + 옆 로고
  const zip = draw((x, y) => (y > 80 && Math.abs(x - 200) <= 2 ? [240, 230, 210] : x >= 258 && x < 280 && y >= 250 && y < 280 ? [20, 160, 60] : null))
  const wide = { shoulder: 54, chest: 150, topLength: 76, arm: 25 }
  const r = pasteOf(wide, { name: '반팔 티셔츠', paste: { garment: zip, fabric: fabricOf(zip), person: null } })
  assert.ok(r.ok, r.reason)
  let most = 0
  for (let y = 380; y < 620; y++) {
    let runs = 0
    for (let x = 252; x < 420; x++) if (gpNear(r, x, y, [20, 160, 60]) && !gpNear(r, x - 1, y, [20, 160, 60])) runs++
    most = Math.max(most, runs)
  }
  assert.equal(most, 1, `로고 ${most}개`)
  // 어깨·소매 윗부분이 남색인 배색: 몸판과 소매 사이에 바탕색 틈이 생기지 않아요
  const navy = draw((x, y) => (y < 130 ? [30, 50, 200] : null))
  const yoke = { shoulder: 54, chest: 130, topLength: 76, arm: 64 }
  const [on, off] = [fabricOf(navy), null].map((fabric) => pasteOf(yoke, { paste: { garment: navy, fabric, person: null } }))
  let [n, red] = [0, 0]
  for (let y = 225; y < 275; y++) for (let x = 130; x < 370; x++) if (off.alpha[y * 500 + x] === 1 && gpNear(off, x, y, [30, 50, 200])) {
    n++
    if (gpNear(on, x, y, [200, 40, 50])) red++
  }
  assert.ok(n > 1000 && red < n * 0.03, `틈 ${red}/${n}`)
})

test('무늬 크기 지키기(fabricSheet): 밑단 라벨·줄, 가슴 띠, 소매 띠, 줄무늬 옷의 지퍼가 큰 사이즈에서 늘거나 끊기지 않는다', () => {
  const RED = [200, 40, 50]
  const CREAM = [240, 230, 210]
  const draw = (paint) => {
    const g = flatGarment()
    for (let i = 0; i < GP_W * GP_H; i++) {
      const [x, y] = [i % GP_W, Math.floor(i / GP_W)]
      if (y >= 410 && g.data[i * 4] === 30) g.data.set(RED, i * 4)
      const c = (g.data[i * 4] === 200 || g.data[i * 4] === 20) && paint(x, y)
      if (g.data[i * 4] === 20) g.data.set(RED, i * 4)
      if (c) g.data.set(c, i * 4)
    }
    return g
  }
  const big = { shoulder: 54, chest: 130, topLength: 78, arm: 66 }
  const make = (garment, m = big, extra = {}) => pasteOf(m, { paste: { garment, fabric: fabricOf(garment), person: null, ...extra } })
  const column = (r, x, y0, y1) => {
    const runs = []
    for (let y = y0; y < y1; y++) {
      const on = r.data[(y * 500 + x) * 4 + 1] > 135
      if (on && !(y > y0 && r.data[((y - 1) * 500 + x) * 4 + 1] > 135)) runs.push({ y, n: 0 })
      if (on) runs.at(-1).n++
    }
    return runs
  }
  const hem = Math.floor(fitOf(big).parts.hemY) - 3
  // 밑단에 붙은 라벨(약 5cm): 밑단에 붙어 있고 하나예요
  const patch = column(make(draw((x, y) => (y >= 402 && Math.abs(x - 200) < 16 ? CREAM : null))), 250, 300, hem)
  assert.ok(patch.length === 1 && patch[0].y + patch[0].n === hem && patch[0].n * FIT_CM_PER_PX < 8, JSON.stringify(patch))
  // 밑단 위 장식 줄 두 개
  const two = draw((x, y) => ((y >= 400 && y < 405) || (y >= 413 && y < 418) ? CREAM : null))
  assert.equal(column(make(two), 250, 300, hem).length, 2)
  assert.equal(column(make(two, FIT_CHART.S), 250, 300, Math.floor(fitOf(FIT_CHART.S).parts.hemY) - 3).length, 2)
  // 가슴 띠: 몸판 가운데와 옆에서 높이가 같아요
  const band = make(draw((x, y) => (y >= 240 && y < 270 && x > 108 && x < 292 ? CREAM : null)))
  const [mid, side] = [250, 178].map((x) => column(band, x, 330, 520)[0].y)
  assert.ok(Math.abs(mid - side) <= 2, `띠 높이 ${mid} ${side}`)
  // 소매 띠: 소매마다 하나
  const cuff = draw((x, y) => (y >= 250 && y < 264 && (x < 100 || x > 300) ? CREAM : null))
  const r = make(cuff)
  const area = (q) => {
    let n = 0
    for (let y = 380; y < 620; y++) for (let x = 60; x < 185; x++) if (gpNear(q, x, y, CREAM)) n++
    return n
  }
  assert.ok(area(r) < area(make(cuff, big, { fabric: null })) * 1.3, `소매 띠 넓이 ${area(r)}`)
  // 줄무늬 옷의 검은 지퍼는 밑단까지 이어져요
  const zip = make(draw((x, y) => (y > 85 && Math.abs(x - 200) <= 3 ? [20, 20, 24] : y % 16 < 6 ? CREAM : null)))
  for (let y = 300; y < hem; y++) assert.ok([248, 249, 250, 251, 252].some((x) => zip.data[(y * 500 + x) * 4] < 90), `지퍼가 끊김 ${y}`)
})

test('무늬 크기 지키기(fabricSheet): 결이 있는 민무늬는 이어 채운 곳에 줄 자국이 없고, 드문드문한 무늬와 소매 줄무늬도 이어진다', () => {
  let seed = 7
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const draw = (paint) => {
    const g = flatGarment()
    for (let i = 0; i < GP_W * GP_H; i++) {
      if (g.data[i * 4] === 30 || g.data[i * 4] === 20) g.data.set([200, 40, 50], i * 4)
      if (g.data[i * 4] === 200) g.data.set(paint(i % GP_W, Math.floor(i / GP_W)), i * 4)
    }
    return g
  }
  const big = { shoulder: 54, chest: 124, topLength: 80, arm: 64 }
  const make = (garment) => pasteOf(big, { paste: { garment, fabric: fabricOf(garment), person: null } })
  // 결(±15 잡티): 밑단 위 이어 채운 곳에서 위아래 이웃이 같은 색인 픽셀이 드물어요
  const r = make(draw(() => [90, 110, 160].map((v) => v + Math.round(rand() * 30 - 15))))
  const same = (y0, y1) => {
    let [n, k] = [0, 0]
    for (let y = y0; y < y1; y++) for (let x = 200; x < 300; x++) {
      n++
      if (Math.abs(r.data[(y * 500 + x) * 4] - r.data[((y + 2) * 500 + x) * 4]) < 1) k++
    }
    return k / n
  }
  const hem = Math.floor(fitOf(big).parts.hemY)
  assert.ok(same(hem - 60, hem - 30) < 0.4, `줄 자국 ${same(hem - 60, hem - 30)}`)
  // 불규칙한 점무늬: 이어 채운 곳에도 점이 있어요
  const dots = Array.from({ length: 170 }, () => [rand() * GP_W, 60 + rand() * 380])
  const d = make(draw((x, y) => (dots.some(([a, b]) => Math.hypot(x - a, y - b) < 6) ? [20, 60, 160] : [230, 200, 60])))
  let blue = 0
  for (let y = hem - 60; y < hem - 5; y++) for (let x = 190; x < 310; x++) if (gpNear(d, x, y, [20, 60, 160])) blue++
  assert.ok(blue > 150, `점 ${blue}`)
  // 반복 간격이 하나만 잡힌 줄무늬: 결 방향으로 이어요
  const wavy = fabricOf(draw((x, y) => ((y + 3 * Math.sin(x / 23)) % 24 < 10 ? [240, 230, 210] : [200, 40, 50])))
  for (const s of [wavy.sheets.body, ...wavy.sheets.sleeves]) if (s.period.length === 1) assert.ok(s.shifts.some(([dx, dy]) => Math.abs(dx * s.period[0].y - dy * s.period[0].x) > 1), '결 방향 이동')
})

test('무늬 크기 지키기(fabricSheet): 반팔처럼 작은 조각도 민무늬로 알아보고, 가슴 띠 하나뿐인 옷의 소매 주름을 반복 무늬로 보지 않는다', () => {
  const RED = [200, 40, 50]
  const tee = (paint) => {
    const g = { width: GP_W, height: GP_H, data: new Uint8ClampedArray(GP_W * GP_H * 4).fill(255) }
    const m = FM.fillPolygon(new Uint8Array(GP_W * GP_H), GP_W, GP_H, [[160, 60], [110, 80], [62, 170], [106, 194], [112, 180], [112, 430], [288, 430], [288, 180], [294, 194], [338, 170], [290, 80], [240, 60]].map(([x, y]) => ({ x, y })))
    for (let i = 0; i < m.length; i++) if (m[i]) g.data.set([...(paint(i % GP_W, Math.floor(i / GP_W)) || RED), 255], i * 4)
    return g
  }
  const logo = tee((x, y) => (Math.hypot(x - 92, y - 150) < 8 ? [240, 230, 210] : null))
  for (const g of [tee(() => null), logo]) assert.deepEqual(fabricOf(g).sheets.sleeves.map((s) => [s.extend, s.period.length]), [[true, 0], [true, 0]])
  // 몸판은 세로로 이어지는 결(along)만 있고, 소매는 주름 그늘뿐이에요
  const g = flatGarment()
  for (let i = 0; i < GP_W * GP_H; i++) {
    const [x, y] = [i % GP_W, Math.floor(i / GP_W)]
    if (g.data[i * 4] === 30 || g.data[i * 4] === 20) g.data.set(RED, i * 4)
    if (g.data[i * 4] !== 200) continue
    if (x > 112 && x < 288) { if ([125, 158, 171, 214, 226, 263].some((v) => Math.abs(x - v) < 4)) g.data.set([240, 230, 210], i * 4) } else if (y % 30 < 9) g.data.set([150, 30, 38], i * 4)
  }
  const f = fabricOf(g)
  assert.ok(f.sheets.body.period.length && f.sheets.body.period.every((v) => v.along), JSON.stringify(f.sheets.body.period))
  for (const s of f.sheets.sleeves) assert.ok(s.period.every((v) => v.along), JSON.stringify(s.period))
})

test('무늬 크기 지키기(fabricSheet): 옆선 라벨·배색 줄은 큰 사이즈에서도 폭 그대로이고, 한 방향으로만 반복되는 점무늬도 끝까지 이어진다', () => {
  const GREEN = [20, 160, 60]
  const draw = (paint) => {
    const g = flatGarment()
    for (let i = 0; i < GP_W * GP_H; i++) {
      if (g.data[i * 4] === 30 || g.data[i * 4] === 20) g.data.set([200, 40, 50], i * 4)
      const [x, y] = [i % GP_W, Math.floor(i / GP_W)]
      if (g.data[i * 4] === 200 && x >= 112 && x <= 288 && paint(x, y)) g.data.set(GREEN, i * 4)
    }
    return g
  }
  const big = { shoulder: 54, chest: 134, topLength: 80, arm: 24 } // 긴 소매는 옆선을 가려요
  const make = (g) => pasteOf(big, { name: '반팔 티셔츠', paste: { garment: g, fabric: fabricOf(g), person: null } })
  const row = (r, y) => {
    let n = 0
    for (let x = 0; x < 500; x++) if (gpNear(r, x, y, GREEN)) n++
    return n * FIT_CM_PER_PX
  }
  const cm = 69 / 370 // 옷 그림 1px
  const widest = (r) => Math.max(...[-250, -150, -90, -30].map((k) => row(r, Math.floor(fitOf(big).parts.hemY) + k)))
  const [label, both] = [make(draw((x) => x >= 270)), make(draw((x) => x < 124 || x > 276))]
  assert.ok(widest(label) > 1 && widest(label) < 19 * cm * 1.15, `라벨 폭 ${widest(label)}`)
  assert.ok(widest(both) > 1 && widest(both) < 25 * cm * 1.15, `옆줄 폭 ${widest(both)}`)
  // 옆선에 붙어 있어요
  const { hemY, hemR } = fitOf(big).parts
  assert.ok(gpNear(label, hemR.x - 6, hemY - 60, GREEN), '옆선에서 떨어진 라벨')
  // 옷을 가로지르는 띠는 옆으로 그대로 이어요
  const band = make(draw((x, y) => y >= 240 && y < 270))
  assert.ok(Math.max(...Array.from({ length: 200 }, (_, i) => row(band, 330 + i))) > 29, '가슴 띠')
  // 가로로만 반복되는 점(줄 간격은 불규칙)
  const rows = [90, 118, 171, 196, 243, 262, 311, 338, 389]
  const dots = draw((x, y) => rows.some((v) => Math.hypot((((x - 120) % 40) + 40) % 40 - 20, y - v) < 7))
  const f = fabricOf(dots).sheets.body
  assert.equal(f.period.length, 1, JSON.stringify(f.period))
  const d = make(dots)
  let n = 0
  const hem = Math.floor(fitOf(big).parts.hemY)
  for (let y = hem - 50; y < hem - 4; y++) n += row(d, y)
  assert.ok(n / 46 > 2, `이어 채운 곳의 점 ${n / 46}`)
})

// 밑단 띠·초록 소매 끝을 바탕색으로 지운 옷에 그림을 그려요
const gpPainted = (base, paint) => {
  const g = flatGarment()
  for (let i = 0; i < GP_W * GP_H; i++) {
    if (g.data[i * 4] === 255 || g.data[i * 4] === 90) continue
    g.data.set(paint(i % GP_W, Math.floor(i / GP_W)) || base, i * 4)
  }
  return g
}
const gpExact = (r, x, y, c) => Math.hypot(...c.map((v, k) => r.data[(y * 500 + x) * 4 + k] - v)) < 14

test('무늬 크기 지키기(fabricSheet): 바탕과 색이 비슷하거나 줄무늬·체크 위에 있는 밑단 로고도 큰 사이즈에서 한 번만 나오고, 작은 사이즈에서 잘리지 않는다', () => {
  const [WHITE, GRAY, NAVY, SKY, CREAM] = [[240, 240, 238], [176, 176, 178], [31, 58, 104], [58, 92, 150], [236, 236, 228]]
  const box = (x, y, y0, y1, r = 16) => Math.abs(x - 200) < r && y >= y0 && y < y1
  const long = { ...GP_XXL, topLength: 82 }
  const wrong = []
  const check = (name, garment, color, sizes, cm) => {
    const fabric = fabricOf(garment)
    for (const m of sizes) {
      const r = pasteOf(m, { paste: { garment, fabric, person: null } })
      assert.ok(r.ok, r.reason)
      const runs = []
      for (let y = 300; y < Math.floor(fitOf(m).parts.hemY) - 2; y++) {
        const on = gpExact(r, 250, y, color)
        if (on && !gpExact(r, 250, y - 1, color)) runs.push(0)
        if (on) runs[runs.length - 1]++
      }
      const got = runs.map((n) => n * FIT_CM_PER_PX)
      if (got.length !== 1 || Math.abs(got[0] - cm * fabric.srcCm) >= 0.8) wrong.push(`${name} 총장 ${m.topLength}: ${got.length}번 [${got.map((v) => v.toFixed(1))}]cm`)
    }
  }
  check('흰 옷의 회색 로고', gpPainted(WHITE, (x, y) => box(x, y, 372, 404) && GRAY), GRAY, [FIT_CHART.S, long], 32)
  check('남색 옷의 하늘색 로고', gpPainted(NAVY, (x, y) => box(x, y, 372, 404) && SKY), SKY, [FIT_CHART.S, long], 32)
  check('줄무늬 위 큰 그림', gpPainted(NAVY, (x, y) => (box(x, y, 330, 412, 40) ? [240, 206, 96] : y % 12 < 4 && CREAM)), [240, 206, 96], [long], 82)
  check('체크 위 비슷한 색 그림', gpPainted(SKY, (x, y) => (box(x, y, 330, 412, 40) ? [96, 128, 184] : x % 32 < 10 && y % 32 < 10 && NAVY)), [96, 128, 184], [long], 82)
  assert.deepEqual(wrong, [])
})

test('무늬 크기 지키기(fabricSheet): 진동선에 닿은 덧댄 천은 어깨가 넓어져도 폭이 그대로다', () => {
  const [NAVY, ORANGE] = [[31, 58, 104], [222, 84, 56]]
  const garment = gpPainted(NAVY, (x, y) => y >= 125 && y < 165 && (x < 142 || x > 258) && x >= 105 && x <= 295 && ORANGE)
  const fabric = fabricOf(garment)
  const width = (m) => {
    const r = pasteOf(m, { paste: { garment, fabric, person: null } })
    assert.ok(r.ok, r.reason)
    const rows = []
    for (let y = 230; y < 330; y++) {
      let n = 0
      for (let x = 60; x < 250; x++) if (gpNear(r, x, y, ORANGE)) n++
      if (n > 3) rows.push(n * FIT_CM_PER_PX)
    }
    assert.ok(rows.length > 10, '덧댄 천이 보여요')
    return rows.sort((a, b) => a - b)[rows.length >> 1]
  }
  const [s, xxl] = [width(FIT_CHART.S), width({ ...GP_XXL, shoulder: 58 })]
  assert.ok(xxl / s < 1.25 && xxl / s > 0.8, `덧댄 천 폭 S ${s.toFixed(1)} XXL ${xxl.toFixed(1)}`)
})

test('무늬 크기 지키기(fabricSheet): 9cm보다 넓은 밑단 배색은 사이즈가 달라도 폭이 그대로다', () => {
  const [NAVY, ORANGE] = [[31, 58, 104], [222, 84, 56]]
  const garment = gpPainted(NAVY, (x, y) => y >= 355 && x >= 112 && x <= 288 && ORANGE)
  const fabric = fabricOf(garment)
  for (const m of [FIT_CHART.S, GP_XXL]) {
    const r = pasteOf(m, { paste: { garment, fabric, person: null } })
    let n = 0
    for (let y = 300; y < fitOf(m).parts.hemY; y++) if (gpNear(r, 250, y, ORANGE)) n++
    assert.ok(Math.abs(n * FIT_CM_PER_PX - 75 * fabric.srcCm) < 1, `배색 총장 ${m.topLength}: ${(n * FIT_CM_PER_PX).toFixed(1)}cm, 원래 ${(75 * fabric.srcCm).toFixed(1)}cm`)
  }
})

test('무늬 크기 지키기(fabricSheet): 가운데에서 벗어난 로고가 휘지 않고, 가는 테두리 그림·시보리 위 줄도 크기를 지키며, 빈 곳이 모자란 사이즈에서도 밑단 라벨이 잘리지 않는다', () => {
  const [NAVY, ORANGE] = [[31, 58, 104], [222, 84, 56]]
  const wrong = []
  const spans = (garment, m, horizontal, at, from, to, c = ORANGE, fabric = fabricOf(garment)) => {
    const r = pasteOf(m, { name: '반팔 티셔츠', paste: { garment, fabric, person: null } })
    assert.ok(r.ok, r.reason)
    const hit = []
    for (let i = from; i < to; i++) if (Math.hypot(...c.map((v, k) => r.data[(horizontal ? at * 500 + i : i * 500 + at) * 4 + k] - v)) < 90) hit.push(i)
    return { a: hit[0], b: hit.at(-1) + 1, n: hit.length, cm: (hit.at(-1) + 1 - hit[0]) * FIT_CM_PER_PX }
  }
  const tee = (m) => ({ ...m, arm: 20 })
  // 가슴에서 겨드랑이 아래까지 이어진 세로 로고: 줄마다 같은 자리
  const side = gpPainted(NAVY, (x, y) => x >= 240 && x < 262 && y >= 130 && y < 240 && ORANGE)
  for (const m of [FIT_CHART.S, GP_XXL]) {
    const xs = [285, 300, 315, 330, 345].map((y) => spans(side, tee(m), true, y, 255, 400)).filter((v) => v.n > 5).map((v) => v.a)
    if (xs.length < 3 || Math.max(...xs) - Math.min(...xs) > 1) wrong.push(`휜 로고 ${m.topLength}: ${xs}`)
  }
  // 1px 테두리 그림
  const outline = gpPainted(NAVY, (x, y) => x >= 175 && x < 225 && y >= 200 && y < 260 && !(x > 175 && x < 224 && y > 200 && y < 259) && ORANGE)
  const f = fabricOf(outline)
  for (const topLength of [66, 84]) {
    const cm = spans(outline, tee({ ...GP_XXL, topLength }), false, 250, 300, 560, ORANGE, f).cm
    if (Math.abs(cm - 60 * f.srcCm) > 0.8) wrong.push(`테두리 그림 ${topLength}: ${cm.toFixed(1)}cm, 원래 ${(60 * f.srcCm).toFixed(1)}cm`)
  }
  // 시보리 바로 위의 줄
  const rib = gpPainted(NAVY, (x, y) => (y >= 410 ? [120, 130, 160] : y >= 398 && y < 407 && ORANGE))
  const g = fabricOf(rib)
  assert.ok(g.trimCm.hem > 3, `시보리 ${g.trimCm.hem}`)
  for (const topLength of [66, 84]) {
    const cm = spans(rib, tee({ ...GP_XXL, topLength }), false, 250, 400, 690, ORANGE, g).n * FIT_CM_PER_PX
    if (Math.abs(cm - 9 * g.srcCm) > 0.45) wrong.push(`시보리 위 줄 ${topLength}: ${cm.toFixed(1)}cm, 원래 ${(9 * g.srcCm).toFixed(1)}cm`)
  }
  // 긴 앞면 그림과 밑단 라벨 사이에 빈 줄이 조금뿐인 옷을 10cm 짧게
  const full = gpPainted(NAVY, (x, y) => Math.abs(x - 200) < 20 && ((y >= 150 && y < 350) ? [240, 206, 96] : y >= 408 && y < 422 && ORANGE))
  const label = spans(full, tee({ ...FIT_CHART.S, topLength: 59 }), false, 250, 300, 700)
  if (!(label.cm > 1.5)) wrong.push(`밑단 라벨 ${label.cm}cm`)
  assert.deepEqual(wrong, [])
})

test('무늬 크기 지키기(fabricSheet): 체크 옷의 결이 있는 지퍼는 이어 채운 곳에서도 끊기지 않고, 간격이 좁은 무늬도 반복 그대로 채운다', () => {
  // 지퍼 이의 밝기가 조금씩 달라요(차이 60)
  const zip = gpPainted([96, 140, 190], (x, y) => (Math.abs(x - 200) <= 3 ? (y % 5 < 2 ? [30, 30, 34] : [66, 66, 70]) : x % 32 < 10 && y % 32 < 10 && [236, 236, 228]))
  const long = { ...GP_XXL, topLength: 84 }
  const hem = Math.floor(fitOf(long).parts.hemY) - 3
  const r = pasteOf(long, { paste: { garment: zip, fabric: fabricOf(zip), person: null } })
  let cut = 0
  for (let y = 300; y < hem; y++) if (![248, 249, 250, 251, 252].some((x) => r.data[(y * 500 + x) * 4] < 85)) cut++
  assert.equal(cut, 0, `지퍼가 끊긴 줄 ${cut}`)
  // 1.1cm 간격 점무늬: 이어 채운 밑단에서도 점의 넓이 비율이 위쪽과 같아요
  const dots = gpPainted([31, 58, 104], (x, y) => x % 6 < 3 && y % 6 < 3 && [236, 236, 228])
  const d = pasteOf(long, { paste: { garment: dots, fabric: fabricOf(dots), person: null } })
  const pale = (y0, y1) => {
    let s = 0
    for (let y = y0; y < y1; y++) for (let x = 190; x < 310; x++) s += d.data[(y * 500 + x) * 4]
    return s / (y1 - y0) / 120
  }
  assert.ok(Math.abs(pale(hem - 40, hem - 4) - pale(340, 376)) < 6, `${pale(hem - 40, hem - 4)} ${pale(340, 376)}`)
})

test('무늬 크기 지키기(fabricSheet): 잡티가 있는 무늬도 오래 걸리지 않고, 밑단이 둥근 옷의 라벨이 기울지 않는다', () => {
  let seed = 7
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const noisy = gpPainted([31, 58, 104], (x, y) => (x % 6 < 3 && y % 6 < 3 ? [200, 200, 190] : [90, 110, 150]).map((v) => v + Math.round(rand() * 80 - 40)))
  // 시간은 컴퓨터가 바쁘면 흔들려서, 빈칸 하나를 채우며 색을 몇 번 읽는지 세요 (칸끼리 모두 견주면 30초 넘게 멈춰요)
  const noisyFabric = fabricOf(noisy)
  const sheet = noisyFabric.sheets.body
  assert.ok(sheet.period.length, '반복 무늬')
  sheet.known.forEach((k, p) => { if (!k && p % 20) sheet.known[p] = 2 }) // 세는 데 오래 걸리지 않게 빈칸 20개 중 1개만 채우게 해요
  let reads = 0
  sheet.rgb = new Proxy(sheet.rgb, { get: (t, k) => { reads++; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v } })
  const filled = () => sheet.known.reduce((n, k) => n + (k === 2), 0)
  const before = filled()
  pasteOf({ ...GP_XXL, topLength: 72 }, { paste: { garment: noisy, fabric: noisyFabric, person: null } })
  const cells = filled() - before
  assert.ok(cells > 100, `채운 칸 ${cells}`)
  assert.ok(reads / cells < 10000, `한 칸에 색 읽기 ${Math.round(reads / cells)}번`)
  // 옆으로 갈수록 올라가는 밑단 + 오른쪽 끝의 곧은 라벨
  const g = gpPainted([31, 58, 104], (x, y) => x >= 262 && x < 276 && y >= 370 && y < 402 && [222, 84, 56])
  for (let y = 380; y < 432; y++) for (let x = 105; x < 296; x++) if (y > 430 - 45 * Math.max(0, (Math.abs(x - 200) - 40) / 48) ** 2) g.data.set([255, 255, 255], (y * GP_W + x) * 4)
  const curved = fabricOf(g)
  for (const topLength of [62, 84]) {
    const m = { ...GP_XXL, topLength, arm: 20 }
    const r = pasteOf(m, { name: '반팔 티셔츠', paste: { garment: g, fabric: curved, person: null } })
    const left = []
    for (let y = 440; y < Math.floor(fitOf(m).parts.hemY) - 3; y++) {
      let x = 270
      while (x < 400 && !gpNear(r, x, y, [222, 84, 56])) x++
      if (x < 400) left.push(x)
    }
    const mid = left.slice(3, -3)
    assert.ok(mid.length > 12 && Math.max(...mid) - Math.min(...mid) <= 6, `기운 라벨 ${topLength}: ${mid}`)
  }
})

test('무늬 크기 지키기(fabricSheet): 빈 줄이 거의 없는 비슷한 색 큰 그림과 가장자리가 흐린 그림도 늘어나지 않고, 어깨 경사·둥근 밑단의 작은 그림이 옆으로 밀리지 않는다', () => {
  const [WHITE, GRAY, NAVY, ORANGE] = [[245, 245, 245], [150, 150, 150], [31, 58, 104], [222, 84, 56]]
  const wrong = []
  const draw = (garment, fabric, topLength) => pasteOf({ ...GP_XXL, topLength, arm: 20 }, { name: '반팔 티셔츠', paste: { garment, fabric, person: null } })
  // [가운데 세로줄에서 그림 길이 cm]
  const tall = (garment, fabric, L, on) => {
    const r = draw(garment, fabric, L)
    let n = 0
    for (let y = 300; y < Math.floor(fitOf({ ...GP_XXL, topLength: L }).parts.hemY) - 3; y++) if (on(r.data.subarray((y * 500 + 250) * 4, (y * 500 + 250) * 4 + 3))) n++
    return n * FIT_CM_PER_PX
  }
  // 겨드랑이 아래를 거의 다 채운 회색 그림(빈 줄 10cm 미만): 가운데 흰 창(60px)의 길이로 재요
  const big = gpPainted(WHITE, (x, y) => Math.abs(x - 200) < 60 && y >= 190 && y < 410 && !(Math.abs(x - 200) < 20 && y >= 240 && y < 300) && GRAY)
  // 위아래 15px에 걸쳐 흐려지는 주황 그림. 진한 곳은 60px
  const soft = gpPainted(WHITE, (x, y) => {
    const t = Math.min(1, Math.max(0, 1 - Math.max(Math.abs(x - 200) - 25, Math.abs(y - 270) - 30) / 15))
    return t > 0 && WHITE.map((v, k) => v + (ORANGE[k] - v) * t)
  })
  for (const [name, g, px, on] of [['회색 큰 그림의 창', big, 60, null], ['흐린 그림', soft, 60, (c) => c[2] < 75]]) {
    const f = fabricOf(g)
    for (const L of [66, 76]) {
      let cm
      if (on) cm = tall(g, f, L, on)
      else {
        const r = draw(g, f, L)
        const runs = []
        for (let y = 290; y < 540; y++) {
          const white = r.data[(y * 500 + 250) * 4] > 200
          if (white && !(r.data[((y - 1) * 500 + 250) * 4] > 200)) runs.push(0)
          if (white && runs.length) runs[runs.length - 1]++
        }
        cm = (runs.find((n) => n > 30) || 0) * FIT_CM_PER_PX
      }
      if (Math.abs(cm - px * f.srcCm) > 1) wrong.push(`${name} ${L}: ${cm.toFixed(1)}cm, 원래 ${(px * f.srcCm).toFixed(1)}cm`)
    }
  }
  // 가운데에서 옆으로 cm. 어깨 경사 위의 견장과 둥근 밑단에 닿은 라벨
  const at = (garment, x0, x1, y0, y1, L, chest) => {
    const r = pasteOf({ ...GP_XXL, chest, topLength: L, arm: 20 }, { name: '반팔 티셔츠', paste: { garment, fabric: fabricOf(garment), person: null } })
    let [s, n] = [0, 0]
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (gpNear(r, x, y, ORANGE)) { s += x; n++ }
    return n > 20 ? (s / n - 250) * FIT_CM_PER_PX : NaN
  }
  const slope = gpPainted(NAVY, (x, y) => x >= 252 && x < 264 && y >= 68 && y < 86 && ORANGE)
  const round = gpPainted(NAVY, (x, y) => x >= 238 && x < 250 && y >= 395 && ORANGE)
  for (let y = 380; y < 432; y++) for (let x = 105; x < 296; x++) if (y > 430 - 45 * Math.max(0, (Math.abs(x - 200) - 40) / 48) ** 2) round.data.set([255, 255, 255], (y * GP_W + x) * 4)
  const cm = fabricOf(slope).srcCm
  const [a, b] = [at(slope, 255, 400, 180, 300, 70, 124), at(round, 255, 400, 450, 640, 76, 140)]
  if (!(Math.abs(a - 58 * cm) < 1.5)) wrong.push(`견장 ${a.toFixed(1)}cm, 원래 ${(58 * cm).toFixed(1)}cm`)
  if (!(Math.abs(b - 44 * cm) < 1.5)) wrong.push(`밑단 라벨 ${b.toFixed(1)}cm, 원래 ${(44 * cm).toFixed(1)}cm`)
  assert.deepEqual(wrong, [])
})

test('무늬 크기 지키기(fabricSheet): 어깨가 평평한 옷의 그림이 어깨선에서 어긋나지 않고, 색이 다른 목 띠가 아래로 번지지 않는다', () => {
  const [WHITE, NAVY, ORANGE] = [[245, 245, 245], [31, 58, 104], [222, 84, 56]]
  const wrong = []
  const tee = (garment, fabric, m) => pasteOf({ ...GP_XXL, arm: 20, ...m }, { name: '반팔 티셔츠', paste: { garment, fabric, person: null } })
  // 어깨가 평평한 옷 + 어깨선을 지나는 세로 그림(옷 끝에는 닿지 않아요)
  const print = (x, y) => x >= 246 && x < 258 && y >= 66 && y < 130
  const boxy = gpPainted(NAVY, (x, y) => print(x, y) && ORANGE)
  for (let y = 63; y < 82; y++) for (let x = 110; x < 291; x++) {
    const i = (y * GP_W + x) * 4
    if (boxy.data[i] === 255) boxy.data.set(print(x, y) ? ORANGE : NAVY, i)
  }
  const flat = fabricOf(boxy)
  assert.ok(flat.sheets.body.flex, '빈 줄로 나누는 옷')
  const r = tee(boxy, flat, {})
  const { edge } = flat.sheets.body.flex
  const seam = Math.round(GP.garmentFeatures(boxy).lm.seamR.y - flat.sheets.body.y0)
  for (const e of edge) if (Math.abs(e[seam] - e[seam + 12]) > 3) wrong.push(`어깨선의 옷 끝 ${e[seam]}px, 조금 아래 ${e[seam + 12]}px`)
  const left = []
  for (let y = 185; y < 330; y++) {
    let x = 255
    while (x < 400 && !gpExact(r, x, y, ORANGE)) x++
    if (x < 400) left.push(x)
  }
  const mid = left.slice(1, -4)
  if (!(mid.length > 40 && Math.max(...mid) - Math.min(...mid) <= 3)) wrong.push(`평평한 어깨의 그림 왼쪽 끝: ${mid}`)

  // 남색 목 띠(경계 2px은 섞인 색)
  const ring = gpPainted(WHITE, () => null)
  const neck = []
  for (let i = 0; i < GP_W * GP_H; i++) if (ring.data[i * 4] === 90) neck.push([i % GP_W, Math.floor(i / GP_W)])
  for (let y = 55; y < 130; y++) for (let x = 130; x < 270; x++) {
    const i = (y * GP_W + x) * 4
    if (ring.data[i] !== 245) continue
    const d = Math.min(...neck.map(([a, b]) => Math.hypot(a - x, b - y)))
    const t = Math.min(1, Math.max(0, (11 - d) / 2))
    ring.data.set(WHITE.map((v, k) => Math.round(v + (NAVY[k] - v) * t)), i)
  }
  const collar = fabricOf(ring)
  assert.ok(collar.sheets.body.flex, '빈 줄로 나누는 옷')
  for (const m of [FIT_CHART.S, { shoulder: 36, chest: 80, topLength: 54 }]) tee(ring, collar, { ...m, arm: 20 })
  const s = collar.sheets.body
  let dirty = 0 // 깎을 때 못 뺀 칸이 전부터 45칸 있어요. 깎아 낸 칸까지 쓰면 160칸이 넘어요
  for (let p = 0; p < s.known.length; p++) if (s.known[p] === 2 && Math.hypot(...WHITE.map((v, k) => s.rgb[p * 3 + k] - v)) > 12) dirty++
  if (dirty > 60) wrong.push(`목 띠 색이 섞인 원단 ${dirty}칸`)
  assert.deepEqual(wrong, [])
})

test('무늬 크기 지키기(fabricSheet): 바탕과 색이 아주 가까운 큰 그림도 cm 크기를 지키며 한 번만 나오고, 앞단추의 간격이 겨드랑이 위아래에서 같고, 가슴의 글자 줄은 벌어지지 않는다', () => {
  const NAVY = [31, 58, 104]
  const wrong = []
  // 색 차이 40의 큰 그림(빈 줄 10cm 미만)과 그 가운데 뚫린 창 60px
  const tone = gpPainted(NAVY, (x, y) => Math.abs(x - 200) < 60 && y >= 190 && y < 410 && !(Math.abs(x - 200) < 20 && y >= 240 && y < 300) && [45, 80, 135])
  const toneFabric = fabricOf(tone)
  // 앞단 색이 따로 없는 단추 7개
  const dots = gpPainted(NAVY, (x, y) => [100, 150, 200, 250, 300, 350, 400].some((c) => Math.hypot(x - 200, y - c) < 5) && [240, 240, 235])
  const dotFabric = fabricOf(dots)
  const panel = gpPainted(NAVY, (x, y) => x >= 140 && x < 260 && y >= 160 && y < 390 && [45, 80, 135])
  const panelFabric = fabricOf(panel)
  // 같은 간격의 넓은 글자 줄 5개(간격 30px, 마지막 두 줄은 겨드랑이 아래)
  const text = gpPainted(NAVY, (x, y) => Math.abs(x - 200) < 40 && [110, 140, 170, 200, 230].some((c) => y >= c && y < c + 15) && [240, 240, 235])
  const textFabric = fabricOf(text)
  // 가운데 세로줄에서 조건에 맞는 구간들 [시작, 끝]
  const runs = (r, hem, ok) => {
    const out = []
    for (let y = 245; y < hem - 3; y++) { // 목 아래부터
      if (!ok(r.data.subarray((y * 500 + 250) * 4, (y * 500 + 250) * 4 + 3))) continue
      if (out.length && out.at(-1)[1] === y - 1) out.at(-1)[1] = y
      else out.push([y, y])
    }
    return out
  }
  for (const topLength of [58, 88]) {
    const m = { ...GP_XXL, topLength }
    const { hemY } = fitOf(m).parts
    const paste = (garment, fabric) => pasteOf(m, { paste: { garment, fabric, person: null } })
    const print = runs(paste(tone, toneFabric), hemY, (c) => c[2] > 120)
    const hole = (print[1][0] - print[0][1] - 1) * FIT_CM_PER_PX
    if (Math.abs(hole - 60 * toneFabric.srcCm) > 1) wrong.push(`창 ${topLength}: ${hole.toFixed(1)}cm, 원래 ${(60 * toneFabric.srcCm).toFixed(1)}cm`)
    const panels = runs(paste(panel, panelFabric), hemY, (v) => v[2] > 120)
    if (panels.length !== 1) wrong.push(`비슷한 색 그림 ${topLength}: ${panels.length}번`)
    const lines = runs(paste(text, textFabric), hemY, (v) => v[0] > 150).map(([a]) => a)
    const rise = (lines[2] - lines[0]) * FIT_CM_PER_PX
    if (Math.abs(rise - 60 * textFabric.srcCm) > 0.6) wrong.push(`겨드랑이 위 글자 줄 ${topLength}: ${rise.toFixed(1)}cm, 원래 ${(60 * textFabric.srcCm).toFixed(1)}cm`)
    const c = runs(paste(dots, dotFabric), hemY, (v) => v[0] > 150).map(([a, b]) => (a + b) / 2)
    const gaps = c.slice(1).map((v, i) => (v - c[i]) * FIT_CM_PER_PX)
    if (!(gaps.length >= 4 && Math.max(...gaps) - Math.min(...gaps) < 0.8)) wrong.push(`단추 간격 ${topLength}: ${gaps.map((v) => v.toFixed(1))}`)
  }
  assert.deepEqual(wrong, [])
})

test('무늬 크기 지키기(fabricSheet): 또렷하고 가는 주름은 그림으로 보지 않고, 아래로 갈수록 그늘진 체크는 가까운 원단의 밝기로 채운다', () => {
  const folds = fabricOf(gpPainted([200, 200, 205], (x, y) => {
    for (let k = 0; k < 9; k++) {
      const c = 195 + k * 24 + ((k * 37) % 11) + (x - 200) * (0.15 + 0.05 * (k % 4))
      if (Math.abs(y - c) < 3 && x > 125 + k * 3 && x < 270 - k * 2) return [180, 180, 185]
    }
  }))
  assert.ok(folds.sheets.body.flex, '주름이 많아도 빈 줄로 나눠요')
  const check = (x, y) => (x % 20 < 8 || y % 20 < 8 ? [210, 150, 90] : [110, 130, 190]).map((v) => v * (1 - 0.45 * clamp01((y - 150) / 280)))
  const clamp01 = (v) => Math.max(0, Math.min(1.25, v))
  const garment = gpPainted([1, 2, 3], check)
  const fabric = fabricOf(garment)
  pasteOf({ ...GP_XXL, topLength: 80 }, { paste: { garment, fabric, person: null } })
  const s = fabric.sheets.body
  let [n, bad] = [0, 0]
  for (let p = 0; p < s.known.length; p++) if (s.known[p] === 2) {
    const [x, y] = [(p % s.w) + s.x0, Math.floor(p / s.w) + s.y0]
    if (x < 100 || x > 300 || y < 200 || y > 460) continue
    n++
    if (Math.hypot(...check(x, y).map((v, k) => v - s.rgb[p * 3 + k])) > 60) bad++
  }
  // 무늬 자리마다 옷 전체에서 한 번만 고르면 10%가 넘어요
  assert.ok(n > 5000 && bad < n * 0.06, `크게 다른 칸 ${bad}/${n}`)
})

test('무늬 크기 지키기(fabricSheet): 큰 사진에서 칸에 걸친 그림도 지키고, 옆선의 가는 그늘·획이 가는 글자 줄을 잘못 보지 않고, 옆이 좁은 비슷한 색 그림이 옆에 또 나오지 않는다', () => {
  const NAVY = [31, 58, 104]
  const TONE = [45, 80, 135]
  const wrong = []
  const column = (r, x, y0, y1, ok) => {
    const out = []
    for (let y = y0; y < y1; y++) if (ok(r.data.subarray((y * 500 + x) * 4, (y * 500 + x) * 4 + 3))) out.push(y)
    return out
  }
  // 두 배 큰 사진(원단을 줄여서 보는 해상도). 그림의 가장자리를 1px씩 밀어 봐요
  const double = (shift) => {
    const g = gpPainted(NAVY, () => null)
    const [W, H] = [GP_W * 2, GP_H * 2]
    const data = new Uint8ClampedArray(W * H * 4)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = ((y >> 1) * GP_W + (x >> 1)) * 4
      const [X, Y] = [x - shift, y - shift]
      const on = g.data[p] === NAVY[0] && Math.abs(X - 400) < 120 && Y >= 380 && Y < 820 && !(Math.abs(X - 400) < 40 && Y >= 480 && Y < 600)
      data.set(on ? [...TONE, 255] : g.data.subarray(p, p + 4), (y * W + x) * 4)
    }
    return { ...g, data, width: W, height: H }
  }
  const long = { ...GP_XXL, topLength: 88 }
  for (const shift of [0, 1]) {
    const garment = double(shift)
    const fabric = fabricOf(garment)
    const r = pasteOf(long, { paste: { garment, fabric, person: null } })
    const on = column(r, 250, 300, 600, (c) => c[2] > 120)
    const hole = Math.max(...on.slice(1).map((y, i) => y - on[i] - 1)) * FIT_CM_PER_PX
    if (Math.abs(hole - 120 * fabric.srcCm) > 1) wrong.push(`큰 사진 ${shift}px: 창 ${hole.toFixed(1)}cm, 원래 ${(120 * fabric.srcCm).toFixed(1)}cm`)
  }
  // 기운 옆선을 따라가는 1.2cm 그늘
  const shade = gpPainted([200, 200, 205], (x, y) => y > 190 && x < 119 + (y - 190) * 0.03 && [180, 180, 185])
  for (let y = 190; y < 432; y++) for (let x = 105; x < 112 + (y - 190) * 0.03; x++) shade.data.set([255, 255, 255], (y * GP_W + x) * 4)
  if (!fabricOf(shade).sheets.body.flex) wrong.push('옆선 그늘 때문에 빈 줄로 나누지 못해요')
  // 획이 가는 글자 5줄: 폭은 80px이고 한 줄에 칠한 칸은 16px뿐
  const text = gpPainted(NAVY, (x, y) => Math.abs(x - 200) < 40 && (x - 160) % 20 < 4 && [110, 140, 170, 200, 230].some((c) => y >= c && y < c + 15) && [240, 240, 235])
  const textFabric = fabricOf(text)
  const t = pasteOf(long, { paste: { garment: text, fabric: textFabric, person: null } })
  let lines = []
  for (let x = 240; x < 262; x++) {
    const on = column(t, x, 245, 600, (c) => c[0] > 150)
    const top = on.filter((y, i) => y - 1 !== on[i - 1])
    if (top.length > lines.length) lines = top
  }
  const rise = (lines[2] - lines[0]) * FIT_CM_PER_PX
  if (!(Math.abs(rise - 60 * textFabric.srcCm) < 0.6)) wrong.push(`가는 글자 줄 ${rise.toFixed(1)}cm, 원래 ${(60 * textFabric.srcCm).toFixed(1)}cm`)
  // 옆선까지 1.5cm만 남은 비슷한 색 그림(아래는 넉넉히 비어 있음)
  const panel = gpPainted(NAVY, (x, y) => Math.abs(x - 200) < 80 && y >= 200 && y < 270 && TONE)
  const wide = { shoulder: 60, chest: 150, topLength: 76, arm: 20 }
  const r = pasteOf(wide, { name: '반팔 티셔츠', paste: { garment: panel, fabric: fabricOf(panel), person: null } })
  const y = Math.round(fitOf(wide, { name: '반팔 티셔츠' }).parts.armpitR.y) + 22
  let pieces = 0
  for (let x = 60, last = false; x < 440; x++) {
    const now = gpExact(r, x, y, TONE)
    if (now && !last) pieces++
    last = now
  }
  if (pieces !== 1) wrong.push(`옆이 좁은 그림 ${pieces}조각`)
  assert.deepEqual(wrong, [])
})

test('무늬 크기 지키기(fabricSheet): 간격이 넓은 무늬의 밑단 로고가 또 나오지 않고, 대각선 줄이 깨끗하고, 큰 비슷한 색 그림이 있어도 옆선 라벨이 붙어 있고, 넓고 부드러운 주름은 그림으로 보지 않는다', () => {
  const wrong = []
  // 채운 원단 칸마다 fn(색, 옷 그림 x, y)
  const filled = (garment, topLength, fn) => {
    const fabric = fabricOf(garment)
    pasteOf({ ...GP_XXL, topLength }, { paste: { garment, fabric, person: null } })
    const s = fabric.sheets.body
    for (let p = 0; p < s.known.length; p++) if (s.known[p] === 2) fn(s.rgb.subarray(p * 3, p * 3 + 3), (p % s.w) + s.x0, Math.floor(p / s.w) + s.y0)
  }
  const far = (c, d) => Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2])
  // 11cm 간격 체크와 밑단 로고
  const LOGO = [240, 200, 30]
  let copies = 0
  filled(gpPainted([60, 80, 140], (x, y) => (x >= 160 && x < 240 && y >= 331 && y < 412 ? LOGO : (x % 60 < 24 || y % 60 < 24) && [225, 225, 215])), 82, (c) => { if (far(c, LOGO) < 30) copies++ })
  if (copies) wrong.push(`로고 색으로 채운 칸 ${copies}`)
  // 간격이 정수가 아닌 대각선 줄
  const stripe = (x, y) => ((x + y) % 9.5 < 4.75 ? [225, 225, 215] : [60, 80, 140])
  let [n, bad] = [0, 0]
  filled(gpPainted([1, 2, 3], stripe), 76, (c, x, y) => {
    if (x < 80 || x > 320 || y > 470) return
    n++
    if (far(c, stripe(x, y)) > 60) bad++
  })
  if (!(n > 5000 && bad < n * 0.01)) wrong.push(`대각선 줄이 어긋난 칸 ${bad}/${n}`)
  // 세로로 긴 비슷한 색 그림과 옆선 라벨
  const [NAVY, RED] = [[31, 58, 104], [200, 30, 30]]
  const label = gpPainted(NAVY, (x, y) => (x >= 112 && x < 124 && y >= 300 && y < 320 ? RED : Math.abs(x - 200) < 50 && y >= 190 && y < 405 && [45, 80, 135]))
  const r = pasteOf({ ...GP_XXL, arm: 22 }, { name: '반팔 티셔츠', paste: { garment: label, fabric: fabricOf(label), person: null } })
  const inside = []
  for (let y = 380; y < 520; y++) {
    const xs = Array.from({ length: 190 }, (_, i) => i + 60)
    const at = xs.find((x) => gpExact(r, x, y, RED))
    const from = xs.find((x) => gpExact(r, x, y, NAVY))
    if (at) inside.push(Math.max(0, at - from) * FIT_CM_PER_PX)
  }
  if (!(inside.length > 10 && inside.sort((p, q) => p - q)[inside.length >> 1] < 1.5)) wrong.push(`옆선 라벨이 안쪽으로 ${inside[inside.length >> 1]?.toFixed(1)}cm`)
  // 두께 3~5cm, 가장자리가 0.6cm에 걸쳐 바뀌는 주름
  const folds = gpPainted([200, 200, 205], (x, y) => {
    if (y < 150) return null
    let d = 0
    for (let k = 0; k < 6; k++) {
      const c = 175 + k * 46 + ((k * 7) % 5) * 3 + (x - 200) * (k - 3) * 0.09
      d = Math.max(d, (30 + ((k * 7) % 25)) * Math.max(0, Math.min(1, (8 + (k % 3) * 2.5 - Math.abs(y - c)) / 3 + 0.5)))
    }
    return d > 0 && [200 - d, 200 - d, 205 - d]
  })
  if (!fabricOf(folds).sheets.body.flex) wrong.push('부드러운 주름 때문에 빈 줄로 나누지 못해요')
  assert.deepEqual(wrong, [])
})

test('크기 비교용 그림: 얼굴과 팔이 함께 보일 때만 모델 착용 사진으로 본다 (펼친 옷도 얼굴·어깨가 잡힐 때가 있다)', () => {
  const lm = (v) => Array.from({ length: 33 }, (_, i) => ({ visibility: v[i] ?? 0 }))
  assert.equal(SCI.wornByPerson(null), false)
  assert.equal(SCI.wornByPerson(lm({ 0: 0.98, 11: 1, 12: 1, 13: 0.21, 14: 0.07, 15: 0.06, 16: 0.07 })), false, '펼친 맨투맨(실측값)')
  assert.equal(SCI.wornByPerson(lm({ 0: 1, 13: 0.53, 14: 0.03, 15: 0.93, 16: 0.08 })), true, '모델 상반신(실측값)')
})

test('크기 비교용 그림: 이름에 반팔이 없는 티셔츠도 사이즈표의 짧은 소매 길이로 소매를 그리고, 핏 윤곽은 바꾸지 않는다', () => {
  const measures = { shoulder: 52, chest: 112, topLength: 72, sleeveLength: 27 }
  const pose = { joints: fitJoints(), cmPerPx: FIT_CM_PER_PX }
  const name = 'Three-Stripe Over T-Shirt (Orange)'
  const fit = fitOf(measures, { name })
  assert.ok(fit.missing.includes('arm'))
  const drawn = SCI.fitForCompare({ fit, measures, body: FIT_BODY, pose, category: 'top', name })
  assert.equal(drawn.paths.filter((p) => p.part === 'sleeve').length, 2)
  assert.deepEqual([drawn.parts.hemY, drawn.parts.seamL, drawn.parts.armpitL], [fit.parts.hemY, fit.parts.seamL, fit.parts.armpitL])
  assert.ok(pasteOf(measures, { paste: { fit: drawn } }).ok)
  // 소매 정보가 있거나, 아예 없거나, 민소매면 그대로예요
  for (const [m, n] of [[FIT_CHART.M, '긴팔 티셔츠'], [{ topLength: 70, chest: 100 }, '티셔츠'], [measures, '코튼 슬리브리스']]) {
    const f = fitOf(m, { name: n })
    assert.equal(SCI.fitForCompare({ fit: f, measures: m, body: FIT_BODY, pose, category: 'top', name: n }), f)
  }
})

await atest('크기 비교용 그림 스위치: 기본은 꺼져 있어 웹 입어 보기 묶음에 코드·문구가 없고, 켜면 안내 문구와 함께 들어간다', async () => {
  assert.equal(FM.SHOW_SIZE_COMPARE, false)
  // 실제 웹 빌드(vite)와 같은 방식으로 묶어요. 켬은 스위치 한 줄만 바꾼 것이에요
  const bundle = async (on) => {
    const flip = { name: 'flip', enforce: 'pre', transform: (c, id) => (on && id.endsWith('/lib/fitMask.js') ? c.replace('SHOW_SIZE_COMPARE = false', 'SHOW_SIZE_COMPARE = true') : null) }
    const r = await viteBuild({
      configFile: false, logLevel: 'silent', esbuild: { jsx: 'automatic', charset: 'utf8' }, plugins: [flip],
      build: { write: false, minify: false, lib: { entry: resolvePath('src/components/TryOnPanel.jsx'), formats: ['es'] }, rollupOptions: { external: [/^react/] } },
    })
    return [].concat(r)[0].output[0].code.replace(/^\s*\/\/.*$/gm, '')
  }
  const [off, on] = await Promise.all([bundle(false), bundle(true)])
  for (const t of ['크기 비교용', '실제로 입은 모습과 다를 수 있어요', 'AI 합성 아님', 'garmentFeatures', 'pasteGarment', 'buildFabric']) {
    assert.ok(!off.includes(t), `꺼짐: ${t} 없음`)
    assert.ok(on.includes(t), `켜짐: ${t}`)
  }
  // 켜도 AI 합성 요청은 하나 그대로이고, 비교 그림은 서버를 부르지 않아요
  const count = (s) => s.match(/apiUrl\("\/api\//g).length
  assert.ok(count(off) >= 2)
  assert.equal(count(on), count(off))
  // 옷장에 담는 사진은 AI 결과뿐이에요(비교 그림을 입은 모습으로 저장하지 않음)
  assert.ok(readFileSync('src/components/TryOnPanel.jsx', 'utf8').includes("captureRef.current = async () => (ai.image ? { image: ai.image, kind: 'ai' } : { image: null, kind: null })"))
  // 모바일은 아직 쓰지 않아요
  for (const f of ['mobile/tryon.js', 'scripts/buildMobile.mjs']) assert.ok(!/garmentPaste|sizeCompareImage|SHOW_SIZE_COMPARE|fabricSheet|KEEP_FABRIC_SCALE/.test(readFileSync(f, 'utf8')), f)
})

test('크기 비교용 그림(SizeCompare): 그리는 동안은 로딩, 못 그리면 이유, 민소매는 미리 이유를 보여주고 늘 AI 합성이 아니라고 적는다', () => {
  const base = { sizes: ['S', 'M'], size: 'M', setSize() {}, note: '', fit: fitOf(FIT_CHART.M), pose: { joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, person: null } }
  const show = (outline) => render(WEB.SizeCompare, { photo: PNG_1PX, garmentImage: PNG_1PX, category: 'top', outline: { ...base, ...outline } })
  const loading = show({})
  assert.match(textOf(loading), /크기 비교용 그림 M 사이즈 AI 합성 아님/)
  assert.match(textOf(loading), /M 사이즈 크기로 그리는 중/)
  assert.match(textOf(loading), /크기 비교용 그림이에요\. 실제로 입은 모습과 다를 수 있어요/)
  const noPose = show({ fit: null, pose: null, note: '어깨와 골반이 보이는 정면 사진이 필요해요.' })
  assert.match(textOf(noPose), /정면 사진이 필요해요/)
  assert.ok(!noPose.includes('<img'), '그림 없음')
  const vest = show({ fit: fitOf(FIT_CHART.M, { name: '코튼 슬리브리스' }) })
  assert.match(textOf(vest), /민소매·조끼는 아직/)
  assert.ok(!vest.includes('<img'))
})

test('사진 추정값 반영: 직접 잰 값 > 사진 추정 > 키·몸무게 공식 순서로 쓰고 비교 표에 (사진 추정)으로 표시한다 (가짜 데이터)', () => {
  const base = { gender: 'male', height: 175, weight: 70, preferredFit: 'regular', usual: { top: '', bottom: '' }, measurements: {} }
  const plain = estimateBody(base)
  const withPhoto = estimateBody({ ...base, photoBody: { shoulder: 48, chest: 102, at: 1 } })
  assert.equal(withPhoto.values.shoulder, 48)
  assert.equal(withPhoto.values.chest, 102)
  assert.equal(withPhoto.values.waist, plain.values.waist, '사진에 없는 부위는 공식값')
  assert.deepEqual([...withPhoto.photo].sort(), ['chest', 'shoulder'])
  const both = estimateBody({ ...base, photoBody: { chest: 102 }, measurements: { chest: 96 } })
  assert.equal(both.values.chest, 96, '직접 잰 값이 이겨요')
  assert.ok(!both.photo.has('chest') && both.measured.has('chest'))
  const product = { name: '셔츠', mall: 'shop', category: 'top', sizeChart: { measures: { M: { shoulder: 47, chest: 104 }, L: { shoulder: 49, chest: 112 } } }, reviews: [], notes: [] }
  const r = generateFitComment({ ...base, photoBody: { shoulder: 48, chest: 102 } }, product)
  assert.deepEqual([...r.photoParts].sort(), ['chest', 'shoulder'])
  assert.equal(r.detailed, false, '사진 추정은 직접 잰 치수로 치지 않아요')
  const cmp = compareSizes({ chart: product.sizeChart, bodyValues: r.bodyValues, measured: r.measured, category: 'top', reviewParts: r.reviewParts, photoParts: r.photoParts })
  assert.equal(cmp.sizes[0].rows.find((x) => x.part === 'chest').bodyKind, 'photo')
  assert.equal(cmp.sizes[0].rows.find((x) => x.part === 'chest').body, 51) // 둘레 102 → 단면 51
})

test('치수 재는 법: 입력 칸 부위마다 안내가 있고, 그림과 설명을 보여준다', () => {
  const html = textOf(render(WEB.MeasureGuide, {}))
  for (const f of BODY_FIELDS) if (f.key !== 'footLength') assert.ok(html.includes(f.label), `${f.label} 안내 없음`)
  assert.ok(html.includes('다리길이'), '다리길이')
  assert.ok(html.includes('어깨 끝 뼈'), '처음엔 어깨 설명')
})

import { bodyValuesForProfile as bvLeg } from '../src/lib/fitEngine.js'
test('다리길이: 직접 재면 바지 총장 기준이 키 대신 다리길이로 바뀌고 (다리길이로 계산)으로 표시, 확장 프로필에도 저장된다', () => {
  const base = { gender: 'male', height: 175, weight: 70, measurements: {} }
  assert.equal(bvLeg(base).values.inseam, 101.5, '안 재면 키 × 0.58')
  const long = bvLeg({ ...base, measurements: { leg: 85 } })
  assert.equal(long.values.inseam, Math.round(85 * (0.58 / 0.45) * 10) / 10)
  const chart = { category: 'bottom', rows: [['30']], measures: { 30: { waist: 80, inseam: 104 } } }
  const row = (r) => compareSizes({ chart, bodyValues: r.values, measured: r.measured, category: 'bottom' }).sizes[0].rows.find((x) => x.part === 'inseam')
  assert.equal(row(bvLeg(base)).bodyKind, 'standard')
  assert.equal(row(long).bodyKind, 'leg')
  assert.ok(row(long).ease < row(bvLeg(base)).ease, '다리가 길면 같은 바지가 더 짧게 판정')
  assert.equal(buildProfile({ gender: 'male', height: '175', weight: '70', measurements: { leg: '82', arm: '60' } }).profile.measurements.leg, 82)
  assert.ok(readFileSync('extension/popup.html', 'utf8').includes('name="m-leg"'), '팝업에 다리길이 칸')
})

// ---- 실제 사이트 점검(2026-11-10)에서 찾은 문제 회귀 테스트 (가짜 HTML·가짜 글) ----
const coatCard = (i, feel) =>
  `<li class="rv"><div class="u"><span class="n">닉${i}</span></div>` +
  `<div class="pr"><span class="l">상품명</span><span class="v">발마칸 코트</span></div>` +
  `<div class="o"><span class="l">구매옵션</span><span class="v">차콜 · 1 (M)</span></div>` +
  `<div class="b"><span class="l">체형정보</span><span class="v">남성 · 173cm · 72kg</span></div>` +
  `<div class="m"><span class="l">만족도</span><span class="v">사이즈 ${feel} · 화면 대비 색감 화면과 비슷 · 퀄리티 보통</span></div>` +
  `<p class="t">원단이 좋고 소매빼고 딱 맞아요 가성비 최고입니다 ${i}</p></li>`
const MUSINSA_LIKE = `<html><head><title>모두의 캐시미어 발마칸 코트</title></head><body><h1>모두의 캐시미어 발마칸 코트</h1>` +
  `<div class="wrap"><ul class="labels"><li>cm</li><li>내 사이즈</li><li>1 (M)</li><li>2 (L)</li><li>3 (XL)</li></ul>` +
  `<div class="scroll"><table><tr><th>1총장</th><th>2어깨너비</th><th>3가슴단면</th><th>4소매길이</th></tr>` +
  `<tr><td>사이즈를 직접 입력해주세요</td></tr><tr><td>111</td><td>-</td><td>63</td><td>76</td></tr>` +
  `<tr><td>113</td><td>-</td><td>65.5</td><td>78</td></tr><tr><td>115</td><td>-</td><td>68</td><td>80</td></tr></table></div></div>` +
  `<ul class="rvs">${coatCard(1, '커요')}${coatCard(2, '정사이즈')}${coatCard(3, '커요')}</ul></body></html>`

test('무신사형: 사이즈 이름이 표 밖 목록에 있어도 사이즈표를 읽고, 만족도의 "사이즈 커요"를 본문보다 먼저 핏으로 쓴다', () => {
  const p = parsePage(fakeDocument(MUSINSA_LIKE), 'https://shop.example/p/9')
  assert.ok(p.sizeChart, '사이즈표를 읽음')
  const ms = Object.values(p.sizeChart.measures)
  assert.equal(ms.length, 3)
  assert.equal(ms[0].chest, 126, '가슴 단면 63 → 둘레 126')
  const fits = p.reviews.map((r) => r.fit).sort()
  assert.deepEqual(fits, ['large', 'large', 'true'], `본문 "딱 맞아요"보다 만족도 칸이 우선: ${fits}`)
})

test('중고 판매글: 사이트 이름뿐인 제목은 버리고 가격 위 줄을 상품명으로, 화장은 어깨가 있을 때만 소매로, "총장(상의)" 읽기', () => {
  const doc = fakeDocument('<html><head><meta property="og:title" content="번개장터"></head><body><div>90S 버버리 트렌치 코트</div></body></html>')
  const root = { querySelector: (q) => doc.querySelector(q), querySelectorAll: (q) => doc.querySelectorAll(q), body: { innerText: '남성의류\n아우터\n90S 버버리 트렌치 코트\n180,000원\n가슴 : 62 총장 : 119' } }
  assert.equal(readListing(root).title, '90S 버버리 트렌치 코트')
  const coat = parseListingText('실측(단면CM) 가슴62 어깨+소매79 총장119', { title: '90S 버버리 트렌치 코트' })
  assert.equal(coat.category, 'outer')
  assert.ok(!coat.measuresBySize.default.arm, '어깨너비 없이 화장은 소매로 쓰지 않음')
  const jk = parseListingText('어깨 50 화장 80 가슴 60 총장 75', { title: '울 자켓' }).measuresBySize.default
  assert.equal(jk.arm.cm, 55, '화장 80 − 어깨 50/2')
  const fur = parseListingText('총장(상의)\n72 cm\n어깨 너비\n40 cm', { title: '레오파드 퍼코트' }).measuresBySize.default
  assert.equal(fur.outerLength.cm, 72)
})

test('사이즈표: 인치 머리글은 cm로 바꾸고(범위는 가운데값), 상의의 가슴·허리·엉덩이 표는 신체 치수표로 보고 여유분을 더한다', () => {
  const inch = analyzeSizeCharts([[['사이즈', 'XS', 'S'], ['가슴둘래 (inch)', '32', '33~ 34'], ['허리둘래 (inch)', '24', '25~ 26'], ['엉덩이둘래 (inch)', '34', '35~ 36']]], 'top').chart
  assert.equal(inch.measures.XS.chest, Math.round((32 * 2.54 + 8) * 10) / 10)
  assert.equal(inch.measures.S.waist, Math.round((25.5 * 2.54 + 5) * 10) / 10)
  const arc = analyzeSizeCharts([[['사이즈', '소매', '가슴', '허리', '엉덩이'], ['S', '83', '94', '79', '93'], ['M', '86', '102', '84', '98']]], 'outer').chart
  assert.equal(arc.measures.M.chest, 110)
  assert.equal(arc.measures.M.arm, undefined, '등 중심 소매는 비교 안 함')
  assert.ok(arc.view.bodyChart)
  const garment = analyzeSizeCharts([[['사이즈', '어깨', '가슴', '총장'], ['M', '46', '112', '70'], ['L', '48', '118', '72']]], 'top').chart
  assert.equal(garment.measures.M.chest, 112, '옷 실측표는 그대로')
  assert.ok(!garment.view.bodyChart)
})

// ---- 평균 체형 데이터, 선호 핏별 추천, 아우터 세부 종류, 리뷰 전체보기 페이지 (가짜 데이터) ----
import { averageBody } from '../src/data/bodyAverages.js'
import { outerKindOf } from '../src/lib/outerKind.js'
import { productUrlOfReviewPage, reviewPageOfProduct } from '../src/lib/reviewPages.js'

test('평균 체형: 키·몸무게가 크면 둘레가 커지고, 추정값은 성별 평균 회귀식에서 시작한다(다리·발은 한국인 비율)', () => {
  const a = averageBody('male', 175, 70)
  const b = averageBody('male', 175, 85)
  assert.ok(b.chest > a.chest + 5 && b.waist > a.waist + 5, '몸무게가 늘면 둘레가 커짐')
  assert.ok(averageBody('female', 160, 52).chest < a.chest, '여성 평균 가슴이 더 작음')
  const v = estimateBody({ gender: 'male', height: 175, weight: 70 }).values
  assert.ok(Math.abs(v.chest - a.chest) <= 0.5 && Math.abs(v.hip - a.hip) <= 0.5)
  assert.equal(v.leg, Math.round(175 * 0.45 * 2) / 2)
  assert.equal(v.footLength, Math.round((175 * 1.5) / 5) * 5)
})

test('선호 핏: 같은 후기·사이즈표라도 슬림 S, 레귤러 M, 오버핏 L로 추천이 달라진다', () => {
  // 175/70 남성(어깨 44.5, 가슴 96): S는 단면 ±1(슬림), M은 +2~3(레귤러), L은 +4~5(오버핏, 6 이상이면 매우 넉넉이라 올리지 않아요)
  const chart = { category: 'top', headers: ['사이즈', '어깨', '가슴', '총장'], rows: [['S', '45', '97', '68'], ['M', '47', '101', '70'], ['L', '49', '106', '72'], ['XL', '52', '112', '78']], measures: { S: { shoulder: 45, chest: 97, topLength: 68 }, M: { shoulder: 47, chest: 101, topLength: 70 }, L: { shoulder: 49, chest: 106, topLength: 72 }, XL: { shoulder: 52, chest: 112, topLength: 78 } } }
  const rv = (i) => ({ id: i, nick: 'a', text: `키 175 몸무게 70 M 샀어요 ${i}`, height: 175, weight: 70, size: 'M', fit: 'true', gender: 'male' })
  const pick = (pf, reviews) => generateFitComment({ gender: 'male', height: 175, weight: 70, preferredFit: pf, measurements: {}, usual: {} }, { name: '옥스포드 셔츠', category: 'top', sizeChart: chart, reviews, optionLabels: [] }, {}, null)
  for (const reviews of [[rv(1), rv(2), rv(3)], []]) {
    assert.deepEqual(['slim', 'regular', 'relaxed'].map((pf) => pick(pf, reviews).recommendedSize), ['S', 'M', 'L'], `후기 ${reviews.length}건`)
  }
  assert.ok(pick('relaxed', [rv(1), rv(2), rv(3)]).body.includes('오버핏'))
  // 레귤러로 고른 사이즈는 판정도 '적당', 슬림은 '타이트', 오버핏은 '넉넉' 이상이에요(판정 경계가 선호 핏 범위와 같아요).
  const verdictOf = (pf, part) => { const r = pick(pf, []); return r.perSize.find((x) => x.size === r.recommendedSize).verdicts.find((v) => v.part === part).verdict }
  assert.deepEqual(['shoulder', 'chest'].map((p) => verdictOf('regular', p)), ['적당', '적당'])
  assert.deepEqual(['shoulder', 'chest'].map((p) => verdictOf('slim', p)), ['타이트', '타이트'])
  assert.ok(['shoulder', 'chest'].every((p) => ['넉넉', '매우 넉넉'].includes(verdictOf('relaxed', p))))
})

test('아우터 세부 종류: 코트·롱패딩은 긴 표준 총장, 자켓·숏패딩은 짧은 총장으로 비교한다', () => {
  assert.equal(outerKindOf('울 블렌드 롱코트').label, '롱코트')
  assert.equal(outerKindOf('90S 버버리 더블 트렌치 코트').label, '코트')
  assert.equal(outerKindOf('숏 패딩 점퍼').label, '패딩')
  assert.equal(outerKindOf('토륨 재킷 남성').label, '자켓')
  assert.equal(outerKindOf('옥스포드 셔츠', 'top'), null)
  const p = { gender: 'male', height: 175, weight: 70 }
  const coat = bodyValuesForProfile(p, { name: '트렌치 코트', category: 'outer' }).values.outerLength
  const jk = bodyValuesForProfile(p, { name: '블루종 자켓', category: 'outer' }).values.outerLength
  assert.ok(coat > jk + 25, `코트 ${coat} > 자켓 ${jk}`)
  const used = analyzeUsedListing({ title: '90S 버버리 더블 트렌치 코트', text: '실측(단면CM) 가슴62 총장119' }, buildProfile({ gender: 'male', height: '175', weight: '70' }).profile)
  const line = used.details.find((d) => d.startsWith('총장:')) || ''
  assert.ok(line.includes(`내 ${coat}cm`), `코트 표준 총장(${coat})과 비교: ${line}`)
})

test('리뷰 전체보기 페이지: 무신사 상품 주소와 후기 주소를 서로 바꾼다', () => {
  assert.equal(productUrlOfReviewPage('https://www.musinsa.com/review/goods/7588105?sort=up_cnt_desc'), 'https://www.musinsa.com/products/7588105')
  assert.equal(reviewPageOfProduct('https://www.musinsa.com/products/7588105?x=1'), 'https://www.musinsa.com/review/goods/7588105')
  assert.equal(productUrlOfReviewPage('https://www.musinsa.com/products/7588105'), null)
  assert.equal(reviewPageOfProduct('https://evil.example/products/1'), null)
})

test('상품 대표 사진: og:image(https)만 읽고 결과에 상품명과 함께 담는다', () => {
  const html = '<html><head><meta property="og:image" content="https://img.example/p.jpg"><title>t</title></head><body><h1>울 코트</h1></body></html>'
  assert.equal(parsePage(fakeDocument(html), 'https://shop.example/p/1').image, 'https://img.example/p.jpg')
  const bad = html.replace('https://img.example/p.jpg', 'javascript:alert(1)')
  assert.equal(parsePage(fakeDocument(bad), 'https://shop.example/p/1').image, null)
  const site = '<html><head><meta property="og:title" content="[W CONCEPT]"><title>[에잇세컨즈] 체크 셔츠</title></head><body><p>x</p></body></html>'
  assert.equal(parsePage(fakeDocument(site), 'https://shop.example/p/1').name, '[에잇세컨즈] 체크 셔츠', '쇼핑몰 이름뿐인 제목은 건너뜀')
})

// ---- 가격 비교 (가짜 화면 글·가짜 저장소, 실제 쇼핑몰 화면 구조(2026-11-10)를 줄여 옮김) ----
import { extractPrices, priceEntryOf, comparePrices, rankPrices, isSameItem, searchLinks, searchQueryOf, createPriceStore, usedVsNewText } from '../src/lib/priceInfo.js'

test('가격 읽기: 쇼핑몰별 정가·판매가·첫 구매가를 읽고 적립금·결제 혜택은 빼고 최대 할인가를 고른다', () => {
  const ms = extractPrices({ name: '모두의 캐시미어 발마칸 코트_2 COLOR', lines: ['모두의 캐시미어 발마칸 코트_2 COLOR', '후기 166개', '198,800원', '35%', '129,000원', '첫 구매 20% 쿠폰 받으러 가기', '2,500원', '최대 적립', '장바구니', '99,000원'] })
  assert.deepEqual([ms.list, ms.sale, ms.best, ms.discountPct], [198800, 129000, 129000, 35])
  const c29 = extractPrices({ name: '플라이트 자켓 카키', ldPrice: 160420, lines: ['플라이트 자켓 카키', '189,900원', '40%', '113,900원', '쿠폰받기', '40%', '109,000원', '첫 구매가'] })
  assert.deepEqual([c29.list, c29.sale, c29.first, c29.best], [189900, 113900, 109000, 113900], '첫 구매가는 최대 할인가에 넣지 않음')
  const wc = extractPrices({ name: '오버핏 반팔 체크 셔츠 네이비', lines: ['오버핏 반팔 체크 셔츠 네이비', '29,900원', '1%', '29,580', '원', '추가혜택가', 'Toss Pay 할인 3,000원 할인'] })
  assert.deepEqual([wc.list, wc.sale, wc.best], [29900, 29580, 29580])
  const cp = extractPrices({ name: '울 코트 블랙', lines: ['울 코트 블랙', '200,000원', '20%', '160,000원', '최대혜택가', '150,000원'] })
  // 후기 수 같은 숫자만 있는 줄(1,407)이나 3천 원 미만 숫자는 가격이 아니다
  const cnt = extractPrices({ name: '베이식 크루 넥 티셔츠', lines: ['베이식 크루 넥 티셔츠', '1,407', '후기', '1,420원', '29,900원'] })
  assert.equal(cnt.sale, 29900, `${JSON.stringify(cnt)}`)
  const sticky = extractPrices({ name: '울 코트 블랙', lines: ['울 코트 블랙', '129,000원', '구매하기', '...', '울 코트 블랙', '198,800원', '35%', '129,000원'] })
  assert.deepEqual([sticky.list, sticky.sale], [198800, 129000], '스크롤 고정 바보다 가격 정보가 많은 곳')
  assert.equal(cp.coupon, 150000)
  assert.equal(cp.best, 150000)
  assert.equal(extractPrices({ name: '없는 이름', lines: ['10,000원'], ldPrice: 730000 }).best, 730000, '상품명을 못 찾으면 JSON-LD 값')
  const ssr = extractPrices({ name: '울 코트 블랙', lines: ['울 코트 블랙', '198,800원'], ldPrice: 129000 })
  assert.deepEqual([ssr.list, ssr.sale], [198800, 129000], '글에 정가만 있고 JSON-LD가 더 싸면 정가·판매가로')
})

test('가격 비교: 품번이나 같은 브랜드·비슷한 이름이면 같은 상품으로 묶어 최대 할인가 순으로, 최저에 표시', () => {
  const p = (url, name, best, code = '') => ({ ...priceEntryOf({ name, url, chartCode: code }, { list: null, sale: best, coupon: null, first: null, best }), seenAt: 1 })
  const a = p('https://www.musinsa.com/products/1', '나이키 클럽 후디 그레이 (BV2654-063)', 79000)
  const b = p('https://www.29cm.co.kr/products/2', '[나이키] 클럽 플리스 후디 BV2654-063', 69000)
  const c = p('https://www.wconcept.co.kr/Product/3', '아디다스 트레포일 후디', 59000)
  assert.ok(isSameItem(a, b), '품번이 같으면 같은 상품')
  assert.ok(!isSameItem(a, c))
  const rows = comparePrices(a, [a, b, c])
  assert.deepEqual(rows.map((r) => [r.mall, r.cheapest, r.diff]), [['29cm.co.kr', true, 0], ['musinsa.com', false, 10000]])
  assert.equal(rankPrices([a, c], a)[0].mall, 'wconcept.co.kr')
  assert.equal(searchQueryOf('[DIMITRI X 젠플록스] © 모두의 캐시미어 발마칸 코트_2 COLOR'), '모두의 캐시미어 발마칸 코트')
  const links = searchLinks('울 코트', 'musinsa.com')
  assert.ok(!links.some((l) => l.label === '무신사') && links.every((l) => l.url.startsWith('https://')))
})

await atest('가격 기록: 같은 주소는 최신으로 바꾸고, 가격 없는 항목은 저장하지 않는다 (가짜 저장소)', async () => {
  const m = new Map()
  const store = createPriceStore({ get: async (k) => m.get(k) ?? null, set: async (k, v) => (m.set(k, v), true), remove: async (k) => m.delete(k) })
  const e = (best, t) => ({ url: 'https://a.example/p/1', mall: 'a.example', name: 'x', prices: { best }, seenAt: t })
  await store.put(e(1000, 1))
  await store.put(e(900, 2))
  assert.equal(await store.put({ url: 'https://a.example/p/2', prices: {} }), false)
  const list = await store.list()
  assert.deepEqual(list.map((x) => x.prices.best), [900])
})

test('가격: 서버 파서는 JSON-LD 가격을 숫자로, 옷장 항목은 숫자 가격만 담고, 웹 가격 비교 탭은 옷장에서 본 가격을 묶어 보여준다', () => {
  const html = '<html><head><script type="application/ld+json">{"@type":"Product","name":"울 코트","offers":{"price":"129000","priceCurrency":"KRW"}}</script></head><body><h1>울 코트</h1></body></html>'
  assert.equal(parseProductHtml(html, 'https://shop.example/p/1').prices.best, 129000)
  const item = sanitizeItem({ product: { name: '울 코트', mall: 'a', category: 'outer', url: 'https://a.example/p/1' }, size: 'M', prices: { best: 129000, list: '<b>', sale: 129000 } }, { now: 5 })
  assert.deepEqual(item.prices, { list: null, sale: 129000, coupon: null, first: null, best: 129000 })
  const w = (url, name, best) => ({ id: url, savedAt: 1, product: { name, url, category: 'outer' }, prices: { best, sale: best }, priceSeenAt: 1 })
  const html2 = textOf(render(WEB.PriceCompare, { wardrobe: [w('https://www.musinsa.com/products/1', '나이키 클럽 후디 BV2654-063', 79000), w('https://www.29cm.co.kr/products/2', '나이키 클럽 후디 BV2654-063', 69000)], onBack: () => {} }))
  assert.ok(html2.includes('가격 비교') && html2.includes('29CM') && html2.includes('최저') && html2.includes('69,000원'), html2.slice(0, 300))
})

// ---- 웹 체형 → 확장 ----
{
  const { makeProfileMessage, parseProfileMessage } = await import('../src/lib/wardrobeSync.js')
  const { buildProfile } = await import('../src/lib/extProfile.js')
  test('웹 체형 메시지: 모양이 맞으면 꺼내고, 확장은 buildProfile로 다시 검사해 저장', () => {
    const p = { gender: 'male', height: 175, weight: 70, preferredFit: 'regular', measurements: { chest: '96', waist: '' } }
    const got = parseProfileMessage(makeProfileMessage(p))
    assert.deepEqual(buildProfile(got).profile.measurements, { chest: 96 })
    assert.equal(parseProfileMessage({ source: 'fitcheck-ext', v: 1, type: 'profile', profile: p }), null, '확장이 보낸 척하는 메시지는 무시')
    assert.ok(buildProfile({ ...p, height: 999 }).error, '이상한 값은 저장하지 않아요')
  })
}

// ---- 모바일 입어 보기: 전신 사진은 앱 화면만 ----
test('모바일 앱 소스: 쇼핑몰 화면은 전신 사진(fitcheckPhoto)을 읽거나 쓰지 못하고, 입어 보기는 https 옷 사진만 받는다', () => {
  const app = readFileSync(new URL('../mobile/App.js', import.meta.url), 'utf8')
  assert.ok(app.includes("const privateKey = (k, trusted) => BAD_KEY.has(k) || (!trusted && k === PHOTO_KEY)"))
  assert.equal((app.match(/!privateKey\(k, trusted\)/g) || []).length, 3, 'get·set·remove 모두')
  assert.ok(/msg\.op === 'tryon'[\s\S]{0,300}\^https/.test(app))
  const content = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.ok(/MOBILE && typeof chrome\.fitcheckTryOn === 'function'/.test(content), '확장(데스크톱)에서는 입어 보기 버튼이 없어요')
})

test('모바일 앱 소스: 저장소는 처음 한 번만 읽는다 (그릴 때마다 읽으면 체형을 저장한 뒤 끝없이 다시 그려요)', () => {
  const app = readFileSync(new URL('../mobile/App.js', import.meta.url), 'utf8')
  assert.ok(!/useRef\(\s*AsyncStorage/.test(app))
  assert.ok(/if \(!ready\.current\) \{\s*ready\.current = AsyncStorage\.getItem\(STORE_KEY\)/.test(app))
})

// ---- 모바일 상품 주소 칸: 공유 글에서 주소 골라내기 ----
{
  // mobile/package.json 에는 type 이 없어 Node 20 이 바로 import 하지 못해요. 글로 읽어 모듈로 불러와요.
  const src = readFileSync(new URL('../mobile/toUrl.js', import.meta.url), 'utf8')
  const { toUrl } = await import(`data:text/javascript,${encodeURIComponent(src)}`)
  test('모바일 상품 주소: 주소만 넣거나 http 없이 넣으면 지금처럼 연다', () => {
    for (const [input, want] of [
      ['https://www.musinsa.com/products/1642903', 'https://www.musinsa.com/products/1642903'],
      ['  https://kream.co.kr/products/1?a=b#c \n', 'https://kream.co.kr/products/1?a=b#c'],
      ['HTTP://example.com', 'HTTP://example.com'],
      ['https://fruitsfamily.com/product/7989b/일본-빈티지-셔츠', 'https://fruitsfamily.com/product/7989b/일본-빈티지-셔츠'],
      ['musinsa.com/products/1', 'https://musinsa.com/products/1'],
      ['m.bunjang.co.kr', 'https://m.bunjang.co.kr'],
      ['musinsa.com?q=후드', 'https://musinsa.com?q=후드'],
    ]) assert.equal(toUrl(input), want, input)
  })
  test('모바일 상품 주소: 쇼핑 앱의 공유 글이면 글 안의 첫 http(s) 주소를 연다', () => {
    const u = 'https://www.musinsa.com/products/1642903'
    for (const input of [
      `후디드 스웨트셔츠 [블랙] ${u}`,
      `[무신사] 후드 티셔츠\n${u}\n앱에서 보기`,
      `${u} 이거 어때?`,
      `상품명:${u}`,
      `이거 봐 (${u})`,
      `"${u}".`,
      `${u}을 확인해 보세요`,
      `이 옷(${u})에서 봤어`,
      `${u} https://kream.co.kr/products/2`,
    ]) assert.equal(toUrl(input), u, input)
    assert.equal(toUrl('이거 https://fruitsfamily.com/product/7989b/일본-빈티지-셔츠 어때?'), 'https://fruitsfamily.com/product/7989b/일본-빈티지-셔츠', '구분 기호 뒤의 한글은 남겨요')
    assert.equal(toUrl('https://a.com/p/빈티지-L사이즈 봐'), 'https://a.com/p/빈티지-L사이즈', '조사가 아닌 한글은 남겨요')
    assert.equal(toUrl('위키 https://ko.wikipedia.org/wiki/셔츠_(옷) 참고'), 'https://ko.wikipedia.org/wiki/셔츠_(옷)', '주소에 원래 있던 괄호는 남겨요')
  })
  test('모바일 상품 주소: 주소로 볼 수 없는 글은 null', () => {
    for (const input of ['', '   ', '후드티', '검은색 후드 티셔츠', 'https://', 'https:// 후드', 'javascript:alert(1)', 'file:///etc/passwd', 'me@musinsa.com', '1.5']) assert.equal(toUrl(input), null, input)
  })
}

// ---- 카메라 자동 측정 자세 판정 (가짜 관절) ----
{
  const { checkPose, poseMotion, STILL_MOTION } = await import('../src/lib/poseCheck.js')
  const pose = (over = {}) => {
    const L = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }))
    const set = { 2: [0.48, 0.12], 5: [0.52, 0.12], 11: [0.4, 0.25], 12: [0.6, 0.25], 15: [0.3, 0.5], 16: [0.7, 0.5], 23: [0.45, 0.52], 24: [0.55, 0.52], 27: [0.46, 0.9], 28: [0.54, 0.9], ...over }
    for (const [k, v] of Object.entries(set)) L[k] = v === null ? { x: 0, y: 0, visibility: 0.1 } : { x: v[0], y: v[1], visibility: 1 }
    return L
  }
  test('카메라 자세 판정: 전신·가운데·정면·팔 벌림이면 ok, 아니면 고칠 점 한 문장', () => {
    assert.equal(checkPose(pose()).ok, true)
    assert.equal(checkPose(null).code, 'none')
    assert.equal(checkPose(pose({ 27: null })).code, 'feet')
    assert.equal(checkPose(pose({ 2: [0.48, 0.01], 5: [0.52, 0.01] })).code, 'edge')
    assert.equal(checkPose(pose({ 2: [0.48, 0.4], 5: [0.52, 0.4], 27: [0.46, 0.7], 28: [0.54, 0.7] })).code, 'far')
    const shift = Object.fromEntries(Object.entries({ 11: [0.1, 0.25], 12: [0.3, 0.25], 23: [0.15, 0.52], 24: [0.25, 0.52], 15: [0.02, 0.5], 16: [0.38, 0.5] }))
    assert.equal(checkPose(pose(shift)).code, 'side')
    assert.equal(checkPose(pose({ 11: [0.47, 0.25], 12: [0.53, 0.25] })).code, 'turn', '옆으로 서면 어깨가 좁아 보여요')
    assert.equal(checkPose(pose({ 15: [0.44, 0.5], 16: [0.56, 0.5] })).code, 'arms', '손이 몸에 붙음')
    assert.ok(checkPose(pose({ 27: null })).say.length < 40, '소리로 읽을 짧은 문장')
  })
  test('카메라 자세 판정: 같은 자세면 움직임 0, 크게 움직이면 기준보다 커요', () => {
    assert.equal(poseMotion(pose(), pose()), 0)
    assert.ok(poseMotion(pose(), pose({ 11: [0.45, 0.3], 12: [0.65, 0.3], 23: [0.5, 0.57], 24: [0.6, 0.57] })) > STILL_MOTION)
    assert.equal(poseMotion(null, pose()), Infinity)
  })
}

// ---- 사이즈 추천 근거 (fitRationale) ----
{
  const { generateFitComment: gen, fitRationale, eunNeun } = await import('../src/lib/fitEngine.js')
  // 178/75 남성(어깨 45.5, 가슴 98.5): M이 레귤러 범위(어깨 +3~4, 가슴 단면 +3~4)
  const TEE = { unit: 'cm', rows: [['S'], ['M'], ['L'], ['XL']], measures: { S: { shoulder: 45, chest: 98, topLength: 68 }, M: { shoulder: 48, chest: 106, topLength: 70 }, L: { shoulder: 51, chest: 112, topLength: 72 }, XL: { shoulder: 53, chest: 118, topLength: 74 } } }
  const prof = (f) => ({ gender: 'male', height: 178, weight: 75, preferredFit: f, shape: { shoulder: 'normal', belly: 'none', lower: 'normal' }, usual: {}, measurements: {} })
  test('추천 근거: 선호 핏 목표 여유분과 실제 여유분을 부위별로 비교하고, 옆 사이즈를 함께 알려준다', () => {
    const r = gen(prof('regular'), { name: 't', category: 'top', sizeChart: TEE, reviews: [], url: 'x' })
    const why = fitRationale({ perSize: r.perSize, size: r.recommendedSize, preferredFit: 'regular' })
    assert.equal(why.size, 'M')
    assert.ok(why.lines[0].includes('레귤러 핏') && why.lines[1].startsWith('M은'))
    const chest = why.parts.find((p) => p.part === 'chest')
    // 화면 값은 단면: 옷 51.8, 여유 = 옷 단면 − 몸 단면, 레귤러 범위 +3~+4cm. 둘레 원본은 calc에 있어요.
    assert.equal(chest.garment, 53)
    assert.equal(chest.calc.garment, 106)
    assert.equal(chest.ease, Math.round(chest.calc.ease / 2 * 10) / 10)
    assert.equal(chest.status, 'good')
    assert.ok(why.lines[0].includes('가슴 +3~+4cm'), why.lines[0])
    assert.ok(['good', 'tighter', 'looser'].includes(chest.status))
    assert.deepEqual(why.neighbors.map((n) => [n.size, n.dir]), [['S', 'smaller'], ['L', 'larger']])
    const slim = fitRationale({ perSize: r.perSize, size: 'M', preferredFit: 'slim' }).parts.find((p) => p.part === 'chest')
    const over = fitRationale({ perSize: r.perSize, size: 'M', preferredFit: 'relaxed' }).parts.find((p) => p.part === 'chest')
    assert.ok(slim.target < chest.target && chest.target < over.target, '선호 핏마다 목표 여유분이 달라요')
    assert.equal(fitRationale({ perSize: r.perSize, size: 'XXL' }), null)
    assert.deepEqual(['M', 'S', 'XL', '95', '가슴', '어깨'].map(eunNeun), ['은', '는', '은', '는', '은', '는'])
  })
}

await atest('사이즈표 비교의 옷 실측은 사이즈표에 적힌 값(단면)을 그대로 보여주고, 중고 판매글도 비교·읽은 표가 나오며, 가격 검색어에 브랜드가 붙는다', async () => {
  const { chart } = analyzeSizeCharts([[['사이즈', '어깨', '가슴단면'], ['M', '45', '55'], ['L', '47', '58']]], 'top', [])
  const cmp = compareSizes({ chart, bodyValues: { shoulder: 44, chest: 96 }, category: 'top' })
  const chestM = cmp.sizes.find((x) => x.size === 'M').rows.find((r) => r.part === 'chest')
  assert.equal(chestM.garment, 55, '단면 표는 단면 그대로')
  assert.equal(chestM.raw, null, '보여주는 값이 표와 같으면 원래 값을 따로 두지 않아요')
  assert.equal(cmp.sizes[0].rows.find((r) => r.part === 'shoulder').raw, null, '같으면 원래 값을 따로 두지 않아요')
  const used = analyzeUsedListing({ title: '나이키 후드티 M', text: '나이키 후드티 M 사이즈\n어깨 50 가슴 단면 58 총장 70\n가격 30,000원' }, buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular' }).profile)
  assert.equal(used.compareView.recommended, 'M')
  assert.equal(used.compareView.sizes[0].rows.find((r) => r.label.startsWith('가슴')).garment, 58)
  assert.deepEqual(used.chartView.headers, ['어깨', '가슴', '총장'])
  assert.equal(searchQueryOf('스탠다드 후드 [블랙]', '무신사 스탠다드'), '무신사 스탠다드 스탠다드 후드')
  assert.equal(searchQueryOf('나이키 클럽 후디', '나이키'), '나이키 클럽 후디', '이미 들어 있으면 한 번만')
  const links = searchLinks('클럽 후디', 'musinsa.com', 'Nike')
  assert.ok(links.some((l) => l.label === 'KREAM' && l.url === 'https://kream.co.kr/search?keyword=Nike%20%ED%81%B4%EB%9F%BD%20%ED%9B%84%EB%94%94'))
  assert.ok(!links.some((l) => l.label === '무신사'))
})

await atest('KREAM: 요약 칩·후기 카드·거래 내역에서 사이즈 감과 사이즈 이름을 읽고, 체형 후기·사이즈표 없이 기준 사이즈에서 후기 다수 의견만큼 옮겨 추천한다', async () => {
  const { readKream, isKreamUrl } = await import('../src/lib/kream.js')
  const { estimateLetterSize } = await import('../src/lib/sizeSystems.js')
  assert.ok(isKreamUrl('https://kream.co.kr/products/1') && !isKreamUrl('https://kream.co.kr.evil.com/x'))
  const lines = ['일반 리뷰 240', '4.9', '정사이즈예요 181', '두께감이 보통이에요 156', '커요 40', '5', 'M', '구매', '∙', '정사이즈예요', '핏 좋아요', '5', 'L', '구매', '∙', '오버핏이에요', '기장은 짧아요', '옵션', '거래가', 'XL', '119,000원', 'S', '129,000원']
  const k = readKream(lines)
  assert.deepEqual(k.feel, { small: 0, true: 181, large: 40, total: 240 }, '비율은 전체 후기 수(일반 리뷰 240)로')
  assert.deepEqual(k.reviews.map((r) => [r.size, r.fit]), [['M', 'true'], ['L', 'large']])
  assert.deepEqual(k.sizes, ['M', 'L', 'XL', 'S'])
  const shoe = readKream(['일반 리뷰 59', '정사이즈로 나왔어요 51', '정사이즈로 구매했어요 44', '5', '290', '구매', '∙', '정사이즈로 나왔어요', '예뻐요', '4', '260', '구매', '∙', '반 사이즈 작게 나왔어요', '발볼 좁아요'])
  assert.deepEqual(shoe.feel, { small: 0, true: 51, large: 0, total: 59 }, '산 방식 칩은 세지 않아요')
  assert.deepEqual(shoe.reviews.map((r) => [r.size, r.fit]), [['290', 'true'], ['260', 'small']])
  assert.equal(estimateLetterSize({ gender: 'male', category: 'top', values: { chest: 96 } }).size, 'M')
  assert.equal(estimateLetterSize({ gender: 'male', category: 'top', values: { chest: 101.5 } }).size, 'L')
  assert.equal(estimateLetterSize({ gender: 'male', category: 'shoes', values: {} }), null)
  const p = (fit, usual = '') => buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: fit, usualTop: usual }).profile
  const product = { name: 'IAB Studio Hoodie', category: 'top', reviews: [], optionLabels: ['S', 'M', 'L', 'XL'], sizeChart: null }
  const reg = generateFitComment(p('regular'), { ...product, sizeFeel: k.feel })
  assert.equal(reg.recommendedSize, 'M')
  assert.ok(reg.body.includes('240건 중 75%가 정사이즈'), reg.body)
  assert.equal(generateFitComment(p('relaxed'), { ...product, sizeFeel: k.feel }).recommendedSize, 'L', '오버핏이면 한 치수 크게')
  assert.equal(generateFitComment(p('regular'), { ...product, sizeFeel: { small: 1, true: 2, large: 7, total: 10 } }).recommendedSize, 'S', '크게 나온다는 의견이 많으면 한 치수 작게')
  assert.equal(generateFitComment(p('regular'), { ...product, sizeFeel: { small: 1, true: 1, large: 1, total: 2 } }).recommendedSize, null, '후기 3건 미만이면 쓰지 않아요')
  // 숫자 사이즈(바지 28·30·32)는 체감 추천을 만들지 않고, 쓰지 못한 이유만 한 줄 보여요 (추천은 기존 규칙 그대로)
  const SKIP = '이 상품은 숫자 사이즈라 후기의 사이즈 감으로는 고르지 못했어요.'
  const pants = { name: 'Denim Pants', category: 'bottom', reviews: [], optionLabels: ['28', '30', '32'], sizeChart: null }
  const numeric = generateFitComment(p('regular'), { ...pants, sizeFeel: k.feel })
  assert.equal(numeric.recommendedSize, null, '숫자 사이즈에 체감 추천을 새로 만들지 않아요')
  assert.ok(numeric.body.includes(SKIP), numeric.body)
  assert.ok(!generateFitComment(p('regular'), { ...pants, sizeFeel: { small: 1, true: 1, large: 1, total: 2 } }).body.includes(SKIP), '후기 3건 미만이면 안 붙어요')
  assert.ok(!generateFitComment(p('regular'), { ...product, sizeFeel: k.feel }).body.includes(SKIP), '글자 사이즈는 체감 추천을 써서 안 붙어요')
  assert.ok(!generateFitComment(p('regular'), { ...pants, category: 'shoes', optionLabels: ['250', '260'], sizeFeel: k.feel }).body.includes(SKIP), '신발은 안 붙어요')
})

test('소스 검사: 닫아 둔 카드는 저장된 내 정보 값이 같을 때만 다시 열고(모바일은 변경 알림이 없음), 사진 주소는 항상 해제한다', () => {
  const c = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.ok(/function openOrRun\(\) \{[\s\S]*?storage\.local\.get\(EXT_PROFILE_KEY[\s\S]*?=== cardSig[\s\S]*?else run\(\)/.test(c), '열 때 저장된 값과 카드를 그린 때의 값 비교')
  assert.ok(c.includes('chrome.storage?.onChanged?.addListener?.'), '확장의 변경 알림은 그대로')
  const m = readFileSync(new URL('../mobile/scan.js', import.meta.url), 'utf8')
  assert.ok(/\.finally\(\(\) => URL\.revokeObjectURL\(url\)\)/.test(m) && !m.includes('revokeObjectURL(img.src)'), '실패해도 해제')
})

await atest('가격 검색: 키가 없으면 꺼져 있고, 네이버 쇼핑 결과는 쇼핑몰별 최저가로 싼 순서, 중고·http 링크는 빼고 키는 응답에 없다', async () => {
  const { createPriceSearch, toPriceRows } = await import('../server/priceSearch.js')
  const off = createPriceSearch({})
  assert.deepEqual(off.status(), { priceSearch: false })
  await assert.rejects(off.search('나이키 에어포스'), (e) => e.code === 'DISABLED')
  const items = [
    { title: '<b>나이키</b> 에어포스', link: 'https://a.com/1', lprice: '119000', mallName: 'A몰', productType: '1' },
    { title: '나이키 에어포스', link: 'https://a.com/2', lprice: '109000', mallName: 'A몰', productType: '2' },
    { title: '나이키 에어포스 중고', link: 'https://b.com/1', lprice: '50000', mallName: 'B몰', productType: '4' },
    { title: '나이키 에어포스', link: 'http://c.com/1', lprice: '90000', mallName: 'C몰', productType: '1' },
    { title: '나이키 에어포스', link: 'https://d.com/1', lprice: '99000', mallName: 'D몰', productType: '1' },
  ]
  assert.deepEqual(toPriceRows(items).map((r) => [r.mall, r.price]), [['D몰', 99000], ['A몰', 109000]])
  let seen = null
  const on = createPriceSearch({ NAVER_CLIENT_ID: 'id', NAVER_CLIENT_SECRET: 'secret-xyz' }, async (url, opt) => {
    seen = { url, opt }
    return { ok: true, status: 200, json: async () => ({ items }) }
  })
  const r = await on.search('  나이키   에어포스 ')
  assert.equal(r.query, '나이키 에어포스')
  assert.ok(seen.url.startsWith('https://openapi.naver.com/v1/search/shop.json?') && seen.opt.headers['X-Naver-Client-Secret'] === 'secret-xyz')
  assert.ok(!JSON.stringify(r).includes('secret-xyz'))
  await assert.rejects(on.search('a'), (e) => e.code === 'BAD_QUERY')
})

test('후기와 사이즈표 섞기: 사이즈표만 보면 L·XL이어도, 아주 비슷한 체형 한 명이 M을 정사이즈로 샀으면 그쪽으로 당겨진다', () => {
  const m = { S: { shoulder: 42, chest: 92, topLength: 66 }, M: { shoulder: 44, chest: 98, topLength: 68 }, L: { shoulder: 46.5, chest: 104, topLength: 70 }, XL: { shoulder: 49, chest: 110, topLength: 72 } }
  const chart = { category: 'top', rows: [['S'], ['M'], ['L'], ['XL']], measures: m }
  const prof = (pf) => ({ gender: 'male', height: 175, weight: 70, preferredFit: pf, shape: { shoulder: 'normal', belly: 'none', lower: 'normal' }, measurements: {}, usual: {} })
  const rv = { id: 1, nick: 'a', text: '키 176 몸무게 70 M 정사이즈', height: 176, weight: 70, size: 'M', fit: 'true', gender: 'male' }
  const g = (pf, reviews) => generateFitComment(prof(pf), { name: 't', category: 'top', sizeChart: chart, reviews, optionLabels: [] })
  assert.equal(g('regular', []).recommendedSize, 'L')
  assert.equal(g('regular', [rv]).recommendedSize, 'M')
  assert.equal(g('relaxed', []).recommendedSize, 'XL')
  // 후기 추정(M 정사이즈 → 가슴 92)으로 보면 L은 이미 '매우 넉넉'이라 오버핏이어도 올리지 않아요
  assert.equal(g('relaxed', [rv]).recommendedSize, 'M')
})

test('단면 표시: 가슴·허리·엉덩이·허벅지·소매통·밑단·무릎은 둘레의 절반으로 보여주고, 입력한 단면은 둘레로 되돌린다', async () => {
  const { toSection, fromSection, BODY_FIELDS: F } = await import('../src/data/measurements.js')
  assert.deepEqual([toSection('chest', 101), toSection('waist', '80'), toSection('hem', 36), toSection('shoulder', 45), toSection('arm', 60)], [50.5, 40, 18, 45, 60])
  assert.deepEqual([fromSection('chest', 50.5), fromSection('shoulder', 45), toSection('chest', ''), toSection('chest', null)], [101, 45, '', null])
  assert.equal(F.find((f) => f.key === 'chest').label, '가슴단면')
  assert.ok(!F.some((f) => f.label.includes('둘레')), '입력 칸에 둘레가 없어요')
})


// ---- 2026-11-23: 단면/둘레 열 단위 판단, 아우터 부위·껴입기, 드롭숄더, 옷장 사이즈표 전달, 착용 사진 ----
import { recommendSize as recLayer, partVerdicts as pvLayer, bodyValuesForProfile as bvLayer } from '../src/lib/fitEngine.js'
import { wornFromPixels } from '../src/lib/wornPhoto.js'
test('사이즈표: 가슴 단면/둘레는 열 전체로 정해요 (큰 사이즈 76이 둘레로 바뀌지 않음)', () => {
  const { chart } = analyzeSizeCharts([[['사이즈', '어깨', '가슴'], ['M', '50', '64'], ['L', '52', '70'], ['XL', '54', '76']]], 'outer')
  assert.deepEqual(Object.values(chart.measures).map((m) => m.chest), [128, 140, 152])
  assert.deepEqual(chart.view.circParts, [])
  const circ = analyzeSizeCharts([[['사이즈', '어깨', '가슴둘레'], ['M', '45', '100'], ['L', '47', '106']]], 'top').chart
  assert.deepEqual(circ.view.circParts, ['chest'])
  const cmp = compareSizes({ chart: circ, bodyValues: { shoulder: 45, chest: 96 }, category: 'top' })
  const row = cmp.sizes[0].rows.find((r) => r.part === 'chest')
  assert.equal(row.label, '가슴 둘레')
  assert.equal(row.garment, 100, '둘레 표는 둘레로 보여요')
  assert.equal(row.body, 96)
  const sec = compareSizes({ chart, bodyValues: { shoulder: 45, chest: 100 }, category: 'outer' }).sizes[0].rows.find((r) => r.part === 'chest')
  assert.equal(sec.label, '가슴 단면')
  assert.equal(sec.garment, 64)
})
test('아우터·상의는 허리·엉덩이를 판정하지 않아요', () => {
  const v = pvLayer({ shoulder: 46, chest: 100, waist: 84, hip: 96 }, { shoulder: 50, chest: 116, waist: 110, hip: 112 }, 'outer')
  assert.deepEqual(v.map((x) => x.part), ['shoulder', 'chest'])
  assert.deepEqual(pvLayer({ chest: 100, waist: 84 }, { chest: 110, waist: 90 }, 'top').map((x) => x.part), ['chest'])
})
test('패딩도 선호 핏 목표(레귤러 +3~4cm)는 그대로, 껴입기 보정은 목표를 키우지 않고, 드롭숄더 어깨는 감점하지 않아요 (가짜 표)', () => {
  const profile = { gender: 'male', height: 178, weight: 75 }
  const pad = bvLayer(profile, { name: '미드웨이트 패딩', category: 'outer' }).values
  assert.deepEqual(pad.layer, { chest: 12, shoulder: 2 })
  assert.equal(bvLayer(profile, { name: '반팔 티', category: 'top' }).values.layer, undefined)
  const body = { shoulder: 46, chest: 101.6, arm: 62 }
  const measures = { S: { shoulder: 53, chest: 112, arm: 60 }, M: { shoulder: 54, chest: 116, arm: 61 }, L: { shoulder: 55, chest: 120, arm: 62 }, XL: { shoulder: 56, chest: 124, arm: 63 } }
  assert.equal(recLayer({ ...body, layer: pad.layer }, { measures }, 'outer', 'regular').bestSize, recLayer(body, { measures }, 'outer', 'regular').bestSize)
})
test('베스트 옷 기반 추천: 잘 맞는 옷으로 표시한 옷과 가장 비슷한 사이즈를 고르고, 표시 없으면 없다', async () => {
  const { bestFitPick, compareRowsFor } = await import('../src/lib/wardrobe.js')
  const chart = { measures: { M: { shoulder: 46, chest: 104, topLength: 68 }, L: { shoulder: 49, chest: 112, topLength: 71 }, XL: { shoulder: 52, chest: 120, topLength: 74 } } }
  const product = { category: 'top', sizeChart: chart }
  const mine = { id: 'a', best: true, product: { category: 'top', name: '내 후드' }, size: 'M', measures: { shoulder: 49.5, chest: 111, topLength: 70 } }
  const other = { id: 'b', product: { category: 'top', name: '다른 옷' }, size: 'S', measures: { shoulder: 40, chest: 90, topLength: 60 } }
  const pick = bestFitPick(product, [other, mine])
  assert.equal(pick.size, 'L', '베스트 옷(어깨 49.5·가슴 111)과 가장 비슷한 L')
  assert.equal(pick.item.id, 'a')
  assert.equal(bestFitPick(product, [other]), null, '표시한 옷이 없으면 없음')
  assert.equal(bestFitPick({ category: 'bottom', sizeChart: chart }, [mine]), null, '다른 종류(하의)와는 비교하지 않음')
  // 비교표 내 치수: 사진 추정이 있으면 사진 값, 없으면 처음 입력한 값
  const prof = { gender: 'male', height: 175, weight: 70, preferredFit: 'regular', usual: {}, measurements: { shoulder: 46 } }
  const noPhoto = compareRowsFor(prof, product, chart.measures.M)
  assert.equal(noPhoto.rows.find((r) => r.part === 'shoulder').body, 46)
  assert.equal(noPhoto.source.shoulder, 'measured')
  const withPhoto = compareRowsFor({ ...prof, photoBody: { shoulder: 42.5, at: 1 } }, product, chart.measures.M)
  assert.equal(withPhoto.rows.find((r) => r.part === 'shoulder').body, 42.5)
  assert.equal(withPhoto.source.shoulder, 'photo')
})
test('웹 → 확장 체형 전달: 직접 잰 치수·체형·평소 사이즈·사진 추정값이 빠지지 않아 두 곳의 내 치수가 같다', async () => {
  const { buildProfile: bp } = await import('../src/lib/extProfile.js')
  const { estimateBody: est } = await import('../src/lib/bodyEstimate.js')
  const web = { gender: 'male', height: 175, weight: 70, preferredFit: 'relaxed', shape: { shoulder: 'wide', belly: 'some', lower: 'thick' }, usual: { top: 'L', bottom: '32' }, measurements: { chest: 104, arm: 61, leg: 80 }, photoBody: { shoulder: 47, waist: 82, at: 5 } }
  const { profile: ext } = bp(web)
  assert.deepEqual(ext.shape, web.shape)
  assert.equal(ext.usual.top, 'L')
  assert.equal(ext.usual.bottom, 32)
  assert.deepEqual(ext.photoBody, { shoulder: 47, waist: 82, at: 5 })
  assert.deepEqual(est(ext).values, est({ ...web, usual: { top: 'L', bottom: 32 } }).values, '웹과 확장의 내 치수가 같다')
  // 잘못된 값은 버린다
  const { profile: bad } = bp({ ...web, shape: { shoulder: 'huge' }, usual: { bottom: 'x' }, photoBody: { shoulder: -3 } })
  assert.equal(bad.shape, undefined)
  assert.equal(bad.usual.bottom, '')
  assert.equal(bad.photoBody, undefined)
})
test('확장이 읽은 사이즈표·후기는 같은 상품 주소로 웹에 그대로 넘어간다', async () => {
  const { snapshotKey, makeSnapshot, putSnapshot, findSnapshot, mergeSnapshot } = await import('../src/lib/pageSnapshot.js')
  const { requestSnapshot } = await import('../src/lib/syncClient.js')
  const { parseSnapshotRequest, makeSnapshotMessage } = await import('../src/lib/wardrobeSync.js')
  const chart = { unit: 'cm', headers: ['사이즈', '가슴단면'], rows: [['M', '58.5']], measures: { M: { chest: 117 } } }
  const reviews = [{ id: 1, nick: 'a', text: '175 70 M 정사이즈', height: 175, weight: 70, size: 'M' }]
  const snap = makeSnapshot({ category: 'outer', sizeChart: chart, reviews }, 'https://www.musinsa.com/products/123?utm_source=x', 5)
  assert.equal(snapshotKey('https://musinsa.com/products/123'), snap.key)
  assert.equal(snapshotKey('https://www.musinsa.com/review/goods/123?gf=A'), snap.key, '후기 전체보기 주소도 같은 상품')
  assert.notEqual(snapshotKey('https://shop.example/p?no=1'), snapshotKey('https://shop.example/p?no=2'))
  // 나중에 사이즈표를 못 읽거나 후기가 줄어도 예전 것을 남긴다
  const list = putSnapshot([snap], makeSnapshot({ category: 'outer', reviews: [] , sizeChart: chart}, 'https://musinsa.com/products/123', 6))
  assert.equal(list.length, 1)
  assert.equal(list[0].reviews.length, 1)
  const merged = mergeSnapshot({ category: 'top', sizeChart: null, reviews: [], notes: ['페이지에서 사이즈표를 찾지 못했어요.', '페이지에 리뷰가 들어 있지 않았어요.'] }, findSnapshot(list, 'https://www.musinsa.com/products/123'))
  assert.deepEqual(merged.sizeChart, chart, '적힌 값 그대로')
  assert.deepEqual(merged.reviews, reviews)
  assert.equal(merged.category, 'outer')
  assert.equal(merged.notes.length, 1)
  assert.equal(mergeSnapshot(merged, null), merged)
  // 웹 ↔ 브리지 왕복
  let on
  const win = { location: { protocol: 'http:', origin: 'http://localhost:5173', hostname: 'localhost' }, addEventListener: (_, f) => (on = f), removeEventListener() {}, postMessage: (m) => { const url = parseSnapshotRequest(m); if (url) queueMicrotask(() => on({ source: win, origin: win.location.origin, data: makeSnapshotMessage(url, snap) })) } }
  assert.deepEqual(await requestSnapshot('https://musinsa.com/products/123', win), snap)
})
test('핏 그림 옷 모양은 상품명·카테고리를 따른다', async () => {
  const { garmentKind: g } = await import('../src/lib/garmentKind.js')
  assert.equal(g('경량 패딩 자켓', 'outer').type, 'jacket')
  assert.equal(g('경량 패딩 자켓', 'outer').puffer, true)
  assert.equal(g('울 싱글 코트', 'outer').type, 'coat')
  assert.equal(g('오버핏 티셔츠', 'top').type, 'tee')
  assert.equal(g('오버핏 티셔츠', 'top').short, true)
  assert.equal(g('긴팔 티셔츠', 'top').short, false)
  assert.equal(g('옥스포드 셔츠', 'top').type, 'shirt')
  assert.equal(g('스웨트셔츠', 'top').type, 'sweat')
  assert.equal(g('후드 티셔츠', 'top').type, 'hoodie')
  assert.equal(g('후드 집업', 'top').type, 'jacket')
  assert.equal(g('와이드 데님 팬츠', 'bottom').type, 'pants')
  assert.equal(g('버뮤다 쇼츠', 'bottom').short, true)
  assert.equal(g('플리츠 스커트', 'bottom').type, 'skirt')
  assert.equal(g('니트 원피스', 'dress').type, 'dress')
})
test('옷장 항목은 사이즈표를 함께 담아 웹에서 다시 쓸 수 있어요', () => {
  const sizeChart = { unit: 'cm', headers: ['사이즈', '가슴'], rows: [['M', 55]], measures: { M: { chest: 110 } } }
  const item = sanitizeItem({ product: { name: '티', category: 'top', url: 'https://example.com/p/1' }, size: 'M', measures: { chest: 110 }, verdicts: [], reviews: [], sizeChart })
  assert.deepEqual(item.sizeChart.measures, { M: { chest: 110 } })
  const bad = sanitizeItem({ product: { name: '티', category: 'top' }, verdicts: [], reviews: [], sizeChart: { rows: 'x' } })
  assert.equal(bad.sizeChart, undefined)
})
test('착용 사진: 피부가 조금 보이면 착용, 없거나 화면 대부분이면 아님 (가짜 픽셀)', () => {
  const px = (n, skinN) => { const a = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { const sk = i < skinN; a.set(sk ? [220, 170, 140, 255] : [30, 40, 90, 255], i * 4) } return a }
  assert.equal(wornFromPixels(px(100, 10)), true)
  assert.equal(wornFromPixels(px(100, 0)), false)
  assert.equal(wornFromPixels(px(100, 80)), false)
})

test('후기의 산 사이즈: 평소 입는 \'95 (100)\'이 아니라 산 사이즈를 고르고, \'046 (95)\'처럼 표 이름을 그대로 적은 것도 읽는다', () => {
  const mixed = ['95(100)', '100', '105']
  assert.equal(parseReviewText('95 (100) 입는 편인데 100 샀어요', mixed).size, '100')
  assert.equal(parseReviewText('95 (100) 입는데 XL 구매', [...mixed, 'XL']).size, 'XL')
  assert.equal(parseReviewText('100 샀어요. 95 (100)은 작아 보여요', mixed).size, '100')
  assert.equal(parseReviewText('구매 옵션 100. 95 (100)은 작을 것 같아요', mixed).size, null, '구매 옵션에 적은 사이즈가 먼저예요')
  assert.equal(parseReviewText('구매 옵션 블랙 / 95 (100). 100 살걸', mixed).size, '95(100)')
  assert.equal(parseReviewText('95 (100) 샀어요 딱 맞아요', mixed).size, '95(100)')
  const w = ['046(95)', '95', '048(100)', '100']
  assert.equal(parseReviewText('046 (95) 딱 맞아요', w).size, '046(95)')
  assert.equal(parseReviewText('046 (95) 입는데 048 (100) 샀어요', w).size, '048(100)')
  assert.equal(parseReviewText('95 사이즈 구매했는데 딱 맞아요', w).size, '95')
  assert.equal(parseReviewText('046 (95)는 작을 것 같아서 한 치수 큰 걸로 했어요', w).size, null, '고민만 한 이름은 산 사이즈가 아니에요')
  // 흔한 표기는 그대로
  assert.equal(parseReviewText('M 샀어요', ['S', 'M', 'L']).size, 'M')
  assert.equal(parseReviewText('구매 옵션 블랙 / 1(M)', ['0(S)', '1(M)', 'M']).size, 'M')
  assert.equal(parseReviewText('평소 L 입는데 M 샀어요', ['M', 'L']).size, 'M')
  assert.equal(parseReviewText('28 사이즈 구매', ['28', '30']).size, '28')
  assert.equal(parseReviewText('265 샀어요 발볼 편해요', ['265', '270']).size, '265')
  assert.equal(parseReviewText('100(L) 샀어요', ['95(M)', '100(L)']).size, null, '글자 섞인 이름은 이 규칙으로 읽지 않아요(전과 같음)')
})

await atest('\'95 (100)\'과 \'100\'이 섞인 표: 이름이 정확히 같은 사이즈를 먼저 고른다 (표 줄 이름·판매글·화면 이름)', async () => {
  const { analyzeUsedListing } = await import('../src/lib/usedAnalyze.js')
  // 사이즈표 DB 근거: 판매글 '100'은 '95(100)'이 아니라 '100' 줄
  const entry = { brand: '', model: 'x', category: 'top', sizeChart: { measures: { '95(100)': { chest: 100, shoulder: 44 }, '100': { chest: 110, shoulder: 47 } } } }
  const out = analyzeUsedListing({ title: '셔츠 100 사이즈', text: '셔츠 100 사이즈' }, usedProfile, { chartMatches: [{ score: 95, reasons: ['테스트'], entry }] })
  assert.equal(out.listingSize, '100')
  // 구매 옵션 '95 (100)', '100' 이 있는 표: '100' 줄은 옵션 '100'과 이어진다
  const table = '<table><tr><th>사이즈</th><th>가슴단면</th><th>총장</th></tr><tr><td>95 (100)</td><td>55</td><td>68</td></tr><tr><td>100</td><td>57</td><td>70</td></tr></table>'
  const opts = '<select><option>95 (100)</option><option>100</option></select>'
  const chart = parsePage(fakeDocument(wrapBody(opts + table)), '').sizeChart
  assert.equal(chart.display?.['100'] ?? '100', '100')
  assert.equal(chart.display?.['95(100)'], '95 (100)')
})

test('W컨셉: 첫 h1이 \'상품 상세 설명\' 같은 칸 제목이면 상품명으로 쓰지 않는다', () => {
  const head = '<head><title>[티아이포맨]니트 배색 티셔츠_M224MTS771M</title><meta property="og:title" content="[W CONCEPT]"></head>'
  const p = parsePage(fakeDocument(`<html>${head}<body><h1>상품 상세 설명</h1><h2>실측 사이즈</h2></body></html>`), '')
  assert.equal(p.name, '[티아이포맨]니트 배색 티셔츠_M224MTS771M')
  // 다른 쇼핑몰의 상품명은 그대로
  assert.equal(parsePage(fakeDocument('<html><head><meta property="og:title" content="오버핏 셔츠"></head><body><h1>상품 상세 설명</h1></body></html>'), '').name, '오버핏 셔츠')
  assert.equal(parsePage(fakeDocument('<html><body><h1>울 코트</h1></body></html>'), '').name, '울 코트')
  assert.equal(parsePage(fakeDocument('<html><body><h1>상품 정보 고시 셔츠</h1></body></html>'), '').name, '상품 정보 고시 셔츠')
})

test('사이즈표: 소매단 둘레(소매 끝)를 소매 길이로 읽지 않는다 (W컨셉 반팔 니트 표)', () => {
  const table = '<table><tr><th>사이즈</th><th>가슴둘레</th><th>어깨너비</th><th>소매길이</th><th>화장</th><th>총길이</th><th>소매통둘레</th><th>소매단둘레</th></tr><tr><td>046 (95)</td><td>119cm</td><td>59cm</td><td>24.5cm</td><td>-</td><td>74cm</td><td>48cm</td><td>40 cm</td></tr><tr><td>048 (100)</td><td>124cm</td><td>60.5cm</td><td>25.5cm</td><td>-</td><td>76cm</td><td>50cm</td><td>42 cm</td></tr></table>'
  const m = parsePage(fakeDocument(`<html><head><meta property="og:title" content="니트 배색 티셔츠"></head><body>${table}</body></html>`), '').sizeChart.measures['046(95)']
  assert.equal(m.arm, undefined, '소매단 둘레 40cm는 소매 길이가 아니에요')
  assert.equal(m.sleeveHem, 40)
  assert.equal(m.sleeveWidth, 48)
  assert.equal(mapHeader('소매길이', 'top').key, 'arm')
  assert.equal(mapHeader('소매단면', 'top').key, 'sleeveWidth')
  assert.equal(mapHeader('소매단', 'top').key, 'sleeveHem')
  // 소매 끝까지 잰 '길이'는 소매 길이 그대로예요
  assert.notEqual(mapHeader('소매길이(어깨~소매끝)', 'top').key, 'sleeveHem')
  assert.notEqual(mapHeader('화장(뒷목~소매끝)', 'top').key, 'sleeveHem')
  assert.notEqual(mapHeader('Sleeve length (to cuff)', 'top').key, 'sleeveHem')
  // '둘레'라고 적은 작은 값(22cm)은 단면으로 보고 두 배 하지 않아요
  const cuff = '<table><tr><th>사이즈</th><th>가슴단면</th><th>총장</th><th>소매단둘레</th></tr><tr><td>M</td><td>55</td><td>70</td><td>22</td></tr><tr><td>L</td><td>57</td><td>72</td><td>23</td></tr></table>'
  assert.equal(parsePage(fakeDocument(`<html><head><meta property="og:title" content="셔츠"></head><body>${cuff}</body></html>`), '').sizeChart.measures.M.sleeveHem, 22)
})

await atest('반팔·민소매는 팔길이와 비교하지 않고, 긴팔의 짧은 소매는 그대로 작다고 알린다', async () => {
  const { noLongSleeve } = await import('../src/lib/garmentKind.js')
  assert.equal(noLongSleeve('반팔 티셔츠', 'top'), true)
  assert.equal(noLongSleeve('나시 원피스', 'dress'), true)
  assert.equal(noLongSleeve('오버핏 티셔츠', 'top'), false, '이름에 반팔이라고 적힌 것만 봐요')
  assert.equal(noLongSleeve('반팔 셔츠', 'bottom'), false)
  // 긴팔인데 이름에 비슷한 말이 든 경우: 소매 판정을 그대로 해요
  for (const n of ['[베스트] 옥스포드 긴팔 셔츠', '베스트셀러 맨투맨', '1/2 집업 맨투맨', 'harvest 셔츠', '반팔 긴팔 레이어드 티']) assert.equal(noLongSleeve(n, 'top'), false, n)
  for (const n of ['패딩 베스트', '니트베스트', 'down vest', '코튼 반소매 셔츠']) assert.equal(noLongSleeve(n, 'top'), true, n)
  const p = { gender: 'male', height: 175, weight: 70 }
  const m = { shoulder: 46, chest: 108, arm: 50 }
  const short = bodyValuesForProfile(p, { name: '코튼 반팔 티셔츠', category: 'top' }).values
  assert.ok(!partVerdicts(short, m, 'top').some((v) => v.part === 'arm'))
  const rows = compareSizes({ chart: { measures: { M: m }, category: 'top' }, bodyValues: short, category: 'top' }).sizes[0].rows
  assert.match(rows.find((r) => r.part === 'arm').note, /반팔/)
  const long = bodyValuesForProfile(p, { name: '긴팔 티셔츠', category: 'top' }).values
  assert.equal(partVerdicts(long, m, 'top').find((v) => v.part === 'arm').level, 0, '긴팔인데 소매 50cm면 작을 수 있어요')
})

test('번개장터: og 태그가 사이트 기본값(제목 \'번개장터\', 로고 그림)이면 판매글 제목이 대체 글에 든 사진을 쓴다', () => {
  const html = `<html><head><meta property="og:title" content="번개장터"><meta property="og:image" content="https://static.bunjang.co.kr/web/ui/og-image.webp"></head><body>
    <img src="https://static.bunjang.co.kr/web/ui/logo-full-ko.svg" alt="번개장터"><h1>노스페이스 눕시 패딩</h1>
    <img src="https://img.example.com/shop.jpg" alt="">
    <img src="https://media.example.com/p1.jpg" alt="노스페이스 눕시 패딩 - 1번째 이미지"><img src="https://media.example.com/p2.jpg" alt="노스페이스 눕시 패딩 - 2번째 이미지"></body></html>`
  const b = readListing(fakeDocument(html))
  assert.equal(b.title, '노스페이스 눕시 패딩')
  assert.deepEqual(b.photos.slice(0, 2), ['https://media.example.com/p1.jpg', 'https://media.example.com/p2.jpg'])
  assert.ok(!b.photos.some((u) => u.includes('og-image')))
  // og 태그가 판매글 것이면 og:image가 먼저예요
  assert.equal(readListing(fakeDocument(BUNJANG_HTML)).photos[0], 'https://img.example.com/a.jpg')
})

test('모바일 앱: \'핏\' 글자는 버튼 가운데에 띄워 그려, 페이지가 막 열렸을 때도 밀리거나 잘리지 않는다', () => {
  const content = readFileSync(new URL('../extension/content.js', import.meta.url), 'utf8')
  assert.match(content, /\.wrap\.m \.fab::after\{content:'핏';position:absolute;inset:0;display:flex;align-items:center;justify-content:center/)
})

test('모바일 앱: 체형 시트는 키보드가 올라온 만큼 저장 버튼을 올린다', () => {
  const build = readFileSync(new URL('./buildMobile.mjs', import.meta.url), 'utf8')
  assert.match(build, /button\.secondary\{position:fixed;[^}]*bottom:calc\(16px \+ max\(env\(safe-area-inset-bottom\), var\(--kb, 0px\)\)\)/)
  assert.ok(build.includes('visualViewport') && build.includes("setProperty('--kb'"))
})

// ---- develop에 있던 문제 5건 (붙이기 실험 코드 리뷰에서 나온 것) ----
// '베스트'가 조끼(vest)인 이름과 홍보 문구(best)인 이름
const VEST_NAMES = ['니트 베스트', '니트베스트', '패딩 베스트', '남성 눕시 온볼 베스트', '미니멀 브이넥 니트 베스트 블랙', '코튼 케이블 브이 넥 니트 베스트 [블랙]', '인기 니트 베스트', '[베스트] 울 니트 베스트', '경량 패딩 베스트 점퍼', '니트 베스트 (셔츠 별도)', 'down vest', '퀼팅 조끼', '패딩 베스트 후드', '경량 다운 베스트 후드 탈부착', '퀼팅 베스트 유틸리티']
const PROMO_NAMES = ['인기 베스트 셔츠', '[베스트] 옥스포드 셔츠', '[인기 베스트] 옥스포드 셔츠', '베스트셀러 맨투맨', '니트 베스트셀러', '주간 베스트 후드티', '베스트 오버핏 맨투맨', 'MD추천 베스트 니트', '무신사 베스트 옥스포드 셔츠', '옥스포드 셔츠 (베스트)', 'harvest 셔츠', 'Harvest Moon Knit', '겨울 베스트 자켓', '니트 베스트 셔츠 세트']

await atest('베스트 구분: 조끼만 민소매로 보고, 인기 베스트·[베스트]·베스트셀러·harvest는 긴팔 그대로 본다', async () => {
  const { garmentKind: g, noLongSleeve } = await import('../src/lib/garmentKind.js')
  const wrong = [
    ...VEST_NAMES.filter((n) => !noLongSleeve(n, 'top')).map((n) => `판정: 조끼인데 긴팔 ${n}`),
    ...VEST_NAMES.filter((n) => !g(n, 'top').sleeveless).map((n) => `그림: 조끼인데 긴팔 ${n}`),
    ...PROMO_NAMES.filter((n) => noLongSleeve(n, 'top')).map((n) => `판정: 긴팔인데 조끼 ${n}`),
    ...PROMO_NAMES.filter((n) => g(n, 'top').sleeveless).map((n) => `그림: 긴팔인데 조끼 ${n}`),
  ]
  assert.deepEqual(wrong, [])
})

test('옷 윤곽(fitGeometry): 이름에 홍보 문구 베스트나 harvest가 있는 긴팔도 소매를 그리고 팔길이를 비교한다', () => {
  for (const name of ['[베스트] 옥스포드 긴팔 셔츠', 'harvest 셔츠', '인기 베스트 셔츠']) {
    const f = fitOf(FIT_CHART.M, { name, body: bodyValuesForProfile({ gender: 'male', height: 175, weight: 70 }, { name, category: 'top' }).values })
    assert.ok(f.paths.some((p) => p.part === 'sleeve'), `${name}: 소매를 그려요`)
    assert.equal(typeof f.deltas.arm?.ease, 'number', `${name}: 팔길이를 비교해요`)
  }
  assert.ok(!fitOf(FIT_CHART.M, { name: '울 니트 베스트' }).paths.some((p) => p.part === 'sleeve'), '조끼는 소매가 없어요')
})

test('반팔 소매 길이(40cm 미만): 페이지에서 읽어 옷 윤곽에 그리되, 팔길이로 비교하지 않는다', () => {
  const page = (name, head, rows) => parsePage(fakeDocument(`<html><head><meta property="og:title" content="${name}"></head><body><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></body></html>`), '').sizeChart.measures
  const head = ['사이즈', '어깨너비', '가슴단면', '총장', '소매길이']
  const m = page('오버핏 반팔 티셔츠', head, [['M', 50, 55, 70, 22], ['L', 52, 57, 72, 23.5]])
  const f = fitOf(m.M, { name: '오버핏 반팔 티셔츠' })
  assert.ok(f.labels.some((t) => t.text === '소매 22cm (반팔)'), f.labels.map((t) => t.text).join())
  assert.ok(f.paths.some((p) => p.part === 'sleeve') && !f.missing.includes('arm'))
  assert.equal(m.M.arm, undefined, '팔길이(arm) 칸에는 넣지 않아요')
  assert.equal(m.L.sleeveLength, 23.5)
  // 이름에 반팔이 없어도 '소매가 매우 짧음'으로 판정하지 않아요
  assert.ok(!partVerdicts(bodyValuesForProfile({ gender: 'male', height: 175, weight: 70 }, { name: '오버핏 티셔츠', category: 'top' }).values, m.M, 'top').some((v) => /arm|sleeve/.test(v.part)))
  const cmp = compareSizes({ chart: { measures: m }, bodyValues: FIT_BODY, category: 'top' }).sizes[0].rows.find((r) => r.part === 'sleeveLength')
  assert.deepEqual([cmp.label, cmp.garment, cmp.verdict, cmp.note], ['소매길이', 22, null, MEASURE_ONLY_LABEL])
  // 화장(목 뒤~소매 끝)으로 적힌 짧은 값은 어깨 절반을 빼요
  assert.equal(page('크롭 반팔 티셔츠', ['사이즈', '어깨너비', '가슴단면', '총장', '화장'], [['S', 38, 45, 50, 36], ['M', 40, 47, 52, 38]]).S.sleeveLength, 17)
  // 소매 폭·둘레 열은 소매 길이가 아니에요
  assert.equal(page('반팔 티셔츠', [...head, '소매너비'], [['M', 50, 55, 70, 22, 19], ['L', 52, 57, 72, 23, 20]]).M.sleeveLength, 22)
  for (const h of ['팔통', '소매둘레', '소매너비']) assert.equal(page('반팔 티셔츠', [...head.slice(0, 4), h], [['M', 50, 55, 70, 19], ['L', 52, 57, 72, 20]]).M.sleeveLength, undefined, h)
  // 긴팔 값은 그대로 팔길이예요
  const long = page('긴팔 셔츠', head, [['M', 46, 55, 70, 60], ['L', 48, 57, 72, 62]])
  assert.deepEqual([long.M.arm, long.M.sleeveLength], [60, undefined])
  // 앱이 쇼핑몰 값을 거를 때도 남아야 앱의 윤곽에 그려져요
  assert.match(readFileSync(new URL('../mobile/App.js', import.meta.url), 'utf8'), /FIT_MEASURE_KEYS = \[[^\]]*'sleeveLength'/)
})

await atest('입어 보기 탭: 몸 치수를 고치면 넘겨받은 옷의 몸 값과 부위별 판정도 새 치수로 다시 계산한다', async () => {
  const { refreshTryOn } = await import('../src/lib/tryOnCurrent.js').catch(() => ({ refreshTryOn: (c) => c }))
  const product = { name: '긴팔 티셔츠', category: 'top', reviews: [], optionLabels: ['M', 'L'], sizeChart: { rows: [['M'], ['L']], measures: { M: FIT_CHART.M, L: FIT_CHART.L } } }
  const before = buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular', measurements: {} }).profile
  const after = { ...before, weight: 95, measurements: { chest: 115, shoulder: 50 } }
  const old = generateFitComment(before, product)
  const current = { product, size: 'M', verdicts: old.perSize.find((p) => p.size === 'M').verdicts, measures: FIT_CHART.M, bodyValues: old.bodyValues }
  const now = refreshTryOn(current, { profile: after, calibration: {}, learningModel: null })
  assert.equal(now.bodyValues.chest, 115)
  assert.equal(now.bodyValues.shoulder, 50)
  assert.equal(now.verdicts.find((v) => v.part === 'chest').body, 115, '옆의 부위별 칩도 같은 몸 값')
  assert.deepEqual([now.size, now.measures, now.product], ['M', FIT_CHART.M, product], '고른 사이즈와 옷은 그대로')
  // 치수를 안 고쳤으면 결과 화면과 같은 값
  assert.deepEqual(refreshTryOn(current, { profile: before, calibration: {}, learningModel: null }).bodyValues, old.bodyValues)
  assert.equal(refreshTryOn(null, { profile: after }), null)
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.ok(app.includes('refreshTryOn(tryOnCurrent, { profile, calibration, learningModel })') && app.includes('current={tryOnNow}'), '탭은 다시 계산한 값을 받아요')
})

// mobile/tryon.js를 가짜 화면에서 그대로 실행해요. 사진 분석(poseRuntime)만 바꿔 끼우고, 외부로는 아무것도 보내지 않아요.
// fakePose는 사람의 왼쪽 관절이 사진 왼쪽에 있어 뒷모습과 같아요. 사진 검사가 막지 않게 좌우를 바꿔 정면으로 넘겨요.
async function openTryOnSheet(detect) {
  const { build } = await import('esbuild')
  const out = await build({
    entryPoints: [resolvePath(import.meta.dirname, '../mobile/tryon.js')], bundle: true, write: false, format: 'iife', logLevel: 'silent',
    plugins: [{ name: 'fake-pose', setup(b) {
      b.onLoad({ filter: /poseRuntime\.js$/ }, () => ({ contents: 'export const loadImage = async (s) => s; export const detectPeople = async (i) => { const p = await globalThis.__detect(i); return { width: p.width, height: p.height, people: p.landmarks ? [{ ...p, landmarks: p.landmarks.map((q) => ({ ...q, x: 1 - q.x })) }] : [] } }' }))
    } }],
  })
  const el = () => {
    const on = {}
    return { on, attrs: {}, children: [], textContent: '', classList: { toggle() {} }, setAttribute(k, v) { this.attrs[k] = v }, append(c) { this.children.push(c) }, replaceChildren() { this.children = [] }, addEventListener(t, f) { on[t] = f }, click() { return on.click?.() }, scrollIntoView() {} }
  }
  const nodes = new Map()
  const $ = (s) => nodes.get(s) || nodes.set(s, el()).get(s)
  const winOn = {}
  const saved = { fitcheckPhoto: 'data:image/jpeg;base64,AA', fitcheckProfile: buildProfile({ gender: 'male', height: '175', weight: '70', preferredFit: 'regular', measurements: {} }).profile }
  const ctx = {
    console, URL, setTimeout, clearTimeout, __detect: detect,
    document: { querySelector: $, createElement: el, createElementNS: el },
    fetch: () => { throw new Error('외부로 보내면 안 돼요') },
    addEventListener: (t, f) => { winOn[t] = f },
    chrome: { storage: { local: { get: (_, cb) => cb(saved), set() {} } } },
    __fcTryOn: { category: 'top', name: '긴팔 티셔츠', size: 'M', sizes: FIT_CHART, garment: 'https://img.example/a.jpg' },
  }
  ctx.window = ctx
  ctx.globalThis = ctx
  vm.runInNewContext(out.outputFiles[0].text, ctx)
  const settle = () => new Promise((r) => setTimeout(r, 20))
  await settle()
  return { msg: () => $('.fitmsg').textContent, drawn: () => $('.fitfig svg').children.length > 0, tapSize: async (i) => { $('.sizes').children[i].click(); await settle() }, online: async () => { winOn.online?.(); await settle() } }
}

await atest('모바일 입어 보기: 인터넷 문제로 사진 분석이 실패하면 저장해 두지 않고, 다시 연결되거나 사이즈를 누르면 다시 분석한다', async () => {
  let offline = true
  let calls = 0
  const good = fakePose({ armGap: 260 })
  const detect = async () => {
    calls += 1
    if (offline) throw new TypeError('Failed to fetch dynamically imported module')
    return good
  }
  const a = await openTryOnSheet(detect)
  assert.equal(calls, 1)
  assert.match(a.msg(), /인터넷 연결/)
  await a.tapSize(0)
  assert.equal(calls, 2, '사이즈를 누르면 다시 분석해요')
  offline = false
  await a.online()
  assert.equal(calls, 3, '다시 연결되면 스스로 다시 분석해요')
  assert.ok(a.drawn() && /어림 윤곽이에요/.test(a.msg()), a.msg())
  await a.tapSize(2)
  await a.online()
  assert.equal(calls, 3, '성공한 분석은 다시 하지 않아요')
  // 사람이 안 보이는 사진은 다시 해도 같으니 한 번만 분석해요
  calls = 0
  const b = await openTryOnSheet(async () => { calls += 1; return { ...good, landmarks: null } })
  await b.tapSize(0)
  await b.online()
  assert.equal(calls, 1)
  assert.ok(!b.drawn())
})

test('옷 윤곽(fitGeometry): 팔을 수평이나 그보다 높이 들어도 소매 윤곽이 꼬이지 않는다', () => {
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const hits = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0
  // 팔을 편 각도(도): 90 = 아래, 0 = 수평, -60 = 위
  for (const deg of [90, 60, 30, 0, -20, -45, -60]) {
    const J = fitJoints()
    for (const [s, dir] of [['L', -1], ['R', 1]]) {
      const at = (r) => ({ x: J[`shoulder${s}`].x + dir * Math.cos((deg * Math.PI) / 180) * r, y: J[`shoulder${s}`].y + Math.sin((deg * Math.PI) / 180) * r })
      J[`elbow${s}`] = at(150)
      J[`wrist${s}`] = at(280)
    }
    const f = fitOf(FIT_CHART.M, { joints: J })
    const sleeves = f.paths.filter((p) => p.part === 'sleeve')
    assert.equal(sleeves.length, 2)
    for (const [i, { points: [seam, outer, inner, pit] }] of sleeves.entries()) {
      assert.ok(!hits(seam, outer, inner, pit), `${deg}도 ${i ? '오른쪽' : '왼쪽'} 소매가 꼬임`)
      // 팔을 들면 어깨 솔기에서 이어지는 쪽이 소매의 위쪽이에요
      if (deg <= 0) assert.ok(outer.y < inner.y, `${deg}도 위쪽 모서리`)
    }
  }
  // 팔꿈치를 굽힌 자세(가슴에 손, 휴대폰 들기, 만세)도 꼬이지 않아요
  for (let up = -75; up <= 105; up += 15) for (let fore = -75; fore <= 255; fore += 15) for (const arm of [45, 52, 60]) {
    const J = fitJoints()
    for (const [s, dir] of [['L', -1], ['R', 1]]) {
      const go = (p, deg, r) => ({ x: p.x + dir * Math.cos((deg * Math.PI) / 180) * r, y: p.y + Math.sin((deg * Math.PI) / 180) * r })
      J[`elbow${s}`] = go(J[`shoulder${s}`], up, 150)
      J[`wrist${s}`] = go(J[`elbow${s}`], fore, 130)
    }
    for (const { points: [seam, outer, inner, pit] } of fitOf({ ...FIT_CHART.M, arm }, { joints: J }).paths.filter((p) => p.part === 'sleeve')) assert.ok(!hits(seam, outer, inner, pit), `위팔 ${up}도 아래팔 ${fore}도 소매 ${arm}cm`)
  }
})

// 웹의 useFitOutline(FitOverlay.jsx)을 화면 없이 그대로 실행해요. react와 사진 분석(poseRuntime)만 작은 가짜로 바꿔 끼워요.
const TF_TAB = await import('../src/lib/tryOnCurrent.js')
async function openFitOutline({ measures, selectedSize = null, detect = async () => fakePose({ armGap: 260 }), ...extra }) {
  const { build } = await import('esbuild')
  const fakes = {
    react: 'export const { useState, useEffect, useMemo, useRef, useCallback } = globalThis.__hooks',
    'react/jsx-runtime': 'export const jsx = () => null; export const jsxs = jsx; export const Fragment = null',
  }
  const out = await build({
    entryPoints: [resolvePath(import.meta.dirname, '../src/components/FitOverlay.jsx')], bundle: true, write: false, format: 'iife', globalName: 'mod', jsx: 'automatic', logLevel: 'silent',
    plugins: [{ name: 'fakes', setup(b) {
      b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, (a) => ({ path: a.path, namespace: 'fake' }))
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: fakes[a.path] }))
      b.onLoad({ filter: /poseRuntime\.js$/ }, () => ({ contents: 'export const loadImage = async (s) => s; export const detectPeople = async (i) => { const p = await globalThis.__detect(i); return { width: p.width, height: p.height, people: p.landmarks ? [{ ...p, landmarks: p.landmarks.map((q) => ({ ...q, x: 1 - q.x })) }] : [] } }' }))
    } }],
  })
  const cells = []
  let at = 0
  let dirty = false
  let effects = []
  const changed = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]))
  const cell = (make) => (cells[at] ??= make(), cells[at++])
  const useMemo = (fn, deps) => {
    const c = cell(() => ({}))
    if (changed(c.deps, deps)) Object.assign(c, { value: fn(), deps })
    return c.value
  }
  const hooks = {
    useMemo,
    useCallback: (fn, deps) => useMemo(() => fn, deps),
    useRef: (v) => cell(() => ({ current: v })),
    useState: (init) => {
      const c = cell(() => {
        const s = { value: typeof init === 'function' ? init() : init }
        s.set = (v) => {
          const next = typeof v === 'function' ? v(s.value) : v
          if (!Object.is(next, s.value)) dirty = true
          s.value = next
        }
        return s
      })
      return [c.value, c.set]
    },
    useEffect: (fn, deps) => {
      const c = cell(() => ({ effect: true }))
      if (changed(c.deps, deps)) effects.push(() => { c.off?.(); c.off = fn() })
      c.deps = deps
    },
  }
  const on = new Set()
  const ctx = { console, setTimeout, clearTimeout, __hooks: hooks, __detect: detect, addEventListener: (t, f) => t === 'online' && on.add(f), removeEventListener: (t, f) => on.delete(f) }
  ctx.window = ctx
  ctx.globalThis = ctx
  vm.runInNewContext(`${out.outputFiles[0].text};globalThis.mod = mod`, ctx)
  const props = { photo: 'data:image/jpeg;base64,AA', product: { name: '긴팔 티셔츠', category: 'top' }, profile: { gender: 'male', height: 175, weight: 70 }, measures, selectedSize, ...extra }
  let value
  const settle = async () => {
    for (let i = 0; i < 10; i++) {
      do {
        dirty = false
        at = 0
        value = ctx.mod.useFitOutline(props)
        const run = effects
        effects = []
        for (const f of run) f()
      } while (dirty)
      await new Promise((r) => setTimeout(r, 1))
    }
  }
  await settle()
  return {
    now: () => value,
    idle: settle,
    tapSize: async (s) => { value.setSize(s); await settle() },
    online: async () => { for (const f of [...on]) f(); await settle() },
    close: () => { for (const c of cells) if (c.effect) c.off?.() },
    listeners: () => on.size,
  }
}

await atest('핏 윤곽: 저장한 사이즈 이름이 1 (M) 꼴이어도 그 사이즈로 연다', async () => {
  const measures = { S: FIT_CHART.S, M: FIT_CHART.M, L: FIT_CHART.L }
  const sizeFor = async (selectedSize, m = measures) => (await openFitOutline({ measures: m, selectedSize })).now().size
  assert.equal(await sizeFor('1 (M)'), 'M')
  assert.equal(await sizeFor('M'), 'M')
  assert.equal(await sizeFor(' l '), 'L')
  assert.equal(await sizeFor('046 (95)', { 90: FIT_CHART.S, 95: FIT_CHART.M }), '95')
  // 거꾸로 표가 '1(M)'이고 저장한 이름이 'M'이어도 이어요
  const paren = { '0(S)': FIT_CHART.S, '1(M)': FIT_CHART.M }
  assert.equal(await sizeFor('M', paren), '1(M)')
  assert.equal(await sizeFor('1 (M)', paren), '1(M)')
  // 이름이 똑같은 사이즈가 먼저예요
  assert.equal(await sizeFor('95 (100)', { 100: FIT_CHART.S, '95(100)': FIT_CHART.M }), '95(100)')
  // 고른 사이즈가 없으면 첫 사이즈
  assert.equal(await sizeFor(null), 'S')
})

await atest('입어 보기 탭: 담은 사이즈가 사이즈표에 없으면 누를 때까지 다른 사이즈로 그리지 않고 담을 때 판정을 둔다', async () => {
  const saved = [{ part: 'chest', label: '가슴', verdict: '적당', key: 'regular', ease: 6 }]
  const fit = TF_TAB.tryOnFit({ product: { name: '긴팔 티셔츠', category: 'top' }, size: 'M/95', verdicts: saved, sizeChart: { measures: { S: FIT_CHART.S, L: FIT_CHART.L } } }, { gender: 'male', height: 175, weight: 70 })
  const o = await openFitOutline({ measures: fit.measures, selectedSize: 'M/95', pickFirst: false, verdictsBySize: fit.bySize })
  assert.deepEqual([o.now().size, o.now().fit], [null, null])
  assert.match(o.now().note, /사이즈표에 없어요/)
  assert.deepEqual(TF_TAB.fitAt(fit, o.now().size), { size: 'M/95', rows: [], verdicts: saved })
  await o.tapSize('L')
  assert.equal(o.now().size, 'L')
  assert.equal(o.now().fit.deltas.chest.ease, TF_TAB.fitAt(fit, 'L').rows.find((v) => v.part === 'chest').ease)
  o.close()
  const [studio, panel] = ['TryOnStudio', 'TryOnPanel'].map((n) => readFileSync(new URL(`../src/components/${n}.jsx`, import.meta.url), 'utf8'))
  assert.ok(panel.includes('pickFirst: !compared'))
  assert.match(studio, /function choose\(key\) \{\n\s*if \(key === pick\) return/, '같은 옷을 다시 눌러도 표만 담은 사이즈로 돌아가지 않아요')
})

await atest('핏 윤곽(웹): 인터넷 문제로 사진 분석이 실패하면 다시 연결되거나 사이즈를 누를 때 다시 분석한다', async () => {
  let offline = true
  let calls = 0
  const good = fakePose({ armGap: 260 })
  const detect = async () => {
    calls += 1
    if (offline) throw new TypeError('Failed to fetch dynamically imported module')
    return good
  }
  const a = await openFitOutline({ measures: FIT_CHART, selectedSize: 'M', detect })
  assert.equal(calls, 1)
  assert.match(a.now().note, /인터넷 연결/)
  await a.tapSize('S')
  assert.equal(calls, 2, '사이즈를 누르면 다시 분석해요')
  assert.match(a.now().note, /사이즈를 누르면 다시 찾아요/)
  await a.tapSize('S')
  assert.equal(calls, 3, '같은 사이즈를 눌러도 다시 분석해요')
  offline = false
  await a.online()
  assert.equal(calls, 4, '다시 연결되면 스스로 다시 분석해요')
  assert.ok(a.now().fit && !a.now().note, a.now().note)
  assert.equal(a.now().size, 'S', '고른 사이즈는 그대로예요')
  await a.tapSize('L')
  await a.online()
  assert.equal(calls, 4, '성공한 분석은 다시 하지 않아요')
  // 사람이 안 보이는 사진은 다시 해도 같으니 한 번만 분석해요
  calls = 0
  const b = await openFitOutline({ measures: FIT_CHART, selectedSize: 'M', detect: async () => { calls += 1; return { ...good, landmarks: null } } })
  await b.tapSize('S')
  await b.online()
  assert.equal(calls, 1)
  assert.ok(!b.now().fit)
  assert.deepEqual([b.now().check.level, b.now().check.issues[0].code], ['block', 'none'], '까닭은 사진 검사 안내가 말해요')
  // 다시 분석하는 동안에도 지난 결과를 그대로 둬요(합성 버튼이 도로 꺼지지 않게)
  calls = 0
  const d = await openFitOutline({ measures: FIT_CHART, selectedSize: 'M', detect: () => { calls += 1; return calls === 1 ? Promise.reject(new TypeError('Failed to fetch')) : new Promise(() => {}) } })
  await d.tapSize('S')
  assert.equal(calls, 2)
  assert.equal(d.now().check?.issues[0].code, 'unavailable')
  // 합성도 윤곽도 못 하는 상품이면 분석하지 않아요
  calls = 0
  await openFitOutline({ measures: {}, selectedSize: 'M', inspect: false, detect: async () => { calls += 1; return good } })
  assert.equal(calls, 0)
  // 분석하는 동안 다시 연결됐는데 그 분석이 실패하면, 연결 알림이 또 오지 않으니 바로 한 번 더 해요
  calls = 0
  let fail
  const c = await openFitOutline({ measures: FIT_CHART, selectedSize: 'M', detect: () => { calls += 1; return calls === 1 ? new Promise((_, no) => { fail = no }) : calls === 2 ? Promise.reject(new TypeError('Failed to fetch')) : good } })
  await c.online()
  assert.equal(calls, 1, '분석 중에는 겹쳐 시작하지 않아요')
  fail(new TypeError('Failed to fetch'))
  await c.idle()
  assert.equal(calls, 2, '한 번만 더 해요')
  assert.match(c.now().note, /인터넷 연결/)
  await c.online()
  assert.ok(calls === 3 && c.now().fit)
  // 화면을 떠나면 듣기를 멈춰요
  a.close()
  assert.equal(a.listeners(), 0)
})

test('사이즈표: 소매밑단·Sleeve opening 같은 소매 끝 열을 옷 밑단이나 소매 길이로 읽지 않는다', () => {
  const read = (name, head, rows) => sysPage(name, ['사이즈', ...head], rows).sizeChart.measures
  for (const h of ['소매밑단', '소매 밑단', '소매밑단단면', '소매 밑단둘레', '소매헴', 'Sleeve opening', 'Sleeve Hem', 'Sleeve hem width']) assert.equal(mapHeader(h, 'top')?.key, 'sleeveHem', h)
  // 옷 밑단이 함께 있어도 섞이지 않아요
  const both = read('긴팔 셔츠', ['가슴단면', '총장', '소매길이', '밑단단면', '소매밑단'], [['M', 55, 70, 60, 52, 10], ['L', 57, 72, 62, 54, 11]])
  assert.deepEqual([both.M.hem, both.M.sleeveHem, both.M.arm], [104, 20, 60])
  const only = read('긴팔 셔츠', ['가슴단면', '총장', '소매길이', '소매밑단'], [['M', 55, 70, 60, 10], ['L', 57, 72, 62, 11]])
  assert.deepEqual([only.M.hem, only.M.sleeveHem], [undefined, 20])
  // 소매 길이보다 앞에 있어도 소매 길이를 뺏지 않아요
  const en = read('반팔 티셔츠', ['Chest', 'Length', 'Sleeve opening', 'Sleeve length'], [['S', 50, 68, 18, 22], ['M', 52, 70, 19, 23]])
  assert.deepEqual([en.S.sleeveLength, en.S.sleeveHem], [22, 36], '반팔 소매 끝 18cm는 단면이에요')
  // 긴팔의 18cm와 '둘레'라고 적힌 값은 둘레 그대로예요
  assert.equal(read('긴팔 셔츠', ['가슴단면', '총장', '소매길이', '소매밑단'], [['M', 55, 70, 60, 22], ['L', 57, 72, 62, 23]]).M.sleeveHem, 22)
  assert.equal(read('반팔 셔츠', ['가슴단면', '총장', '소매길이', '소매밑단둘레'], [['M', 55, 70, 22, 24], ['L', 57, 72, 23, 25]]).M.sleeveHem, 24)
  // 길이를 설명하는 이름은 소매 길이, 옷 밑단은 그대로예요
  for (const h of ['소매길이(소매밑단까지)', 'Sleeve length (to hem)']) assert.equal(mapHeader(h, 'top')?.key, 'arm', h)
  for (const h of ['밑단', '밑단단면', 'Hem', 'Hem width', '헴라인']) assert.equal(mapHeader(h, 'top')?.key, 'hem', h)
  for (const h of ['소매통', '암홀', '소매단면']) assert.equal(mapHeader(h, 'top')?.key, 'sleeveWidth', h)
})

// mobile/App.js의 App을 화면 없이 그대로 실행해요. react·react-native·WebView만 작은 가짜로 바꿔 끼워요.
async function openMobileApp() {
  const { build } = await import('esbuild')
  const names = (list) => list.map((n) => `export const ${n} = '${n}'`).join(';')
  const fakes = {
    react: 'export const { useState, useEffect, useRef } = globalThis.__hooks; export const createElement = (type, props) => ({ type, props })',
    'react/jsx-runtime': 'export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx; export const Fragment = "Fragment"',
    'react-native': `${names(['Modal', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View'])}; export const AccessibilityInfo = {}; export const BackHandler = { addEventListener: () => ({ remove() {} }) }; export const Keyboard = { dismiss() {} }; export const StyleSheet = { create: (x) => x }`,
    'expo-status-bar': names(['StatusBar']), 'expo-symbols': names(['SymbolView']),
    'react-native-safe-area-context': names(['SafeAreaProvider', 'SafeAreaView']), 'react-native-webview': names(['WebView']),
    '@react-native-async-storage/async-storage': 'export default { getItem: async () => null, setItem: async () => {} }',
    './injected': names(['CONTENT_JS', 'PROFILE_HTML', 'TRYON_HTML']),
  }
  const out = await build({
    entryPoints: [resolvePath(import.meta.dirname, '../mobile/App.js')], bundle: true, write: false, format: 'iife', globalName: 'mod', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'silent',
    plugins: [{ name: 'fakes', setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(fakes, a.path) ? { path: a.path, namespace: 'fake' } : undefined))
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ contents: fakes[a.path] }))
    } }],
  })
  const cells = []
  let at = 0
  const cell = (make) => (cells[at] ??= make(), cells[at++])
  const hooks = {
    useRef: (v) => cell(() => ({ current: v })),
    useEffect: () => {},
    useState: (init) => {
      const c = cell(() => ({ value: init }))
      return [c.value, (v) => { c.value = typeof v === 'function' ? v(c.value) : v }]
    },
  }
  const ctx = { console, URL, setTimeout, __hooks: hooks }
  ctx.globalThis = ctx
  vm.runInNewContext(`${out.outputFiles[0].text};globalThis.mod = mod`, ctx)
  // 지금 그려진 요소를 모두 펼쳐요 (App 바로 아래까지만, 안쪽 컴포넌트는 실행하지 않아요)
  const nodes = () => {
    at = 0
    const all = []
    const walk = (n) => {
      if (Array.isArray(n)) return n.forEach(walk)
      if (!n || typeof n !== 'object') return
      all.push(n)
      walk(n.props?.children)
    }
    walk(ctx.mod.default())
    return all
  }
  return { find: (f) => nodes().find((n) => f(n.props || {}, n.type)) }
}

await atest('모바일 다시 시도: 첫 페이지가 안 열렸으면 빈 WebView에 스크립트를 넣지 않고 주소를 새로 요청한다', async () => {
  const URL1 = 'https://www.musinsa.com/products/1'
  const openPage = async () => {
    const app = await openMobileApp()
    app.find((p) => p.onOpen).props.onOpen(URL1)
    const calls = []
    const web = () => app.find((p, t) => t === 'WebView')
    web().props.ref.current = { reload: () => calls.push('reload'), injectJavaScript: (js) => calls.push(js) }
    const go = (url) => { web().props.onLoadStart({ nativeEvent: { url } }); web().props.onNavigationStateChange({ url, canGoBack: false }) }
    return {
      calls, go,
      source: () => web().props.source.uri,
      // 화면은 떴지만 느린 스크립트·사진 때문에 로딩이 끝나지 않은 페이지(injectedJavaScript·onLoad 없음): 문서 시작 스크립트만 실행돼요
      show: (url) => vm.runInNewContext(web().props.injectedJavaScriptBeforeContentLoaded, { window: { ReactNativeWebView: { postMessage: (data) => web().props.onMessage({ nativeEvent: { data, url } }) } } }),
      fail: () => web().props.onError({ preventDefault() {}, nativeEvent: {} }),
      crash: () => web().props.onContentProcessDidTerminate(),
      trouble: () => app.find((p) => p.onRetry),
      retry: () => app.find((p) => p.onRetry).props.onRetry(),
      home: () => app.find((p) => p.label === '홈').props.onPress(),
      open: (u) => app.find((p) => p.onOpen).props.onOpen(u),
    }
  }
  // 열린 페이지가 없으면 WebView의 reload()가 처음 주소를 새로 요청해요(react-native-webview RNCWebViewImpl.m의 reload)
  const a = await openPage()
  a.go(URL1)
  a.show('about:blank')
  a.fail()
  assert.ok(a.trouble())
  a.retry()
  assert.deepEqual(a.calls, ['reload'])
  assert.ok(!a.trouble(), '누르면 안내가 사라져요')
  // 다시 실패해도 또 누를 수 있어요
  a.go(URL1)
  a.fail()
  a.retry()
  assert.deepEqual(a.calls, ['reload', 'reload'])
  // 넘어간 주소에서 실패했으면 그 주소를 새로 요청해요
  const b = await openPage()
  b.go('https://m.musinsa.com/products/1')
  b.fail()
  b.retry()
  assert.deepEqual([b.calls, b.source()], [[], 'https://m.musinsa.com/products/1'])
  // 열린 페이지에서 누른 링크가 실패했으면 지금처럼 페이지 안에서 그 주소로 옮겨 가요 (reload는 앞 페이지를 불러와요)
  const c = await openPage()
  c.go(URL1)
  c.show(URL1)
  c.go('https://www.musinsa.com/products/2')
  c.fail()
  c.retry()
  c.fail()
  c.retry()
  assert.deepEqual(c.calls, Array(2).fill('location.href="https://www.musinsa.com/products/2";true;'), '두 번째도 앞 페이지가 아니라 누른 링크를 열어요')
  // 열린 페이지가 멈춘 뒤(자동으로 다시 열기) 실패해도 새로 요청해요
  const d = await openPage()
  d.go(URL1)
  d.show(URL1)
  d.crash()
  d.fail()
  d.retry()
  assert.deepEqual(d.calls, ['reload', 'reload'])
  // 홈에 갔다가 새로 연 페이지는 다시 '열린 페이지 없음'이에요
  c.home()
  c.open(URL1)
  c.go(URL1)
  c.fail()
  c.retry()
  assert.equal(c.calls.at(-1), 'reload')
})

await atest('모바일 시트: 사진 메뉴가 열려 페이지가 포커스를 잃으면 키보드를 띄우지 않는 칸이 포커스를 받는다', async () => {
  const app = await openMobileApp()
  const sheet = app.find((p) => p.source?.html === 'PROFILE_HTML')
  const kids = [sheet.type(sheet.props).props.children].flat(Infinity).filter(Boolean)
  const web = kids.find((k) => k.type === 'WebView')
  const sink = kids.find((k) => k.type === 'TextInput')
  assert.ok(sink, '포커스를 받을 숨은 칸이 있어요')
  assert.equal(sink.props.showSoftInputOnFocus, false)
  let focused = 0
  sink.props.ref.current = { focus: () => focused++ }
  web.props.ref.current = { injectJavaScript() {} }
  // 시트에 넣는 스크립트를 가짜 페이지에서 그대로 실행해요
  const on = {}
  const add = (type, fn) => { on[type] = fn }
  const post = (data) => web.props.onMessage({ nativeEvent: { data, url: 'https://fitcheck.local/' } })
  vm.runInNewContext(web.props.injectedJavaScript, { document: { addEventListener: add }, addEventListener: add, ReactNativeWebView: { postMessage: post } })
  const click = (type) => on.click({ target: { type } })
  // 버튼이 숨은 파일 입력을 대신 눌러요
  click('button')
  click('file')
  on.blur()
  assert.equal(focused, 1)
  // 메뉴가 닫힌 뒤의 blur와 숫자 칸을 누른 뒤의 blur는 건드리지 않아요
  on.blur()
  click('file')
  click('number')
  on.blur()
  assert.equal(focused, 1)
  // 두 번째 사진 고르기도 같아요
  click('file')
  on.blur()
  assert.equal(focused, 2)
})

// ---- 입어 보기 한 화면의 숫자: 핏 표·핏 윤곽·부위별 칩이 같은 계산을 써요 (2026-12-27) ----
const TF = await import('../src/lib/tryOnCurrent.js')
const { toSection } = await import('../src/data/measurements.js')
const JACKET = PRODUCTS['https://shop-b.example.com/outer/77120']
const SHORT_TEE = PRODUCTS['https://shop-a.example.com/goods/12345']
const TRYON_PROFILE = { gender: 'male', height: 175, weight: 70, preferredFit: 'regular' }
const studioHtml = (props) => render(WEB.TryOnStudio, { profile: TRYON_PROFILE, wardrobe: [], onBack: noop, onSaveImage: noop, ...props })
const signedCm = (n) => `${n > 0 ? '+' : ''}${n}`
// 화면에 그려진 표(부위 → 차이·판정)와 칩(부위 → 판정)
const tableOf = (html) => Object.fromEntries([...html.matchAll(/<tr><th scope="row">(.*?)<\/th>(.*?)<\/tr>/g)].map(([, part, row]) => [part, { ease: textOf(row.match(/<td class="v-[^"]*">(.*?)<small>/)[1]), verdict: textOf(row.match(/fv-verdict[^>]*>(.*?)<\/span>/)[1]) }]))
const chipsOf = (html) => [...html.matchAll(/class="vchip v-[^"]*">(.*?)<\/li>/g)].map((m) => textOf(m[1]))
const currentOf = (product, size, profile = TRYON_PROFILE) => TF.refreshTryOn({ product, size, measures: product.sizeChart.measures[size] }, { profile })
const outlineOf = (option, size, profile = TRYON_PROFILE) => {
  const fit = TF.tryOnFit(option, profile)
  return FG.fitOutline({ measures: fit.measures[size], body: fit.body, verdicts: fit.bySize[size], joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, category: option.product.category, name: option.product.name })
}
function sameNumbers(html, option, size, rows) {
  const table = tableOf(html)
  assert.deepEqual(table, Object.fromEntries(rows.map((v) => [v.label, { ease: signedCm(toSection(v.part, v.ease)), verdict: v.verdict }])), `${size} 표`)
  assert.deepEqual(chipsOf(html), rows.filter((v) => !v.isLength || v.level !== 2).map((v) => `${v.label} ${v.verdict}`), `${size} 칩`)
  const o = outlineOf(option, size)
  for (const v of rows) {
    const text = o.labels.find((l) => l.text.startsWith(v.label)).text
    assert.ok(text.startsWith(`${v.label} ${signedCm(toSection(v.part, v.ease)).replace('-', '−').replace(/^0$/, '±0')}cm`), `${size} 윤곽 ${text}`)
  }
}

test('입어 보기(결과 화면에서 바로): 표·윤곽·칩이 결과 화면의 부위별 판정과 모든 사이즈에서 같다', () => {
  const result = generateFitComment(TRYON_PROFILE, JACKET)
  for (const { size, verdicts } of result.perSize) {
    const current = currentOf(JACKET, size)
    sameNumbers(studioHtml({ current }), current, size, verdicts)
  }
  const html = studioHtml({ current: currentOf(JACKET, 'M') })
  assert.deepEqual(tableOf(html)['가슴'], { ease: '+3', verdict: '적당' })
  assert.ok(html.includes('>후기</em>'), '비슷한 체형 후기로 어림한 내 치수라고 표시해요')
  assert.ok(textOf(html).includes('차이는 옷 실측에서 내 치수를 뺀 값'), '숫자의 뜻')
})

test('입어 보기(옷장에서): 표·윤곽·칩이 지금 내 정보 하나로 계산되고, 결과 화면과 다를 수 있다고 알린다', () => {
  const result = generateFitComment(TRYON_PROFILE, JACKET)
  for (const { size, verdicts } of result.perSize) {
    const item = makeWardrobeItem({ product: JACKET, size, verdicts, now: 1 })
    const before = JSON.stringify(item)
    const rows = partVerdicts(bodyValuesForProfile(TRYON_PROFILE, JACKET).values, JACKET.sizeChart.measures[size], 'outer')
    const html = studioHtml({ wardrobe: [item] })
    sameNumbers(html, item, size, rows)
    assert.ok(textOf(html).includes('사이즈 추천 화면의 숫자와 다를 수 있어요'))
    assert.ok(!html.includes('>후기</em>'))
    assert.equal(JSON.stringify(item), before, '저장된 옷은 고쳐 쓰지 않아요')
  }
  // 체형을 고치면 세 곳이 함께 따라가요
  const item = makeWardrobeItem({ product: JACKET, size: 'M', verdicts: result.perSize[0].verdicts, now: 1 })
  const bigger = { ...TRYON_PROFILE, measurements: { chest: 110 } }
  const html = studioHtml({ wardrobe: [item], profile: bigger })
  assert.deepEqual(tableOf(html)['가슴'], { ease: '+3', verdict: '적당' })
  assert.ok(chipsOf(html).includes('가슴 적당'))
  assert.ok(outlineOf(item, 'M', bigger).labels.some((l) => l.text === '가슴 +3cm'))
})

test('입어 보기: 학습값으로 옮긴 판정 기준도 윤곽 색에 똑같이 쓴다', () => {
  const m = { shoulder: 46, chest: 106, topLength: 69, arm: 60 }
  const judged = partVerdicts(FIT_BODY, m, 'top').map((v) => (v.part === 'chest' ? { ...v, level: 4, key: 'oversize', verdict: '매우 넉넉' } : v))
  const f = fitOf(m, { verdicts: judged })
  assert.equal(f.labels.find((l) => l.part === 'chest').key, 'oversize')
  assert.equal(f.deltas.chest.verdict, '매우 넉넉')
})

test('입어 보기: 사이즈표에 없는 담은 사이즈와 사이즈표가 없는 옷도 담은 실측으로 비교한다', () => {
  const product = { name: '긴팔 티셔츠', category: 'top' }
  const odd = TF.tryOnFit({ product, size: '95', measures: FIT_CHART.M, sizeChart: { measures: { L: FIT_CHART.L } } }, TRYON_PROFILE)
  assert.equal(odd.size, '95')
  assert.deepEqual(Object.keys(odd.measures).sort(), ['95', 'L'])
  assert.equal(odd.bySize['95'].find((v) => v.part === 'chest').garment, 106)
  const alone = TF.tryOnFit({ product, size: 'M', measures: FIT_CHART.M, sizeChart: { measures: {} } }, TRYON_PROFILE)
  assert.deepEqual([alone.size, Object.keys(alone.measures)], ['M', ['M']])
  assert.equal(TF.tryOnFit({ product, size: '1 (M)', sizeChart: { measures: { '1(M)': FIT_CHART.M } } }, TRYON_PROFILE).size, '1(M)', '화면 이름도 사이즈표 줄에 이어요')
  // 실측이 전혀 없으면 담을 때 판정만 남아요
  const saved = [{ part: 'chest', label: '가슴', verdict: '적당', key: 'regular', ease: 6 }]
  const none = TF.tryOnFit({ product, size: 'M', verdicts: saved }, TRYON_PROFILE)
  assert.deepEqual([none.measures, none.verdicts], [null, saved])
})

test('입어 보기: 비교할 실측이 없는 사이즈를 고르면 다른 사이즈의 판정을 대신 보여주지 않는다', () => {
  const saved = [{ part: 'chest', label: '가슴', verdict: '적당', key: 'regular', ease: 6 }]
  const fit = TF.tryOnFit({ product: { name: '긴팔 티셔츠', category: 'top' }, size: 'M', measures: FIT_CHART.M, verdicts: saved, sizeChart: { measures: { M: FIT_CHART.M, XL: { hem: 120 } } } }, TRYON_PROFILE)
  assert.deepEqual(TF.fitAt(fit, 'XL'), { size: 'XL', rows: [], verdicts: [] })
  assert.deepEqual(TF.fitAt(fit, null), { size: 'M', rows: fit.bySize.M, verdicts: fit.bySize.M })
  assert.deepEqual(TF.fitAt(fit, '없는 사이즈').size, 'M')
  // 담은 사이즈에 비교할 실측이 없으면 담을 때 판정이 남아요
  const bare = TF.tryOnFit({ product: { name: '긴팔 티셔츠', category: 'top' }, size: 'M', verdicts: saved, sizeChart: { measures: { M: { hem: 110 } } } }, TRYON_PROFILE)
  assert.deepEqual(TF.fitAt(bare, 'M'), { size: 'M', rows: [], verdicts: saved })
  assert.deepEqual(TF.fitAt(null, 'M'), { size: null, rows: [], verdicts: [] })
})

test('예전에 담은 반팔·민소매: 저장된 팔길이 판정을 화면에서만 거르고, 긴팔은 그대로 보인다', () => {
  const old = (name) => ({
    id: name, savedAt: 1, size: 'M', product: { name, mall: 'A몰', category: 'top', url: `https://shop.example/${name}` }, measures: { shoulder: 44, chest: 102, arm: 58, topLength: 67 },
    verdicts: [{ part: 'chest', label: '가슴', verdict: '적당', key: 'regular', ease: 6 }, { part: 'arm', label: '팔길이', verdict: '타이트', key: 'tight', ease: -2 }],
  })
  for (const name of ['베이식 코튼 반팔 티셔츠', '민소매 나시']) {
    const item = old(name)
    const before = JSON.stringify(item)
    for (const it of [item, { ...item, measures: null }]) {
      assert.ok(!textOf(studioHtml({ wardrobe: [it] })).includes('팔길이 타이트'), `${name} 입어 보기`)
      assert.ok(!textOf(render(WEB.Wardrobe, { items: [it], profile: TRYON_PROFILE, onDelete: noop, onBack: noop })).includes('팔길이'), `${name} 옷장`)
    }
    assert.equal(JSON.stringify(item), before, '저장된 값은 그대로')
  }
  assert.ok(textOf(render(WEB.Wardrobe, { items: [old('긴팔 티셔츠')], profile: TRYON_PROFILE, onDelete: noop, onBack: noop })).includes('팔길이 타이트'))
})

test('데모 상품: 화면 사이즈표(rows)와 계산에 쓰는 실측(measures)이 같다', () => {
  // 열 이름 → 실측 칸과 배수(단면은 둘레로 2배)
  const COLS = { 어깨: ['shoulder'], 가슴단면: ['chest', 2], 허리단면: ['waist', 2], 허리둘레: ['waist'], 엉덩이둘레: ['hip'], 허벅지둘레: ['thigh'], 팔길이: ['arm', 1, 'sleeveLength'], 총장: ['length'], 발길이: ['footLength'], '권장 발볼': ['footWidth'] }
  const LENGTH = { top: 'topLength', outer: 'outerLength', dress: 'dressLength', bottom: 'inseam' }
  const WIDTH = { 보통: 2, 넓음: 3 }
  for (const p of Object.values(PRODUCTS)) {
    const { headers, rows, measures } = p.sizeChart
    assert.deepEqual(rows.map((r) => String(r[0])).sort(), Object.keys(measures).sort(), p.name)
    for (const row of rows) {
      const m = measures[row[0]]
      headers.slice(1).forEach((h, i) => {
        const [part, k = 1, alt] = COLS[h]
        const key = part === 'length' ? LENGTH[p.category] : part
        const cell = row[i + 1]
        assert.equal(m[key] ?? m[alt], typeof cell === 'number' ? cell * k : WIDTH[cell], `${p.name} ${row[0]} ${h}`)
      })
      assert.equal(Object.keys(m).length, headers.length - 1, `${p.name} ${row[0]}: 표에 없는 실측`)
    }
  }
  const txt = textOf(render(WEB.ResultView, { product: { ...SHORT_TEE, source: 'demo' }, profile: TRYON_PROFILE, calibration: {}, feedbackCount: 0, onFeedback: noop, onRestart: noop, wardrobe: [], onSaveWardrobe: noop }))
  assert.ok(txt.includes('옷 실측 20cm') && !txt.includes('58cm'))
})

test('모바일 입어 보기: 시트의 윤곽 숫자가 카드(결과)의 부위별 판정과 같다', () => {
  const r = generateFitComment(TRYON_PROFILE, JACKET)
  const pick = Object.fromEntries(['shoulder', 'chest', 'arm', 'topLength', 'outerLength', 'layer'].map((k) => [k, r.bodyValues[k]]))
  const body = { ...bodyValuesForProfile(TRYON_PROFILE, { name: JACKET.name, category: 'outer' }).values, ...pick }
  for (const { size, verdicts } of r.perSize) {
    const f = FG.fitOutline({ measures: JACKET.sizeChart.measures[size], body, joints: fitJoints(), cmPerPx: FIT_CM_PER_PX, category: 'outer', name: JACKET.name })
    for (const v of verdicts) assert.equal(f.deltas[v.isLength ? 'length' : v.part].ease, v.ease, `${size} ${v.part}`)
  }
})

console.log(`\n${passed}개 통과`)
