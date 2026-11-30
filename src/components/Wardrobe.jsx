import { useMemo, useRef, useState } from 'react'
import { CATEGORY_LABEL } from '../data/measurements.js'
import { findSimilar, describeDiff, compareRowsFor } from '../lib/wardrobe.js'
import { parseImportText, LIMITS } from '../lib/wardrobeImport.js'
import { trimNote } from '../lib/storage.js'
import { SHOE_UNSUPPORTED_NOTE } from '../lib/shoeFit.js'
import ReviewTab from './ReviewTab.jsx'
import { EaseGauge, FitDistBar, SizeCompareTable } from './FitVisuals.jsx'
import { PART_LABEL, EXTRA_PART_LABEL, toSection } from '../data/measurements.js'

const MAX_COMPARE = 4

export function Thumb({ item }) {
  const src = item.image || item.product.image
  if (!src) return <span className="wd-emoji" aria-hidden>{item.product.emoji || '👕'}</span>
  return <img src={src} alt="" referrerPolicy="no-referrer" />
}

export function VerdictLine({ verdicts, item }) {
  if (!verdicts?.length) {
    // 신발은 사이즈 이름을 mm로 읽지 못하면 이유를 같이 보여줘요 (S/M/L·FREE 등)
    const why = item?.verdictStatus === 'unsupported' ? (item.verdictNote || '판정 없음(사이즈 체계 미지원)') : item?.verdictNote
    // 추가 설명은 사이즈 이름을 읽지 못한 경우에만 붙여요 (발길이를 모르는 mm 사이즈에는 붙이지 않아요).
    const unreadable = item?.verdictStatus === 'unsupported' && (item.verdictNote || SHOE_UNSUPPORTED_NOTE) === SHOE_UNSUPPORTED_NOTE
    if (why) return <span className="muted small wd-unsupported">{why}{unreadable ? ' · 사이즈 이름이 mm가 아니라서 내 발길이와 비교하지 못했어요.' : ''}</span>
    return <span className="muted small">부위별 판정 없음</span>
  }
  return (
    <span className="wd-verdicts">
      {verdicts.map((v) => <span key={v.part} className={`v-${v.key}`}>{v.label} {v.verdict}</span>)}
      {item?.verdictStatus === 'converted' && item.verdictNote ? <span className="muted small wd-converted"> · {item.verdictNote}</span> : null}
    </span>
  )
}

const LENGTH_KEYS = { topLength: '총장', outerLength: '총장', inseam: '총장', dressLength: '총장' }
const partName = (k) => PART_LABEL[k] || EXTRA_PART_LABEL[k] || LENGTH_KEYS[k] || k

// 확장(또는 결과 화면)에서 담은 정보 그대로: 부위별 여유 게이지, 그 사이즈 실측, 후기 핏 분포, 리뷰·사진
// 내 반영값 vs 이 사이즈 실측 비교 (신발·실측 없는 옷은 null → 예전 게이지)
function compareOf(item, profile) {
  if (item.product?.category === 'shoes') return null
  return compareRowsFor(profile, item.product, item.measures)
}

function ItemDetail({ item, onClear, profile }) {
  const cmp = useMemo(() => compareOf(item, profile), [item, profile])
  const measures = item.measures ? Object.entries(item.measures).filter(([, v]) => typeof v === 'number') : []
  const unit = (k) => (k === 'footLength' || k === 'footWidth' ? 'mm' : 'cm')
  return (
    <div className="wd-detail-body">
      {cmp ? (
        <>
          <SizeCompareTable rows={cmp.rows} size={item.size} source={cmp.source} />
          <p className="muted small">내 치수는 ‘내 정보’의 반영값이에요. 가슴·허리·엉덩이·허벅지는 단면(둘레의 절반)이에요.</p>
        </>
      ) : (
        <EaseGauge verdicts={item.verdicts} />
      )}
      {!cmp && measures.length > 0 && (
        <div className="wd-measures">
          <span className="muted small">{item.size} 실측</span>
          {measures.map(([k, v]) => <span key={k} className="wd-mchip">{partName(k)} <b>{toSection(k, v)}{unit(k)}</b></span>)}
        </div>
      )}
      <FitDistBar reviews={item.reviews} title="담은 후기 핏 평가" />
      {item.reviews?.length > 0 && <ReviewTab reviews={item.reviews} onClear={onClear} />}
    </div>
  )
}

// 결과 화면용: 지금 보는 옷과 내 옷장 속 가장 비슷한 옷의 부위별 치수 차이
export function SimilarInWardrobe({ target, wardrobe }) {
  const cmp = findSimilar(target, wardrobe.filter((w) => w.product.url !== target.product.url))
  if (!cmp) return null
  return (
    <div className="card similar-card tone-compare">
      <div className="section-head"><h3>내 옷장 속 비슷한 옷</h3></div>
      <div className="similar-body">
        <div className="wd-thumb small"><Thumb item={cmp.item} /></div>
        <div>
          <strong>{cmp.item.product.name}</strong>
          <span className="muted small"> · {cmp.item.size}</span>
          <p className="small">이 옷({target.size})은 {cmp.diffs.map(describeDiff).join(' · ')}</p>
          <VerdictLine verdicts={cmp.item.verdicts} item={cmp.item} />
        </div>
      </div>
    </div>
  )
}

// 확장에서 복사한 옷 정보를 붙여넣거나 파일로 가져옵니다. 서버를 거치지 않고, 검사를 통과한 것만 이 브라우저에 저장해요.
function ImportPanel({ onImport }) {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState(null)
  const fileRef = useRef(null)

  function submit(raw) {
    const res = parseImportText(raw)
    if (!res.ok) {
      setMsg({ error: true, text: res.reason })
      return
    }
    const saved = onImport(res.item)
    if (saved?.failed) setMsg({ error: true, text: '저장 공간이 부족해서 저장하지 못했어요. 오래된 옷을 지운 뒤 다시 해주세요.' })
    else {
      setMsg({ error: false, text: `‘${res.item.product.name}’을 옷장에 담았어요. ${trimNote(saved)}`.trim() })
      setText('')
    }
  }

  function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > LIMITS.text) {
      setMsg({ error: true, text: '파일이 너무 커요. 확장에서 복사한 글이 맞는지 확인해주세요.' })
      return
    }
    const reader = new FileReader()
    reader.onload = () => submit(String(reader.result || ''))
    reader.onerror = () => setMsg({ error: true, text: '파일을 읽지 못했어요.' })
    reader.readAsText(file)
  }

  return (
    <details className="card wd-import">
      <summary>확장에서 직접 가져오기 (자동으로 안 될 때)</summary>
      <p className="muted small">확장 카드의 ‘내 옷장으로 보내기’를 누르면 보통 이 페이지로 자동으로 들어와요. 자동 전달이 안 될 때만, 확장 카드의 ‘붙여넣기용으로 복사’를 누른 뒤 글을 붙여넣거나 저장한 .json 파일을 골라주세요.</p>
      <textarea
        className="wd-import-text"
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="확장에서 복사한 글"
        placeholder='{"app":"fitcheck", ...}'
      />
      <div className="wd-actions">
        <button type="button" className="btn" onClick={() => submit(text)}>가져오기</button>
        <button type="button" className="btn text" onClick={() => fileRef.current?.click()}>파일 고르기</button>
        <input ref={fileRef} type="file" accept=".json,application/json,text/plain" hidden onChange={onFile} />
      </div>
      {msg && <p className={`small ${msg.error ? 'danger' : ''}`} role="status">{msg.text}</p>}
    </details>
  )
}

export default function Wardrobe({ items, profile = null, onToggleBest, onToggleOwned, onDelete, onBack, onImport, onClearReviews }) {
  const [selected, setSelected] = useState([])
  const [filter, setFilter] = useState('all') // all | owned | wish
  const compared = items.filter((w) => selected.includes(w.id))
  const shown = items.filter((w) => filter === 'all' || (filter === 'owned') === !!w.owned)

  // 각 항목의 비슷한 옷은 items가 바뀔 때만 한 번 계산 (매 렌더 O(N²) 재계산 방지)
  const peers = useMemo(() => {
    const map = {}
    for (const w of items) {
      map[w.id] = findSimilar(w, items.filter((o) => o.product.url !== w.product.url))
    }
    return map
  }, [items])

  function toggle(id) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= MAX_COMPARE ? s : [...s, id]))
  }

  function remove(id) {
    setSelected((s) => s.filter((x) => x !== id))
    onDelete(id)
  }

  return (
    <section className="wardrobe">
      <div className="section-head">
        <h2 className="q-title small-title">내 옷장</h2>
        <button type="button" className="btn text" onClick={onBack}>← 돌아가기</button>
      </div>

      {onImport && <ImportPanel onImport={onImport} />}

      {items.length === 0 ? (
        <div className="card">
          <p className="muted">아직 담은 옷이 없어요. 사이즈를 확인한 뒤 ‘옷장에 담기’를 누르면 여기에 모여요.</p>
        </div>
      ) : (
        <>
          <p className="muted small">사진을 눌러 최대 {MAX_COMPARE}벌을 나란히 비교할 수 있어요.</p>
          <div className="seg wd-filter" role="radiogroup" aria-label="옷 구분">
            {[['all', '전체', items.length], ['owned', '가지고 있는 옷', items.filter((w) => w.owned).length], ['wish', '안 가진 옷', items.filter((w) => !w.owned).length]].map(([k, label, n]) => (
              <button key={k} type="button" role="radio" aria-checked={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{label} {n}</button>
            ))}
          </div>
          {shown.length === 0 && <p className="muted small">{filter === 'owned' ? '가지고 있는 옷으로 표시한 옷이 없어요. 옷마다 ‘안 가진 옷’ 버튼을 눌러 바꿔 보세요.' : '해당하는 옷이 없어요.'}</p>}
          <ul className="wd-grid">
            {shown.map((w) => {
              const peer = peers[w.id]
              return (
                <li key={w.id} className={`wd-item ${selected.includes(w.id) ? 'selected' : ''}`}>
                  <button type="button" className="wd-thumb" onClick={() => toggle(w.id)} aria-pressed={selected.includes(w.id)}>
                    <Thumb item={w} />
                    {w.imageKind && <span className="wd-kind">{w.imageKind === 'ai' ? 'AI' : '미리보기'}</span>}
                  </button>
                  {onToggleBest && w.owned && w.product.category !== 'shoes' && w.measures && (
                    <button type="button" className={`wd-star ${w.best ? 'on' : ''}`} aria-pressed={!!w.best} aria-label={w.best ? '잘 맞는 옷 표시 해제' : '잘 맞는 옷으로 표시'} title={w.best ? '내게 잘 맞는 옷' : '잘 맞는 옷으로 표시'} onClick={() => onToggleBest(w.id)}>{w.best ? '★' : '☆'}</button>
                  )}
                  <div className="wd-info">
                    <strong className="wd-name"><span className={`wd-own ${w.owned ? 'on' : ''}`}>{w.owned ? '보유' : '미보유'}</span>{w.product.name}</strong>
                    <span className="muted small">{w.product.mall} · {CATEGORY_LABEL[w.product.category]} · {w.size || '-'}</span>
                    <VerdictLine verdicts={w.verdicts} item={w} />
                    {peer && (
                      <span className="small wd-peer">‘{peer.item.product.name}’ 대비 {peer.diffs.map(describeDiff).join(' · ')}</span>
                    )}
                    <div className="wd-actions">
                      {w.product.url?.startsWith('http') && (
                        <a className="small source-link" href={w.product.url} target="_blank" rel="noopener noreferrer">상품 보기</a>
                      )}
                      {onToggleOwned && (
                        <button type="button" className="btn text" onClick={() => onToggleOwned(w.id)}>{w.owned ? '보유 해제' : '보유로 표시'}</button>
                      )}
                      <button type="button" className="btn text danger" onClick={() => remove(w.id)}>삭제</button>
                    </div>
                    {(w.verdicts?.length > 0 || w.measures || w.reviews?.length > 0) && (
                      <details className="wd-reviews wd-detail">
                        <summary className="small">자세히 보기{w.reviews?.length ? ` · 리뷰 ${w.reviews.length}건` : ''}</summary>
                        <ItemDetail item={w} profile={profile} onClear={onClearReviews ? () => onClearReviews(w.id) : null} />
                      </details>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="card">
            <div className="section-head"><h3>나란히 비교 <span className="muted small">{compared.length}/{MAX_COMPARE}</span></h3></div>
            {compared.length < 2 ? (
              <p className="muted small">위에서 사진을 눌러 2벌 이상 골라주세요.</p>
            ) : (
              <div className="compare-grid">
                {compared.map((w) => (
                  <figure key={w.id} className="compare-cell">
                    <div className="compare-img"><Thumb item={w} /></div>
                    <figcaption>
                      <strong className="small">{w.product.name}</strong>
                      <span className="muted small"> · {w.size || '-'}</span>
                      <VerdictLine verdicts={w.verdicts} item={w} />
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
