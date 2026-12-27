#!/usr/bin/env node
// 입어 보기 실험: 옷 그림을 사이즈 윤곽대로 사진에 붙여 결과 폴더를 만들어요 (AI·외부 호출 없음).
//   node scripts/pasteTryOn.mjs <1단계-B 실험 폴더> <결과 폴더> [--shade 0.8] [--fabric]
// --fabric: 사이즈가 커져도 무늬의 cm 크기를 지켜요. 옷 그림의 총장은 옷의 refLength, 없으면 사이즈들 총장의 가운데 값이에요
// 실험 폴더의 manifest.json·frames·garments를 읽고, 결과 폴더에 evalTryOnFit.mjs가 읽는 구조로 저장해요.
// results/<사람>-<옷>-<사이즈>.png = 붙인 그림, results/<사람>-<옷>-nomask.png = 가운데 사이즈 결과를 복사한 것(같은 그림 대조값)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fitOutline } from '../src/lib/fitGeometry.js'
import { pasteGarment, garmentFeatures, garmentFabric } from '../src/lib/garmentPaste.js'
import { referenceLengthCm } from '../src/lib/fabricSheet.js'
import { decodePng, encodePng } from './lib/png.mjs'

const keep = process.argv.includes('--fabric')
const args = process.argv.slice(2).filter((a) => a !== '--fabric')
const at = args.indexOf('--shade')
const shade = at >= 0 ? Number(args[at + 1]) : 0
const [src, out] = args.filter((_, i) => at < 0 || (i !== at && i !== at + 1)).map((p) => resolve(p))
if (!src || !out || src === out || !(shade >= 0 && shade <= 1)) {
  console.error('사용법: node scripts/pasteTryOn.mjs <실험 폴더> <결과 폴더(다른 폴더)> [--shade 0~1] [--fabric]')
  process.exit(2)
}
const read = (p) => decodePng(readFileSync(join(src, p)))
const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'))
mkdirSync(join(out, 'results'), { recursive: true })
for (const f of [...manifest.persons, ...manifest.garments].map((x) => x.image)) {
  mkdirSync(dirname(join(out, f)), { recursive: true })
  copyFileSync(join(src, f), join(out, f))
}
const log = []
const cloth = {} // 옷 찾기와 원단은 옷마다 한 번
for (const p of manifest.persons) {
  const photo = read(p.image)
  const pm = read(p.personMask)
  const person = { mask: Float32Array.from({ length: pm.width * pm.height }, (_, i) => pm.data[i * 4] / 255), maskW: pm.width, maskH: pm.height }
  for (const g of manifest.garments) {
    const garment = read(g.image)
    const sizes = Object.keys(g.sizes)
    if (keep && !cloth[g.id]) {
      const t = performance.now()
      const features = garmentFeatures(garment, { category: g.category })
      const lengthCm = g.refLength || referenceLengthCm(g.sizes, g.category)
      cloth[g.id] = { features, fabric: garmentFabric({ garment, features, lengthCm }) }
      console.log(`${g.id}: ${cloth[g.id].fabric ? `기준 총장 ${lengthCm}cm, 옷 찾기와 원단 ${Math.round(performance.now() - t)}ms` : `무늬 크기를 지키지 않아요(${features.reason || '총장 없음'})`}`)
    }
    // 앞서 만든 결과가 이번 결과로 섞이지 않게 같은 이름만 지워요
    for (const k of [...sizes, 'nomask']) rmSync(join(out, 'results', `${p.id}-${g.id}-${k}.png`), { force: true })
    for (const size of sizes) {
      const fit = fitOutline({ measures: g.sizes[size], body: p.bodies?.[g.id] || {}, joints: p.joints, cmPerPx: p.cmPerPx, category: g.category, name: g.name })
      const t = performance.now()
      const r = pasteGarment({ photo, garment, fit, joints: p.joints, cmPerPx: p.cmPerPx, person, category: g.category, shade, ...cloth[g.id] })
      const ms = Math.round(performance.now() - t)
      log.push({ person: p.id, garment: g.id, size, ok: r.ok, reason: r.reason, ms, approx: fit.approx })
      console.log(`${p.id}-${g.id}-${size}: ${r.ok ? `${ms}ms` : r.reason}`)
      if (!r.ok) continue
      const png = encodePng(r)
      writeFileSync(join(out, 'results', `${p.id}-${g.id}-${size}.png`), png)
      if (size === sizes[sizes.length >> 1]) writeFileSync(join(out, 'results', `${p.id}-${g.id}-nomask.png`), png)
    }
  }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ ...manifest, created: new Date().toISOString(), method: 'garmentPaste', shade, fabric: keep, runs: log }, null, 2))
