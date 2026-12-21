import { useEffect, useMemo, useRef, useState } from 'react'
import { generateFitComment, bodyValuesForProfile } from '../lib/fitEngine.js'
import { compareSizes } from '../lib/sizeCompare.js'
import { resolveLearned, brandKeyOf } from '../lib/learnedModel.js'
import LearningNote from './LearningNote.jsx'
import { CATEGORY_LABEL } from '../data/measurements.js'
import { recategorizeProduct } from '../lib/recategorize.js'
import CategoryPicker from './CategoryPicker.jsx'
import { trimNote } from '../lib/storage.js'
import { makeWardrobeItem, bestFitPick } from '../lib/wardrobe.js'
import FitComment from './FitComment.jsx'
import MeasureMatch from './MeasureMatch.jsx'
import ShoeCompare from './ShoeCompare.jsx'
import { targetGenderNotice, classifyTargetGender } from '../lib/targetGender.js'
import { shoeViewFor, withShoeRecommendation } from '../lib/shoeFit.js'
import MatchedReviews from './MatchedReviews.jsx'
import SizeChart from './SizeChart.jsx'
import FeedbackForm from './FeedbackForm.jsx'
import TryOnPanel from './TryOnPanel.jsx'
import { SimilarInWardrobe } from './Wardrobe.jsx'
import { FitDistBar } from './FitVisuals.jsx'
import FitWhy from './FitWhy.jsx'

// 내가 '잘 맞는 옷'으로 표시한 옷을 기준으로 한 사이즈 추천
function BestFitCard({ pick, hasWardrobe, recommended, labelOf, onSelect }) {
  if (!pick) {
    return hasWardrobe ? <p className="muted small best-hint">옷장에서 잘 맞는 옷을 ‘★ 잘 맞는 옷’으로 표시하면, 그 옷과 가장 비슷한 사이즈도 알려드려요.</p> : null
  }
  const same = pick.size === recommended
  const diff = pick.diffs.filter((d) => Math.abs(d.diff) >= 1).map((d) => `${d.part === 'shoulder' ? '어깨' : d.part === 'chest' ? '가슴' : d.part === 'arm' ? '소매' : d.part === 'waist' ? '허리' : d.part === 'hip' ? '엉덩이' : d.part === 'thigh' ? '허벅지' : '총장'} ${d.diff > 0 ? '+' : ''}${d.diff}`)
  return (
    <div className="card best-fit">
      <div className="section-head"><h3>내 베스트 옷 기준</h3></div>
      <p className="best-pick"><b>{labelOf(pick.size)}</b> <span className="muted">사이즈가 가장 비슷해요</span></p>
      <p className="small">‘{pick.item.product.name}’({pick.item.size || '-'})과 부위별 평균 {pick.score}cm 차이예요{diff.length ? ` (${diff.join(', ')}cm)` : ''}.</p>
      <p className="small muted">{same ? '체형 기반 추천 사이즈와도 같아요.' : `체형 기반 추천은 ${labelOf(recommended)}예요. 평소 입는 핏을 기준으로 하려면 ${labelOf(pick.size)}도 고려해 보세요.`}</p>
      {!same && <button type="button" className="btn" onClick={() => onSelect(pick.size)}>{labelOf(pick.size)} 사이즈 보기</button>}
    </div>
  )
}

export default function ResultView({ product: parsedProduct, profile, calibration, feedbackCount, existingFeedback, onFeedback, onRestart, wardrobe = [], onSaveWardrobe, learningModel = null, onLearn, onResetLearning, onExportLearning, onTryOn }) {
  // 분류 신뢰도가 낮을 때 사용자가 고른 카테고리로 다시 분석해요 (자동 분류보다 우선).
  const [chosen, setChosen] = useState(null)
  // 서버가 사이즈표를 못 읽었을 때 사용자가 붙여넣은 사이즈표(이번 분석에만 써요)
  const [manualChart, setManualChart] = useState(null)
  const product = useMemo(() => {
    const base = chosen ? recategorizeProduct(parsedProduct, chosen) : parsedProduct
    return manualChart && !base.sizeChart ? { ...base, sizeChart: manualChart } : base
  }, [parsedProduct, chosen, manualChart])
  const result = useMemo(() => generateFitComment(profile, product, calibration, learningModel), [profile, product, calibration, learningModel])
  const learned = useMemo(() => (learningModel ? resolveLearned(learningModel, product.category, brandKeyOf(product), result.regionInfo && result.regionInfo.region !== 'unknown' ? result.regionInfo.region : null) : null), [learningModel, product, result])
  // 상품을 분석할 때 후기에서 학습 샘플을 쌓아요(중복은 건너뜀). 결과는 App이 학습값으로 다시 내려줘요.
  const learnRef = useRef(onLearn)
  learnRef.current = onLearn
  useEffect(() => {
    learnRef.current?.(product)
  }, [product])
  const compare = useMemo(
    () => compareSizes({ chart: product.sizeChart, bodyValues: result.bodyValues || bodyValuesForProfile(profile).values, measured: result.measured, category: product.category, calibration: calibration || {}, learned, reviewParts: result.reviewParts, photoParts: result.photoParts }),
    [profile, product, calibration, result, learned],
  )
  // 사이즈 화면 이름 ('1(M)' → '1 (M)'): 부위 비교(compare)가 가진 이름을 써요
  const labelOf = useMemo(() => {
    const names = Object.fromEntries((compare?.sizes || []).map((x) => [x.size, x.label]))
    return (size) => names[size] || size
  }, [compare])
  const [picked, setPicked] = useState(null)
  const bestPick = useMemo(() => bestFitPick(product, wardrobe), [product, wardrobe])
  const [saving, setSaving] = useState(false)
  const [saveNote, setSaveNote] = useState('')
  const captureRef = useRef(null)
  const isLive = product.source === 'live'
  // 신발은 옵션(mm)을 읽을 수 있을 때만 신발 비교를 쓰고, 못 읽으면 기존 비교로 돌아가요.
  const shoe = useMemo(() => (product.category === 'shoes' ? shoeViewFor(product, profile) : null), [product, profile])
  const isShoes = !!shoe
  // 상품 대상 성별 안내 (신발 비교 카드는 자체 안내를 가져서 옷일 때만 여기서 보여줘요)
  const targetGender = useMemo(
    () => targetGenderNotice(product.targetGender || classifyTargetGender({ name: product.name, optionLabels: product.shoeOptionLabels, isShoes: product.category === 'shoes' }), profile?.gender),
    [product, profile],
  )
  // 신발이면 추천 사이즈를 신발 추천으로 통일해요 (추천 카드, 선택 기본값, 옷장, 입어보기가 같은 사이즈를 가리킴).
  const shownResult = useMemo(() => withShoeRecommendation(result, shoe), [result, shoe])
  const selectedSize = picked || shownResult.recommendedSize || (shoe?.noFit ? String(shoe.noFit.size) : null) || result.perSize[0]?.size || null
  const verdicts = result.perSize.find((p) => p.size === selectedSize)?.verdicts || []
  // 지금 보는 옷 (옷장 비교용)
  const currentTarget = useMemo(
    () => ({ ...makeWardrobeItem({ product, size: selectedSize, verdicts, profile, now: 0 }), id: 'current' }),
    [product, selectedSize, verdicts, profile],
  )

  async function handleSave() {
    setSaving(true)
    const shot = (await captureRef.current?.()) || { image: null, kind: null }
    const item = makeWardrobeItem({ product, size: selectedSize, verdicts, profile, image: shot.image, imageKind: shot.kind })
    const res = onSaveWardrobe?.(item)
    setSaving(false)
    setSaveNote(res?.trimmed ? `옷장에 담았어요. ${trimNote(res) || '저장 공간이 부족해 오래된 이미지 일부를 뺐어요.'}` : '옷장에 담았어요. 위쪽 ‘옷장’에서 비교할 수 있어요.')
  }

  return (
    <section className="result">
      <div className="card product-head">
        {product.image ? (
          <img className="product-thumb" src={product.image} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="product-emoji" aria-hidden>{product.emoji}</span>
        )}
        <div className="product-info">
          <div className="product-meta">
            <span className={`source-badge ${isLive ? 'live' : 'demo'}`}>{isLive ? 'live' : '데모'}</span>
            <span className="muted small">{product.mall} · {CATEGORY_LABEL[product.category]}</span>
          </div>
          <h2>{product.name}</h2>
          <CategoryPicker product={product} onPick={setChosen} />
          {product.price && <span className="price">{product.price}</span>}
          {isLive && (
            <a className="small source-link" href={product.url} target="_blank" rel="noopener noreferrer">원본 페이지 보기</a>
          )}
        </div>
      </div>

      {product.notes?.length > 0 && (
        <div className="info-box">
          {product.notes.map((n) => <p key={n} className="small">{n}</p>)}
        </div>
      )}

      {!isShoes && targetGender && <p className="info-box small target-gender" role="note">{targetGender.text}</p>}

      <FitComment result={shownResult} />

      {!isShoes && result.recommendedSize && <FitWhy result={result} profile={profile} calibration={calibration} labelOf={labelOf} category={product.category} name={product.name} />}

      <LearningNote learning={result.learning} onReset={onResetLearning} onExport={onExportLearning} />

      {isShoes ? (
        <ShoeCompare view={shoe} selectedSize={picked} onSelect={setPicked} />
      ) : (
        <>
          <MeasureMatch
            perSize={result.perSize}
            selectedSize={selectedSize}
            recommendedSize={result.recommendedSize}
            compare={compare}
            onSelect={setPicked}
          />

          <FitDistBar reviews={result.matched} title="비슷한 체형 핏 평가" />
        </>
      )}

      {onTryOn && !isShoes ? (
        // 가상 피팅은 별도 탭에서 해요. 이 옷과 고른 사이즈를 그대로 넘겨요.
        <button type="button" className="card tryon-link" onClick={() => onTryOn({ product, size: selectedSize, verdicts, measures: product.sizeChart?.measures?.[selectedSize] || null, bodyValues: result.bodyValues || null })}>
          <span>
            <strong>가상 피팅</strong>
            <span className="muted small">내 사진에 이 옷({selectedSize || '-'})을 입혀 보기</span>
          </span>
          <span aria-hidden>→</span>
        </button>
      ) : (
        <TryOnPanel product={product} profile={profile} selectedSize={selectedSize} verdicts={verdicts} captureRef={captureRef} bodyValues={result.bodyValues || null} />
      )}

      {!isShoes && <BestFitCard pick={bestPick} hasWardrobe={wardrobe.length > 0} recommended={result.recommendedSize} labelOf={labelOf} onSelect={setPicked} />}

      <SimilarInWardrobe target={currentTarget} wardrobe={wardrobe} />

      <div className="save-row">
        <button type="button" className="btn ghost block" onClick={handleSave} disabled={saving}>
          {saving ? '담는 중…' : `옷장에 담기${selectedSize ? ` (${selectedSize})` : ''}`}
        </button>
        {saveNote && <p className="muted small">{saveNote}</p>}
      </div>

      <MatchedReviews matched={result.matched} others={result.otherReviews} excluded={result.excludedReviews} />


      <SizeChart chart={product.sizeChart} compare={compare} onSelect={setPicked} category={product.category} optionLabels={product.optionLabels} onManualChart={product.sizeChart || !isLive ? null : setManualChart} recommendedSize={shownResult.recommendedSize} selectedSize={selectedSize} />

      <FeedbackForm
        key={product.url}
        product={product}
        perSize={result.perSize}
        defaultSize={selectedSize}
        existing={existingFeedback}
        calibration={calibration}
        feedbackCount={feedbackCount}
        profile={profile}
        onSave={onFeedback}
      />

      <div className="result-actions">
        <button type="button" className="btn ghost block" onClick={onRestart}>다른 옷 찾기</button>
      </div>
    </section>
  )
}
