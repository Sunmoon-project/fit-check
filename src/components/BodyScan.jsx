// 사진·웹캠으로 체형 추정: 브라우저 안에서 MediaPipe Pose로 관절·윤곽을 찾고(사진은 보내지 않음), 내 키로 cm를 계산해요.
// 결과는 확인 후 '내 정보에 반영'을 눌러야 profile.photoBody로 저장되고, 그때부터 사이즈 추천과 합성 미리보기에 쓰여요.
import { useEffect, useState } from 'react'
import { estimateBody } from '../lib/bodyEstimate.js'
import { measureFromPose } from '../lib/photoBody.js'
import { detectPose, loadImage } from '../lib/poseRuntime.js'
import { PART_LABEL, toSection } from '../data/measurements.js'
import LiveCam from './LiveCam.jsx'

const PARTS = ['shoulder', 'chest', 'waist', 'hip', 'thigh', 'arm', 'leg']
// 보이는 부위만 표에 보여요: 상체만이면 어깨·가슴·팔길이, 하체만이면 허리·엉덩이·허벅지·다리길이
const SCOPE_PARTS = { upper: ['shoulder', 'chest', 'arm'], lower: ['waist', 'hip', 'thigh', 'leg'] }
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]
export default function BodyScan({ profile, photo, onPhoto, onProfile, onAnchors }) {
  const [state, setState] = useState({ status: 'idle', msg: '' }) // idle | loading | done | error
  const [scan, setScan] = useState(null) // { result, landmarks, photo }
  const [cam, setCam] = useState(false)
  const formula = profile ? estimateBody({ ...profile, photoBody: null, measurements: {} }).values : {}

  // 사진이 바뀌면 이전 결과는 맞지 않으니 지워요.
  useEffect(() => {
    if (scan && scan.photo !== photo) {
      setScan(null)
      onAnchors?.(null)
      setState({ status: 'idle', msg: '' })
    }
  }, [photo]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(src) {
    if (!src) return
    setState({ status: 'loading', msg: '체형 분석 모델을 불러오는 중이에요 (처음 한 번 약 9MB)…' })
    try {
      const img = await loadImage(src)
      setState({ status: 'loading', msg: '관절과 윤곽을 찾는 중이에요…' })
      const pose = await detectPose(img)
      const result = measureFromPose({ ...pose, heightCm: Number(profile?.height), formula })
      if (!result.ok) {
        setScan(null)
        onAnchors?.(null)
        return setState({ status: 'error', msg: result.reason })
      }
      setScan({ result, landmarks: pose.landmarks, photo: src })
      onAnchors?.(result.anchors)
      setState({ status: 'done', msg: '' })
    } catch {
      setState({ status: 'error', msg: '체형 분석 모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.' })
    }
  }

  function apply() {
    onProfile?.({ ...profile, photoBody: { ...scan.result.values, at: Date.now() } })
    setState({ status: 'done', msg: '내 정보에 반영했어요. 이제 사이즈 추천에 (사진 추정) 값으로 쓰여요.' })
  }

  function clear() {
    const { photoBody, ...rest } = profile
    onProfile?.(rest)
    setState({ status: scan ? 'done' : 'idle', msg: '사진 추정값을 지웠어요. 다시 키·몸무게 공식으로 추정해요.' })
  }

  const r = scan?.result
  return (
    <div className="card bodyscan">
      <div className="section-head">
        <h3>사진·캠으로 체형 추정</h3>
        {profile?.photoBody && <span className="tag-rough">반영됨</span>}
      </div>
      <p className="muted small">정면 사진에서 어깨너비·가슴·허리·엉덩이 단면(둘레의 절반)과 팔길이·다리길이를 대략 재요. 전신이 아니어도 돼요: 상체만 나오면 상체 치수만, 하체만 나오면 하체 치수만 재요. 사진은 이 브라우저 안에서만 분석하고 어디로도 보내지 않아요.</p>
      <div className="bs-actions">
        <button type="button" className="btn" disabled={!photo || state.status === 'loading'} onClick={() => run(photo)}>
          {photo ? '올린 사진으로 추정' : '아래에서 전신 사진을 먼저 올려 주세요'}
        </button>
        <button type="button" className="btn ghost" disabled={state.status === 'loading'} onClick={() => setCam(true)}>캠으로 찍기</button>
        {profile?.photoBody && <button type="button" className="btn text danger" onClick={clear}>사진 추정 지우기</button>}
      </div>
      {state.msg && <p className={`small ${state.status === 'error' ? 'error' : 'muted'} ${state.status === 'loading' ? 'bs-loading' : ''}`} role="status">{state.msg}</p>}

      {r && (
        <div className="bs-result">
          <div className="bs-photo">
            <img src={scan.photo} alt="체형을 추정한 사진" />
            <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
              {BONES.map(([a, b]) => (
                <line key={`${a}-${b}`} pathLength={1} x1={scan.landmarks[a].x} y1={scan.landmarks[a].y} x2={scan.landmarks[b].x} y2={scan.landmarks[b].y} />
              ))}
              <line className="bs-sh" pathLength={1} x1={r.anchors.shoulderL.x} y1={r.anchors.shoulderL.y} x2={r.anchors.shoulderR.x} y2={r.anchors.shoulderR.y} />
            </svg>
          </div>
          <div>
            <table className="bs-table">
              <thead><tr><th>부위</th><th>사진에서 잰 값</th><th>키·몸무게 공식</th><th>반영할 값</th></tr></thead>
              <tbody>
                {(SCOPE_PARTS[r.scope] || PARTS).map((k) => (
                  <tr key={k}>
                    <th>{PART_LABEL[k]}</th>
                    <td>{r.raw[k] != null ? `${toSection(k, r.raw[k])}cm` : '-'}</td>
                    <td>{formula[k] != null ? `${toSection(k, formula[k])}cm` : '-'}</td>
                    <td><b>{r.values[k] != null ? `${toSection(k, r.values[k])}cm` : '-'}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {r.warnings.map((w) => <p key={w} className="small bs-warn">{w}</p>)}
            <p className="muted small">옷 두께나 자세에 따라 ±2~3cm(단면) 오차가 날 수 있어요. 직접 잰 치수가 있으면 그 값을 써요.</p>
            <button type="button" className="btn primary block" onClick={apply}>내 정보에 반영</button>
          </div>
        </div>
      )}

      {cam && (
        <LiveCam
          onClose={() => setCam(false)}
          onShot={async (url) => {
            setCam(false)
            onPhoto?.(url)
            run(url)
            return null
          }}
        />
      )}
    </div>
  )
}
