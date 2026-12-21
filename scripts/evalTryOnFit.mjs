#!/usr/bin/env node
// 입어 보기 치수 반영 평가 (설계 3-5절 중 사람 없이 잴 수 있는 지표).
//   node scripts/evalTryOnFit.mjs <실험 폴더> [--out <폴더>]
// 실험 폴더(레포 밖)에 있어야 하는 것:
//   manifest.json  { frame:[W,H], persons:[{ id, image, cmPerPx, joints, bodies:{옷id: 몸 값} }],
//                    garments:[{ id, name, category, image, color?, sizes:{ 사이즈: 실측 } }] }
//   frames/<사람>.png (합성에 보낸 사람 사진, PNG), garments/<옷>.png
//   results/<사람>-<옷>-<사이즈>.png (마스크 있음), results/<사람>-<옷>-nomask.png (마스크 없음, 지금 방식)
//   또는 manifest.conditions [{ id, label, file: '{person}-{garment}-{size}-scale.png' }, ...] 로 조건과 파일 이름을 정해요
// 결과: <out>/report.json, <out>/summary.md, <out>/<결과 이름>-eval.png (빨강 = 찾은 옷, 초록 = 사이즈표 윤곽)
// 재는 것: 사이즈 순서 일치율, 윤곽 일치(IoU), 밑단·어깨선·소매 끝 cm 오차. 실착 사진 대조·사람 판정은 하지 않아요.
// 사진(JPEG)은 읽지 못해요(새 의존성 없음): 실험 틀이 PNG로 저장해요.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fitOutline } from '../src/lib/fitGeometry.js'
import { fillPolygon } from '../src/lib/fitMask.js'
import { decodePng, encodePng } from './lib/png.mjs'
import { garmentRegion, compareRun, sizeOrder, dominantColor, resampleRgba, EVAL } from './lib/tryOnFitEval.mjs'

// 설계 3-5절의 1단계 목표(제안값, 사람이 확정)
export const TARGET = { hem: 3, shoulder: 2, sleeve: 3, iou: 0.8, order: 1 }

function overlayPng(result, detected, expected, w, h) {
  const data = new Uint8ClampedArray(result)
  for (let i = 0; i < w * h; i++) {
    if (detected[i]) {
      data[i * 4] = Math.min(255, data[i * 4] * 0.5 + 128)
      data[i * 4 + 1] *= 0.5
      data[i * 4 + 2] *= 0.5
    }
    // 기대 윤곽의 경계만 초록
    const x = i % w
    if (expected[i] && (x === 0 || x === w - 1 || !expected[i - 1] || !expected[i + 1] || !expected[i - w] || !expected[i + w])) data.set([0, 220, 0, 255], i * 4)
  }
  return encodePng({ width: w, height: h, data })
}

// 실험 조건: manifest.conditions가 없으면 1단계-B처럼 마스크 있음({size}.png)과 없음(nomask.png, 사이즈와 상관없이 한 장)
// file의 {person}·{garment}·{size}를 바꿔 results/ 안에서 찾아요. {size}가 없는 조건은 한 장을 모든 사이즈와 비교해요.
export const DEFAULT_CONDITIONS = [
  { id: 'mask', label: '마스크 있음', file: '{person}-{garment}-{size}.png' },
  { id: 'nomask', label: '마스크 없음(지금 방식)', file: '{person}-{garment}-nomask.png' },
]
const fileOf = (c, person, garment, size) => c.file.replaceAll('{person}', person).replaceAll('{garment}', garment).replaceAll('{size}', size)

export function evaluateDir(dir, out = join(dir, 'eval')) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  const conditions = Array.isArray(manifest.conditions) && manifest.conditions.length ? manifest.conditions : DEFAULT_CONDITIONS
  const [W, H] = manifest.frame
  mkdirSync(out, { recursive: true })
  const runs = []
  const groups = []
  const load = (file) => (existsSync(join(dir, 'results', file)) ? resampleRgba(decodePng(readFileSync(join(dir, 'results', file))), W, H) : null)
  for (const p of manifest.persons) {
    const personImg = decodePng(readFileSync(join(dir, p.image)))
    const person = resampleRgba(personImg, W, H)
    for (const g of manifest.garments) {
      const color = g.color || (existsSync(join(dir, g.image)) ? dominantColor(decodePng(readFileSync(join(dir, g.image)))) : null)
      const order = Object.keys(g.sizes)
      const body = p.bodies?.[g.id] || {}
      // 한 장짜리 조건({size} 없음)은 한 번만 읽어요
      const single = Object.fromEntries(conditions.filter((c) => !c.file.includes('{size}')).map((c) => [c.id, load(fileOf(c, p.id, g.id, ''))]))
      const values = Object.fromEntries(conditions.map((c) => [c.id, {}]))
      const expectedValues = {} // 사이즈표 윤곽에서 같은 방법으로 잰 값(순서 비교에서 윤곽이 안 커지는 쌍을 빼려고)
      for (const size of order) {
        const fit = fitOutline({ measures: g.sizes[size], body, joints: p.joints, cmPerPx: p.cmPerPx, category: g.category, name: g.name })
        if (!fit.ok) continue
        const expected = fillPolygon(new Uint8Array(W * H), W, H, fit.outline)
        const px = (cm) => cm / p.cmPerPx
        const J = p.joints
        const xs = [J.shoulderL, J.shoulderR, J.elbowL, J.elbowR, J.wristL, J.wristR, J.hipL, J.hipR].filter(Boolean).map((q) => q.x)
        const search = { x0: Math.min(...xs) - px(25), x1: Math.max(...xs) + px(25), y0: Math.min(fit.parts.neckL.y, fit.parts.neckR.y) - px(3), y1: Math.max(J.hipL.y, J.hipR.y) + px(45) }
        const chestY = (fit.parts.armpitL.y + fit.parts.hemY) / 2
        const seed = { x: (J.shoulderL.x + J.shoulderR.x + J.hipL.x + J.hipR.x) / 4, y: Math.min(H - 1, chestY), r: px(5) }
        for (const c of conditions) {
          const file = fileOf(c, p.id, g.id, size)
          const result = c.id in single ? single[c.id] : load(file)
          if (!result) continue
          const detected = garmentRegion({ result, person, width: W, height: H, color, search, seed })
          const m = compareRun({ expected, detected, width: W, height: H, fit, joints: J, cmPerPx: p.cmPerPx })
          if (m.found) {
            values[c.id][size] = m.valueCm
            expectedValues[size] = m.expectedCm
          }
          runs.push({ person: p.id, garment: g.id, size, condition: c.id, result: `results/${file}`, ...m })
          writeFileSync(join(out, `${p.id}-${g.id}-${size}-${c.id}-eval.png`), overlayPng(result, detected, expected, W, H))
        }
      }
      for (const c of conditions) {
        const sizes = order.filter((s) => values[c.id][s])
        if (sizes.length >= 2) groups.push({ person: p.id, garment: g.id, condition: c.id, sizes, order: sizeOrder(sizes, values[c.id], { expected: expectedValues }) })
      }
    }
  }
  const summarize = (all) => {
    const list = all.filter((r) => r.found)
    const vals = (k) => list.map((r) => r.errCm[k]).filter((v) => v != null)
    const mae = (k) => (vals(k).length ? Math.round((vals(k).reduce((s, v) => s + Math.abs(v), 0) / vals(k).length) * 10) / 10 : null)
    const within = (k) => (vals(k).length ? `${vals(k).filter((v) => Math.abs(v) <= TARGET[k]).length}/${vals(k).length}` : '-')
    const ious = list.map((r) => r.iou)
    return {
      runs: all.length,
      notDrawn: all.length - list.length,
      iouMean: ious.length ? Math.round((ious.reduce((s, v) => s + v, 0) / ious.length) * 1000) / 1000 : null,
      maeCm: { hem: mae('hem'), shoulder: mae('shoulder'), sleeve: mae('sleeve') },
      withinTarget: { hem: within('hem'), shoulder: within('shoulder'), sleeve: within('sleeve') },
    }
  }
  const orderOf = (id) => {
    const g = groups.filter((x) => x.condition === id)
    const ok = g.reduce((s, x) => s + x.order.ok, 0)
    const n = g.reduce((s, x) => s + x.order.n, 0)
    return { ok, n, rate: n ? Math.round((ok / n) * 1000) / 1000 : null }
  }
  const report = {
    created: new Date().toISOString(),
    settings: EVAL,
    target: TARGET,
    conditions,
    summary: Object.fromEntries(conditions.map((c) => [c.id, { ...summarize(runs.filter((r) => r.condition === c.id)), order: orderOf(c.id) }])),
    groups,
    runs,
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2))
  writeFileSync(join(out, 'summary.md'), summaryMd(report))
  return report
}

function summaryMd(r) {
  const cs = r.conditions
  const s = r.summary
  const label = Object.fromEntries(cs.map((c) => [c.id, c.label || c.id]))
  const line = (k, f) => `| ${k} | ${cs.map((c) => f(s[c.id])).join(' | ')} |`
  const mae = (v, k) => `${v.maeCm[k] ?? '-'} (목표 안 ${v.withinTarget[k]})`
  const rows = [
    `| 지표 | ${cs.map((c) => label[c.id]).join(' | ')} |`,
    `|---|${cs.map(() => '---|').join('')}`,
    line('합성 수(사이즈별 비교 단위)', (v) => v.runs),
    line('옷이 그려지지 않은 결과(지표에서 뺌)', (v) => v.notDrawn),
    line(`사이즈 순서 일치율 (목표 ${r.target.order * 100}%)`, (v) => `${v.order.ok}/${v.order.n}`),
    line(`윤곽 일치 IoU 평균 (목표 ${r.target.iou})`, (v) => v.iouMean),
    line(`밑단 평균 절대 오차 cm (목표 ±${r.target.hem})`, (v) => mae(v, 'hem')),
    line(`어깨선 폭 평균 절대 오차 cm (목표 ±${r.target.shoulder})`, (v) => mae(v, 'shoulder')),
    line(`소매 끝 평균 절대 오차 cm (목표 ±${r.target.sleeve})`, (v) => mae(v, 'sleeve')),
  ]
  const runRows = ['| 결과 | 조건 | IoU | 밑단 오차 | 어깨 오차 | 소매 오차 | 밑단(목 옆점부터) | 어깨선 폭 | 소매 끝까지 |', '|---|---|---|---|---|---|---|---|---|']
  for (const x of r.runs) {
    if (!x.found) runRows.push(`| ${x.person}-${x.garment}-${x.size} | ${label[x.condition]} | ${x.iou} | 옷이 그려지지 않음 | | | | | |`)
    else runRows.push(`| ${x.person}-${x.garment}-${x.size} | ${label[x.condition]} | ${x.iou} | ${x.errCm.hem ?? '-'} | ${x.errCm.shoulder ?? '-'} | ${x.errCm.sleeve ?? '-'} | ${x.valueCm.hem ?? '-'} | ${x.valueCm.shoulder ?? '-'} | ${x.valueCm.sleeve ?? '-'} |`)
  }
  const orderRows = ['| 사람-옷 | 조건 | 밑단 | 어깨선 | 소매 |', '|---|---|---|---|---|']
  for (const gr of r.groups) {
    const f = (m) => gr.order.per[m].map((p) => `${p.from}→${p.to} ${p.diff > 0 ? '+' : ''}${p.diff}${p.ok ? ' ✓' : ' ✗'}`).join(', ') || '-'
    orderRows.push(`| ${gr.person}-${gr.garment} | ${label[gr.condition]} | ${f('hem')} | ${f('shoulder')} | ${f('sleeve')} |`)
  }
  return `# 입어 보기 치수 반영 평가 (${r.created})\n\n오차는 생성 − 사이즈표 윤곽(cm, 양수 = 그림이 더 길거나 넓음). 한 장짜리 조건(사이즈 칸 없음)은 같은 그림 1장을 사이즈마다 비교해요.\n\n${rows.join('\n')}\n\n## 사이즈 순서 (이웃한 사이즈의 차이 cm, ✓ = ${r.settings.ORDER_TOL_CM}cm 넘게 커짐)\n\n${orderRows.join('\n')}\n\n## 결과별\n\n${runRows.join('\n')}\n`
}

// 직접 실행했을 때만 (smoke 테스트가 불러올 때는 돌지 않아요). Windows에서도 맞게 파일 이름으로 봐요.
if (/evalTryOnFit\.mjs$/.test(process.argv[1] || '')) {
  const args = process.argv.slice(2)
  const dir = args.find((a) => !a.startsWith('--'))
  const outIdx = args.indexOf('--out')
  if (!dir) {
    console.error('사용법: node scripts/evalTryOnFit.mjs <실험 폴더> [--out <폴더>]')
    process.exit(2)
  }
  const report = evaluateDir(resolve(dir), outIdx >= 0 ? resolve(args[outIdx + 1]) : undefined)
  console.log(summaryMd(report))
}
