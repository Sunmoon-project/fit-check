import { useMemo, useState } from 'react'
import { fitRationale } from '../lib/fitEngine.js'
import { garmentKind } from '../lib/garmentKind.js'

// 사이즈 추천 근거: 선호 핏 목표 vs 실제 여유분(부위별 표), 옆 사이즈 비교, 그리고 내 몸 윤곽 위에 옷 윤곽을 겹친 실루엣 그림.
// 그림은 사이즈표 실측과 내 치수로 그린 도식이에요 (둘레는 펼친 폭 = 둘레÷2로 그려요). 실제 사진이 아니에요.
const STATUS_TEXT = { good: '원하는 핏', tighter: '더 붙음', looser: '더 남음' }
const sign = (n) => `${n > 0 ? '+' : ''}${n}`

export default function FitWhy({ result, profile, calibration, labelOf = (s) => s, category, name = '' }) {
  const perSize = result.perSize || []
  const [shown, setShown] = useState(result.recommendedSize)
  const preferredFit = profile?.preferredFit || 'regular'
  const why = useMemo(
    () => fitRationale({ perSize, size: result.recommendedSize, preferredFit, calibration, label: labelOf }),
    [perSize, result.recommendedSize, preferredFit, calibration, labelOf],
  )
  const view = useMemo(
    () => (shown === result.recommendedSize ? why : fitRationale({ perSize, size: shown, preferredFit, calibration, label: labelOf })),
    [why, perSize, shown, result.recommendedSize, preferredFit, calibration, labelOf],
  )
  if (!why || category === 'shoes') return null

  return (
    <div className="card fit-why tone-reco">
      <div className="section-head">
        <h3>왜 {why.label} 사이즈인가요?</h3>
        <span className="count-badge">{why.fitName} 기준</span>
      </div>
      {why.lines.map((t) => <p key={t} className="fit-why-line">{t}</p>)}

      <div className="table-scroll">
        <table className="fit-why-table">
          <thead>
            <tr><th>부위</th><th>내 몸</th><th>옷 {why.label}</th><th>여유</th><th>목표</th><th>결과</th></tr>
          </thead>
          <tbody>
            {why.parts.map((p) => (
              <tr key={p.part}>
                <th scope="row">{p.label}</th>
                <td>{p.body}{p.isLength ? <small> 표준</small> : ''}</td>
                <td>{p.garment}</td>
                <td className={`v-${p.key}`}>{sign(p.ease)}</td>
                <td>{!p.range ? sign(p.target) : p.range[1] === Infinity ? `${sign(p.range[0])} 이상` : `${sign(p.range[0])}~${sign(p.range[1])}`}</td>
                <td><span className={`fw-status ${p.status}`}>{STATUS_TEXT[p.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">단위 cm. 가슴·허리·엉덩이·허벅지는 단면(둘레의 절반)이에요. 여유 = 옷 − 내 몸, 목표 = {why.fitName}으로 입을 때 알맞은 여유예요. 기장은 키로 계산한 표준 기장과 비교했어요.</p>

      {why.neighbors.length > 0 && (
        <ul className="fit-why-near">
          {why.neighbors.map((n) => (
            <li key={n.size}>
              <strong>{n.dir === 'smaller' ? '한 치수 작은' : '한 치수 큰'} {n.label}</strong>
              <span>{n.text}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="fit-why-figure">
        <div className="size-tabs" role="tablist" aria-label="실루엣으로 볼 사이즈">
          {perSize.map((p) => (
            <button key={p.size} type="button" role="tab" aria-selected={p.size === shown} className={`size-tab ${p.size === shown ? 'active' : ''}`} onClick={() => setShown(p.size)}>
              {labelOf(p.size)}
              {p.size === result.recommendedSize && <span className="tab-badge">추천</span>}
            </button>
          ))}
        </div>
        {view && <Silhouette parts={view.parts} body={result.bodyValues || {}} height={profile?.height} category={category} name={name} label={view.label} />}
        <p className="muted small">연한 마네킹은 내 몸, 색칠한 부분은 {view?.label} 옷이에요. 사이즈표 실측으로 그린 그림이라 원단·디자인 차이는 반영되지 않아요.</p>
      </div>
    </div>
  )
}

// 앞모습 도식. 상의는 어깨·가슴·기장·소매, 하의는 허리·엉덩이·허벅지·기장을 그려요.
function Silhouette({ parts, body, height, category, name, label }) {
  // 모양은 둘레(calc)로 그리고, 글(여유)은 단면으로 보여줘요.
  const by = Object.fromEntries(parts.map((p) => [p.part, { ...p, body: p.calc?.body ?? p.body, garment: p.calc?.garment ?? p.garment }]))
  const bottom = category === 'bottom'
  const k = 3 // 1cm = 3px
  const kind = garmentKind(name, category)
  const notes = parts.filter((p) => !p.isLength || p.status !== 'good').map((p) => `${p.label} ${sign(p.ease)}cm`)
  const aria = `${label} 실루엣: ${notes.join(', ')}`
  // 긴 아우터·원피스도 잘리지 않게 옷 길이에 맞춰 그림 높이를 늘려요.
  const length = by.topLength || by.outerLength || by.dressLength
  // 바지는 기장(0.8배)에 맞춰요.
  const height_ = bottom ? Math.max(290, Math.max(by.inseam?.garment || 0, by.inseam?.body || 0, (height || 172) * 0.58) * k * 0.8 + 75) : Math.max(290, Math.max(length?.garment || 0, length?.body || 0) * k + 90)
  return (
    <svg className="fit-sil" viewBox={`-150 -48 300 ${height_}`} role="img" aria-label={aria}>
      {bottom ? <Pants by={by} body={body} height={height} k={k} kind={kind} /> : <Top by={by} body={body} height={height} k={k} kind={kind} />}
    </svg>
  )
}

const num = (...v) => v.find((x) => typeof x === 'number' && Number.isFinite(x))

// 꼭짓점 목록을 모서리를 둥글린 부드러운 윤곽(path d)으로 바꿔요.
function rounded(pts, r) {
  const n = pts.length
  const at = (i) => pts[(i + n) % n]
  const toward = (a, b, d) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const t = Math.min(d, L / 2) / L
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }
  let d = ''
  for (let i = 0; i < n; i++) {
    const p = at(i)
    const a = toward(p, at(i - 1), r)
    const b = toward(p, at(i + 1), r)
    d += `${i ? 'L' : 'M'} ${a[0].toFixed(1)} ${a[1].toFixed(1)} Q ${p[0].toFixed(1)} ${p[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)} `
  }
  return `${d}Z`
}
const mirror = (half) => [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])]
const tint = (status) => (status === 'tighter' ? 's-tighter' : status === 'looser' ? 's-looser' : 's-good')

function Defs() {
  return (
    <defs>
      <linearGradient id="silBody" x1="0" x2="1">
        <stop offset="0" stopColor="#ece8dc" /><stop offset=".5" stopColor="#f6f3ea" /><stop offset="1" stopColor="#e6e1d3" />
      </linearGradient>
    </defs>
  )
}

function Top({ by, body, height, k, kind }) {
  const lengthPart = by.topLength || by.outerLength || by.dressLength
  const bShoulder = num(by.shoulder?.body, body.shoulder, 44)
  const bChest = num(by.chest?.body, body.chest, 96)
  const bWaist = num(body.waist, bChest - 12)
  const bLen = num(lengthPart?.body, (height || 172) * 0.39)
  const gChest = num(by.chest?.garment, bChest + 10)
  // 사이즈표에 어깨너비가 없으면 가슴 단면×0.9로 어림해요(소매길이 환산과 같은 가정).
  const gShoulder = num(by.shoulder?.garment, Math.max(bShoulder + 2, (gChest / 2) * 0.9))
  const gLen = num(lengthPart?.garment, bLen)
  const short = kind.short || (!['jacket', 'coat', 'hoodie', 'sweat'].includes(kind.type) && typeof by.arm?.garment !== 'number')
  const sleeve = short ? 20 : num(by.arm?.garment, body.arm, 60)
  const s = (cm) => cm * k
  // 몸: 어깨선 y=0, 가슴 y=22cm, 허리, 엉덩이까지 부드럽게. 팔은 굵은 둥근 선으로 어깨 끝에서 내려와요.
  const bx = s(bShoulder / 2), cx = s(bChest / 4), wx = s(bWaist / 4)
  const hx = Math.max(cx * 0.98, wx + s(3))
  const torso = rounded(mirror([[s(6), -s(2)], [bx, s(2)], [cx, s(22)], [wx, s(bLen * 0.72)], [hx, s(bLen + 8)]]), s(4))
  const armLen = s(num(body.arm, 60))
  const arm = (dir) => `M ${dir * (bx - s(1.5))} ${s(4)} L ${dir * (bx + s(5))} ${s(4) + armLen * 0.92}`
  // 옷: 소매를 먼저, 몸판을 그 위에 그려요(몸판 가장자리가 진동선이 돼요). 모양은 옷 종류(kind)를 따라요.
  const { type, hood, puffer, sleeveless } = kind
  const gx = s(gShoulder / 2), gcx = s(gChest / 4), drop = s(2.2), pit = s(22), hem = s(gLen)
  const neck = s(type === 'jacket' || type === 'coat' ? 8.5 : 7.5), top = -s(1.2)
  const cuff = s(short ? 12 : 8.5)
  const len = s(sleeve)
  // 소매는 어깨 끝에서 내려가되, 소맷부리 안쪽이 몸판 밖에 남을 만큼은 벌어져요.
  const sx = Math.min(0.85, Math.max(Math.sin(short ? 0.62 : 0.2), (gcx + s(2) + cuff - gx) / len))
  const sy = Math.sqrt(1 - sx * sx)
  const wrist = [gx + sx * len, drop + sy * len]
  const inner = [wrist[0] - cuff * sy, wrist[1] + cuff * sx]
  const f = (d, [x, y]) => `${(d * x).toFixed(1)} ${y.toFixed(1)}`
  const mid = [(gx + wrist[0]) / 2 + s(short ? 0.6 : 2.4), (drop + wrist[1]) / 2 - s(1)]
  const sleevePath = (d) => `M ${f(d, [gx, drop])} Q ${f(d, mid)} ${f(d, wrist)} L ${f(d, inner)} L ${f(d, [gcx - s(0.5), pit])} L ${f(d, [gx - s(4), pit * 0.6])} Z`
  // 소맷부리 선: 점퍼·후드·맨투맨은 시보리(넓은 띠), 나머지는 박음선
  const ribbed = ['jacket', 'hoodie', 'sweat'].includes(type) && !short
  const up = (p, cm) => [p[0] - sx * s(cm), p[1] - sy * s(cm)]
  const cuffLine = (d) => `M ${f(d, up(wrist, ribbed ? 4 : 1.8))} L ${f(d, up(inner, ribbed ? 4 : 1.8))}`
  const ribs = (d) => [0.25, 0.5, 0.75].map((t) => { const p = [wrist[0] + (inner[0] - wrist[0]) * t, wrist[1] + (inner[1] - wrist[1]) * t]; return `M ${f(d, p)} L ${f(d, up(p, 4))}` }).join(' ')
  const hw = type === 'dress' ? gcx * 1.28 : ribbed ? gcx * 0.94 : gcx * 1.01
  const half = (d) => [f(d, [gx, drop]), `${f(d, [gcx * 0.9, pit * 0.55])} ${f(d, [gcx, pit])}`]
  const waistX = type === 'dress' || type === 'coat' ? gcx * 0.9 : gcx * 0.99
  const side = (d) => `Q ${f(d, [waistX, (pit + hem) / 2])} ${f(d, [hw, hem])}`
  const garment = [
    `M ${f(-1, [neck, top])} Q 0 ${(top + s(1)).toFixed(1)} ${f(1, [neck, top])}`,
    `Q ${f(1, [gx * 0.75, top + s(0.6)])} ${half(1)[0]} Q ${half(1)[1]}`,
    `${side(1)} Q 0 ${(hem + s(type === 'dress' || type === 'shirt' ? 4 : 1.6)).toFixed(1)} ${f(-1, [hw, hem])}`,
    `Q ${f(-1, [waistX, (pit + hem) / 2])} ${f(-1, [gcx, pit])} Q ${f(-1, [gcx * 0.9, pit * 0.55])} ${f(-1, [gx, drop])}`,
    `Q ${f(-1, [gx * 0.75, top + s(0.6)])} ${f(-1, [neck, top])} Z`,
  ].join(' ')
  const n = neck
  const crew = `M ${-n} ${top} Q 0 ${s(7)} ${n} ${top} M ${-n - s(1.4)} ${top + s(0.3)} Q 0 ${s(9.4)} ${n + s(1.4)} ${top + s(0.3)}`
  const lines = []
  if (type === 'tee' || type === 'sweat' || type === 'dress') lines.push(crew)
  if (type === 'jacket') {
    // 점퍼: 세운 깃 + 브이 라인 + 가운데 지퍼
    lines.push(`M ${-n} ${top} Q ${-n * 0.8} ${s(7)} 0 ${s(8)} Q ${n * 0.8} ${s(7)} ${n} ${top} M ${-n * 0.75} ${top - s(0.4)} L 0 ${s(8)} L ${n * 0.75} ${top - s(0.4)} M 0 ${s(8)} L 0 ${hem + s(0.8)}`)
    for (const d of [-1, 1]) lines.push(`M ${d * gcx * 0.7} ${hem * 0.62} L ${d * gcx * 0.5} ${hem * 0.76}`)
  }
  if (type === 'coat') {
    lines.push(`M ${-n} ${top} L ${-s(2)} ${s(24)} L 0 ${s(27)} L ${s(2)} ${s(24)} L ${n} ${top} M ${-n} ${top} L ${-n - s(5)} ${s(8)} L ${-n - s(1)} ${s(10)} L ${-s(2)} ${s(24)} M ${n} ${top} L ${n + s(5)} ${s(8)} L ${n + s(1)} ${s(10)} L ${s(2)} ${s(24)} M 0 ${s(27)} L 0 ${hem + s(0.8)}`)
    for (const d of [-1, 1]) lines.push(`M ${d * gcx * 0.72} ${hem * 0.6} L ${d * gcx * 0.55} ${hem * 0.72}`)
  }
  if (type === 'shirt') lines.push(`M ${-n} ${top} L ${-s(6)} ${s(7)} L 0 ${s(3)} L ${s(6)} ${s(7)} L ${n} ${top} M ${-n} ${top} Q 0 ${s(3.5)} ${n} ${top} M ${-s(1.6)} ${s(4)} L ${-s(1.6)} ${hem + s(2)} M ${s(1.6)} ${s(4)} L ${s(1.6)} ${hem + s(2)}`)
  if (type === 'hoodie') {
    lines.push(`M ${-n} ${top} Q 0 ${s(12)} ${n} ${top} M ${-s(2.5)} ${s(7)} L ${-s(3)} ${s(19)} M ${s(2.5)} ${s(7)} L ${s(3)} ${s(19)}`)
    lines.push(`M ${-gcx * 0.5} ${hem * 0.62} L ${gcx * 0.5} ${hem * 0.62} L ${gcx * 0.72} ${hem - s(6)} L ${-gcx * 0.72} ${hem - s(6)} Z`)
  }
  if (type === 'dress') lines.push(`M ${-waistX * 0.98} ${hem * 0.42} Q 0 ${hem * 0.42 + s(2)} ${waistX * 0.98} ${hem * 0.42}`)
  lines.push(ribbed ? `M ${-hw} ${hem - s(4.5)} Q 0 ${hem - s(3)} ${hw} ${hem - s(4.5)}` : `M ${-hw * 0.98} ${hem - s(1.8)} Q 0 ${hem} ${hw * 0.98} ${hem - s(1.8)}`)
  const quilt = puffer ? [0.3, 0.46, 0.62, 0.78].map((t) => `M ${-waistX} ${hem * t} Q 0 ${hem * t + s(2)} ${waistX} ${hem * t}`).join(' ') : ''
  const buttons = type === 'shirt' ? [0.18, 0.34, 0.5, 0.66, 0.82] : type === 'coat' ? [0.42, 0.56, 0.7] : []
  const ease = num(by.chest?.ease, 0)
  const folds = puffer ? 0 : Math.max(0, Math.min(1, (ease - 4) / 8)) // 넉넉할수록 옆구리 주름이 보여요
  const status = by.chest?.status
  return (
    <g>
      <Defs />
      <path className="sil-arm" d={arm(-1)} />
      <path className="sil-arm" d={arm(1)} />
      <path className="sil-torso" d={torso} />
      {hood && ( // 후드는 머리 뒤에 놓여요
        <g className={`sil-wear ${tint(status)}`}>
          <path className="sil-garment" d={`M ${-n - s(1)} ${s(1)} C ${-n - s(10)} ${-s(19)} ${n + s(10)} ${-s(19)} ${n + s(1)} ${s(1)} Z`} />
        </g>
      )}
      <ellipse className="sil-head" cx="0" cy={-s(8.5)} rx={s(5.2)} ry={s(6.2)} />
      <rect className="sil-head" x={-s(2.4)} y={-s(5)} width={s(4.8)} height={s(4)} rx={s(1.5)} />
      <g className={`sil-wear ${tint(status)}`}>
        {!sleeveless && [-1, 1].map((d) => (
          <g key={d}>
            <path className="sil-garment" d={sleevePath(d)} />
            <path className="sil-seam" d={cuffLine(d)} />
            {ribbed && <path className="sil-seam thin" d={ribs(d)} />}
          </g>
        ))}
        <path className="sil-garment" d={garment} />
        {quilt && <path className="sil-seam thin" d={quilt} />}
        {lines.map((d) => <path key={d} className="sil-seam" d={d} />)}
        {buttons.map((t) => <circle key={t} className="sil-button" cx={type === 'coat' ? s(3.2) : 0} cy={hem * t} r={s(0.8)} />)}
      </g>
      {folds > 0.05 && [-1, 1].map((d) => (
        <path key={d} className="sil-fold" style={{ opacity: 0.25 + folds * 0.5 }} d={`M ${d * gcx * 0.82} ${s(27)} q ${-d * s(3)} ${s(8)} ${-d * s(1)} ${s(15)}`} />
      ))}
      <Dim y={drop - 7} x1={-gx} x2={gx} text={by.shoulder ? `어깨 ${sign(by.shoulder.ease)}` : ''} />
      <Dim y={pit} x1={-gcx} x2={gcx} text={by.chest ? `가슴 ${sign(by.chest.ease)}` : ''} />
      {lengthPart && <text className="sil-note" x="0" y={hem + s(7)} textAnchor="middle">{`기장 ${sign(lengthPart.ease)}`}</text>}
    </g>
  )
}

function Pants({ by, body, height, k, kind }) {
  const s = (cm) => cm * k
  const bWaist = num(by.waist?.body, body.waist, 80)
  const bHip = num(by.hip?.body, body.hip, 96)
  const bThigh = num(by.thigh?.body, body.thigh, 56)
  const bLen = num(by.inseam?.body, (height || 172) * 0.58)
  const gWaist = num(by.waist?.garment, bWaist + 6)
  const gHip = num(by.hip?.garment, bHip + 8)
  const gThigh = num(by.thigh?.garment, bThigh + 6)
  const skirt = kind.type === 'skirt'
  const gLen = num(by.inseam?.garment, kind.short ? bLen * 0.48 : skirt ? bLen * 0.55 : bLen)
  const L = (cm) => s(cm) * 0.8 // 그림 높이를 맞추려고 기장은 0.8배로 줄여 그려요
  const crotch = s(26)
  // 앞모습 윤곽: 허리 → 엉덩이 → 허벅지 → 무릎 → 밑단 → 가랑이. 다리 폭은 허벅지 단면, 밑단은 허벅지의 일부예요.
  const outline = (waist, hip, thigh, len, hemRatio, kneeRatio) => {
    const W = s(waist / 4), H = s(hip / 4)
    const leg = Math.min(s(thigh / 2) * 0.9, H - 2)
    const end = Math.max(L(len), crotch + s(6))
    const knee = Math.max(crotch + s(3), Math.min(L(len) * 0.55, end - s(3)))
    const outHem = H - leg * (1 - hemRatio) * 0.5
    const inHem = outHem - leg * hemRatio
    const outKnee = H - leg * (1 - kneeRatio) * 0.3
    const inKnee = outKnee - leg * kneeRatio
    const inner = Math.max(H - leg, 2)
    const half = [[W, 0], [H, s(14)], [H, crotch], [outKnee, knee], [outHem, end], [inHem, end], [inKnee, knee], [inner, crotch + 3]]
    return rounded([...half, [0, crotch - 3], ...half.slice().reverse().map(([x, y]) => [-x, y])], s(2.5))
  }
  const gW = s(gWaist / 4)
  const hipH = s(gHip / 4)
  const hemY = Math.max(L(gLen), skirt ? s(20) : crotch + s(6))
  const garment = skirt
    ? rounded([[gW, 0], [hipH, s(14)], [hipH * 1.18, hemY], [-hipH * 1.18, hemY], [-hipH, s(14)], [-gW, 0]], s(2.5))
    : outline(gWaist, gHip, gThigh, gLen, 0.72, 0.85)
  const bodyPath = outline(bWaist, bHip, bThigh, bLen, 0.5, 0.62)
  const band = s(3.5)
  const loops = [-0.62, 0.62].map((t) => `M ${gW * t} 0 L ${gW * t} ${band + s(0.8)}`).join(' ')
  const seams = [`M ${-gW * 1.02} ${band} L ${gW * 1.02} ${band}`, loops]
  if (!skirt) {
    seams.push(`M 0 ${band} L 0 ${crotch - 3}`, `M ${s(3.5)} ${band} L ${s(3.5)} ${crotch - s(8)} Q ${s(3.2)} ${crotch - s(5)} 0 ${crotch - s(4)}`)
    for (const d of [-1, 1]) seams.push(`M ${d * gW * 0.55} ${band} Q ${d * gW * 0.62} ${s(11)} ${d * (gW + (hipH - gW) * 0.7)} ${s(12)}`)
  } else seams.push(`M ${-hipH * 1.14} ${hemY - s(2)} L ${hipH * 1.14} ${hemY - s(2)}`)
  return (
    <g>
      <Defs />
      <path className="sil-torso" d={bodyPath} />
      <g className={`sil-wear ${tint(by.hip?.status || by.waist?.status)}`}>
        <path className="sil-garment" d={garment} />
        {seams.map((d) => <path key={d} className="sil-seam" d={d} />)}
        <circle className="sil-button" cx="0" cy={band / 2} r={s(0.8)} />
      </g>
      <Dim y={-6} x1={-gW} x2={gW} text={by.waist ? `허리 ${sign(by.waist.ease)}` : ''} />
      <Dim y={s(14)} x1={-hipH} x2={hipH} text={by.hip ? `엉덩이 ${sign(by.hip.ease)}` : ''} />
      {by.thigh && <text className="sil-note" x={hipH + 8} y={s(34)}>{`허벅지 ${sign(by.thigh.ease)}`}</text>}
      {by.inseam && <text className="sil-note" x={hipH + 8} y={hemY - 2}>{`기장 ${sign(by.inseam.ease)}`}</text>}
    </g>
  )
}

function Dim({ y, x1, x2, text }) {
  if (!text) return null
  return (
    <g className="sil-dim">
      <line x1={x1} x2={x2} y1={y} y2={y} />
      <line x1={x1} x2={x1} y1={y - 4} y2={y + 4} />
      <line x1={x2} x2={x2} y1={y - 4} y2={y + 4} />
      <text x={x2 + 8} y={y + 4}>{text}</text>
    </g>
  )
}
