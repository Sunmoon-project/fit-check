import { useState } from 'react'
import { analyzeUsedListing, findChartMatches, usedSearchQuery, usedWardrobeItem } from '../lib/usedAnalyze.js'
import { IMAGE_SEARCH_NOTICE } from '../lib/imageSearch.js'
import { PriceSearch } from './PriceCompare.jsx'

// 중고 상품 분석: 번개장터·후르츠패밀리 같은 중고 판매글을 붙여넣으면 후기 없이 작음/맞음/큼을 알려줘요.
// 판매글 글은 이 브라우저 안에서만 분석하고 저장하지 않아요. 사진 역검색은 서버가 켜져 있을 때만 쓸 수 있고,
// 사용자가 동의 체크 후 '사진으로 찾기'를 눌렀을 때만 사진 주소 한 장이 외부 검색 서비스로 전송돼요(분석하기 버튼으로는 호출하지 않아요).
// 라벨 글자 인식은 아직 연결되지 않았어요.
// db: createSizeChartDb() 결과(search), imageSearcher: createImageSearcher() 결과. initialResult는 화면 테스트용이에요.
export default function UsedListing({ profile, db, imageSearcher, onBack, onSaveWardrobe, onOpenWardrobe, initialResult = null, initialPhoto = null }) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [photos, setPhotos] = useState('')
  const [link, setLink] = useState('') // 판매글 주소(선택): 옷장에서 '상품 보기' 링크로만 써요
  const [price, setPrice] = useState('') // 판매 희망가(원, 선택): 새 상품 최저가와 견줄 때만 써요
  const [saved, setSaved] = useState(false)
  const [result, setResult] = useState(initialResult)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const photoEnabled = !!imageSearcher?.enabled
  const [consent, setConsent] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoResult, setPhotoResult] = useState(initialPhoto) // { status, candidates, pages, message }
  const firstUrl = photos.split(/\s+/).find((u) => /^https:\/\//i.test(u)) || ''

  // 사용자가 '사진으로 찾기'를 눌렀을 때만 호출해요. 동의 체크가 없으면 호출하지 않아요.
  async function findByPhoto() {
    if (!photoEnabled || !consent || !firstUrl) return
    setPhotoBusy(true)
    try {
      setPhotoResult(await imageSearcher.search([firstUrl]))
    } finally {
      setPhotoBusy(false)
    }
  }

  async function analyze(e) {
    e.preventDefault()
    if (!title.trim() && !text.trim()) {
      setMsg('판매글 제목이나 본문을 붙여넣어 주세요.')
      return
    }
    setBusy(true)
    setMsg('')
    try {
      const urls = photos.split(/\s+/).filter(Boolean)
      const listing = { title: title.trim(), text: [title.trim(), text.trim()].filter(Boolean).join('\n'), photos: urls.filter((u) => /^https:\/\//i.test(u)).slice(0, 5), ...(Number(price) > 0 ? { price: { amount: Number(price), currency: 'KRW' } } : {}) }
      const candidates = photoResult?.status === 'ok' ? photoResult.candidates : [] // 이미 찾은 후보만 써요(여기서 새로 호출하지 않아요)
      const matches = db ? await findChartMatches(db, usedSearchQuery(listing), candidates) : []
      setResult(analyzeUsedListing(listing, profile, { chartMatches: matches }))
      setSaved(false)
    } catch {
      setMsg('분석 중 문제가 생겼어요. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card used-listing" aria-labelledby="used-title">
      <div className="section-head">
        <h2 id="used-title">중고 상품 분석</h2>
        <button type="button" className="btn text" onClick={onBack}>돌아가기</button>
      </div>
      <p className="muted small">중고 판매글의 제목과 본문을 붙여넣으면, 적힌 실측과 사이즈로 내 몸에 맞을지 알려드려요.</p>
      <form onSubmit={analyze} className="used-form">
        <input type="text" aria-label="판매글 제목" placeholder="판매글 제목 (예: [L] 나이키 후드티)" value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} />
        <input type="url" aria-label="판매글 주소" placeholder="판매글 주소 (선택, https://…) — 옷장에서 다시 열 때 써요" value={link} onChange={(e) => setLink(e.target.value)} disabled={busy} />
        <input type="number" inputMode="numeric" min="0" aria-label="판매 가격" placeholder="판매 가격 (원, 선택) — 새 상품 가격과 비교해요" value={price} onChange={(e) => setPrice(e.target.value)} disabled={busy} />
        <textarea aria-label="판매글 본문" rows={7} placeholder={'판매글 본문을 붙여넣으세요.\n예) 가슴단면 55 총장 70 어깨 47 소매 60'} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
        {photoEnabled && (
          <div className="used-photo">
            <h3 className="section-title">사진으로 같은 상품 찾기</h3>
            <textarea aria-label="사진 주소" rows={2} placeholder="https:// 사진 주소 (줄마다 하나)" value={photos} onChange={(e) => setPhotos(e.target.value)} disabled={busy} />
            <label className="used-consent">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={busy || photoBusy} />
              <span>{IMAGE_SEARCH_NOTICE} 동의하고 사진 한 장으로 검색할게요.</span>
            </label>
            <button type="button" className="btn" onClick={findByPhoto} disabled={busy || photoBusy || !consent || !firstUrl}>{photoBusy ? '찾는 중…' : '사진으로 찾기'}</button>
            {photoResult && <PhotoResult result={photoResult} />}
          </div>
        )}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? '분석 중…' : '분석하기'}</button>
      </form>
      {msg && <p className="error" role="alert">{msg}</p>}
      {result && <UsedResult result={result} profile={profile} link={link} saved={saved} onSave={onSaveWardrobe ? (item) => { const res = onSaveWardrobe(item); setSaved(!res?.failed); return res } : null} onOpenWardrobe={onOpenWardrobe} />}
    </section>
  )
}

function PhotoResult({ result: r }) {
  if (r.status !== 'ok') return <p className="error" role="alert">{r.message || '사진 검색에 실패했어요.'}</p>
  return (
    <div className="used-photo-result" role="region" aria-label="사진 역검색 결과">
      {r.candidates.length ? <p className="small">같은 상품 후보: {r.candidates.map((c) => [c.brand, c.model].filter(Boolean).join(' ')).join(' · ')}</p> : <p className="small">같은 상품 후보를 찾지 못했어요.</p>}
      <p className="muted small">후보는 추정이에요. 브랜드·모델명은 사이즈표 모음 검색과 지역 기본값에만 쓰여요.</p>
      {r.pages?.length > 0 && (
        <ul className="small">
          {r.pages.map((p, i) => <li key={i}><a href={p.url} target="_blank" rel="noopener noreferrer">{p.title}</a></li>)}
        </ul>
      )}
    </div>
  )
}

function UsedResult({ result: r, profile, link, saved, onSave, onOpenWardrobe }) {
  const item = onSave ? usedWardrobeItem(r, { url: link, profile }) : null
  return (
    <div className="used-result" role="region" aria-label="중고 상품 분석 결과">
      <div className="row">
        <span className="eyebrow">{[r.site?.name, r.categoryLabel].filter(Boolean).join(' · ') || '중고 판매글'}</span>
        <span className="badge" style={{ color: r.confidenceLabel.color }}>{r.confidenceLabel.text}</span>
      </div>
      <div className="size">{r.verdictLabel || '판정 어려움'}</div>
      <p><strong>{r.headline}</strong></p>
      <p className="small">근거: {r.basisLabel}{r.approx ? ' (근사/추정)' : ''}</p>
      {r.perSize?.length > 0 && <p className="small">사이즈별: {r.perSize.map((p) => `${p.size} ${p.label}`).join(' · ')}</p>}
      <p className="muted small">{r.noReviewNote}</p>
      <p className="muted small">{r.disclaimer}</p>
      {onSave && (
        <div className="used-save">
          {item ? (
            saved
              ? <p className="small" role="status">옷장에 담았어요. {onOpenWardrobe && <button type="button" className="btn text" onClick={onOpenWardrobe}>옷장 보기</button>}</p>
              : <button type="button" className="btn" onClick={() => onSave(item)}>옷장에 담기</button>
          ) : (
            <p className="muted small">판매 사이즈와 부위별 치수를 읽지 못해 옷장에 담을 수 없어요.</p>
          )}
        </div>
      )}
      <h3 className="section-title">가격 비교</h3>
      <PriceSearch key={`${r.brand}|${r.model}|${r.title}`} initialBrand={r.brand ? r.brand.replace(/^./, (c) => c.toUpperCase()) : ''} initialName={r.model || r.title || ''} usedPrice={r.price?.amount || null} />
      <h3 className="section-title">추천 이유</h3>
      <ul>{r.reasons.map((t, i) => <li key={i}>{t}</li>)}</ul>
      <h3 className="section-title">추천에 쓰인 근거 (자세히)</h3>
      <ul>{r.details.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  )
}
