// 가상 피팅 탭: 옷장에 담긴 옷(확장에서 보낸 옷 포함)이나 지금 보던 옷, 직접 올린 옷 사진을 내 사진과 합성해요.
// 합성 자체는 TryOnPanel(무료 Hugging Face IDM-VTON 모델)이 하고, 여기서는 옷 고르기와 옷장 사진 저장만 맡아요.
import { useMemo, useRef, useState } from 'react'
import { CATEGORY_LABEL } from '../data/measurements.js'
import TryOnPanel from './TryOnPanel.jsx'
import { EaseGauge, SizeCompareTable, withLevels } from './FitVisuals.jsx'
import { fitAt, tryOnFit } from '../lib/tryOnCurrent.js'
import { loadPhoto, savePhoto } from '../lib/storage.js'

const UPLOAD_CATS = ['top', 'outer', 'bottom', 'dress']

export default function TryOnStudio({ wardrobe = [], profile, current = null, onSaveImage, onBack, onProfile }) {
  // 내 사진은 체형 추정과 합성이 함께 써요 (이 브라우저에만 저장).
  const [photo, setPhotoState] = useState(() => loadPhoto())
  const [photoNote, setPhotoNote] = useState('')
  function setPhoto(url) {
    setPhotoState(url)
    setPhotoNote(url && !savePhoto(url) ? '저장 공간이 부족해 이 사진은 이번 세션에서만 사용해요.' : '')
  }
  // 고를 수 있는 옷: 지금 보던 옷(있으면) → 옷장(신발 제외) → 직접 올리기
  const options = useMemo(() => {
    const list = []
    if (current) list.push({ key: 'current', product: current.product, size: current.size, verdicts: current.verdicts, measures: current.measures || null, sizeChart: current.product?.sizeChart || null, result: current.result || null, itemId: null, badge: '보던 옷' })
    for (const w of wardrobe) {
      if (w.product?.category === 'shoes') continue
      list.push({ key: w.id, product: w.product, size: w.size, verdicts: w.verdicts, measures: w.measures || null, sizeChart: w.sizeChart || null, itemId: w.id, image: w.image })
    }
    return list
  }, [wardrobe, current])
  const [pick, setPick] = useState(() => options[0]?.key || 'upload')
  const [uploadCat, setUploadCat] = useState('top')
  const [saved, setSaved] = useState('')
  const [hasResult, setHasResult] = useState(false)
  const captureRef = useRef(null)

  const chosen = options.find((o) => o.key === pick) || null
  // 핏 표·핏 윤곽·부위별 칩이 함께 쓰는 숫자
  const fit = useMemo(() => (chosen ? tryOnFit(chosen, profile) : null), [chosen, profile])
  // 윤곽을 볼 사이즈를 바꾸면 핏 표도 그 사이즈로 바꿔요
  const [viewSize, setViewSize] = useState(null)
  const { size: shownSize, rows, verdicts: shownVerdicts } = fitAt(fit, viewSize)
  const shownLabel = shownSize === fit?.size ? chosen?.size : shownSize
  const product = chosen
    ? { ...chosen.product, image: chosen.product.image || null }
    : { name: '직접 올린 옷', category: uploadCat, image: null, mall: '' }

  function choose(key) {
    if (key === pick) return // 같은 옷을 다시 눌러도 보던 사이즈를 그대로 둬요(윤곽·칩과 어긋나지 않게)
    setPick(key)
    setViewSize(null)
    setSaved('')
    setHasResult(false)
  }

  async function save() {
    const shot = (await captureRef.current?.()) || { image: null, kind: null }
    if (!shot.image) return setSaved('저장할 합성 이미지가 없어요. 먼저 사진을 올리고 합성해 주세요.')
    const res = onSaveImage?.(chosen.itemId, shot)
    setSaved(res?.failed ? '저장 공간이 부족해 저장하지 못했어요.' : '옷장 사진으로 저장했어요.')
  }

  return (
    <section className="studio">
      <div className="section-head">
        <h2 className="q-title small-title">가상 피팅</h2>
        <button type="button" className="btn text" onClick={onBack}>← 돌아가기</button>
      </div>
      <p className="muted small">내 전신 사진에 옷을 입혀 봐요. 옷장에 담은 옷을 고르거나 옷 사진을 올려 주세요.</p>

      <div className="studio-picker" role="listbox" aria-label="입어볼 옷">
        {options.map((o) => (
          <button key={o.key} type="button" role="option" aria-selected={pick === o.key} className={`studio-opt ${pick === o.key ? 'on' : ''}`} onClick={() => choose(o.key)}>
            <span className="studio-img">
              {o.image || o.product.image ? <img src={o.image || o.product.image} alt="" referrerPolicy="no-referrer" /> : <span aria-hidden>{o.product.emoji || '👕'}</span>}
              {o.badge && <em>{o.badge}</em>}
            </span>
            <span className="studio-name">{o.product.name}</span>
            <span className="muted small">{CATEGORY_LABEL[o.product.category]} · {o.size || '-'}</span>
          </button>
        ))}
        <button type="button" role="option" aria-selected={pick === 'upload'} className={`studio-opt ${pick === 'upload' ? 'on' : ''}`} onClick={() => choose('upload')}>
          <span className="studio-img studio-add" aria-hidden>＋</span>
          <span className="studio-name">옷 사진 직접 올리기</span>
          <span className="muted small">아무 옷이나</span>
        </button>
      </div>

      {pick === 'upload' && (
        <div className="seg studio-cats" role="radiogroup" aria-label="옷 종류">
          {UPLOAD_CATS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={uploadCat === c} className={uploadCat === c ? 'on' : ''} onClick={() => setUploadCat(c)}>{CATEGORY_LABEL[c]}</button>
          ))}
        </div>
      )}

      {photoNote && <p className="muted small">{photoNote}</p>}

      {(fit?.verdicts.length > 0 || rows.length > 0) && (
        <div className="card studio-fit">
          <div className="section-head"><h3>{shownLabel} 사이즈 핏</h3></div>
          {rows.length > 0 ? (
            <>
              <SizeCompareTable rows={rows} size={shownLabel} source={fit.source} />
              <p className="muted small">
                {fit.fromResult
                  ? `사이즈 추천 화면과 같은 숫자예요.${Object.values(fit.source).includes('review') ? ' ‘후기’가 붙은 내 치수는 나와 체형이 비슷한 사람의 후기로 어림한 값이에요.' : ''}`
                  : '담은 옷은 지금 ‘내 정보’의 치수로 계산해요. 체형이 비슷한 사람의 후기도 함께 보는 사이즈 추천 화면의 숫자와 다를 수 있어요.'}
              </p>
              <p className="muted small">차이는 옷 실측에서 내 치수를 뺀 값이에요{chosen.product.category === 'outer' ? '(안에 입을 옷의 두께는 빼지 않았어요)' : ''}. 가슴·허리·엉덩이·허벅지는 단면(둘레의 절반)이에요.</p>
            </>
          ) : shownVerdicts.length > 0 ? (
            <EaseGauge verdicts={shownVerdicts} />
          ) : (
            <p className="muted small">이 사이즈는 내 치수와 비교할 실측이 사이즈표에 없어요.</p>
          )}
        </div>
      )}

      <TryOnPanel
        key={`${pick}-${pick === 'upload' ? uploadCat : ''}`}
        product={product}
        profile={profile}
        selectedSize={chosen?.size || null}
        verdicts={withLevels(fit?.verdicts)}
        compared={fit}
        onViewSize={setViewSize}
        captureRef={captureRef}
        onResult={() => setHasResult(true)}
        photo={photo}
        onPhotoChange={setPhoto}
      />

      {chosen?.itemId && (
        <div className="save-row">
          <button type="button" className="btn ghost block" onClick={save} disabled={!hasResult}>
            가상 피팅 결과를 옷장 사진으로 저장
          </button>
          {saved && <p className="muted small" role="status">{saved}</p>}
        </div>
      )}
    </section>
  )
}
