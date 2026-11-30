// 가격 비교 탭: 같은 옷의 쇼핑몰별 정가·판매가·쿠폰/혜택가를 모아 최대 할인가가 가장 싼 곳을 알려줘요.
// 가격은 (1) 브랜드·상품명으로 서버(/api/price-search, 네이버 쇼핑 검색)가 찾은 쇼핑몰별 최저가, (2) 확장에서 옷장으로 보낸 상품의 가격(본 시점)이에요.
// 카드·간편결제 할인, 적립금처럼 조건이 붙은 혜택은 빼고 비교해요.
import { useEffect, useMemo, useState } from 'react'
import { priceEntryOf, comparePrices, searchLinks, won, usedVsNewText } from '../lib/priceInfo.js'
import { NO_SERVER, apiUrl } from '../lib/runtime.js'
import { brandLabelOf } from '../lib/sizeChartDb.js'

const MALL_LABEL = { 'musinsa.com': '무신사', '29cm.co.kr': '29CM', 'wconcept.co.kr': 'W컨셉', 'arcteryx.co.kr': '아크테릭스', 'kream.co.kr': 'KREAM' }
const mallName = (m) => MALL_LABEL[m] || m
const BRAND_SITES = { 'arcteryx.co.kr': '아크테릭스', 'arcteryx.com': '아크테릭스' }

function PriceRows({ rows }) {
  if (!rows.length) return null
  const cheap = rows.find((r) => r.cheapest)
  return (
    <>
      {cheap && <p className="pc-verdict"><b>{mallName(cheap.mall)}</b>가 가장 싸요 · {won(cheap.prices.best)}</p>}
      <ul className="pc-list">
        {rows.map((r) => (
          <li key={r.url} className={r.cheapest ? 'cheap' : ''}>
            <div className="pc-mall">
              <a href={r.url} target="_blank" rel="noopener noreferrer">{mallName(r.mall)}</a>
              {r.cheapest && <span className="pc-badge">최저</span>}
              <span className="muted small pc-name">{r.name}</span>
            </div>
            <div className="pc-price">
              <strong>{won(r.prices.best)}</strong>
              {r.prices.list && <del className="muted small">{won(r.prices.list)}</del>}
            </div>
            <div className="pc-detail muted small">
              {[r.prices.sale && `판매가 ${won(r.prices.sale)}`, r.prices.coupon && `쿠폰·혜택가 ${won(r.prices.coupon)}`, r.prices.first && `첫 구매가 ${won(r.prices.first)}`, r.diff > 0 && `최저보다 +${won(r.diff)}`].filter(Boolean).join(' · ')}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

// 검색 결과 한 줄: 쇼핑몰별 최저가(네이버 쇼핑 기준). 쿠폰·카드 할인은 들어가지 않은 판매가예요.
function SearchRows({ rows }) {
  if (!rows.length) return null
  const cheap = rows[0]
  return (
    <>
      <p className="pc-verdict"><b>{cheap.mall}</b>가 가장 싸요 · {won(cheap.price)}</p>
      <ul className="pc-list">
        {rows.map((r, i) => (
          <li key={r.url} className={i === 0 ? 'cheap' : ''}>
            <div className="pc-mall">
              <a href={r.url} target="_blank" rel="noopener noreferrer">{r.mall}</a>
              {i === 0 && <span className="pc-badge">최저</span>}
              <span className="muted small pc-name">{r.name}</span>
            </div>
            <div className="pc-price">
              <strong>{won(r.price)}</strong>
            </div>
            {i > 0 && <div className="pc-detail muted small">최저보다 +{won(r.price - cheap.price)}</div>}
          </li>
        ))}
      </ul>
    </>
  )
}

// 가격 검색 폼 + 결과. 가격 비교 탭과 중고 분석 결과가 같이 써요.
// usedPrice(원)를 주면 새 상품 최저가와 비교한 문장을 덧붙여요(중고 판매가 vs 새 상품).
export function PriceSearch({ initialBrand = '', initialName = '', usedPrice = null, autoRun = false }) {
  const [brand, setBrand] = useState(initialBrand)
  const [name, setName] = useState(initialName)
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState('')

  async function search(e) {
    e?.preventDefault()
    const q = `${brand} ${name}`.replace(/\s+/g, ' ').trim()
    if (name.trim().length < 2) return setError('상품명을 2자 이상 입력해 주세요.')
    if (NO_SERVER) return setError('지금은 가격을 찾을 수 없어요. 잠시 후 다시 시도해 주세요.')
    setLoading(true)
    setError('')
    setRows([])
    try {
      const res = await fetch(apiUrl('/api/price-search'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) })
      const data = await res.json().catch(() => null)
      // 서버에 가격 검색 키가 없으면 오류로 겁주지 않고 쇼핑몰별 검색 결과 바로가기를 크게 보여줘요.
      if (!res.ok && data?.error === 'DISABLED') setError('')
      else if (!res.ok) setError(data?.message || '가격을 찾지 못했어요.')
      else {
        setRows(data.rows || [])
        if (!data.rows?.length) setError('파는 곳을 찾지 못했어요. 상품명을 조금 줄여서 다시 검색해 보세요.')
      }
    } catch {
      setError('연결하지 못했어요. 인터넷 연결을 확인해 주세요.')
    }
    setSearched(q)
    setLoading(false)
  }

  // 담아 둔 옷에서 '가격 찾기'로 열면 바로 한 번 찾아요.
  useEffect(() => { if (autoRun) search() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <form className="card" onSubmit={search}>
      <input className="pc-input" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="브랜드 (예: 나이키)" aria-label="브랜드" />
      <input className="pc-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="상품명 또는 품번 (예: 에어포스 1 07 화이트)" aria-label="상품명" />
      <button type="submit" className="btn primary" disabled={loading}>{loading ? '가격 찾는 중…' : '가격 찾기'}</button>
      {error && <p className="small error">{error}</p>}
      <SearchRows rows={rows} />
      {rows.length > 0 && usedPrice > 0 && <UsedVsNew used={usedPrice} lowest={rows[0].price} />}
      {rows.length > 0 && <p className="muted small">네이버 쇼핑에 올라온 판매가예요. 쿠폰·카드 할인은 빠져 있고, 색상·옵션이 다른 상품이 섞일 수 있어요.</p>}
      {searched && (
        <div className="pc-links">
          <span className="muted small">{rows.length ? '쇼핑몰에서 직접 찾아보기' : `‘${searched}’ 검색 결과를 쇼핑몰별로 바로 열어요`}</span>
          {searchLinks(name, '', brand).map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="chip small">{l.label}</a>)}
        </div>
      )}
    </form>
  )
}

function UsedVsNew({ used, lowest }) {
  return <p className="pc-verdict" role="status">{usedVsNewText(used, lowest)}</p>
}

// 담아 둔 옷 한 벌: 카드를 누르면 맨 위 검색칸에 브랜드·상품명이 채워져요.
function SavedGroup({ g, onPick }) {
  const name = String(g[0].name || '').replace(/\[[^\]]*\]|[©®™]/g, ' ').replace(/\s+/g, ' ').trim()
  // 브랜드: 저장된 값 → 상품명에서 알아낸 브랜드 → 브랜드 공식몰이면 그 이름 (못 찾으면 비워 둬요)
  const brand = String(g[0].brand || '') || brandLabelOf(g[0].brandKey) || BRAND_SITES[g[0].mall] || ''
  const pick = (e) => { if (!e.target.closest('a')) onPick({ brand, name }) }
  return (
    <div className="card pc-saved" role="button" tabIndex={0} onClick={pick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick({ brand, name }) } }}>
      <p className="small"><b>{g[0].name}</b> · {g.length}곳 <span className="muted">· 눌러서 위 검색칸에 채우기</span></p>
      <PriceRows rows={g} />
    </div>
  )
}

export default function PriceCompare({ wardrobe = [], onBack }) {
  // 확장에서 보낸 옷장 항목 중 가격이 있는 것끼리 같은 상품으로 묶어요.
  const groups = useMemo(() => {
    const entries = wardrobe
      .filter((w) => w.prices?.best && w.product?.url)
      .map((w) => ({ ...priceEntryOf({ name: w.product.name, url: w.product.url, image: w.product.image, brand: w.product.brand }, w.prices, { now: w.priceSeenAt || w.savedAt }) }))
      .filter((e) => e.url)
    const used = new Set()
    const out = []
    for (const e of entries) {
      if (used.has(e.url)) continue
      const g = comparePrices(e, entries)
      g.forEach((x) => used.add(x.url))
      out.push(g)
    }
    return out
  }, [wardrobe])

  // 담아 둔 옷을 누르면 맨 위 검색칸을 그 옷으로 채워요 (key를 바꿔 입력칸을 새로 만들어요).
  const [prefill, setPrefill] = useState({ n: 0, brand: '', name: '' })
  function fill(v) {
    setPrefill((p) => ({ n: p.n + 1, ...v }))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <section className="price-compare">
      <div className="section-head">
        <h2>가격 비교</h2>
        <button type="button" className="btn text" onClick={onBack}>닫기</button>
      </div>
      <p className="muted small">브랜드와 상품명을 넣으면 여러 쇼핑몰에서 파는 가격을 찾아 가장 싼 곳을 알려드려요.</p>
      <PriceSearch key={prefill.n} initialBrand={prefill.brand} initialName={prefill.name} />

      {groups.length > 0 && (
        <>
          <h3 className="pc-sub">쇼핑하며 담아 둔 가격</h3>
          <p className="muted small">확장 프로그램으로 쇼핑몰을 보다가 담은 옷의 가격이에요. 옷을 누르면 위 검색칸에 브랜드와 상품명이 채워져요.</p>
          {groups.map((g) => (
            <SavedGroup key={g[0].url} g={g} onPick={fill} />
          ))}
          <p className="muted small">담아 둔 시점의 가격이라 지금은 다를 수 있어요.</p>
        </>
      )}
    </section>
  )
}
