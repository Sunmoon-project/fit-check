#!/usr/bin/env node
// 입어 보기 치수 반영 평가 (설계 3-5절 중 사람 없이 잴 수 있는 지표).
//   node scripts/evalTryOnFit.mjs <실험 폴더> [--out <폴더>]
// 실험 폴더(레포 밖)에 있어야 하는 것:
//   manifest.json  { frame:[W,H], persons:[{ id, image, cmPerPx, joints, bodies:{옷id: 몸 값} }],
//                    garments:[{ id, name, category, image, color?, sizes:{ 사이즈: 실측 } }] }
//   frames/<사람>.png (합성에 보낸 사람 사진, PNG), garments/<옷>.png
//   results/<사람>-<옷>-<사이즈>.png (마스크 있음), results/<사람>-<옷>-nomask.png (마스크 없음, 지금 방식)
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

export function evaluateDir(dir, out = join(dir, 'eval')) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  const [W, H] = manifest.frame
  mkdirSync(out, { recursive: true })
  const runs = []
  const groups = []
  for (const p of manifest.persons) {
    const personImg = decodePng(readFileSync(join(dir, p.image)))
    const person = resampleRgba(personImg, W, H)
    for (const g of manifest.garments) {
      const color = g.color || (existsSync(join(dir, g.image)) ? dominantColor(decodePng(readFileSync(join(dir, g.image)))) : null)
      const order = Object.keys(g.sizes)
      const body = p.bodies?.[g.id] || {}
      const nomaskPath = join(dir, 'results', `${p.id}-${g.id}-nomask.png`)
      const nomask = existsSync(nomaskPath) ? resampleRgba(decodePng(readFileSync(nomaskPath)), W, H) : null
      const values = { mask: {}, nomask: {} }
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
        for (const [cond, file, img] of [['mask', `${p.id}-${g.id}-${size}.png`, null], ['nomask', `${p.id}-${g.id}-nomask.png`, nomask]]) {
          let result = img
          if (cond === 'mask') {
            if (!existsSync(join(dir, 'results', file))) continue
            result = resampleRgba(decodePng(readFileSync(join(dir, 'results', file))), W, H)
          }
          if (!result) continue
          const detected = garmentRegion({ result, person, width: W, height: H, color, search, seed })
          const m = compareRun({ expected, detected, width: W, height: H, fit, joints: J, cmPerPx: p.cmPerPx })
          if (m.found) {
            values[cond][size] = m.valueCm
            expectedValues[size] = m.expectedCm
          }
          runs.push({ person: p.id, garment: g.id, size, mask: cond === 'mask', result: `results/${file}`, ...m })
          writeFileSync(join(out, `${p.id}-${g.id}-${size}-${cond}-eval.png`), overlayPng(result, detected, expected, W, H))
        }
      }
      for (const cond of ['mask', 'nomask']) {
        const sizes = order.filter((s) => values[cond][s])
        if (sizes.length >= 2) groups.push({ person: p.id, garment: g.id, mask: cond === 'mask', sizes, order: sizeOrder(sizes, values[cond], { expected: expectedValues }) })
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
  const orderOf = (mask) => {
    const g = groups.filter((x) => x.mask === mask)
    const ok = g.reduce((s, x) => s + x.order.ok, 0)
    const n = g.reduce((s, x) => s + x.order.n, 0)
    return { ok, n, rate: n ? Math.round((ok / n) * 1000) / 1000 : null }
  }
  const report = {
    created: new Date().toISOString(),
    settings: EVAL,
    target: TARGET,
    summary: { mask: { ...summarize(runs.filter((r) => r.mask)), order: orderOf(true) }, nomask: { ...summarize(runs.filter((r) => !r.mask)), order: orderOf(false) } },
    groups,
    runs,
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2))
  writeFileSync(join(out, 'summary.md'), summaryMd(report))
  return report
}

function summaryMd(r) {
  const s = r.summary
  const line = (k, v) => `| ${k} | ${v.mask} | ${v.nomask} |`
  const rows = [
    '| 지표 | 마스크 있음 | 마스크 없음(지금 방식) |',
    '|---|---|---|',
    line('합성 수(사이즈별 비교 단위)', { mask: s.mask.runs, nomask: s.nomask.runs }),
    line('옷이 그려지지 않은 결과(지표에서 뺌)', { mask: s.mask.notDrawn, nomask: s.nomask.notDrawn }),
    line(`사이즈 순서 일치율 (목표 ${r.target.order * 100}%)`, { mask: `${s.mask.order.ok}/${s.mask.order.n}`, nomask: `${s.nomask.order.ok}/${s.nomask.order.n}` }),
    line(`윤곽 일치 IoU 평균 (목표 ${r.target.iou})`, { mask: s.mask.iouMean, nomask: s.nomask.iouMean }),
    line(`밑단 평균 절대 오차 cm (목표 ±${r.target.hem})`, { mask: `${s.mask.maeCm.hem ?? '-'} (목표 안 ${s.mask.withinTarget.hem})`, nomask: `${s.nomask.maeCm.hem ?? '-'} (목표 안 ${s.nomask.withinTarget.hem})` }),
    line(`어깨선 폭 평균 절대 오차 cm (목표 ±${r.target.shoulder})`, { mask: `${s.mask.maeCm.shoulder ?? '-'} (목표 안 ${s.mask.withinTarget.shoulder})`, nomask: `${s.nomask.maeCm.shoulder ?? '-'} (목표 안 ${s.nomask.withinTarget.shoulder})` }),
    line(`소매 끝 평균 절대 오차 cm (목표 ±${r.target.sleeve})`, { mask: `${s.mask.maeCm.sleeve ?? '-'} (목표 안 ${s.mask.withinTarget.sleeve})`, nomask: `${s.nomask.maeCm.sleeve ?? '-'} (목표 안 ${s.nomask.withinTarget.sleeve})` }),
  ]
  const runRows = ['| 결과 | 마스크 | IoU | 밑단 오차 | 어깨 오차 | 소매 오차 | 밑단(목 옆점부터) | 어깨선 폭 | 소매 끝까지 |', '|---|---|---|---|---|---|---|---|---|']
  for (const x of r.runs) {
    if (!x.found) runRows.push(`| ${x.person}-${x.garment}-${x.size} | ${x.mask ? '있음' : '없음'} | ${x.iou} | 옷이 그려지지 않음 | | | | | |`)
    else runRows.push(`| ${x.person}-${x.garment}-${x.size} | ${x.mask ? '있음' : '없음'} | ${x.iou} | ${x.errCm.hem ?? '-'} | ${x.errCm.shoulder ?? '-'} | ${x.errCm.sleeve ?? '-'} | ${x.valueCm.hem ?? '-'} | ${x.valueCm.shoulder ?? '-'} | ${x.valueCm.sleeve ?? '-'} |`)
  }
  const orderRows = ['| 사람-옷 | 마스크 | 밑단 | 어깨선 | 소매 |', '|---|---|---|---|---|']
  for (const gr of r.groups) {
    const f = (m) => gr.order.per[m].map((p) => `${p.from}→${p.to} ${p.diff > 0 ? '+' : ''}${p.diff}${p.ok ? ' ✓' : ' ✗'}`).join(', ') || '-'
    orderRows.push(`| ${gr.person}-${gr.garment} | ${gr.mask ? '있음' : '없음'} | ${f('hem')} | ${f('shoulder')} | ${f('sleeve')} |`)
  }
  return `# 입어 보기 치수 반영 평가 (${r.created})\n\n오차는 생성 − 사이즈표 윤곽(cm, 양수 = 그림이 더 길거나 넓음). 마스크 없음은 사이즈와 상관없이 같은 그림 1장을 사이즈마다 비교해요.\n\n${rows.join('\n')}\n\n## 사이즈 순서 (이웃한 사이즈의 차이 cm, ✓ = ${r.settings.ORDER_TOL_CM}cm 넘게 커짐)\n\n${orderRows.join('\n')}\n\n## 결과별\n\n${runRows.join('\n')}\n`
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
