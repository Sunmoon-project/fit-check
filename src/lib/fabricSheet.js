// 무늬 크기 지키기(기본 꺼짐): 옷 모양은 고른 사이즈대로 바꾸되, 안쪽 색은 "cm 크기가 고정된 원단"에서 가져와요.
// garmentPaste가 써요. AI·외부 호출이 없는 순수 함수이고, 옷 모양(윤곽·치수)은 건드리지 않아요.
// - 원단 시트: 옷 그림의 몸판·왼 소매·오른 소매. 그림에 없는 자리는 무늬 반복 간격만큼 옮겨서 채워요. 반복이 없으면 거울처럼 접어서 채우되, 민무늬 옷의 로고·띠는 복사하지 않아요.
//   큰 시트를 미리 다 채우면 옷마다 7~17초가 걸려서, 채우기는 실제로 읽는 픽셀만 그때 하고 반복 간격은 줄인 그림에서 먼저 찾아요.
// - 몸판은 목 높이와 몸 가운데에 맞춰 깔고, 소매는 팔 중심선을 따라 깔아요.
// - 거의 민무늬인 몸판은 로고·덧댄 천·밑단 배색의 cm 크기와 옷 끝까지의 거리를 지키고, 늘거나 준 길이·폭은 그림이 없는 줄에만 나눠요(flex).
// - 목 시보리·밑단 띠·소맷단은 원단이 아니라 옷 끝에 붙어 있는 것이라 기존 변형 그대로 둬요.
// 한계: 반복 없는 무늬가 전체에 퍼진 옷과 소매는 기준보다 많이 크면 거울처럼 접은 자국이 보여요. 상수는 휴리스틱이에요.
export const FABRIC = Object.freeze({
  LENGTH_CM: [30, 160], // 기준 총장으로 믿는 범위. 벗어나면(단위 착오 등) 무늬 크기를 지키지 않아요
  MARGIN_CM: 22, // 그림 밖으로 원단을 이만큼까지 이어요
  PERIOD_CM: [1, 13], // 무늬 반복 간격을 찾는 범위
  NCC_MIN: 0.6, // 반복으로 볼 정규화 상관
  VALLEY: 0.15, // 한 칸 옮기는 사이에 상관이 이만큼은 떨어졌다 돌아와야 반복이에요(큰 그림·주름은 조금 옮기면 원래 비슷해요)
  ALONG: [0.85, 0.1], // 또는 줄무늬·지퍼의 결 방향: 상관이 이 값 이상이고 네 칸까지 옮겨도 이만큼 넘게 떨어지지 않아요
  SLEEVE_NCC_MIN: 0.8, // 몸판에 반복이 없는데 소매에만 있다고 볼 상관(소매는 좁고 주름이 많아요)
  SEARCH_PX_CM: 5, // 반복 간격을 처음 찾을 때의 해상도(px/cm)
  PRINT_COLOR: 90, // 바탕(또는 같은 무늬의 다른 칸)과 이만큼 다르면 로고·그림으로 봐요
  TRIM_MAX_CM: 9, // 띠(시보리)를 찾는 깊이
  TRIM_COLOR: 24, // 띠 색과의 RGB 거리
  TRIM_UNIFORM: 0.8, // 띠로 볼 고른 색의 비율
  COLLAR_MAX_CM: 3, // 목 시보리로 보기엔 넓은 폭
  SIDE_CM: 10, // 옆선에 붙은 라벨·배색 줄로 볼 가장 넓은 폭
  SEAM_CM: 4, // 거의 민무늬인 옷은 이만큼(라벨·장식 줄이 걸리면 TRIM_MAX_CM까지 더) 옷 끝에 붙여 둬요(긴 사이즈에서 밑단이 두 겹으로 보이지 않게)
  VOTE_COLOR: 24, // 같은 무늬 자리의 칸끼리 이 안이면 같은 색이에요(바탕과 비슷한 색의 로고도 가르게)
  VOTE_COLUMN: 0.7, // 같은 세로줄의 칸이 이만큼은 같은 색이어야 지퍼·단추 선으로 믿어요(큰 그림은 세로줄의 절반을 넘기도 해요)
  TILE_CM: 6, // 색 고르기를 한 번만 할 구역의 크기. 간격이 이보다 넓은 무늬는 견줄 칸이 적어서 자리마다 골라요
  VOTES: 48, // 견줄 칸 수(가까운 곳에 몰리지 않게 띄엄띄엄 골라요)
  FLEX_COLOR: 24, // 민무늬 몸판에서 바탕과 이만큼 다르면 그림으로 봐요. 가장자리가 흐리면 주름 그늘이에요
  FLEX_EDGE: [16, 45], // 그림의 가장자리로 볼, 0.4cm 사이의 색 차이. 빈 줄이 모자라면 두 번째 값으로 다시 봐요
  BUTTON_CM: 3, // 단추로 볼 가장 넓은 폭
  CRISP_CM: 0.3, // 색이 비슷한 그림의 가장자리는 이 폭 안에서 바탕색으로 바뀌어요. 주름은 더 서서히 바뀌어요
  FLEX_THICK_CM: 2, // 색이 비슷한 그림으로 볼 가장 얇은 두께. 이보다 가늘면 주름으로 봐요
  FLEX_GAP_CM: 1.5, // 그림 사이의 이보다 좁은 틈은 같은 그림이에요
  FLEX_MIN_CM: [10, 2], // 늘고 줄 빈 곳이 이보다 적으면 나누지 않아요(세로, 몸판 한쪽의 가로)
  FLEX_RATIO: [0.3, 3], // 빈 곳을 줄이고 늘리는 한도
  AXIS_SMOOTH_CM: 6, // 팔 중심선을 부드럽게 하는 폭
})
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const median = (a) => (a.length ? Float64Array.from(a).sort()[a.length >> 1] : 0) // 비교 함수 없는 정렬이 몇 배 빨라요
const midP = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/**
 * 옷 사진 속 옷의 총장(cm)으로 볼 값: 사이즈표 총장들의 가운데 값(짝수면 가운데 둘의 평균). 모르면 null = 무늬 크기를 지키지 않아요.
 * 펼쳐 찍은 상품 사진이 어느 사이즈인지는 상품 페이지에서 읽지 않고, 폭÷총장 비율은 사이즈끼리 거의 같아 사진으로도 가를 수 없어요.
 * 가운데 값이면 틀려도 사이즈표 폭의 절반 안이고, 틀린 만큼은 모든 사이즈에 똑같이 들어가 사이즈끼리의 무늬 크기는 같아요.
 */
export function referenceLengthCm(measures, category = 'top') {
  const keys = category === 'outer' ? ['outerLength', 'topLength'] : ['topLength', 'outerLength'] // fitGeometry와 같은 순서
  const v = Object.values(measures || {})
    .map((m) => Number(m?.[keys[0]]) || Number(m?.[keys[1]]))
    .filter((cm) => cm >= FABRIC.LENGTH_CM[0] && cm <= FABRIC.LENGTH_CM[1])
    .sort((a, b) => a - b)
  return v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : null
}

// 바탕색 c 위의 로고·그림 색인지. 색조가 같고 어둡기만 하면(주름 그늘) 아니에요
function isPrint(c, r, g, b) {
  if (Math.hypot(r - c[0], g - c[1], b - c[2]) <= FABRIC.PRINT_COLOR) return false
  const k = (r * c[0] + g * c[1] + b * c[2]) / (c[0] ** 2 + c[1] ** 2 + c[2] ** 2 || 1)
  return k < 0.45 || k > 1.3 || Math.hypot(r - c[0] * k, g - c[1] * k, b - c[2] * k) > 45
}

const baseColor = (colors) => [0, 1, 2].map((k) => median(colors.map((v) => v[k])))
// 로고·띠가 있어도 넓이의 대부분이 바탕색인지. 아니면 전체에 퍼진 무늬예요
function mostlyPlain(colors) {
  const c = baseColor(colors)
  return colors.filter((v) => isPrint(c, v[0], v[1], v[2])).length <= colors.length * 0.3
}

// 원단 조각의 바탕색과, 거의 민무늬인지(로고·띠만 있는지)
function plainSheet(s, pxCm) {
  const on = []
  for (let q = 0; q < s.known.length; q += 3) if (s.known[q]) on.push(s.rgb.subarray(q * 3, q * 3 + 3))
  return { base: baseColor(on), plain: mostlyPlain(on) && !isSpread(s, pxCm, true) }
}

// 가장 가까운 '아는' 픽셀의 자리(어림: 8방향을 위아래로 한 번씩 훑어요)
function nearestKnown(known, w, h) {
  const at = new Int32Array(w * h).fill(-1)
  const best = new Float64Array(w * h).fill(Infinity)
  for (let p = 0; p < w * h; p++) if (known[p] === 1) [at[p], best[p]] = [p, 0]
  const look = (p, x, y, q) => {
    const k = at[q]
    if (k < 0) return
    const kx = k % w
    const d = (x - kx) ** 2 + (y - (k - kx) / w) ** 2
    if (d < best[p]) {
      best[p] = d
      at[p] = k
    }
  }
  for (const dy of [-1, 1]) {
    for (let i = 0; i < h; i++) {
      const y = dy < 0 ? i : h - 1 - i
      const r = y * w
      const side = y + dy >= 0 && y + dy < h ? dy * w : 0
      for (let x = 0; x < w; x++) {
        const p = r + x
        if (side) {
          if (x > 0) look(p, x, y, p + side - 1)
          look(p, x, y, p + side)
          if (x < w - 1) look(p, x, y, p + side + 1)
        }
        if (x > 0) look(p, x, y, p - 1)
      }
      for (let x = w - 2; x >= 0; x--) look(r + x, x, y, r + x + 1)
    }
  }
  return at
}

// 띠(시보리)의 깊이 cm: 가장자리에서 색이 고르게 이어지고, 원단에는 거의 없는 색이면 띠예요. 없으면 0.
// ps: 픽셀, depth: 그 픽셀의 가장자리에서의 깊이(cm). distinct: 원단에 없는 색이어야 하는지
function trimDepth(img, ps, depth, { distinct, uniform = FABRIC.TRIM_UNIFORM }) {
  const D = 0.5
  const n = Math.round(FABRIC.TRIM_MAX_CM / D)
  const bins = Array.from({ length: n }, () => [])
  ps.forEach((p, i) => {
    if (!(depth[i] >= 0)) return
    const b = Math.floor(depth[i] / D)
    ;(bins[b] ||= []).push(i)
  })
  const edge = [...bins[1], ...bins[2]]
  const c0 = [0, 1, 2].map((c) => median(edge.map((i) => img.data[ps[i] * 4 + c])))
  const same = (i) => {
    const o = ps[i] * 4
    return Math.hypot(img.data[o] - c0[0], img.data[o + 1] - c0[1], img.data[o + 2] - c0[2]) < FABRIC.TRIM_COLOR
  }
  const share = (is) => is.filter(same).length / (is.length || 1)
  const plain = (is) => is?.length > 10 && share(is) >= uniform
  let k = 1
  while (k < n && plain(bins[k])) k++
  if (k >= n || k * D < 1) return 0 // 끝까지 고르면 무늬가 없는 옷이라 나눌 필요가 없어요
  if (distinct && share(bins.slice(n).flat()) > 0.05) {
    // 원단에도 있는 색(줄무늬와 같은 색 띠): 안쪽의 어느 줄보다 뚜렷이 넓을 때만 띠예요
    let [run, widest] = [0, 0]
    for (let i = k + 1; i < bins.length; i++) {
      run = plain(bins[i]) ? run + 1 : 0
      widest = Math.max(widest, run)
    }
    if (k <= (widest + 1) * 1.5) return 0
  }
  if (!distinct && Math.min(share(bins[k]), share(bins[k + 1] || [])) > 0.65) return 0 // 색이 뚜렷이 바뀌지 않으면 무늬의 바탕이에요
  // 경계를 0.1cm 단위로 다시
  const close = [...bins[k - 1], ...bins[k]]
  let e = (k - 1) * D
  for (; e < (k + 1) * D; e += 0.1) {
    const is = close.filter((i) => depth[i] >= e && depth[i] < e + 0.1)
    if (is.length > 5 && share(is) < 0.5) break
  }
  return e + 0.1
}

// 옮겨 겹쳤을 때의 정규화 상관을 재는 함수. 겹친 곳이 너무 적거나 색이 고르면 -1
function correlator({ w, h, known, rgb }, points) {
  let count = 0
  for (let p = 0; p < w * h; p++) if (known[p] === 1) count++
  // 재는 점은 흩어서 골라요(늘 같은 난수). 일정한 간격으로 고르면 줄무늬의 같은 자리만 골라 간격을 틀리게 재요
  const pts = []
  let seed = 1
  for (let p = 0; p < w * h; p++) {
    if (known[p] !== 1) continue
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    if ((seed / 2 ** 32) * count < points) pts.push(p % w, Math.floor(p / w))
  }
  const total = pts.length / 2
  return (dx, dy, minShare, minCount) => {
    let n = 0
    let ab = 0, aa = 0, bb = 0
    let a0 = 0, a1 = 0, a2 = 0
    let b0 = 0, b1 = 0, b2 = 0
    for (let i = 0; i < pts.length; i += 2) {
      const X = pts[i] + dx
      const Y = pts[i + 1] + dy
      if (X < 0 || Y < 0 || X >= w || Y >= h || known[Y * w + X] !== 1) continue
      const p = (pts[i + 1] * w + pts[i]) * 3
      const q = (Y * w + X) * 3
      // 가장 많이 도는 곳이라 배열로 묶어 받지 않아요(묶으면 몇 배 느려요)
      const r = rgb[p], g = rgb[p + 1], b = rgb[p + 2]
      const R = rgb[q], G = rgb[q + 1], B = rgb[q + 2]
      n++
      a0 += r; a1 += g; a2 += b
      b0 += R; b1 += G; b2 += B
      ab += r * R + g * G + b * B
      aa += r * r + g * g + b * b
      bb += R * R + G * G + B * B
    }
    if (n < total * minShare || n < minCount) return -1
    ab -= (a0 * b0 + a1 * b1 + a2 * b2) / n
    aa -= (a0 * a0 + a1 * a1 + a2 * a2) / n
    bb -= (b0 * b0 + b1 * b1 + b2 * b2) / n
    return aa / n < 60 || bb / n < 60 ? -1 : ab / Math.sqrt(aa * bb)
  }
}

// f×f 칸 평균으로 줄인 시트(칸이 모두 원단일 때만 앎)
function shrink(s, f) {
  const [w, h] = [Math.floor(s.w / f), Math.floor(s.h / f)]
  const out = { w, h, known: new Uint8Array(w * h), rgb: new Float32Array(w * h * 3) }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sum = [0, 0, 0]
    let n = 0
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
      const q = (y * f + j) * s.w + x * f + i
      if (s.known[q] !== 1) continue
      n++
      for (let c = 0; c < 3; c++) sum[c] += s.rgb[q * 3 + c]
    }
    if (n < f * f) continue
    out.known[y * w + x] = 1
    for (let c = 0; c < 3; c++) out.rgb[(y * w + x) * 3 + c] = sum[c] / n
  }
  return out
}

// 무늬가 조각 전체에 퍼져 있는지: 가장 긴 반복 간격만 한 칸으로 나눠(반팔 소매처럼 작은 조각은 넓이를 넷으로 나눌 만큼 작게) 칸마다 바탕과 다른 색이 있는지 봐요(장식 줄 두어 개·로고는 아니에요). strong: 바탕과 뚜렷이 다른 색만 봐요(주름 그늘 빼기)
function isSpread({ w, h, known, rgb }, pxCm, strong = false) {
  const on = []
  for (let q = 0; q < w * h; q += 3) if (known[q] === 1) on.push(q)
  const side = Math.max(1, Math.round(Math.min(FABRIC.PERIOD_CM[1] * pxCm, Math.sqrt(on.length * 3) / 2)))
  const c = baseColor(on.map((q) => rgb.subarray(q * 3, q * 3 + 3)))
  const cells = new Map()
  for (const q of on) {
    const key = Math.floor((q % w) / side) * 1000 + Math.floor(q / w / side)
    const v = cells.get(key) || { n: 0, other: 0 }
    v.n++
    const [r, g, b] = [rgb[q * 3], rgb[q * 3 + 1], rgb[q * 3 + 2]]
    if (strong ? isPrint(c, r, g, b) : Math.hypot(r - c[0], g - c[1], b - c[2]) > FABRIC.TRIM_COLOR) v.other++
    cells.set(key, v)
  }
  const full = [...cells.values()].filter((v) => v.n * 3 > side * side * 0.3)
  return full.length > 0 && full.filter((v) => v.other > v.n * 0.02).length >= full.length * 0.7
}

// 무늬 반복 간격(가로쪽·세로쪽, 시트 px. along: 반복이 아니라 결 방향으로 그대로 이어짐). 줄인 그림에서 훑고 원래 크기에서 다듬어요. 반복이 없으면 빈 배열
function findPeriods(sheet, pxCm, min = FABRIC.NCC_MIN) {
  if (!isSpread(sheet, pxCm)) return []
  const f = Math.max(1, Math.round(pxCm / FABRIC.SEARCH_PX_CM))
  const small = f > 1 ? shrink(sheet, f) : sheet
  const rough = correlator(small, 1500)
  const exact = correlator(sheet, 3000)
  const fine = (dx, dy) => exact(dx, dy, 0.2, 150)
  const r0 = FABRIC.PERIOD_CM[0] * pxCm
  const [alongMin, alongDrop] = FABRIC.ALONG
  const at = (q, t) => fine(Math.round(q.x * t), Math.round(q.y * t))
  const isAlong = (q) => q.v >= alongMin && [0.25, 0.5, 0.75, 2, 4].every((t) => at(q, t) >= q.v - alongDrop)
  const isRepeat = (q) => [0.25, 0.5, 0.75].some((t) => at(q, t) <= q.v - FABRIC.VALLEY)
  const out = []
  for (const horizontal of [true, false]) {
    const all = []
    for (let a = Math.ceil(r0 / f); a <= (FABRIC.PERIOD_CM[1] * pxCm) / f; a++) for (let b = -Math.floor(a * 0.6); b <= a * 0.6; b++) {
      const [dx, dy] = horizontal ? [a, b] : [b, a]
      const v = rough(dx, dy, 0.2, 100)
      if (v > FABRIC.NCC_MIN - 0.2) all.push({ dx, dy, v, d: Math.hypot(dx, dy) })
    }
    all.sort((p, q) => q.v - p.v)
    // 다듬을 후보: 점수가 높은 것과, 점수가 비슷한 것 중 짧은 것
    const picked = []
    const pick = (list, n) => {
      for (const c of list) {
        if (n <= 0) break
        if (picked.some((q) => Math.abs(q.dx - c.dx) <= 2 && Math.abs(q.dy - c.dy) <= 2)) continue
        picked.push(c)
        n--
      }
    }
    pick(all, 6)
    pick(all.filter((c) => c.v > all[0].v - 0.08).sort((p, q) => p.d - q.d), 6)
    const top = picked.map((c) => {
      let best = { v: -2 }
      for (let y = -f - 1; y <= f + 1; y++) for (let x = -f - 1; x <= f + 1; x++) {
        const [dx, dy] = [c.dx * f + x, c.dy * f + y]
        const v = fine(dx, dy)
        if (v > best.v) best = { x: dx, y: dy, v, d: Math.hypot(dx, dy) }
      }
      return best
    }).filter((q) => q.v >= min && q.d >= r0 && q.v >= at(q, 0.5) - 0.05) // 절반만 옮겨도 더 잘 맞으면 반복이 아니라 주름·그늘이에요
      .map((q) => ({ ...q, along: isAlong(q) })).filter((q) => q.along || isRepeat(q))
    if (!top.length) continue
    const max = Math.max(...top.map((q) => q.v))
    let { x, y, along } = top.filter((q) => q.v > max - 0.03).sort((p, q) => p.d - q.d)[0] // 거의 같은 점수면 짧은 간격
    // 여러 칸 떨어진 곳에서 다시 맞춰 1px보다 잘게 재요(멀리 이어 채워도 줄이 어긋나지 않게)
    for (const m of [2, 4, 8]) {
      let best = { v: FABRIC.NCC_MIN }
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const [dx, dy] = [Math.round(x * m) + i, Math.round(y * m) + j]
        const v = fine(dx, dy) - (i || j ? 1e-6 : 0)
        if (v > best.v) best = { dx, dy, v }
      }
      if (best.dx === undefined) break
      ;[x, y] = [best.dx / m, best.dy / m]
    }
    // 가로·세로에서 조금 기운 간격은 똑바로 세워도 똑같이 맞으면 세워요(띠·지퍼가 계단지지 않게)
    const [sx, sy] = horizontal ? [x, 0] : [0, y]
    if (fine(Math.round(sx), Math.round(sy)) >= fine(Math.round(x), Math.round(y)) - 0.02) [x, y] = [sx, sy]
    out.push({ x, y, along })
  }
  return out
}

// 이어진 덩어리 중 가장자리가 또렷한 것만 남겨요(흐리면 주름 그늘). diff(p, q): 두 칸의 색 차이, depth(p): 바탕과의 색 차이,
// jump(p, q): p에서 q 너머까지의 가장자리가 원래 크기에서 한 번에 바뀌는 만큼
// 차이가 least보다 작아도, thick칸보다 두껍고 고른 색이고 가장자리에서 바탕색으로 한 번에 바뀌면 바탕과 색이 비슷한 그림이에요(주름은 가늘거나 서서히 바뀌어요)
function sharpOnly(on, w, h, diff, depth, jump, least, thick) {
  const seen = new Uint8Array(w * h)
  for (let s = 0; s < w * h; s++) {
    if (!on[s] || seen[s]) continue
    const all = [s]
    seen[s] = 1
    const steps = []
    const edges = []
    let rim = 0 // 옷 끝에 닿은 가장자리
    for (let i = 0; i < all.length; i++) {
      const p = all[i]
      const x = p % w
      for (const [q, back, ok] of [[p - 1, p + 1, x > 0 && x < w - 1], [p + 1, p - 1, x > 0 && x < w - 1], [p - w, p + w, p >= w && p < w * (h - 1)], [p + w, p - w, p >= w && p < w * (h - 1)]]) {
        if (!ok) continue
        if (!on[q]) {
          const d = Math.max(diff(q, p), diff(q, back)) // 한 칸짜리 가는 선은 건너편도 바탕이에요
          if (d < 0) { // 옷 끝은 그림의 가장자리가 아니에요
            rim++
            continue
          }
          steps.push(d)
          edges.push([p, q])
        } else if (!seen[q]) {
          seen[q] = 1
          all.push(q)
        }
      }
    }
    if (steps.filter((d) => d > least).length * 2 >= steps.length) continue
    if (all.length * 2 < (steps.length + rim) * thick) { // 넓이 ÷ 둘레의 절반 = 두께
      for (const p of all) on[p] = 0
      continue
    }
    const deep = all.map(depth)
    const mid = median(deep)
    const print = edges.filter(([p, q]) => jump(p, q) > mid * 0.75).length >= edges.length * 0.8 && deep.filter((d) => Math.abs(d - mid) < 10).length >= all.length * 0.5
    if (!print) for (const p of all) on[p] = 0
  }
}

// 빈 줄을 세기 시작할 줄: 보통 겨드랑이(pit)부터예요. 단추처럼 같은 그림이 같은 간격으로 겨드랑이를 지나가면 간격이 거기서 달라 보이지 않게 맨 위 단추부터예요
function repeatTop(busy, small, pit, to) {
  const runs = []
  for (let y = 0; y < to; y++) if (busy[y]) {
    if (y && busy[y - 1]) runs.at(-1)[1] = y
    else runs.push([y, y])
  }
  const mid = ([a, b]) => (a + b) / 2
  const k = runs.findIndex(([a]) => a >= pit)
  if (k < 1 || k + 1 >= runs.length) return pit
  const gap = mid(runs[k + 1]) - mid(runs[k])
  const size = runs[k][1] - runs[k][0] + 1
  let top = k
  // 줄인 그림이라 한 칸까지는 어긋날 수 있어요
  const narrow = ([a, b]) => small.subarray(a, b + 1).every(Boolean)
  if (!narrow(runs[k])) return pit
  const same = (a, b) => narrow(a) && Math.abs(mid(b) - mid(a) - gap) <= Math.max(1, gap * 0.15) && Math.abs(a[1] - a[0] + 1 - size) <= Math.max(1, size * 0.3)
  while (top > 0 && same(runs[top - 1], runs[top])) top--
  return top < k ? runs[top][0] : pit
}

/**
 * 거의 민무늬인 몸판에서 늘고 줄어도 되는 빈 줄. 그림이 걸친 줄·칸은 cm 크기를 지키고 나머지가 사이즈 차이를 나눠 가져요.
 * rows[y]: 겨드랑이(또는 맨 위 단추, repeatTop) 아래로 시트 y줄 위에 있는 빈 줄 수, edge[0·1][y]: 가운데에서 왼·오른쪽 옷 끝까지의 거리,
 * cols[0·1][d]: 가운데에서 d px 안에 있는, 늘어나도 되는 칸 수. 옷 끝까지의 거리는 줄마다 달라서, 가슴 로고가 휘지 않게 맨 바깥 그림과
 * 옷 끝(또는 옷 끝에 붙은 덧댄 천)의 사이만 늘어나요. 세로로 빈 줄이 모자라면 null이고, 색이 비슷한 큰 그림 때문에 모자라면 rows만 null이에요
 */
function findFlex(s, pxCm, base, seams, pit, bottom, cx) {
  const f = Math.max(1, Math.round(pxCm / FABRIC.SEARCH_PX_CM))
  const g = f > 1 ? shrink(s, f) : s
  const { w, h, known, rgb } = g
  const cm = f / pxCm // 한 칸의 cm
  const diff = (p, q) => (known[p] === 1 && known[q] === 1 ? Math.hypot(rgb[p * 3] - rgb[q * 3], rgb[p * 3 + 1] - rgb[q * 3 + 1], rgb[p * 3 + 2] - rgb[q * 3 + 2]) : -1)
  const [y0, y1] = [Math.ceil(pit / f), Math.min(h, Math.ceil(bottom / f))]
  const mid = Math.round(cx / f)
  // 그림이 있는 줄 표시 → 좁은 틈 메우기 → 원래 크기에서 빈 줄 수를 차례로 더한 표
  const sums = (busy, from, to, size, at) => {
    const gap = FABRIC.FLEX_GAP_CM / cm
    for (let i = from, last = -Infinity; i < to; i++) if (busy[i]) {
      if (i - last <= gap) busy.fill(1, last + 1, i)
      last = i
    }
    for (let i = to - 1; i >= from; i--) if (busy[i] && i + 1 < to) busy[i + 1] = 1 // 흐린 가장자리 한 칸 더
    for (let i = from; i < to; i++) if (busy[i] && i > from) busy[i - 1] = 1
    const out = new Float64Array(size + 1)
    for (let i = 0; i < size; i++) {
      const k = Math.floor(at(i) / f)
      out[i + 1] = out[i] + (k >= from && k < to && !busy[k] ? 1 : 0)
    }
    return out
  }
  // 가장자리가 한 칸에 걸쳐 섞일 수 있어서 q 바깥 칸까지, 원래 크기에서 CRISP_CM씩 떨어진 두 점을 견줘요
  const reach = Math.max(2, Math.round(FABRIC.CRISP_CM * pxCm))
  const jump = (p, q) => {
    const step = Math.abs(q - p) === 1 ? q - p : ((q - p) / w) * s.w
    const start = (Math.floor(p / w) * f + (f >> 1)) * s.w + (p % w) * f + (f >> 1)
    let most = 0
    for (let i = 0; i <= Math.max(0, 2 * f - reach); i++) {
      const [a, b] = [start + i * step, start + (i + reach) * step]
      if (s.known[a] === 1 && s.known[b] === 1) most = Math.max(most, Math.hypot(s.rgb[a * 3] - s.rgb[b * 3], s.rgb[a * 3 + 1] - s.rgb[b * 3 + 1], s.rgb[a * 3 + 2] - s.rgb[b * 3 + 2]))
    }
    return most
  }
  // 옷 끝까지의 거리. 어깨 경사(솔기 위)는 솔기의 거리로, 둥글거나 깎인 밑단은 옆선이 이어진다고 봐요(그 줄의 끝을 쓰면 그림이 기울거나 밀려요)
  const edge = [new Float64Array(s.h), new Float64Array(s.h)]
  for (let y = 0; y < s.h; y++) {
    let [a, b] = [0, s.w - 1]
    while (a < s.w && !s.known[y * s.w + a]) a++
    while (b > a && !s.known[y * s.w + b]) b--
    if (a < b) [edge[0][y], edge[1][y]] = [cx - a, b + 1 - cx]
    if (y > pit) for (const e of edge) e[y] = Math.max(e[y], e[y - 1] - 0.3)
  }
  // 평평한 어깨는 솔기 줄 바로 아래까지 깎여 있어서, 솔기 아래 1.5cm 안에서 가장 넓은 줄의 거리를 써요
  edge.forEach((e, i) => {
    const y = Math.round(seams[i])
    const near = e.slice(y, y + Math.round(1.5 * pxCm) + 1)
    const widest = near.indexOf(Math.max(...near))
    e.fill(near[widest], 0, y + widest)
  })

  // 그림: 바탕과 뚜렷이 다른 색이거나, 비슷한 색이면 가장자리가 또렷한 것(흐리면 주름 그늘).
  // 진한 주름이 많은 실제 사진은 주름도 또렷해서 빈 줄이 모자라요 → 아주 또렷한 가장자리만 그림으로 보고 한 번 더 봐요
  // 그래도 모자라면 색이 비슷한 큰 그림이 몸판을 거의 채웠는지 봐요. 그렇다면 세로는 그대로 두고 옆선만 옷 끝에 붙여요(라벨이 안쪽으로 밀리지 않게)
  const thick = FABRIC.FLEX_THICK_CM / cm
  let sides
  for (const [sharp, least] of [...FABRIC.FLEX_EDGE.map((v) => [v, thick]), [FABRIC.FLEX_EDGE.at(-1), Infinity]]) {
    const on = new Uint8Array(w * h)
    const color = (p) => rgb.subarray(p * 3, p * 3 + 3)
    const depth = (p) => Math.hypot(rgb[p * 3] - base[0], rgb[p * 3 + 1] - base[1], rgb[p * 3 + 2] - base[2])
    for (let p = 0; p < w * h; p++) if (known[p] === 1) on[p] = depth(p) > FABRIC.FLEX_COLOR
    sharpOnly(on, w, h, diff, depth, jump, sharp, least)
    for (let p = 0; p < w * h; p++) if (known[p] === 1 && !on[p] && isPrint(base, ...color(p))) on[p] = 1
    // 위에서 아래까지 이어진 줄(지퍼·앞단·옆줄)은 세로로, 옆으로 가로지르는 띠는 가로로 늘어나도 그대로예요
    // (앞단 위의 단추처럼 그 줄의 색과 다른 것은 그림이에요). least: 줄로 볼 가장 짧은 길이. 짧은 줄에 걸친 라벨은 줄이 아니에요
    const lineOf = (from, to, step, least) => {
      const ps = []
      let all = 0
      for (let p = from; p < to; p += step) if (known[p] === 1) {
        all++
        if (on[p]) ps.push(color(p))
      }
      return all >= least && ps.length >= all * 0.95 ? baseColor(ps) : null
    }
    const inLine = (c, p) => c && Math.hypot(rgb[p * 3] - c[0], rgb[p * 3 + 1] - c[1], rgb[p * 3 + 2] - c[2]) <= FABRIC.FLEX_COLOR
    const column = Array.from({ length: w }, (_, x) => lineOf(y0 * w + x, y1 * w, w, (y1 - y0) * 0.6))
    const wide = (edge[0][Math.round(pit)] + edge[1][Math.round(pit)]) / f
    const busyRow = new Uint8Array(h)
    const busyCol = new Uint8Array(w)
    const rimCol = new Uint8Array(w) // 옆선·진동선에 닿은 그림
    const near = FABRIC.FLEX_GAP_CM / 2 / cm
    for (let y = 0; y < h; y++) {
      const across = lineOf(y * w, y * w + w, 1, wide * 0.6)
      const [a, b] = [(cx - edge[0][y * f]) / f, (cx + edge[1][y * f]) / f - 1]
      for (let x = 0; x < w; x++) if (on[y * w + x]) {
        if (!inLine(column[x], y * w + x)) busyRow[y] = 1
        if (inLine(across, y * w + x)) continue
        busyCol[x] = 1
        if (x - a <= near || b - x <= near) rimCol[x] = 1
      }
    }
    // 단추만 한 좁은 그림만 있는 줄. 글자 줄처럼 넓으면 간격까지 그림이라 겨드랑이 위에서 늘리지 않아요
    const small = Uint8Array.from(busyRow, (v, y) => {
      const xs = []
      for (let x = 0; x < w; x++) if (on[y * w + x] && !inLine(column[x], y * w + x)) xs.push(x)
      return v && (xs.at(-1) - xs[0] + 1) * cm <= FABRIC.BUTTON_CM ? 1 : 0
    })
    const rows = sums(busyRow, repeatTop(busyRow, small, y0, y1), y1, s.h, (i) => i)
    const enough = rows[Math.round(bottom)] / pxCm >= FABRIC.FLEX_MIN_CM[0] // flexTable이 세는 것과 같은 줄까지만
    if (least === Infinity) return enough ? { rows: null, cols: sides, edge } : null
    // 그림이 조금만 걸친 칸도 들어가게 한 칸 넓혀요
    s.marks = { on: on.map((v, p) => (v || on[p - 1] || on[p + 1] || on[p - w] || on[p + w] ? 1 : 0)), f, w }
    sides = [-1, 1].map((dir) => {
      const busy = dir < 0 ? busyCol.slice(0, mid + 1).reverse() : busyCol.slice(mid)
      const rim = dir < 0 ? rimCol.slice(0, mid + 1).reverse() : rimCol.slice(mid)
      const v = sums(busy, 0, busy.length, s.w, (i) => i)
      // 바깥에서부터: 옷 끝에 닿은 그림(rim)이 있으면 그 안쪽 빈 곳만, 없으면 맨 바깥 그림부터 끝까지
      let end = busy.length
      const out = rim.lastIndexOf(1)
      if (out >= 0) {
        end = out
        while (end > 0 && busy[end - 1]) end--
        if ((out - end) * cm > FABRIC.SIDE_CM) end = busy.length // 옷 끝까지 이어진 큰 그림은 그대로 둬요
      }
      let start = end
      while (start > 0 && !busy[start - 1]) start--
      return v.map((_, d) => clamp(d - start * f, 0, (end - start) * f))
    })
    if (enough) return { rows, cols: sides, edge, bottom, pit }
  }
  return null
}

/**
 * 옷 그림 → 원단. 옷과 기준 총장이 같으면 사이즈가 바뀌어도 그대로 다시 쓰면 돼요.
 * F: garmentFeatures 결과, lengthCm: 그림 속 옷의 총장, bled: 바탕색을 뺀 옷 색(RGBA)
 */
export function buildFabric(img, F, lengthCm, bled) {
  const { width: w, height: h } = img
  const { lm } = F
  const srcCm = lengthCm / (lm.hemY - lm.top + 1) // 옷 그림 1px이 몇 cm인지
  const margin = Math.round(FABRIC.MARGIN_CM / srcCm)
  const trim = new Uint8Array(w * h)
  const body = []
  const sleeves = [[], []]
  for (let p = 0; p < w * h; p++) if (F.mask[p]) (lm.sleeveMask[p] ? sleeves[lm.sleeveMask[p] - 1] : body).push(p)

  // 띠가 없어도 거의 민무늬면 재봉선 자리로 봐요. 라벨·장식 줄을 가로질러 자르면 두 번 나오거나 잘리므로 고른 자리를 찾아 잘라요
  const seam = (ps, depth) => {
    const inside = (p) => F.mask[p - 4] && F.mask[p + 4] && F.mask[p - 4 * w] && F.mask[p + 4 * w] // 바탕이 섞인 가장자리는 빼요
    const rgb = (p) => img.data.subarray(p * 4, p * 4 + 3)
    const some = ps.filter((_, i) => i % 3 === 0).map(rgb)
    if (!mostlyPlain(some)) return 0
    const c = baseColor(some)
    const print = depth.filter((d, i) => d <= FABRIC.TRIM_MAX_CM + 2 && inside(ps[i]) && isPrint(c, ...rgb(ps[i])))
    const clean = (cm) => !print.some((d) => d > cm - 0.3 && d < cm + 1.5) // 바로 위에 이어지는 줄이 있으면 함께 붙여 둬요
    for (let cm = FABRIC.SEAM_CM; cm <= FABRIC.TRIM_MAX_CM; cm += 0.5) if (clean(cm)) return cm
    for (let cm = FABRIC.SEAM_CM; cm >= 1; cm -= 0.5) if (clean(cm)) return cm
    return 0
  }
  const cut = (ps, depth, cm) => ps.forEach((p, i) => depth[i] < cm && (trim[p] = 1))
  const hemDepth = body.map((p) => (lm.hemY - Math.floor(p / w)) * srcCm)
  let hem = trimDepth(img, body, hemDepth, { distinct: true })
  cut(body, hemDepth, hem)
  // 소매: 그림 쪽 중심선(o: 소매 끝 가운데, u: 소매 방향, n: 바깥쪽, s0: 어깨 솔기 자리)과 소맷단
  const axis = F.sleeves.map((S) => {
    const last = S[S.length - 1]
    const a = midP(S[(S.length - 1) >> 1].outer, S[(S.length - 1) >> 1].inner)
    const o = midP(last.outer, last.inner)
    const l = Math.hypot(o.x - a.x, o.y - a.y) || 1
    const u = { x: (o.x - a.x) / l, y: (o.y - a.y) / l }
    const side = (last.outer.x - o.x) * -u.y + (last.outer.y - o.y) * u.x < 0 ? -1 : 1
    return { o, u, n: { x: -u.y * side, y: u.x * side }, s0: (S[0].outer.x - o.x) * u.x + (S[0].outer.y - o.y) * u.y }
  })
  const cuffDepth = sleeves.map((ps, i) => {
    const { outer: a, inner: b } = F.sleeves[i][F.sleeves[i].length - 1]
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return ps.map((p) => (Math.abs((b.x - a.x) * (Math.floor(p / w) - a.y) - (b.y - a.y) * ((p % w) - a.x)) / l) * srcCm)
  })
  let cuffs = sleeves.map((ps, i) => trimDepth(img, ps, cuffDepth[i], { distinct: true }))
  sleeves.forEach((ps, i) => cut(ps, cuffDepth[i], cuffs[i]))
  // 목 시보리: 앞 목선에서의 거리
  const inNeck = (x, y) => x >= F.neckL.x && x <= F.neckR.x && y < F.front[x]
  const reach = FABRIC.TRIM_MAX_CM / srcCm + 8
  const near = body.filter((p) => {
    const [x, y] = [p % w, Math.floor(p / w)]
    return y < lm.top + (lm.hemY - lm.top) * 0.35 && x > F.neckL.x - reach && x < F.neckR.x + reach && !inNeck(x, y)
  })
  const neckDepth = near.map((p) => {
    const [px, py] = [p % w, Math.floor(p / w)]
    let d = Infinity
    for (let x = F.neckL.x; x <= F.neckR.x; x++) d = Math.min(d, (x - px) ** 2 + (F.front[x] - py) ** 2)
    return Math.sqrt(d) * srcCm
  })
  const found = trimDepth(img, near, neckDepth, { distinct: false, uniform: 0.9 })
  const collar = found > FABRIC.COLLAR_MAX_CM ? 0 : found
  cut(near, neckDepth, collar)

  const sheetOf = (ps, bodyPeriod) => {
    let [x0, y0, x1, y1] = [w, h, 0, 0]
    for (const p of ps) {
      const x = p % w
      const y = (p - x) / w
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
    // known: 0 = 아직 안 채움, 1 = 그림에 있는 원단, 2 = 채운 자리
    const s = { x0: x0 - margin, y0: y0 - margin, w: x1 - x0 + 1 + 2 * margin, h: y1 - y0 + 1 + 2 * margin }
    const n = s.w * s.h
    s.rgb = new Uint8ClampedArray(n * 3)
    let known = new Uint8Array(n)
    for (const p of ps) {
      const [x, y] = [p % w, Math.floor(p / w)]
      if (trim[p] || inNeck(x, y)) continue
      const q = (y - s.y0) * s.w + x - s.x0
      known[q] = 1
      for (let c = 0; c < 3; c++) s.rgb[q * 3 + c] = bled[p * 4 + c]
    }
    s.raw = known
    for (let k = 0; k < Math.max(2, Math.round(0.25 / srcCm)); k++) { // 솔기·바탕이 섞인 가장자리 빼기
      const e = Uint8Array.from(known)
      for (let q = s.w; q < n - s.w; q++) if (known[q] && !(known[q - 1] && known[q + 1] && known[q - s.w] && known[q + s.w])) e[q] = 0
      known = e
    }
    s.known = known
    // 소매도 몸판과 같은 원단이에요: 몸판의 간격이 소매에서도 맞으면 그대로 쓰고, 아니면(기울어진 소매) 따로 찾아요
    if (!bodyPeriod) s.period = findPeriods(s, 1 / srcCm)
    else if (bodyPeriod.every((v) => v.along)) s.period = isSpread(s, 1 / srcCm, true) ? findPeriods(s, 1 / srcCm, FABRIC.SLEEVE_NCC_MIN) : [] // 주름 그늘은 반복이 아니에요
    else {
      const ncc = correlator(s, 3000)
      s.period = bodyPeriod.filter((v) => ncc(Math.round(v.x), Math.round(v.y), 0.04, 60) >= FABRIC.NCC_MIN)
      if (s.period.length < bodyPeriod.length) {
        const own = findPeriods(s, 1 / srcCm)
        if (own.length > s.period.length) s.period = own
      }
    }
    // 시트 끝까지 닿을 만큼 옮겨 볼 자리들(가까운 것부터)
    const [A] = s.period
    // 간격이 하나뿐인데 다른 한쪽으로 그대로 이어지면(물결진 줄무늬) 그 결 방향으로 1cm씩 옮겨요. 점무늬처럼 안 이어지면 접어서 채워요
    const across = A && 1 / srcCm / Math.hypot(A.x, A.y)
    const grain = A && { x: -A.y * across, y: A.x * across }
    const flows = A && !s.period[1] && correlator(s, 3000)(Math.round(grain.x), Math.round(grain.y), 0.2, 60) >= FABRIC.ALONG[0]
    const B = s.period[1] || (flows ? grain : { x: 0, y: 0 })
    // 몸판은 이어 붙일 폭의 두 배까지: 밑단 가까운 큰 그림을 넘어 그 위 무늬까지 닿아야 그림을 걸러요
    s.wide = !bodyPeriod
    const times = (v) => (v.x || v.y ? Math.ceil((s.wide ? 2 : 1) * margin / Math.hypot(v.x, v.y)) + 1 : 0)
    s.shifts = []
    if (A) for (let i = -times(A); i <= times(A); i++) for (let j = -times(B); j <= times(B); j++) if (i || j) s.shifts.push([i * A.x + j * B.x, i * A.y + j * B.y])
    s.shifts.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2)
    s.exact = s.shifts
    s.shifts = s.exact.map((v) => v.map(Math.round))
    s.columns = s.shifts.filter(([dx]) => dx === 0)
    s.lattice = A && [A, B]
    s.tile = FABRIC.TILE_CM / srcCm
    s.sparse = [A, B].some((v) => v && Math.hypot(v.x, v.y) > s.tile)
    return s
  }
  const B = sheetOf(body)
  // 반복 무늬가 없는 옷(민무늬·큰 그림·지퍼)만 재봉선을 옷 끝에 붙여 둬요. 반복 무늬는 끝에서 무늬가 어긋나는 게 더 눈에 띄어요
  // 빈 줄이 늘고 줄 수 있는 몸판은 밑단 둘레가 이미 옷 끝에 붙어 있어서 재봉선을 따로 떼지 않아요
  if (B.period.every((v) => v.along)) {
    const { base, plain } = plainSheet(B, 1 / srcCm)
    if (plain) {
      const flex = findFlex(B, 1 / srcCm, base, [lm.seamL.y - B.y0, lm.seamR.y - B.y0], Math.max(lm.armpitL.y, lm.armpitR.y) - B.y0, lm.hemY + 1 - hem / srcCm - B.y0, lm.cx + 0.5 - B.x0)
      if (flex) B[flex.rows ? 'flex' : 'sides'] = flex
    }
    if (B.flex) [B.extend, B.base] = [plain, base]
    else hem ||= seam(body, hemDepth)
    cuffs = cuffs.map((cm, i) => cm || seam(sleeves[i], cuffDepth[i]))
    cut(body, hemDepth, hem)
    sleeves.forEach((ps, i) => cut(ps, cuffDepth[i], cuffs[i]))
    for (const p of body) if (trim[p]) B.known[(Math.floor(p / w) - B.y0) * B.w + (p % w) - B.x0] = 0
  }
  const sheets = { body: B, sleeves: sleeves.map((ps) => sheetOf(ps, B.period)) }

  // 반복이 없고 거의 바탕색인 조각은 접은 자리가 로고·띠면 가장 가까운 원단 색을 대신 써요(없는 로고·띠가 하나 더 생기지 않게)
  for (const s of [B, ...sheets.sleeves]) if (s.period.every((v) => v.along)) {
    s.shifts = []
    s.columns = []
    if (s.flex) continue // 위에서 이미 봤어요
    const { base, plain } = plainSheet(s, 1 / srcCm)
    ;[s.extend, s.base] = [plain, base]
  }

  B.pit = Math.max(lm.armpitL.y, lm.armpitR.y) - B.y0
  B.side = Math.round(FABRIC.SIDE_CM / srcCm)

  // 띠와 가장자리를 빼면 원단이 거의 남지 않는 조각(캡 소매)은 기존 변형 색 그대로 둬요
  for (const s of [B, ...sheets.sleeves]) s.empty = s.known.reduce((sum, k) => sum + k, 0) < 1 / srcCm ** 2

  // 띠를 옷 밖으로 조금 번지게 하고(맨 끝 줄에 원단이 비치지 않게), 원단과 만나는 선은 부드럽게 해요
  let wide = trim
  for (let k = 0; k < 4; k++) {
    const e = Uint8Array.from(wide)
    for (let p = w; p < w * h - w; p++) if (!F.mask[p] && !wide[p] && (wide[p - 1] || wide[p + 1] || wide[p - w] || wide[p + w])) e[p] = 1
    wide = e
  }
  const soft = Float32Array.from(wide)
  for (let y = 1; y < Math.min(h - 1, lm.hemY); y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x
    if (!F.mask[p]) continue
    let sum = 0
    for (let j = -w; j <= w; j += w) sum += wide[p + j - 1] + wide[p + j] + wide[p + j + 1]
    if (sum > 0 && sum < 9) soft[p] = Math.max(wide[p] * 0.5, sum / 9)
  }
  return { srcCm, sheets, axis, trim: soft, w, h, trimCm: { hem, cuffs, collar } }
}

// 겨드랑이 아래 옆선에 붙은 라벨·배색 줄(b)이면 그 안쪽의 첫 바탕 원단 자리. 옷을 가로지르는 띠거나 바탕이면 -1
function sideFabric(s, b) {
  const print = (p) => isPrint(s.base, s.rgb[p * 3], s.rgb[p * 3 + 1], s.rgb[p * 3 + 2])
  if (!print(b)) return -1
  const step = b % s.w < s.w / 2 ? 1 : -1
  if (s.known[b - step] === 1) return -1 // 옆선이 아니라 밑단 쪽(지퍼)
  for (let k = 1; k <= s.side && s.known[b + k * step] === 1; k++) if (!print(b + k * step)) return b + k * step
  return -1
}

// findFlex가 그림으로 본 자리인지. 바탕과 색이 비슷한 그림도 접힌 자리에 한 번 더 나오지 않게 해요(앞단이 목 쪽으로 이어지게, 빈 줄로 나눈 옷은 겨드랑이 아래만 봐요)
function marked({ marks, w }, p) {
  return Boolean(marks?.on[Math.floor(Math.floor(p / w) / marks.f) * marks.w + Math.floor((p % w) / marks.f)])
}

// (x, y)를 무늬 반복 간격만큼 옮겨 (0, 0) 가까이로 가져온 자리
function phase({ lattice: [A, B] }, x, y) {
  const det = A.x * B.y - A.y * B.x
  const i = Math.floor(det ? (x * B.y - y * B.x) / det : (x * A.x + y * A.y) / (A.x ** 2 + A.y ** 2))
  const j = det ? Math.floor((A.x * y - A.y * x) / det) : 0
  return [x - i * A.x - j * B.x, y - i * A.y - j * B.y]
}

// 그림에 있는 원단을 두르는 네모 [왼쪽, 위, 오른쪽, 아래]
function knownBox({ known, w, h }) {
  const box = [w, h, -1, -1]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (known[y * w + x] === 1) {
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x)
    box[3] = y
  }
  return box
}

// 그림에 없는 원단 한 픽셀: 반복 간격만큼 옮긴 곳, 없으면 가장 가까운 원단에서 거울처럼 접은 곳, 그것도 없으면 가장 가까운 원단
function fillPixel(s, x, y) {
  const q = y * s.w + x
  // 옷 끝이 사진의 옷 끝과 맞는 몸판은 깎아 낸 가장자리(시보리 바로 위 등)도 제자리의 진짜 옷이에요.
  // 겨드랑이 위는 목 띠 색이 섞인 칸일 수 있어서 빼요
  if (s.flex && y >= s.flex.pit && s.raw[q]) {
    s.known[q] = 2
    return
  }
  const { rgb, known, w } = s
  const [x0, y0, x1, y1] = s.box ||= knownBox(s)
  const at = (X, Y) => (X >= x0 && Y >= y0 && X <= x1 && Y <= y1 && known[Y * w + X] === 1 ? Y * w + X : -1)
  // 같은 무늬 자리 여러 칸 중 다수와 같은 색인 가장 가까운 칸(로고가 있는 칸은 거르게). 색은 좁게 견줘 보고, 다수가 없으면(그늘·잡티) 넓게 봐요.
  // 지퍼·단추 선은 그 세로줄에만 있으므로 같은 세로줄의 칸부터 봐요
  const near = (a, b, tol) => { // 픽셀마다 수백 번 불러서 Math.hypot(느려요)을 쓰지 않아요
    const r = rgb[a * 3] - rgb[b * 3]
    const g = rgb[a * 3 + 1] - rgb[b * 3 + 1]
    const c = rgb[a * 3 + 2] - rgb[b * 3 + 2]
    return r * r + g * g + c * c < tol * tol
  }
  // (X, Y)와 같은 무늬 자리의 칸들
  const cells = (list, X, Y) => {
    // 몸판은 가까운 칸만 보면 큰 그림이 다수가 되므로 닿는 데까지 고르게 골라요. 소매는 작아서 가까운 칸을 봐요
    const same = []
    const step = s.wide ? Math.ceil(list.length / FABRIC.VOTES) : 1
    const enough = s.wide ? FABRIC.VOTES : 24
    // 멀리 옮긴 자리는 옷 밖일 때가 많아서, 모자라면 시작 자리를 바꿔 가며 다시 골라요
    for (let k = 0; k < step && same.length < enough; k++) for (let i = k; i < list.length && same.length < enough; i += step) {
      const p = at(Math.round(X + list[i][0]), Math.round(Y + list[i][1]))
      if (p >= 0) same.push(p)
    }
    return same
  }
  // 다수와 같은 색인 칸 하나. 다수가 없으면 -1
  const vote = (same, tol, share) => {
    const most = same.length * share
    // 모두를 서로 견주면 잡티 있는 무늬에서 한 장에 30초 넘게 걸려요. 다수라면 띄엄띄엄 고른 8칸 안에 거의 늘 있어요
    const skip = s.wide ? Math.max(1, Math.floor(same.length / 8)) : 1
    for (let i = 0; i < same.length; i += skip) {
      let n = 0
      for (let k = 0; k < same.length && n <= most && n + same.length - k > most; k++) if (near(same[i], same[k], tol)) n++
      if (n > most) return same[i]
    }
    return -1
  }
  const pick = (a, b) => (a >= 0 ? a : b())
  let from
  if (s.wide) {
    // [고른 색의 칸, 그 색을 찾을 자리들, 색 차이]
    const choose = () => {
      const column = cells(s.columns, x, y)
      const strict = vote(column, FABRIC.VOTE_COLOR, FABRIC.VOTE_COLUMN)
      if (strict >= 0) return [strict, s.columns, FABRIC.VOTE_COLOR]
      // 세로줄이 느슨하게만 한 색이고 둘레 무늬와 뚜렷이 다르면 결이 있는 지퍼예요. 비슷하면 바탕과 색이 가까운 로고예요
      const line = vote(column, FABRIC.PRINT_COLOR, FABRIC.VOTE_COLUMN)
      const [cloth, tol] = clothOf()
      return line >= 0 && (cloth < 0 || !near(line, cloth, FABRIC.PRINT_COLOR)) ? [line, s.columns, FABRIC.PRINT_COLOR] : [cloth, s.shifts, tol]
    }
    // 무늬의 같은 자리는 견줄 칸도 거의 같아서 구역마다 한 번만 골라요(자리마다 다시 고르면 한 장에 몇 초가 더 걸려요).
    // 구역 가운데 둘레에서 골라서 그늘진 곳은 그늘진 색을 따라가고, 그리는 순서와 상관없어요
    const clothOf = () => {
      if (!s.shifts.length) return [-1, 0]
      const choice = (X, Y) => {
        const all = cells(s.exact, X, Y)
        const a = vote(all, FABRIC.VOTE_COLOR, 0.5)
        return a >= 0 ? [a, FABRIC.VOTE_COLOR] : [vote(all, FABRIC.PRINT_COLOR, 0.5), FABRIC.PRINT_COLOR]
      }
      if (s.sparse) return choice(x, y) // 구역 가운데에서 고르면 밑단 로고가 다수가 되기도 해요
      const tile = [x, y].map((v) => (Math.floor(v / s.tile) + 0.5) * s.tile)
      // 간격이 정수가 아니어도 옆 칸의 무늬로 밀리지 않게 1/16칸 단위로 봐요
      const [X, Y] = phase(s, x - tile[0], y - tile[1]).map((v, i) => Math.round((v + tile[i]) * 16) / 16)
      const key = Y * 16 * 2 ** 20 + X * 16
      s.cloth ||= new Map()
      if (!s.cloth.has(key)) s.cloth.set(key, choice(X, Y))
      return s.cloth.get(key)
    }
    const [a, list, tol] = choose()
    from = a
    if (a >= 0) {
      // 먼 자리는 수천 칸을 지나야 옷에 닿아서, 숫자만 담은 배열로 훑어요
      s.flat ||= new Map([s.columns, s.shifts].map((v) => [v, Int32Array.from(v.flat())]))
      const flat = s.flat.get(list)
      for (let i = 0; i < flat.length; i += 2) {
        const X = x + flat[i]
        const Y = y + flat[i + 1]
        if (X < x0 || Y < y0 || X > x1 || Y > y1) continue
        const p = Y * w + X
        if (known[p] === 1 && near(p, a, tol)) {
          from = p
          break
        }
      }
    }
  } else from = pick(vote(cells(s.columns, x, y), FABRIC.PRINT_COLOR, 0.5), () => vote(cells(s.shifts, x, y), FABRIC.PRINT_COLOR, 0.5))
  // 다수가 없으면 가장 가까운 칸
  for (const list of [s.columns, s.shifts]) for (let i = 0; i < list.length && from < 0; i++) from = at(x + list[i][0], y + list[i][1])
  if (from < 0) {
    s.nearest ||= nearestKnown(s.known, s.w, s.h)
    const b = s.nearest[q]
    from = at(2 * (b % s.w) - x, 2 * Math.floor(b / s.w) - y)
    const inner = s.extend && y > s.pit ? sideFabric(s, b) : -1
    if (inner >= 0) {
      const p = at((inner % s.w) + Math.sign((inner % s.w) - (b % s.w)) * Math.abs(x - (b % s.w)), Math.floor(inner / s.w))
      from = p >= 0 && !isPrint(s.base, ...s.rgb.subarray(p * 3, p * 3 + 3)) ? p : inner
    } else if (from < 0 || (s.extend && (y > s.pit || !s.flex) && marked(s, from) && !marked(s, b)) || (s.extend && isPrint(s.rgb.subarray(b * 3, b * 3 + 3), ...s.rgb.subarray(from * 3, from * 3 + 3)))) from = b
  }
  for (let c = 0; c < 3; c++) s.rgb[q * 3 + c] = s.rgb[from * 3 + c]
  s.known[q] = 2
}

function readSheet(s, x, y, out) {
  const fx = clamp(x - s.x0 - 0.5, 0, s.w - 1.001)
  const fy = clamp(y - s.y0 - 0.5, 0, s.h - 1.001)
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const q = y0 * s.w + x0
  if (!s.known[q]) fillPixel(s, x0, y0)
  if (!s.known[q + 1]) fillPixel(s, x0 + 1, y0)
  if (!s.known[q + s.w]) fillPixel(s, x0, y0 + 1)
  if (!s.known[q + s.w + 1]) fillPixel(s, x0 + 1, y0 + 1)
  const a = fx - x0
  const b = fy - y0
  const i = q * 3
  const r = s.w * 3
  for (let c = 0; c < 3; c++) out[c] += (s.rgb[i + c] * (1 - a) + s.rgb[i + 3 + c] * a) * (1 - b) + (s.rgb[i + r + c] * (1 - a) + s.rgb[i + r + 3 + c] * a) * b
}

/**
 * 빈 줄·칸이 사이즈 차이를 나눠 갖게 하는 표. sums: 옷 쪽 0~n px 사이의 빈 칸 수(차례로 더한 값), from: 옷 끝까지의 px, to: 사진에서 옷 끝까지의 px(옷 그림 크기로 환산).
 * out[t] = 끝에서 끝까지 t px 옮겨 갔을 때의 옷 쪽 px. 빈 칸이 모자라면(min보다 적으면) 그대로예요
 * whole: 한도에 걸려 못 나눈 나머지를 그림에도 나눠서 옷 끝을 꼭 맞춰요(밑단이 잘리지 않게)
 */
export function flexTable(sums, from, to, min, out, whole = false) {
  const free = sums[clamp(Math.round(from), 0, sums.length - 1)]
  const ratio = free >= min ? clamp((free + to - from) / free, ...FABRIC.FLEX_RATIO) : 1
  const rigid = whole && from > free ? Math.max(0.1, (to - free * ratio) / (from - free)) : 1
  let [i, pos] = [0, 0]
  for (let t = 0; t < out.length; t++) {
    while (i < sums.length - 1) {
      const step = sums[i + 1] > sums[i] ? ratio : rigid
      if (pos + step > t) break
      pos += step
      i++
    }
    out[t] = i + (t - pos) / (i < sums.length - 1 && sums[i + 1] > sums[i] ? ratio : rigid)
  }
  return out
}

/**
 * layer.rgb에 적어 둔 기존 변형 좌표(옷 그림 x, y, 조각 번호)를 색으로 바꿔요. part: 바꿀 조각 번호(음수라 이미 바꾼 색과 섞이지 않아요)
 * toSheet(x, y, m): 사진 점 → m = [옷 그림 x, y, 사진 가로 1px에 움직이는 x, y, 세로 1px에 움직이는 x, y]
 * colors: 띠에 쓸 기존 색 읽기
 */
export function layFabric(layer, w, h, fabric, sheet, toSheet, colors, part) {
  const m = new Float64Array(6)
  const c = new Float64Array(3)
  const t = new Float64Array(3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x
    if (!layer.on[p] || layer.rgb[p * 3 + 2] !== part) continue
    const ox = layer.rgb[p * 3]
    const oy = layer.rgb[p * 3 + 1]
    const a = sheet.empty ? 1 : fabric.trim[clamp(Math.floor(oy), 0, fabric.h - 1) * fabric.w + clamp(Math.floor(ox), 0, fabric.w - 1)]
    if (a > 0) colors(ox, oy, t, 0)
    c.fill(0)
    if (a < 1) {
      toSheet(x + 0.5, y + 0.5, m)
      for (let j = -0.25; j <= 0.25; j += 0.5) for (let i = -0.25; i <= 0.25; i += 0.5) readSheet(sheet, m[0] + i * m[2] + j * m[4], m[1] + i * m[3] + j * m[5], c)
    }
    for (let k = 0; k < 3; k++) layer.rgb[p * 3 + k] = (c[k] / 4) * (1 - a) + t[k] * a
  }
}

/**
 * 팔 중심선(어깨 → 팔꿈치 → 소매 끝)을 부드럽게 이은 뒤, 사진 점을 [중심선을 따라 잰 거리, 바깥쪽으로 잰 거리, 중심선 방향 x, y, 바깥 방향 부호]로
 * 바꾸는 함수를 돌려줘요. outward: 소매 바깥쪽을 가리키는 방향, px: cm → 사진 px
 */
export function armAxis(chain, outward, px) {
  const past = (a, b) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: b.x + ((b.x - a.x) / l) * px(25), y: b.y + ((b.y - a.y) / l) * px(25) }
  }
  const line = [past(chain[1], chain[0]), ...chain, past(chain[chain.length - 2], chain[chain.length - 1])]
  const pts = []
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const l = Math.hypot(b.x - a.x, b.y - a.y)
    for (let d = 0; d < l; d += 2) pts.push({ x: a.x + ((b.x - a.x) * d) / l, y: a.y + ((b.y - a.y) * d) / l })
  }
  const sigma = px(FABRIC.AXIS_SMOOTH_CM) / 2 // 점 간격이 2px이에요
  const c = pts.map((_, i) => {
    const r = Math.min(Math.round(sigma * 2.5), i, pts.length - 1 - i)
    let [x, y, sum] = [0, 0, 0]
    for (let k = -r; k <= r; k++) {
      const g = Math.exp(-0.5 * (k / sigma) ** 2)
      x += pts[i + k].x * g
      y += pts[i + k].y * g
      sum += g
    }
    return { x: x / sum, y: y / sum }
  })
  // 바깥쪽 부호는 소매 끝에서 한 번만 정해요(많이 굽은 팔에서 무늬가 중간에 뒤집히지 않게)
  const [e0, e1] = chain.slice(-2)
  const side = -(e1.y - e0.y) * outward.x + (e1.x - e0.x) * outward.y >= 0 ? 1 : -1
  const run = [0]
  for (let i = 1; i < c.length; i++) run.push(run[i - 1] + Math.hypot(c[i].x - c[i - 1].x, c[i].y - c[i - 1].y))
  return (x, y, out) => {
    let near = 0
    let best = Infinity
    for (let i = 0; i < c.length; i += 8) {
      const d = (c[i].x - x) ** 2 + (c[i].y - y) ** 2
      if (d < best) [best, near] = [d, i]
    }
    best = Infinity
    for (let i = Math.max(0, near - 9); i < Math.min(c.length - 1, near + 9); i++) {
      const l = run[i + 1] - run[i] || 1
      const ux = (c[i + 1].x - c[i].x) / l
      const uy = (c[i + 1].y - c[i].y) / l
      const t = clamp((x - c[i].x) * ux + (y - c[i].y) * uy, 0, l)
      const ex = x - c[i].x - ux * t
      const ey = y - c[i].y - uy * t
      const d = ex * ex + ey * ey
      if (d >= best) continue
      best = d
      out[0] = run[i] + t
      out[1] = (ey * ux - ex * uy) * side
      out[2] = ux
      out[3] = uy
      out[4] = side
    }
    return out
  }
}
