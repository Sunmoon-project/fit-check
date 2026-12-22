import { useEffect, useMemo, useRef, useState } from 'react'
import Logo from './components/Logo.jsx'
import Onboarding from './components/Onboarding.jsx'
import Intro from './components/Intro.jsx'
import UrlInput from './components/UrlInput.jsx'
import ResultView from './components/ResultView.jsx'
import Wardrobe from './components/Wardrobe.jsx'
import TryOnStudio from './components/TryOnStudio.jsx'
import { refreshTryOn } from './lib/tryOnCurrent.js'
import PriceCompare from './components/PriceCompare.jsx'
import { addImportedItem } from './lib/wardrobeImport.js'
import { loadProfile, saveProfile, loadFeedback, saveFeedback, loadWardrobe, saveWardrobe, loadSyncSeen, saveSyncSeen, trimNote } from './lib/storage.js'
import { applyDelivery, syncNotice } from './lib/wardrobeSync.js'
import { connectExtensionSync, sendProfileToExtension } from './lib/syncClient.js'
import { computeCalibration } from './lib/fitEngine.js'
import { localAdapter, loadLearning, learnFromProduct, resetLearning } from './lib/learnStore.js'
import { buildLearnExport, EXPORT_FILENAME } from './lib/learnExport.js'
import SizeChartLibrary from './components/SizeChartLibrary.jsx'
import { createSizeChartDb, chartRecordFromProduct } from './lib/sizeChartDb.js'
import UsedListing from './components/UsedListing.jsx'
import { createImageSearcher, createServerImageProvider, fetchImageSearchEnabled } from './lib/imageSearch.js'

// 흐름: 내 정보(온보딩, 저장된 정보가 없을 때만) → 상품 링크 → 사이즈·핏 추천
const STEP_LABELS = ['내 정보', '상품 링크', '사이즈 추천']
// 상단 탭. 한 번에 한 화면만 보여요.
const TABS = [['home', '사이즈 추천'], ['wardrobe', '옷장'], ['tryon', '가상 피팅'], ['price', '가격 비교'], ['used', '중고 상품 분석'], ['charts', '사이즈표']]

export default function App() {
  const [profile, setProfile] = useState(() => loadProfile())
  const [editing, setEditing] = useState(() => !loadProfile())
  const [intro, setIntro] = useState(() => !loadProfile()) // 처음 온 사람에게만 소개 화면을 먼저 보여줘요
  const [product, setProduct] = useState(null)
  const [feedback, setFeedback] = useState(() => loadFeedback())
  const calibration = useMemo(() => computeCalibration(feedback), [feedback])
  const [wardrobe, setWardrobe] = useState(() => loadWardrobe())
  const [view, setView] = useState('home') // 지금 보는 탭 (TABS의 키)
  const [learningModel, setLearningModel] = useState(null) // 학습값 묶음 (이 브라우저의 localStorage에서 읽어요)
  const [tryOnCurrent, setTryOnCurrent] = useState(null) // 결과 화면에서 넘긴 옷 { product, size, verdicts }
  const tryOnNow = useMemo(() => refreshTryOn(tryOnCurrent, { profile, calibration, learningModel }), [tryOnCurrent, profile, calibration, learningModel]) // 넘긴 뒤 체형을 고쳐도 새 치수로
  const [chartEntries, setChartEntries] = useState([]) // 사이즈표 모음 목록 (이 브라우저의 localStorage)
  const chartDb = useMemo(() => createSizeChartDb(localAdapter()), [])
  const [imageSearcher, setImageSearcher] = useState(() => createImageSearcher(null)) // 사진 역검색: 서버가 켜져 있다고 알려줄 때만 공급자를 꽂아요
  useEffect(() => {
    let alive = true
    // 사진 주소는 보내지 않고 켜짐 여부만 물어요. 실제 검색은 사용자가 버튼을 누를 때만 해요.
    fetchImageSearchEnabled().then((on) => { if (alive && on) setImageSearcher(createImageSearcher(createServerImageProvider())) })
    return () => { alive = false }
  }, [])
  const [notice, setNotice] = useState(null) // { text, error } 확장에서 자동으로 가져온 결과 한 줄

  const step = editing || !profile ? 'onboarding' : product ? 'result' : 'product'
  const stepIndex = step === 'onboarding' ? 0 : step === 'product' ? 1 : 2
  const active = step === 'onboarding' ? 'home' : view
  const mainView = active === 'home'

  // 뒤로 가기: 각 탭의 첫 화면(내 정보·상품 링크·옷장 등)에는 없고, 더 들어간 결과 화면에서만 보여요.
  const back = active === 'home' && step === 'result' ? () => setProduct(null) : null

  function go(v) {
    setView(v)
    window.scrollTo(0, 0)
  }

  function handleProfile(p) {
    saveProfile(p)
    sendProfileToExtension(p)
    setProfile(p)
    setEditing(false)
    window.scrollTo(0, 0)
  }

  function handleProduct(p) {
    setProduct(p)
    window.scrollTo(0, 0)
  }

  useEffect(() => {
    let alive = true
    loadLearning(localAdapter()).then((s) => alive && setLearningModel(s.model))
    chartDb.list().then((l) => alive && setChartEntries(l))
    return () => {
      alive = false
    }
  }, [])

  // 상품을 분석할 때 후기에서 학습 샘플을 쌓고(중복 방지) 갱신된 학습값을 판정에 써요.
  async function handleLearn(p) {
    // 사이즈표를 읽은 실제 상품만 사이즈표 모음에 저장해요(데모 상품은 제외, 같은 상품은 갱신).
    if (p.source !== 'demo') {
      try {
        const rec = chartRecordFromProduct(p, { pageUrl: p.url })
        if (rec && (await chartDb.put(rec)).saved) setChartEntries(await chartDb.list())
      } catch {
        /* 저장소를 못 쓰면 건너뛰어요 */
      }
    }
    try {
      const r = await learnFromProduct(localAdapter(), p, { pageUrl: p.url })
      setLearningModel(r.model)
    } catch {
      /* 저장소를 못 쓰면 학습 없이 기존 방식으로 보여줘요 */
    }
  }

  async function handleResetLearning() {
    await resetLearning(localAdapter())
    setLearningModel(null)
  }

  // 학습 샘플을 파일로 내려받아요(개인정보 없는 샘플만, 어디로도 보내지 않아요). 내보낸 건수를 돌려줘요.
  async function handleExportLearning() {
    const s = await loadLearning(localAdapter())
    const data = buildLearnExport(s.samples)
    if (data.count === 0) return 0
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = EXPORT_FILENAME
    a.click()
    URL.revokeObjectURL(url)
    return data.count
  }

  function handleFeedback(item) {
    // 같은 상품에 대한 기록은 최신 것으로 바꿉니다.
    const next = [...feedback.filter((f) => f.url !== item.url), item]
    setFeedback(next)
    saveFeedback(next)
  }

  // 옷장: 최신 항목을 앞에. 같은 상품·같은 사이즈는 새 항목으로 바꿔요.
  // 저장 공간이 부족하면 storage.js가 이미지를 덜어내요.
  function handleSaveWardrobe(item) {
    const rest = wardrobe.filter((w) => !(w.product?.url === item.product?.url && w.size === item.size))
    const res = saveWardrobe([item, ...rest])
    setWardrobe(res.list)
    return res
  }

  // 확장에서 가져온 항목(이미 검사를 거친 것)을 맨 앞에 저장
  function handleImportWardrobe(item) {
    const res = saveWardrobe(addImportedItem(wardrobe, item))
    if (!res.failed) setWardrobe(res.list)
    return res
  }

  // 확장 브리지가 보낸 항목을 옷장에 반영. 저장소가 기준이라 최신 목록을 다시 읽고, 항목 id로 한 번만 담아요.
  // 반환: 처리 끝난 id (저장에 실패한 항목은 빼서 확장이 대기열에 남겨요).
  function handleExtensionEntries(entries) {
    const r = applyDelivery(loadWardrobe(), entries, loadSyncSeen(), { addItem: addImportedItem })
    if (r.savedIds.length === 0) {
      setWardrobe(loadWardrobe()) // 다른 탭이 먼저 담았을 수 있어요: 오래된 목록으로 덮어쓰지 않게 최신으로 맞춰요
      if (r.rejected > 0) setNotice({ text: syncNotice(r), error: true })
      if (r.ignoredIds.length > 0) saveSyncSeen(r.seen)
      return r.ignoredIds
    }
    const res = saveWardrobe(r.list)
    if (res.failed) {
      setNotice({ text: '저장 공간이 부족해서 확장에서 보낸 옷을 담지 못했어요. 오래된 옷을 지우면 다시 가져와요.', error: true })
      return r.ignoredIds
    }
    setWardrobe(res.list)
    saveSyncSeen(r.seen)
    setNotice({ text: syncNotice(r, trimNote(res)), error: false })
    return [...r.savedIds, ...r.ignoredIds]
  }
  const syncHandler = useRef(handleExtensionEntries)
  syncHandler.current = handleExtensionEntries
  useEffect(() => {
    const off = connectExtensionSync((entries) => syncHandler.current(entries))
    sendProfileToExtension(loadProfile()) // 웹에 저장된 체형을 열 때마다 확장에도 맞춰 둬요
    return off
  }, [])

  function handleClearReviews(id) {
    setWardrobe(saveWardrobe(wardrobe.map((w) => (w.id === id ? { ...w, reviews: [] } : w))).list)
  }

  // 옷장의 '내게 잘 맞는 옷' 표시를 켜고 꺼요 (새 옷 사이즈 추천의 기준이 돼요)
  function handleToggleBest(id) {
    // 잘 맞는 옷은 가지고 있는 옷만 될 수 있어서, 표시하면 '보유'로도 바뀌어요
    setWardrobe(saveWardrobe(wardrobe.map((w) => (w.id === id ? { ...w, best: !w.best, ...(!w.best ? { owned: true } : {}) } : w))).list)
  }

  // 가지고 있는 옷 ↔ 안 가진 옷(고민 중). 안 가진 옷으로 바꾸면 '잘 맞는 옷' 표시도 풀어요.
  function handleToggleOwned(id) {
    setWardrobe(saveWardrobe(wardrobe.map((w) => (w.id === id ? { ...w, owned: !w.owned, ...(w.owned ? { best: false } : {}) } : w))).list)
  }

  function handleDeleteWardrobe(id) {
    setWardrobe(saveWardrobe(wardrobe.filter((w) => w.id !== id)).list)
  }

  // 가상 피팅 결과를 옷장 항목의 사진으로 저장
  function handleWardrobeImage(id, shot) {
    const res = saveWardrobe(wardrobe.map((w) => (w.id === id ? { ...w, image: shot.image, imageKind: shot.kind } : w)))
    if (!res.failed) setWardrobe(res.list)
    return res
  }

  function openTryOn(current = null) {
    setTryOnCurrent(current)
    go('tryon')
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <Logo />
          <h1>핏체크</h1>
          <p className="tagline">내 체형으로 고르는 사이즈·핏</p>
        </div>
        {profile && !editing && (
          <button type="button" className="profile-chip" aria-label="내 정보 수정" onClick={() => { setView('home'); setEditing(true) }}>
            {profile.height}cm {profile.weight}kg
          </button>
        )}
        {profile && !editing && (
          <nav className="tabs" aria-label="메뉴">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`tab ${active === key ? 'on' : ''}`}
                aria-current={active === key ? 'page' : undefined}
                onClick={() => (key === 'tryon' ? openTryOn(product && tryOnCurrent?.product?.url === product.url ? tryOnCurrent : null) : go(key))}
              >
                {label}
                {key === 'wardrobe' && wardrobe.length > 0 && <span className="tab-count">{wardrobe.length}</span>}
                {key === 'charts' && chartEntries.length > 0 && <span className="tab-count">{chartEntries.length}</span>}
              </button>
            ))}
          </nav>
        )}
      </header>

      {mainView && step !== 'onboarding' && (
        <nav className="steps" aria-label="진행 단계">
          {STEP_LABELS.map((label, i) => (
            <div key={label} className={`step-dot ${i <= stepIndex ? 'done' : ''} ${i === stepIndex ? 'current' : ''}`}>
              <span className="num">{i + 1}</span>
              <span className="label">{label}</span>
            </div>
          ))}
        </nav>
      )}

      {notice && (
        <div className={`sync-notice ${notice.error ? 'error' : ''}`} role="status">
          <span>{notice.text}</span>
          {!notice.error && active !== 'wardrobe' && profile && !editing && (
            <button type="button" className="btn text" onClick={() => { go('wardrobe'); setNotice(null) }}>옷장 보기</button>
          )}
          <button type="button" className="btn text" onClick={() => setNotice(null)}>닫기</button>
        </div>
      )}

      <main className="app-main">
        {back && (
          <button type="button" className="back-btn" onClick={() => { back(); window.scrollTo(0, 0) }} aria-label="뒤로 가기">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
            뒤로
          </button>
        )}
        {active === 'wardrobe' && <Wardrobe items={wardrobe} profile={profile} onDelete={handleDeleteWardrobe} onToggleBest={handleToggleBest} onToggleOwned={handleToggleOwned} onBack={() => go('home')} onImport={handleImportWardrobe} onClearReviews={handleClearReviews} />}
        {active === 'charts' && <SizeChartLibrary db={chartDb} initialEntries={chartEntries} onBack={() => go('home')} onChanged={() => setChartEntries([])} />}
        {active === 'tryon' && <TryOnStudio wardrobe={wardrobe} profile={profile} current={tryOnNow} onSaveImage={handleWardrobeImage} onBack={() => go('home')} onProfile={(p) => { saveProfile(p); sendProfileToExtension(p); setProfile(p) }} />}
        {active === 'price' && <PriceCompare wardrobe={wardrobe} onBack={() => go('home')} />}
        {active === 'used' && <UsedListing profile={profile} db={chartDb} imageSearcher={imageSearcher} onBack={() => go('home')} onSaveWardrobe={handleSaveWardrobe} onOpenWardrobe={() => go('wardrobe')} />}
        {mainView && step === 'onboarding' && intro && <Intro onStart={() => { setIntro(false); window.scrollTo(0, 0) }} />}
        {mainView && step === 'onboarding' && !intro && (
          <Onboarding
            initial={profile}
            onComplete={handleProfile}
            onCancel={profile ? () => setEditing(false) : null}
          />
        )}
        {mainView && step === 'product' && <UrlInput onProduct={handleProduct} recent={wardrobe.slice(0, 5)} />}
        {mainView && step === 'result' && (
          <ResultView
            product={product}
            profile={profile}
            calibration={calibration}
            feedbackCount={feedback.length}
            existingFeedback={feedback.find((f) => f.url === product.url) || null}
            onFeedback={handleFeedback}
            onTryOn={openTryOn}
            onRestart={() => setProduct(null)}
            wardrobe={wardrobe}
            onSaveWardrobe={handleSaveWardrobe}
            learningModel={learningModel}
            onLearn={handleLearn}
            onResetLearning={handleResetLearning}
            onExportLearning={handleExportLearning}
          />
        )}
      </main>

      <footer className="app-footer">
        <p className="muted small">
          상품 페이지 분석은 사이트 구조에 따라 일부만 가져올 수 있어요. 사이즈·핏 추천은 참고용이며, 입력한 체형 정보는 이 브라우저에만 저장돼요.
        </p>
      </footer>
    </div>
  )
}
