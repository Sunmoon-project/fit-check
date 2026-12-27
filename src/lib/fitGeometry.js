// 입어 보기 1단계-A: 사이즈표 실측(cm) + 내 몸 값(cm) + 사진 속 관절(px) + 축척(cm/px)
// → 그 사이즈 옷이 내 사진에서 차지할 윤곽(사진 픽셀 좌표)과 부위별 차이(cm, 남음/모자람). 순수 함수예요.
// 범위: 상의·아우터, 정면 사진. 외부 AI를 부르지 않고, 화면에 점선 윤곽과 '기장 +6cm' 같은 라벨을 그리는 데 써요.
// 정확도는 아직 검증 전이에요. 아래 GEOMETRY 상수는 모두 근거가 약한 휴리스틱이고, 시험 세트(설계 3-5절)로 보정할 예정이에요.
// 좌우(L/R)는 사진 왼쪽/오른쪽이에요(관절 이름의 좌우와 다를 수 있어요).
import { garmentKind, noLongSleeve } from './garmentKind.js'
import { partVerdicts, LAYER_ALLOWANCE } from './fitEngine.js'
import { visibleWidthCm, SHOULDER_K } from './photoBody.js'
import { toSection } from '../data/measurements.js'

export const FIT_CATEGORIES = ['top', 'outer']

// 휴리스틱, 시험 세트로 보정 예정 (실측 검증 없음)
export const GEOMETRY = Object.freeze({
  // 둘레 여유 1cm가 정면에서 보이는 폭을 늘리는 양(cm). 앞판만 펴지면 0.5, 몸처럼 타원으로 부풀면 약 0.34라 그 사이로 잡았어요.
  WIDTH_PER_EASE: 0.4,
  // 어깨 솔기는 어깨 관절보다 조금 위(어깨뼈 끝)에 와요 (cm)
  SEAM_RISE_CM: 2,
  // 옷 어깨가 몸보다 넓으면(드롭 숄더) 남는 어깨(한쪽 cm)의 이만큼이 팔을 따라 아래로 내려와요
  DROP_K: 0.6,
  // 겨드랑이 높이: 어깨선(0)~골반 관절선(1) 사이 상대 높이
  ARMPIT_BAND: 0.22,
  // 앞 목선이 목 옆점보다 내려오는 깊이 (cm, 라운드넥 기준)
  NECK_DROP_CM: 8,
  // 소매통을 모를 때 그림에만 쓰는 소매 폭(cm). 치수 비교에는 쓰지 않아요
  SLEEVE_W_CM: 17,
  // 소매 끝 폭 ÷ 소매통 폭 (소매단을 모를 때). 반팔은 거의 그대로예요
  SLEEVE_TAPER: 0.8,
  SHORT_TAPER: 0.95,
  // 밑단 둘레가 가슴보다 작아도 밑단 폭은 가슴 폭의 이 비율 밑으로 줄이지 않아요
  HEM_MIN: 0.85,
  // 반팔인데 소매가 이보다 길면(사이즈표의 화장·긴팔 값으로 보여요) 반팔 소매 길이로 쓰지 않아요 (cm)
  SHORT_SLEEVE_MAX_CM: 35,
  // 총장도 표준 기장도 모를 때 밑단 높이: 어깨선(0)~골반 관절선(1) 기준
  HEM_FALLBACK_BAND: 1.2,
  // 목 옆점을 못 받았을 때: 어깨 관절 거리 대비 목 밑 절반 폭·높이 (photoBody NECK_HALF·NECK_RISE를 평균 체형 어깨로 나눈 값)
  NECK_FALLBACK: { half: 0.2, rise: 0.185 },
  // 가슴 둘레를 전혀 모를 때 몸 폭 ≈ 어깨 관절 거리 × 0.95 (photoBody가 팔에 가린 가슴을 짐작할 때와 같은 값)
  CHEST_FROM_JOINTS: 0.95,
})

// 부위 이름은 옆의 부위별 핏 칩(fitEngine PART_NAME)과 같게 써요. 가슴 차이도 기존 비교 표처럼 단면(둘레의 절반) cm로 보여요.
const NAME = { shoulder: '어깨', chest: '가슴', length: '총장', arm: '팔길이' }
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const num = (v) => (isNum(v) && v > 0 ? v : null)
const okPt = (p) => !!p && isNum(p.x) && isNum(p.y)
const r1 = (v) => Math.round(v * 10) / 10
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const byX = (a, b) => a.x - b.x
const fmt = (ease) => `${ease > 0 ? '+' : ease < 0 ? '−' : '±'}${Math.abs(r1(ease))}cm`
const fail = (reason) => ({ ok: false, reason })

// 선분 ab와 cd가 서로 가로지르는지
const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
const segmentsCross = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0

// 꺾은선(poly)을 따라 dist(px)만큼 간 점과 그 자리의 진행 방향(단위 벡터). 끝을 넘으면 마지막 방향으로 이어서 가요.
function pointAlong(poly, dist) {
  let left = dist
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i]
    const b = poly[i + 1]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (!(len > 0)) continue
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }
    if (left <= len || i === poly.length - 2) return { p: { x: a.x + dir.x * left, y: a.y + dir.y * left }, dir }
    left -= len
  }
  return null
}

/**
 * measures: 한 사이즈의 실측 (sizeChart.measures[사이즈], cm. 가슴은 둘레)
 * body: 내 몸 값 (bodyValuesForProfile(...).values: 어깨 너비·가슴 둘레·팔길이·표준 기장, 아우터면 layer)
 * verdicts: 이 사이즈의 부위별 판정(partVerdicts 결과). 주면 라벨의 숫자·색이 옆의 표·칩과 같은 판정을 써요. 안 주면 여기서 계산해요
 * joints: photoBody.measureFromPose의 joints (사진 픽셀), cmPerPx: 같은 결과의 cmPerPx
 * @returns {{ ok: true, outline, paths, parts, deltas, labels, missing, approx, kind, shortSleeve } | { ok: false, reason }}
 */
export function fitOutline({ measures, body = {}, verdicts: judged = null, joints, cmPerPx, category = 'top', name = '' } = {}) {
  if (!FIT_CATEGORIES.includes(category)) return fail('핏 윤곽은 상의·아우터만 그려요.')
  if (!(isNum(cmPerPx) && cmPerPx > 0)) return fail('사진 축척을 몰라 윤곽을 그리지 못했어요.')
  const j = joints || {}
  if (![j.shoulderL, j.shoulderR, j.hipL, j.hipR].every(okPt)) return fail('어깨와 골반이 보이는 정면 사진이 필요해요.')
  const m = measures || {}
  body = body || {}
  const lengthKey = category === 'outer' ? (num(m.outerLength) ? 'outerLength' : 'topLength') : num(m.topLength) ? 'topLength' : 'outerLength'
  const g = { shoulder: num(m.shoulder), chest: num(m.chest), length: num(m[lengthKey]), arm: num(m.arm) }
  const kind = garmentKind(name, category)
  const sleeveless = !!kind.sleeveless
  const noSleeveCompare = noLongSleeve(name, category) // 반팔·민소매: 팔길이와 비교하지 않아요 (fitEngine과 같은 규칙)
  const shortSleeve = noSleeveCompare && !sleeveless
  if (shortSleeve && !(g.arm <= GEOMETRY.SHORT_SLEEVE_MAX_CM && g.arm)) g.arm = num(m.sleeveLength) // 페이지에서 읽은 반팔 소매(40cm 미만)는 sleeveLength에 있어요
  if (!g.shoulder && !g.chest && !g.length && !(g.arm && !sleeveless)) return fail('이 사이즈의 실측(어깨·가슴·총장·소매)이 사이즈표에 없어요.')

  // 부위별 판정은 기존 핏 엔진(partVerdicts)과 같은 기준·색을 써요.
  const bodyV = { ...body, ...(noSleeveCompare ? { noSleeve: true } : {}) }
  const verdicts = Object.fromEntries((judged || partVerdicts(bodyV, m, category)).map((v) => [v.part, v]))
  const layer = category === 'outer' ? body.layer || LAYER_ALLOWANCE.jacket : {}

  const px = (cm) => cm / cmPerPx
  const [sl, sr] = [j.shoulderL, j.shoulderR].sort(byX)
  const [hl, hr] = [j.hipL, j.hipR].sort(byX)
  const shC = mid(sl, sr)
  const hipC = mid(hl, hr)
  const torso = hipC.y - shC.y
  if (!(torso > 0)) return fail('어깨가 골반보다 아래에 있어요. 똑바로 선 정면 사진으로 해 주세요.')
  const jointSpan = Math.hypot(sr.x - sl.x, sr.y - sl.y)
  // 몸 가운데 선: 어깨 가운데 → 골반 가운데 (몸이 조금 기울어도 따라가요)
  const cx = (y) => shC.x + ((hipC.x - shC.x) * (y - shC.y)) / torso
  const approx = []

  // 목 옆점 (총장의 시작점)
  let necks = [j.neckL, j.neckR].filter(okPt).sort(byX)
  if (necks.length < 2) {
    const { half, rise } = GEOMETRY.NECK_FALLBACK
    necks = [{ x: shC.x - jointSpan * half, y: shC.y - jointSpan * rise }, { x: shC.x + jointSpan * half, y: shC.y - jointSpan * rise }]
    approx.push('neck')
  }
  const [nl, nr] = necks
  const neckY = (nl.y + nr.y) / 2
  const neckFront = { x: cx(neckY), y: neckY + px(GEOMETRY.NECK_DROP_CM) }

  // 어깨: 몸보다 좁으면 몸(아우터는 안에 입을 옷까지) 폭에서 멈추고 '끼일 수 있음'으로만 알려요. 넓으면 남는 만큼 팔 쪽으로 내려와요.
  const bS = num(body.shoulder)
  const bodySh = bS ?? jointSpan * cmPerPx * SHOULDER_K
  const roomSh = bodySh + (layer.shoulder || 0)
  const shoulderCm = g.shoulder ? Math.max(g.shoulder, roomSh) : roomSh
  const dropCm = g.shoulder ? Math.max(0, (g.shoulder - roomSh) / 2) : 0
  if (!g.shoulder) approx.push('shoulder')
  const seamAt = (side, s) => ({ x: cx(shC.y) + side * px(shoulderCm / 2), y: s.y - px(GEOMETRY.SEAM_RISE_CM) + px(dropCm) * GEOMETRY.DROP_K })
  const seamL = seamAt(-1, sl)
  const seamR = seamAt(1, sr)

  // 몸판 폭: 몸이 정면에서 보이는 폭 + 둘레 여유 × WIDTH_PER_EASE. 몸(아우터는 겹쳐 입을 옷 포함)보다 좁게는 그리지 않아요.
  const bC = num(body.chest)
  const bodyW = bC ? visibleWidthCm(bC) : g.chest ? visibleWidthCm(g.chest) : jointSpan * cmPerPx * GEOMETRY.CHEST_FROM_JOINTS
  const floorW = bC ? bodyW + (layer.chest || 0) * GEOMETRY.WIDTH_PER_EASE : bodyW
  const garmentW = g.chest && bC ? bodyW + (g.chest - bC) * GEOMETRY.WIDTH_PER_EASE : floorW
  const chestW = Math.max(garmentW, floorW)
  if (!g.chest) approx.push('chest')
  const hem = num(m.hem)
  const hemW = hem && g.chest ? Math.max(chestW * GEOMETRY.HEM_MIN, chestW + (hem - g.chest) * GEOMETRY.WIDTH_PER_EASE) : chestW

  // 밑단: 목 옆점 + 총장. 총장을 모르면 표준 기장(키 비율)으로 자리만 잡고 밑단 선은 그리지 않아요.
  const lengthCm = g.length ?? num(body[lengthKey])
  const hemY = lengthCm ? neckY + px(lengthCm) : shC.y + torso * GEOMETRY.HEM_FALLBACK_BAND
  if (!g.length) approx.push('length')
  const armpitY = Math.min(shC.y + torso * GEOMETRY.ARMPIT_BAND + px(dropCm) * GEOMETRY.DROP_K, (seamL.y + hemY) / 2)
  const armpitL = { x: cx(armpitY) - px(chestW / 2), y: armpitY }
  const armpitR = { x: cx(armpitY) + px(chestW / 2), y: armpitY }
  const hemL = { x: cx(hemY) - px(hemW / 2), y: hemY }
  const hemR = { x: cx(hemY) + px(hemW / 2), y: hemY }

  // 소매: 어깨 관절 → 팔꿈치 → 손목 선을 따라 (드롭 숄더로 내려온 만큼 + 소매 길이). 손목을 넘으면 손 쪽으로 이어요.
  const arms = [[j.shoulderL, j.elbowL, j.wristL], [j.shoulderR, j.elbowR, j.wristR]].sort((a, b) => a[0].x - b[0].x)
  const sleeves = [null, null]
  let armHidden = false
  if (!sleeveless && g.arm) {
    const topW = num(m.sleeveWidth) ? m.sleeveWidth / 2 : GEOMETRY.SLEEVE_W_CM
    const endW = num(m.sleeveHem) && !shortSleeve ? m.sleeveHem / 2 : topW * (shortSleeve ? GEOMETRY.SHORT_TAPER : GEOMETRY.SLEEVE_TAPER)
    for (const [i, side] of [[0, -1], [1, 1]]) {
      let arm = arms[i]
      if (!arm.every(okPt)) {
        armHidden = true
        // 손목만 사진 밖이면 어깨→팔꿈치 방향으로 이어서 그려요(팔을 곧게 내린 자세로 어림).
        if (!(okPt(arm[0]) && okPt(arm[1]))) continue
        arm = arm.slice(0, 2)
      }
      const at = pointAlong(arm, px(dropCm + g.arm))
      if (!at) continue
      // 몸 바깥쪽: 팔이 뻗는 방향을 늘 같은 쪽으로 돌려요(내리면 옆, 들면 위). 좌우로만 고르면 든 팔에서 위아래가 바뀌어 윤곽이 꼬여요
      const n = { x: at.dir.y * side, y: -at.dir.x * side }
      const h = px(endW / 2)
      const a = { x: at.p.x + n.x * h, y: at.p.y + n.y * h }
      const b = { x: at.p.x - n.x * h, y: at.p.y - n.y * h }
      // 팔꿈치를 접어 아래팔이 몸 쪽으로 올라오면 위 방향으로도 꼬여요. 솔기·겨드랑이에서 잇는 선이 엇갈리면 두 모서리를 바꿔요
      const twisted = segmentsCross(side < 0 ? seamL : seamR, a, b, side < 0 ? armpitL : armpitR)
      sleeves[i] = { end: at.p, outer: twisted ? b : a, inner: twisted ? a : b }
    }
  }
  const [slL, slR] = sleeves

  const outline = [
    nl, seamL, ...(slL ? [slL.outer, slL.inner] : []), armpitL, hemL,
    hemR, armpitR, ...(slR ? [slR.inner, slR.outer] : []), seamR, nr, neckFront,
  ].map((p) => ({ x: r1(p.x), y: r1(p.y) }))

  // 부위별 차이: 옷 − 몸 (기장은 키로 어림한 표준 기장과의 차이, 기존 핏 판정과 같아요)
  const deltas = {}
  const labels = []
  const missing = []
  const tightOf = { shoulder: g.shoulder && bS ? g.shoulder < roomSh : false, chest: g.chest && bC ? g.chest < bC + (layer.chest || 0) : false }
  const anchor = {
    shoulder: seamR,
    chest: { x: armpitR.x, y: armpitR.y + (hemR.y - armpitR.y) * 0.3 },
    length: { x: cx(hemY), y: hemY },
    arm: slL ? slL.end : slR ? slR.end : seamL, // 팔이 안 보여 소매를 못 그리면 라벨만 어깨 쪽에
  }
  const verdictOf = { shoulder: verdicts.shoulder, chest: verdicts.chest, length: verdicts[lengthKey], arm: verdicts.arm }
  for (const part of ['shoulder', 'chest', 'length', 'arm']) {
    if (part === 'arm' && sleeveless) continue
    const a = anchor[part] ? { x: r1(anchor[part].x), y: r1(anchor[part].y) } : { x: null, y: null }
    if (!g[part]) {
      missing.push(part)
      labels.push({ part, text: `${part === 'arm' && shortSleeve ? '소매' : NAME[part]} 정보 없음`, key: null, x: null, y: null })
      continue
    }
    if (part === 'arm' && shortSleeve) {
      labels.push({ part, text: `소매 ${g.arm}cm (반팔)`, key: null, ...a })
      continue
    }
    const v = verdictOf[part]
    if (!v) {
      labels.push({ part, text: `${NAME[part]} ${g[part]}cm`, key: null, ...a })
      continue
    }
    const tight = !!tightOf[part]
    const key = tight && v.level >= 2 ? 'tight' : v.key
    deltas[part] = { garment: v.garment, body: v.body, ease: v.ease, level: v.level, key, verdict: v.verdict, tight }
    labels.push({ part, text: `${NAME[part]} ${fmt(toSection(part, v.ease))}${tight ? ' · 끼일 수 있음' : ''}`, key, ...a })
  }
  if (armHidden && g.arm && !sleeveless) approx.push('armJoints')

  const keyOf = (part) => deltas[part]?.key || null
  const paths = [{ part: 'neck', key: null, points: [nl, neckFront, nr] }]
  if (g.shoulder) paths.push({ part: 'shoulder', key: keyOf('shoulder'), points: [nl, seamL] }, { part: 'shoulder', key: keyOf('shoulder'), points: [nr, seamR] })
  if (sleeveless) paths.push({ part: 'armhole', key: null, points: [seamL, armpitL] }, { part: 'armhole', key: null, points: [seamR, armpitR] })
  for (const [s, seam, pit] of [[slL, seamL, armpitL], [slR, seamR, armpitR]]) {
    if (s) paths.push({ part: 'sleeve', key: keyOf('arm'), points: [seam, s.outer, s.inner, pit] })
  }
  if (g.chest) paths.push({ part: 'side', key: keyOf('chest'), points: [armpitL, hemL] }, { part: 'side', key: keyOf('chest'), points: [armpitR, hemR] })
  if (g.length) paths.push({ part: 'hem', key: keyOf('length'), points: [hemL, hemR] })
  for (const p of paths) p.points = p.points.map((q) => ({ x: r1(q.x), y: r1(q.y) }))

  const R = (p) => ({ x: r1(p.x), y: r1(p.y) })
  return {
    ok: true,
    kind,
    shortSleeve, // 반팔(팔길이와 비교하지 않는 옷, 민소매 제외). 마스크의 팔 띠도 이 규칙을 따라요
    outline,
    paths,
    parts: {
      neckL: R(nl), neckR: R(nr), seamL: R(seamL), seamR: R(seamR), armpitL: R(armpitL), armpitR: R(armpitR),
      hemY: r1(hemY), hemL: R(hemL), hemR: R(hemR), chestHalfW: r1(px(chestW / 2)),
      sleeveEndL: slL ? R(slL.end) : null, sleeveEndR: slR ? R(slR.end) : null,
    },
    deltas,
    labels,
    missing,
    approx,
  }
}

// 라벨 글자 폭 어림(글자 크기 대비): 한글 1.02, 숫자·영문 0.68, 공백 0.32 (아이폰 시스템 글꼴이 웹 글꼴보다 넓어 넉넉히)
const charW = (c) => (/[가-힣]/.test(c) ? 1.02 : c === ' ' ? 0.32 : c === '·' ? 0.4 : 0.68)
const textW = (t) => [...t].reduce((s, c) => s + charW(c), 0)

/**
 * 윤곽(fitOutline 결과) → 사진(width×height) 위에 그릴 SVG 재료. 웹(FitOverlay)과 모바일 시트가 같이 써요.
 * 라벨은 ' · '에서 줄을 나눠요('어깨 −2cm' / '끼일 수 있음'): 긴 한 줄이 사진 끝에 밀려 몸을 덮지 않게요.
 * @returns {{ paths:[{d,part,key}], labels:[{x,y,w,h,text,lines,key,tx,ty,lineH}], stroke, dash, font, missingText } | null}
 */
export function overlayShapes(fit, width, height) {
  if (!fit?.ok || !(width > 0 && height > 0)) return null
  const stroke = r1(Math.max(width, height) / 260)
  const font = r1(width / 22)
  const pad = r1(font * 0.4)
  const lineH = r1(font * 1.25)
  const gap = r1(font * 0.4)
  const paths = fit.paths.map((p) => ({ part: p.part, key: p.key, d: p.points.map((q, i) => `${i ? 'L' : 'M'}${q.x} ${q.y}`).join(' ') }))
  const centerX = (fit.parts.neckL.x + fit.parts.neckR.x) / 2
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const boxes = []
  for (const l of fit.labels) {
    if (!isNum(l.x) || !isNum(l.y)) continue
    const lines = l.text.split(' · ')
    const w = r1(Math.max(...lines.map(textW)) * font + pad * 2)
    const h = r1(lineH * lines.length + font * 0.35)
    let x
    let y
    if (l.part === 'length') {
      x = l.x - w / 2
      y = l.y + gap
    } else {
      x = l.x >= centerX ? l.x + gap : l.x - gap - w
      y = l.y - h / 2
    }
    x = clamp(x, 0, width - w)
    y = clamp(y, 0, height - h)
    // 앞 라벨과 겹치면 그 라벨 바로 위나 아래 중 원래 자리에 가까운 빈 곳으로 옮겨요
    const hits = (yy) => boxes.some((b) => x < b.x + b.w && b.x < x + w && yy < b.y + b.h && b.y < yy + h)
    if (hits(y)) {
      const tries = boxes.flatMap((b) => [b.y - h - 2, b.y + b.h + 2]).map((yy) => clamp(yy, 0, height - h)).filter((yy) => !hits(yy))
      if (tries.length) y = tries.sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0]
    }
    boxes.push({ x: r1(x), y: r1(y), w, h, text: l.text, lines, key: l.key, tx: r1(x + pad), ty: r1(y + font * 0.17 + lineH * 0.8), lineH })
  }
  const miss = fit.labels.filter((l) => !isNum(l.x) || !isNum(l.y)).map((l) => l.text.replace(/ 정보 없음$/, ''))
  return { paths, labels: boxes, stroke, dash: `${r1(stroke * 3)} ${r1(stroke * 2)}`, font, missingText: miss.length ? `${miss.join('·')} 정보 없음` : '' }
}

/** 그린 밑단이 사진 아래로 나갔으면 알리는 문장(앞에 한 칸), 아니면 ''. 총장을 모르면 밑단도 어림이라 말하지 않아요. height: 사진 세로(px) */
export const hemNote = (fit, height) => (!fit?.missing?.includes('length') && fit?.parts?.hemY > height ? ' 이 사이즈의 밑단은 사진 밖이라 보이지 않아요.' : '')
