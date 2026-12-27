import { useEffect, useRef, useState } from 'react'
import { loadPhoto, savePhoto } from '../lib/storage.js'
import { fileToDataUrl, padToAspect, cropToRect } from '../lib/imageTools.js'
import { CATEGORY_LABEL } from '../data/measurements.js'
import { NO_SERVER, apiUrl } from '../lib/runtime.js'
import { shoeWardrobeFields, SHOE_UNSUPPORTED_NOTE } from '../lib/shoeFit.js'
import FitOverlay, { FitSizeChips, useFitOutline } from './FitOverlay.jsx'
import { overlayShapes, hemNote } from '../lib/fitGeometry.js'
import { photoMessage } from '../lib/photoCheck.js'
import { fitMaskPixels, fitMaskDataUrl, fitMaskNote, tryOnMask, sizeNotice, NO_FIT_NOTE, SHOW_SIZE_COMPARE } from '../lib/fitMask.js'
import SizeCompare from './SizeCompare.jsx'
import { fitAt } from '../lib/tryOnCurrent.js'
import { withLevels } from './FitVisuals.jsx'

// 공개 IDM-VTON 모델은 상반신만 인식해서 상의·아우터만 입혀요 (server/hfTryOn.js의 TRYON_CATEGORIES와 같아요).
const TRYON_CATEGORIES = ['top', 'outer']
// 우리 서버에 Leffa를 올렸으면(status.selfHosted) 하의·원피스도 입혀요.
const SELF_CATEGORIES = ['top', 'outer', 'bottom', 'dress']

// AI 결과와 원래 사진을 손잡이로 나눠 비교해요 (왼쪽 = 원래 사진).
function BeforeAfter({ before, after }) {
  const [pos, setPos] = useState(50)
  return (
    <div className="ba" style={{ '--pos': `${pos}%` }}>
      <img src={after} alt="AI 합성 결과" referrerPolicy="no-referrer" />
      <img className="ba-before" src={before} alt="원래 사진" />
      <span className="ba-line" aria-hidden />
      <input type="range" min="0" max="100" value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="원래 사진과 합성 결과 비교" />
    </div>
  )
}

// 가상 피팅: 내 전신 사진 + 옷 이미지를 Hugging Face IDM-VTON(무료 Space)에 보내 사진 속 사람이 실제로 옷을 입은 모습을 받아요.
// photo·onPhotoChange를 주면 사진을 바깥(가상 피팅 탭)과 함께 써요. 안 주면 이 카드가 혼자 관리해요.
// compared(tryOnFit 결과)를 주면(가상 피팅 탭) 윤곽과 부위별 칩이 바깥의 핏 표와 같은 판정을 써요. 안 주면 product.sizeChart로 윤곽을 그려요.
// onViewSize: 윤곽을 볼 사이즈를 바꾸면 알려줘요(바깥의 핏 표도 같은 사이즈를 보여주게).
export default function TryOnPanel({ product, profile, verdicts, selectedSize, captureRef, onResult, photo: photoProp, onPhotoChange, compared = null, onViewSize, bodyValues = null }) {
  const chart = compared ? compared.measures : product.sizeChart?.measures || null
  const canProductImage = /^https:\/\//i.test(product.image || '')
  const [ownPhoto, setOwnPhoto] = useState(() => (onPhotoChange ? null : loadPhoto()))
  const photo = onPhotoChange ? photoProp || null : ownPhoto
  const setPhoto = (v) => (onPhotoChange ? onPhotoChange(v) : setOwnPhoto(v))
  const [photoNote, setPhotoNote] = useState('')
  const [source, setSource] = useState(canProductImage ? 'product' : 'upload')
  const [uploaded, setUploaded] = useState(null)
  const [error, setError] = useState('')
  const [aiAvailable, setAiAvailable] = useState(null) // null=확인 중
  const [selfHosted, setSelfHosted] = useState(false)
  const supported = (selfHosted ? SELF_CATEGORIES : TRYON_CATEGORIES).includes(product.category)
  // fitNote: 결과 아래 문구(어떤 사이즈 실측을 반영했는지, 또는 치수 반영 없이 합성했는지), size: 그 결과의 사이즈
  const [ai, setAi] = useState({ loading: false, image: null, error: '', fitNote: '', size: null })
  const [elapsed, setElapsed] = useState(0)
  const personInput = useRef(null)
  const garmentInput = useRef(null)
  const garmentImage = source === 'upload' ? uploaded : canProductImage ? product.image : null
  // 핏 윤곽 미리보기: 사이즈표 치수 → 사진 위 점선 윤곽 (AI 없이, 입어 보기를 누르기 전에도)
  const outline = useFitOutline({ photo, product, profile, measures: chart, selectedSize, bodyValues: compared?.body || bodyValues, verdictsBySize: compared?.bySize, pickFirst: !compared, inspect: supported && aiAvailable !== false })
  // 사진 검사: 확인 중이거나 막힌 사진이면 합성 요청을 보내지 않아요
  const blocked = outline.check?.level === 'block'
  const photoOk = Boolean(outline.check) && !blocked
  const viewSize = outline.show ? outline.size : null
  useEffect(() => { if (viewSize) onViewSize?.(viewSize) }, [viewSize])
  const missingText = outline.fit ? overlayShapes(outline.fit, outline.width, outline.height)?.missingText : ''

  // 서버에서 가상 피팅을 쓸 수 있는지만 확인해요 (사진은 보내지 않아요)
  useEffect(() => {
    let alive = true
    if (NO_SERVER) {
      setAiAvailable(false)
      return () => { alive = false }
    }
    fetch(apiUrl('/api/status'))
      .then((r) => r.json())
      .then((d) => { if (!alive) return; setAiAvailable(Boolean(d.tryon)); setSelfHosted(Boolean(d.selfHosted)) })
      .catch(() => alive && setAiAvailable(false))
    return () => { alive = false }
  }, [])

  // 진행 시간 표시
  useEffect(() => {
    if (!ai.loading) return
    setElapsed(0)
    const t = setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [ai.loading])

  // 옷장에 담을 때 쓸 이미지: 가상 피팅 결과
  useEffect(() => {
    if (!captureRef) return
    captureRef.current = async () => (ai.image ? { image: ai.image, kind: 'ai' } : { image: null, kind: null })
  }, [captureRef, ai.image])

  async function handlePerson(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      const url = await fileToDataUrl(file, 1024)
      setPhoto(url)
      setAi({ loading: false, image: null, error: '', fitNote: '', size: null })
      setPhotoNote(savePhoto(url) ? '' : '저장 공간이 부족해 이 사진은 이번에만 써요.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleGarment(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      setUploaded(await fileToDataUrl(file, 1024))
      setSource('upload')
      setAi({ loading: false, image: null, error: '', fitNote: '', size: null })
    } catch (err) {
      setError(err.message)
    }
  }

  function clearPhoto() {
    setPhoto(null)
    savePhoto(null)
    setPhotoNote('')
    setAi({ loading: false, image: null, error: '', fitNote: '', size: null })
  }

  // 고른 사이즈(핏 윤곽 칩)의 옷 자리 마스크. 만들 수 없으면(관절·사이즈표 부족, 우리 서버 Leffa) 마스크 없이 보내고 이유를 적어요.
  function sizeMask(padded) {
    const size = outline.size
    if (selfHosted) return { maskImage: null, note: `${NO_FIT_NOTE} (우리 서버 모델은 아직 치수 마스크를 받지 않아요).` }
    if (!outline.show) return { maskImage: null, note: `${NO_FIT_NOTE} (사이즈표 실측이 없어요).` }
    if (!outline.fit || !outline.pose) return { maskImage: null, note: `${NO_FIT_NOTE}${outline.note ? ` (${outline.note})` : '.'}` }
    try {
      const px = fitMaskPixels({ fit: outline.fit, ...outline.pose, width: outline.width, height: outline.height, category: product.category })
      if (!px.ok) return { maskImage: null, note: `${NO_FIT_NOTE} (${px.reason})` }
      const maskImage = fitMaskDataUrl(px, { rect: padded.rect })
      if (!maskImage) return { maskImage: null, note: `${NO_FIT_NOTE}.` }
      return { maskImage, size, note: `${fitMaskNote({ size, measures: outline.measures, category: product.category, applied: px.applied })}. AI가 이 치수대로 그리지 않을 수 있어요(아직 검증 전).` }
    } catch {
      return { maskImage: null, note: `${NO_FIT_NOTE} (마스크를 만들지 못했어요).` }
    }
  }

  // 한 번 누르면 한 번만 불러요(사이즈를 바꿔도 자동으로 다시 부르지 않아요: 무료 GPU 사용량).
  async function runTryOn() {
    if (!photo) return setAi((a) => ({ ...a, error: '먼저 내 전신 사진을 올려 주세요.' }))
    if (!photoOk) return
    if (!garmentImage) return setAi((a) => ({ ...a, error: '옷 사진을 올려 주세요.' }))
    setAi({ loading: true, image: null, error: '', fitNote: '', size: null })
    try {
      // 3:4가 아닌 사진은 여백을 넣어 보내고, 결과에서 원래 영역만 잘라 원본 비율을 지켜요. 마스크도 같은 여백으로 맞춰요.
      const padded = await padToAspect(photo).catch(() => ({ dataUrl: photo, rect: null }))
      // 사이즈 마스크는 기본 꺼짐(fitMask.SEND_FIT_MASK, 시험용). 꺼져 있으면 마스크 없이, 문구 없이 지금처럼 보내요.
      const { maskImage, size, note } = tryOnMask(() => sizeMask(padded))
      const r = await fetch(apiUrl('/api/tryon'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personImage: padded.dataUrl, garmentImage, category: product.category, garmentName: product.name, model: 'auto', ...(maskImage ? { maskImage } : {}) }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) return setAi({ loading: false, image: null, error: data.message || '가상 피팅에 실패했어요. 잠시 후 다시 시도해 주세요.', fitNote: '', size: null })
      const image = await cropToRect(data.image, padded.rect).catch(() => null)
      if (!image) return setAi({ loading: false, image: null, error: '결과 이미지를 원본 비율로 자르지 못했어요. 다시 시도해 주세요.', fitNote: '', size: null })
      // 서버가 마스크를 실제로 썼을 때만 '치수 반영' 문구를 써요(예: 서버가 Leffa로 보냈으면 마스크를 쓰지 않아요).
      const applied = Boolean(maskImage && data.maskApplied)
      const fitNote = applied || !maskImage ? note : `${NO_FIT_NOTE} (이번 합성 모델은 치수 마스크를 쓰지 않았어요).`
      setAi({ loading: false, image, error: '', fitNote, size: applied ? size || null : null })
      onResult?.({ image, kind: 'ai' })
    } catch {
      setAi({ loading: false, image: null, error: '연결하지 못했어요. 인터넷 연결을 확인해 주세요.', fitNote: '', size: null })
    }
  }

  if (product.category === 'shoes') {
    // 사이즈 이름을 mm로 읽지 못하면 옷장·입어보기에 판정이 없다는 걸 알려줘요.
    const sf = shoeWardrobeFields({ product, size: selectedSize, verdicts, profile })
    return (
      <div className="card tone-tryon">
        <div className="section-head"><h3>사진 합성</h3></div>
        <p className="muted small">신발은 사진 합성(미리보기·AI 합성)을 지원하지 않아요. 사이즈 추천과 리뷰를 참고해주세요.</p>
        {sf.status === 'unsupported' && sf.note === SHOE_UNSUPPORTED_NOTE && <p className="small wd-unsupported">{sf.note}: 선택한 사이즈 ‘{selectedSize || '-'}’를 mm로 읽거나 환산하지 못해 내 발길이와 비교하지 않았어요. 옷장에는 이 표시와 함께 담겨요.</p>}
        {sf.status === 'unsupported' && sf.note !== SHOE_UNSUPPORTED_NOTE && <p className="small wd-unsupported">{sf.note}: 사이즈 ‘{selectedSize || '-'}’는 mm로 읽었지만 내 발길이를 몰라 비교하지 않았어요. 발길이를 입력하면 판정해요.</p>}
        {sf.status === 'converted' && <p className="muted small">{sf.note}</p>}
      </div>
    )
  }

  // 칩도 지금 윤곽을 보는 사이즈의 판정이에요
  const shown = compared ? withLevels(fitAt(compared, viewSize).verdicts) : verdicts
  const chips = shown.filter((v) => !v.isLength || v.level !== 2)
  const ready = photo && photoOk && garmentImage && supported && aiAvailable !== false

  return (
    <div className="card tryon tone-tryon">
      <div className="section-head">
        <h3>가상 피팅 <span className="muted small">{CATEGORY_LABEL[product.category]} · {viewSize && viewSize !== compared?.size ? viewSize : selectedSize || '-'}</span></h3>
      </div>

      <div className="tryon-controls">
        <div className="tryon-row">
          <span className="tryon-label">내 사진</span>
          <button type="button" className="chip small" onClick={() => personInput.current?.click()} disabled={ai.loading}>
            {photo ? '사진 바꾸기' : '전신 사진 올리기'}
          </button>
          {photo && !ai.loading && <button type="button" className="btn text" onClick={clearPhoto}>지우기</button>}
          <input ref={personInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handlePerson} />
        </div>
        <div className="tryon-row">
          <span className="tryon-label">옷 사진</span>
          <div className="chip-row">
            <button type="button" className={`chip small ${source === 'product' ? 'active' : ''}`} disabled={!canProductImage || ai.loading} onClick={() => { setSource('product'); setAi({ loading: false, image: null, error: '', fitNote: '', size: null }) }}>상품 사진</button>
            <button type="button" className={`chip small ${source === 'upload' ? 'active' : ''}`} disabled={ai.loading} onClick={() => (uploaded ? setSource('upload') : garmentInput.current?.click())}>직접 올리기</button>
            {source === 'upload' && uploaded && !ai.loading && (
              <button type="button" className="btn text" onClick={() => garmentInput.current?.click()}>다른 사진</button>
            )}
          </div>
          <input ref={garmentInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleGarment} />
        </div>
        {outline.show && (
          <div className="tryon-row">
            <span className="tryon-label">핏 윤곽</span>
            <FitSizeChips sizes={outline.sizes} value={outline.size} onChange={outline.setSize} />
          </div>
        )}
      </div>

      {photoNote && <p className="muted small">{photoNote}</p>}
      {error && <p className="error">{error}</p>}

      <div className="tryon-body">
        <div className={`tryon-stage ${ai.loading ? 'is-loading' : ''}`}>
          {ai.image ? (
            photo ? <BeforeAfter before={photo} after={ai.image} /> : <img className="tryon-person" src={ai.image} alt="가상 피팅 결과" />
          ) : photo ? (
            <>
              <div className="fit-photo">
                <img className="tryon-person" src={photo} alt="내 사진" />
                {outline.fit && <FitOverlay fit={outline.fit} width={outline.width} height={outline.height} />}
              </div>
              {garmentImage && <img className={`tryon-garment-thumb ${outline.fit ? 'is-corner' : ''}`} src={garmentImage} alt="입힐 옷" referrerPolicy="no-referrer" />}
              {ai.loading && (
                <div className="tryon-wait" role="status">
                  <span className="tryon-spinner" aria-hidden />
                  <strong>옷을 입혀 보는 중… {elapsed}초</strong>
                  <span>보통 30초~1분 걸려요</span>
                </div>
              )}
            </>
          ) : (
            <button type="button" className="tryon-empty" onClick={() => personInput.current?.click()}>
              정면 전신 사진을 올리면<br />이 옷을 입은 모습을 만들어 드려요
            </button>
          )}
        </div>

        <ul className="vchip-list" aria-label="부위별 핏">
          {chips.length === 0 && <li className="muted small">사이즈표가 없어 부위별 핏은 표시하지 않아요.</li>}
          {chips.map((v) => (
            <li key={v.part} className={`vchip v-${v.key}`}>{v.label} {v.verdict}</li>
          ))}
        </ul>
      </div>

      {supported && photo && (blocked || !ai.image) && outline.check?.issues.length > 0 && (
        <p className={blocked ? 'error' : 'small photo-check'} role="status">{photoMessage(outline.check)}</p>
      )}

      {outline.show && photo && !ai.image && (outline.fit || outline.note) && (
        <p className="muted small fit-note" role="status">
          {outline.fit
            ? `${outline.size} 사이즈표 치수로 그린 어림 윤곽이에요. AI 없이 계산했고 아직 실측으로 검증하지 않았어요.${missingText ? ` ${missingText}.` : ''}${hemNote(outline.fit, outline.height)}`
            : outline.note}
        </p>
      )}

      {/* 크기 비교용 그림(AI 아님): 기본 꺼짐(fitMask.SHOW_SIZE_COMPARE, 시험용). AI 결과와 섞이지 않게 칸을 나누고 옷장에도 저장하지 않아요. */}
      {SHOW_SIZE_COMPARE && photo && garmentImage && outline.show && (
        <SizeCompare photo={photo} garmentImage={garmentImage} category={product.category} name={product.name || ''} chart={chart} outline={outline} />
      )}

      {!supported ? (
        <p className="muted small">가상 피팅은 {selfHosted ? '상의·아우터·하의·원피스만' : '상의·아우터만'} 할 수 있어요. 하의는 우리 서버에 Leffa 모델을 연결(TRYON_URL)하면 돼요.</p>
      ) : (
        <>
          <button type="button" className="btn primary block tryon-run" disabled={!ready || ai.loading} onClick={runTryOn}>
            {ai.loading ? '입혀 보는 중…' : photo && aiAvailable !== false && !outline.check ? '사진 확인 중…' : !ai.image ? '입어 보기' : ai.size && outline.size && outline.size !== ai.size ? `${outline.size} 사이즈로 다시 입혀 보기` : '다시 입혀 보기'}
          </button>
          {outline.show && !blocked && sizeNotice() && <p className="muted small">{sizeNotice()}</p>}
          {ai.error && <p className="error">{ai.error}</p>}
          {aiAvailable === false && <p className="muted small">지금은 가상 피팅을 쓸 수 없어요. 잠시 후 다시 시도해 주세요.</p>}
          {ai.image && ai.fitNote && <p className="small fit-result-note" role="status">{ai.fitNote}</p>}
          {ai.image && ai.size && outline.size && outline.size !== ai.size && <p className="muted small">지금 그림은 {ai.size} 사이즈예요. 위에서 고른 {outline.size} 사이즈로 보려면 다시 입혀 보기를 눌러 주세요(누를 때마다 한 번 합성해요).</p>}
          {ai.image && <p className="muted small">가운데 손잡이를 밀면 원래 사진과 비교할 수 있어요. 실제 핏과는 다를 수 있어요.</p>}
          {!ai.image && aiAvailable !== false && <p className="muted small">입어 보기를 누르면 내 사진과 옷 사진이 {selfHosted ? '우리 서버의 AI 모델로 전송돼요.' : '외부 AI 서비스(Hugging Face)로 전송돼요.'}</p>}
        </>
      )}
    </div>
  )
}
