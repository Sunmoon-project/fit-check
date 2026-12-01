import { useState } from 'react'
import { BODY_FIELDS, TOP_SIZES, BOTTOM_SIZES, toSection, fromSection } from '../data/measurements.js'
import { estimateBody } from '../lib/bodyEstimate.js'
import { FIT_PREF_LABEL } from '../lib/fitEngine.js'
import MeasureGuide from './MeasureGuide.jsx'
import LiveCam from './LiveCam.jsx'
import { fileToDataUrl } from '../lib/imageTools.js'
import { detectPose, loadImage } from '../lib/poseRuntime.js'
import { measureFromPose } from '../lib/photoBody.js'

// 체형 정보를 한 화면에 한 가지씩 순서대로 묻는 온보딩
const STEPS = ['gender', 'height', 'weight', 'shape', 'usual', 'guide', 'detail', 'summary']

const DEFAULT_PROFILE = {
  gender: '',
  height: '',
  weight: '',
  shape: { shoulder: 'normal', belly: 'none', lower: 'normal' },
  usual: { top: '', bottom: '' },
  preferredFit: 'regular',
  measurements: {},
  footWidth: '', // 선택: narrow | normal | wide (예전에 저장한 프로필에는 없어도 돼요)
}

const SHAPE_OPTIONS = [
  { axis: 'shoulder', title: '어깨', options: [['narrow', '좁은 편'], ['normal', '보통'], ['wide', '넓은 편']] },
  { axis: 'belly', title: '배', options: [['none', '거의 없음'], ['some', '조금 있음'], ['much', '많이 있음']] },
  { axis: 'lower', title: '하체', options: [['slim', '마른 편'], ['normal', '보통'], ['thick', '튼튼한 편']] },
]

const RANGE = { height: [140, 210], weight: [35, 150] }

function Chips({ value, options, onChange, name }) {
  return (
    <div className="chip-row" role="radiogroup" aria-label={name}>
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          className={`chip ${value === v ? 'active' : ''}`}
          onClick={() => onChange(v)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function NumberStep({ label, unit, value, range, onChange }) {
  const [min, max] = range
  const n = Number(value)
  return (
    <div className="big-number">
      <div className="big-number-input">
        <input
          type="number"
          inputMode="decimal"
          value={value}
          min={min}
          max={max}
          placeholder={label}
          aria-label={label}
          onChange={(e) => onChange(e.target.value)}
          autoFocus
        />
        <span className="unit">{unit}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={Number.isFinite(n) && value !== '' ? n : Math.round((min + max) / 2)}
        onChange={(e) => onChange(e.target.value)}
        aria-hidden
        tabIndex={-1}
      />
      <span className="muted small">{min}~{max}{unit} 사이로 입력해주세요</span>
    </div>
  )
}

// 카메라로 잴 범위
const SCAN_SCOPES = [['full', '전신', '머리~발끝'], ['upper', '상체', '머리~골반'], ['lower', '하체', '골반~발끝']]

export default function Onboarding({ initial, onComplete, onCancel }) {
  // 입력 중에는 가슴·허리·엉덩이·허벅지를 단면으로 들고 있다가, 저장할 때(normalize) 둘레로 바꿔요.
  const [profile, setProfile] = useState(() => {
    const p = { ...DEFAULT_PROFILE, ...(initial || {}) }
    const m = {}
    for (const [k, v] of Object.entries(p.measurements || {})) m[k] = v === '' || v == null ? v : String(toSection(k, v))
    return { ...p, measurements: m }
  })
  const [idx, setIdx] = useState(0)
  const [error, setError] = useState('')
  const [cam, setCam] = useState(null) // 카메라로 재는 범위 ('full' | 'upper' | 'lower'), null이면 닫힘
  const [pickScope, setPickScope] = useState(false)
  const [camMsg, setCamMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const step = STEPS[idx]

  // 사진에서 치수를 재요(아직 반영 안 함). 못 재면 { fail: 이유 }.
  async function measureShot(url, want = 'full') {
    const formula = estimateBody({ ...normalize(profile), measurements: {} }).values // 둘레
    const pose = await detectPose(await loadImage(url))
    const result = measureFromPose({ ...pose, heightCm: Number(profile.height), formula, want })
    return result.ok ? { result, landmarks: pose.landmarks } : { fail: result.reason }
  }

  // 잰 값을 칸에 채워요
  function applyMeasure(r) {
    setProfile((p) => {
      const m = { ...p.measurements }
      for (const k of ['shoulder', 'chest', 'waist', 'hip', 'thigh', 'arm', 'leg']) if (Number.isFinite(r.values[k])) m[k] = String(toSection(k, r.values[k]))
      return { ...p, measurements: m }
    })
    setCamMsg(['사진 값을 채웠어요 (오차 ±2~3cm)', ...r.warnings])
    setCam(null)
  }

  // 올린 사진으로 재기: 카메라와 같은 방식으로 칸을 채워요. 실패하면 이유를 보여줘요.
  async function onPhotoFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setCamMsg('사진을 분석하는 중이에요…')
    try {
      const out = await measureShot(await fileToDataUrl(file))
      if (out.fail) setCamMsg(out.fail)
      else applyMeasure(out.result)
    } catch {
      setCamMsg('사진을 읽지 못했어요. 다른 사진으로 해 주세요.')
    }
    setBusy(false)
  }

  const set = (patch) => setProfile((p) => ({ ...p, ...patch }))
  const setNested = (key, k, v) => setProfile((p) => ({ ...p, [key]: { ...p[key], [k]: v } }))

  function validate() {
    if (step === 'gender' && !profile.gender) return '성별을 골라주세요.'
    for (const key of ['height', 'weight']) {
      if (step !== key) continue
      const n = Number(profile[key])
      const [min, max] = RANGE[key]
      if (profile[key] === '' || !Number.isFinite(n) || n < min || n > max) {
        return `${key === 'height' ? '키' : '몸무게'}는 ${min}~${max} 사이로 입력해주세요.`
      }
    }
    if (step === 'detail') {
      for (const f of BODY_FIELDS) {
        const v = profile.measurements[f.key]
        if (v === '' || v == null) continue
        const n = Number(v)
        if (!Number.isFinite(n) || n < f.min || n > f.max) return `${f.label}는 ${f.min}~${f.max}${f.unit} 사이로 입력하거나 비워두세요.`
      }
    }
    return ''
  }

  function next() {
    const msg = validate()
    setError(msg)
    if (msg) return
    if (step === 'summary') {
      onComplete(normalize(profile))
      return
    }
    setIdx((i) => i + 1)
  }

  function prev() {
    setError('')
    if (idx === 0) onCancel?.()
    else setIdx((i) => i - 1)
  }

  const normalized = step === 'summary' ? normalize(profile) : null
  const estimate = normalized ? estimateBody(normalized) : null

  return (
    <section className="onboarding">
      <div className="progress" aria-label={`${idx + 1} / ${STEPS.length} 단계`}>
        <div className="progress-fill" style={{ width: `${((idx + 1) / STEPS.length) * 100}%` }} />
      </div>
      <span className="eyebrow">내 정보 {idx + 1} / {STEPS.length}</span>

      {step === 'gender' && (
        <>
          <h2 className="q-title">성별을 알려주세요</h2>
          <p className="muted">체형 추정 공식이 달라져요.</p>
          <Chips name="성별" value={profile.gender} options={[['male', '남성'], ['female', '여성']]} onChange={(v) => set({ gender: v })} />
        </>
      )}

      {step === 'height' && (
        <>
          <h2 className="q-title">키가 어떻게 되세요?</h2>
          <NumberStep label="키" unit="cm" value={profile.height} range={RANGE.height} onChange={(v) => set({ height: v })} />
        </>
      )}

      {step === 'weight' && (
        <>
          <h2 className="q-title">몸무게를 알려주세요</h2>
          <p className="muted">브라우저에만 저장되고 서버로 보내지 않아요.</p>
          <NumberStep label="몸무게" unit="kg" value={profile.weight} range={RANGE.weight} onChange={(v) => set({ weight: v })} />
        </>
      )}

      {step === 'shape' && (
        <>
          <h2 className="q-title">체형은 어떤 편인가요?</h2>
          <p className="muted">같은 키·몸무게라도 체형에 따라 맞는 사이즈가 달라요.</p>
          {SHAPE_OPTIONS.map((g) => (
            <div key={g.axis} className="q-group">
              <strong>{g.title}</strong>
              <Chips name={g.title} value={profile.shape[g.axis]} options={g.options} onChange={(v) => setNested('shape', g.axis, v)} />
            </div>
          ))}
        </>
      )}

      {step === 'usual' && (
        <>
          <h2 className="q-title">평소 입는 사이즈는요?</h2>
          <p className="muted">모르면 비워두셔도 돼요.</p>
          <div className="q-group">
            <strong>상의</strong>
            <Chips name="상의" value={profile.usual.top} options={TOP_SIZES.map((s) => [s, s])} onChange={(v) => setNested('usual', 'top', v)} />
          </div>
          <div className="q-group">
            <strong>하의 (인치)</strong>
            <select value={profile.usual.bottom} onChange={(e) => setNested('usual', 'bottom', e.target.value)} aria-label="하의 사이즈">
              <option value="">선택 안 함</option>
              {BOTTOM_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="q-group">
            <strong>선호하는 핏</strong>
            <Chips name="선호 핏" value={profile.preferredFit} options={Object.entries(FIT_PREF_LABEL)} onChange={(v) => set({ preferredFit: v })} />
          </div>
        </>
      )}

      {step === 'guide' && (
        <>
          <h2 className="q-title">치수는 이렇게 재요</h2>
          <p className="muted">줄자로 직접 재면 더 정확해요. 부위를 누르면 재는 위치가 그림에 표시돼요.</p>
          <MeasureGuide />
        </>
      )}

      {step === 'detail' && (
        <>
          <h2 className="q-title">직접 잰 치수가 있나요?</h2>
          <p className="muted">선택 사항이에요. 비워두면 키·몸무게·체형으로 추정해요. 가슴·허리·엉덩이·허벅지는 사이즈표처럼 단면(줄자로 잰 둘레의 절반)으로 넣어요.</p>
          <p className="muted small">사진이나 카메라로 대략 잴 수 있어요. 사진은 이 브라우저 안에서만 분석해요.</p>
          <div className="bs-actions">
            <label className={`btn ${busy ? 'disabled' : ''}`}>
              사진 올려서 측정
              <input type="file" accept="image/*" hidden disabled={busy} onChange={onPhotoFile} />
            </label>
            <button type="button" className="btn" disabled={busy} aria-expanded={pickScope} onClick={() => setPickScope((v) => !v)}>카메라로 측정</button>
            {profile.photoBody && <button type="button" className="btn text danger" onClick={() => set({ photoBody: null })}>예전 사진 추정값 지우기</button>}
          </div>
          {pickScope && (
            <div className="scan-pop" role="group" aria-label="카메라로 잴 범위">
              {SCAN_SCOPES.map(([k, name, range]) => (
                <button key={k} type="button" className="btn" onClick={() => { setCamMsg(''); setPickScope(false); setCam(k) }}>
                  <b>{name}</b><span className="muted small">{range}</span>
                </button>
              ))}
            </div>
          )}
          {Array.isArray(camMsg) ? (
            // 측정 결과: '핵심 → 해결법'에서 핵심만 진하게 보여요.
            <ul className="cam-notes small" role="status">
              {camMsg.map((t) => {
                const [key, fix] = t.split(' → ')
                return <li key={t}><b>{key}</b>{fix && <span className="muted"> → {fix}</span>}</li>
              })}
            </ul>
          ) : camMsg && <p className="small muted" role="status">{camMsg}</p>}
          {cam && <LiveCam scope={cam} onMeasure={(url) => measureShot(url, cam)} onApply={applyMeasure} onClose={() => setCam(null)} />}
          <div className="measure-grid">
            {BODY_FIELDS.map((f) => (
              <label key={f.key} className="measure-field">
                <span>{f.label} <span className="muted small">({f.unit})</span></span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  placeholder={`${f.min}~${f.max}`}
                  value={profile.measurements[f.key] ?? ''}
                  onChange={(e) => setNested('measurements', f.key, e.target.value)}
                />
              </label>
            ))}
          </div>
          <div className="measure-field">
            <span>발볼 <span className="muted small">(신발 추천에 쓰여요, 선택)</span></span>
            <Chips
              name="발볼"
              value={profile.footWidth || ''}
              options={[['', '모름'], ['narrow', '좁은 편'], ['normal', '보통'], ['wide', '넓은 편']]}
              onChange={(v) => set({ footWidth: v })}
            />
          </div>
        </>
      )}

      {step === 'summary' && estimate && (
        <>
          <h2 className="q-title">이렇게 계산했어요</h2>
          <p className="muted">
            {normalized.gender === 'female' ? '여성' : '남성'} · {normalized.height}cm · {normalized.weight}kg · {FIT_PREF_LABEL[normalized.preferredFit]} 핏 선호
          </p>
          <ul className="summary-list">
            {BODY_FIELDS.map((f) => (
              <li key={f.key}>
                <span>{f.label}</span>
                <strong>{toSection(f.key, estimate.values[f.key])}{f.unit}</strong>
                <span className={`tag ${estimate.measured.has(f.key) ? 'tag-measured' : 'tag-estimated'}`}>
                  {estimate.measured.has(f.key) ? '직접 입력' : '추정'}
                </span>
              </li>
            ))}
          </ul>
          <p className="muted small">추정값은 ±2cm 안팎(단면 기준) 오차가 있을 수 있어요. 가슴·허리·엉덩이·허벅지는 둘레의 절반(단면)이에요. 언제든 '내 정보'에서 고칠 수 있어요.</p>
        </>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      <div className="cta-bar">
        <button type="button" className="btn ghost" onClick={prev} disabled={idx === 0 && !onCancel}>
          {idx === 0 ? '닫기' : '이전'}
        </button>
        <button type="button" className="btn primary" onClick={next}>
          {step === 'summary' ? '저장하고 시작하기' : step === 'guide' ? '치수 입력하기' : step === 'detail' && !hasAny(profile.measurements) ? '건너뛰기' : '다음'}
        </button>
      </div>
    </section>
  )
}

function hasAny(m) {
  return Object.values(m || {}).some((v) => v !== '' && v != null)
}

// 입력값을 숫자로 정리하고 빈 치수는 제거. 단면 칸은 둘레(×2)로 바꿔 저장해요.
function normalize(p) {
  const measurements = {}
  for (const [k, v] of Object.entries(p.measurements || {})) {
    if (v !== '' && v != null && Number.isFinite(Number(v))) measurements[k] = fromSection(k, Number(v))
  }
  const { footWidth, ...rest } = p
  return {
    ...rest,
    ...(['narrow', 'normal', 'wide'].includes(footWidth) ? { footWidth } : {}),
    height: Number(p.height),
    weight: Number(p.weight),
    usual: {
      top: p.usual.top || '',
      bottom: p.usual.bottom ? Number(p.usual.bottom) : '',
    },
    measurements,
  }
}
