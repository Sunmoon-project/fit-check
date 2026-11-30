// 가상 피팅 탭: 옷장에 담긴 옷(확장에서 보낸 옷 포함)이나 지금 보던 옷, 직접 올린 옷 사진을 내 사진과 합성해요.
// 합성 자체는 TryOnPanel(무료 Hugging Face IDM-VTON 모델)이 하고, 여기서는 옷 고르기와 옷장 사진 저장만 맡아요.
import { useMemo, useRef, useState } from 'react'
import { CATEGORY_LABEL } from '../data/measurements.js'
import TryOnPanel from './TryOnPanel.jsx'
import { EaseGauge, SizeCompareTable, withLevels } from './FitVisuals.jsx'
import { bodyValuesForProfile, partVerdicts } from '../lib/fitEngine.js'
import BodyScan from './BodyScan.jsx'
import { loadPhoto, savePhoto } from '../lib/storage.js'

const UPLOAD_CATS = ['top', 'outer', 'bottom', 'dress']

export default function TryOnStudio({ wardrobe = [], profile, current = null, onSaveImage, onBack, onProfile }) {
  // 내 사진은 체형 추정과 합성이 함께 써요 (이 브라우저에만 저장).
  const [photo, setPhotoState] = useState(() => loadPhoto())
  const [anchors, setAnchors] = useState(null) // 사진에서 찾은 어깨·골반 위치 (이 사진에서만 유효)
  const [photoNote, setPhotoNote] = useState('')
  function setPhoto(url) {
    setPhotoState(url)
    setAnchors(null)
    setPhotoNote(url && !savePhoto(url) ? '저장 공간이 부족해 이 사진은 이번 세션에서만 사용해요.' : '')
  }
  // 고를 수 있는 옷: 지금 보던 옷(있으면) → 옷장(신발 제외) → 직접 올리기
  const options = useMemo(() => {
    const list = []
    if (current) list.push({ key: 'current', product: current.product, size: current.size, verdicts: withLevels(current.verdicts), measures: current.measures || null, itemId: null, badge: '보던 옷' })
    for (const w of wardrobe) {
      if (w.product?.category === 'shoes') continue
      list.push({ key: w.id, product: w.product, size: w.size, verdicts: withLevels(w.verdicts), measures: w.measures || null, itemId: w.id, image: w.image })
    }
    return list
  }, [wardrobe, current])
  const [pick, setPick] = useState(() => options[0]?.key || 'upload')
  const [uploadCat, setUploadCat] = useState('top')
  const [saved, setSaved] = useState('')
  const [hasResult, setHasResult] = useState(false)
  const captureRef = useRef(null)

  const chosen = options.find((o) => o.key === pick) || null
  const product = chosen
    ? { ...chosen.product, image: chosen.product.image || null }
    : { name: '직접 올린 옷', category: uploadCat, image: null, mall: '' }

  // 내 반영값(직접 잰 값·사진 추정 포함)과 이 사이즈 실측을 비교한 부위별 결과
  const compare = useMemo(() => {
    if (!chosen?.measures || !profile || !chosen.product?.category) return null
    const { values, measured, photo } = bodyValuesForProfile(profile, chosen.product)
    const rows = partVerdicts(values, chosen.measures, chosen.product.category)
    const source = {}
    for (const r of rows) source[r.part] = measured.has(r.part) ? 'measured' : photo.has(r.part) ? 'photo' : null
    return rows.length ? { rows, source } : null
  }, [chosen, profile])

  function choose(key) {
    setPick(key)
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

      <BodyScan profile={profile} photo={photo} onPhoto={setPhoto} onProfile={onProfile} onAnchors={setAnchors} />
      {photoNote && <p className="muted small">{photoNote}</p>}

      {chosen?.verdicts?.length > 0 && (
        <div className="card studio-fit">
          <div className="section-head"><h3>{chosen.size} 사이즈 핏</h3></div>
          {compare ? (
            <>
              <SizeCompareTable rows={compare.rows} size={chosen.size} source={compare.source} />
              <p className="muted small">내 치수는 ‘내 정보’의 반영값이에요(직접 잰 값 → 사진 추정 → 키·몸무게 추정 순). 가슴·허리·엉덩이·허벅지는 단면(둘레의 절반)이에요.</p>
            </>
          ) : (
            <EaseGauge verdicts={chosen.verdicts} />
          )}
        </div>
      )}

      <TryOnPanel
        key={`${pick}-${pick === 'upload' ? uploadCat : ''}`}
        product={product}
        profile={profile}
        selectedSize={chosen?.size || null}
        verdicts={chosen?.verdicts || []}
        captureRef={captureRef}
        onResult={() => setHasResult(true)}
        photo={photo}
        onPhotoChange={setPhoto}
        anchors={anchors}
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
