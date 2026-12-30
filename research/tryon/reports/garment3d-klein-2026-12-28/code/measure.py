"""앞 밑단을 색으로 찾아 잰다. python measure.py orig | python measure.py <폴더 이름>
열마다: 옷 색(그 열의 밑단 위 25~60px)에서 아래쪽 색으로 넘어가는 마지막 경계(절반 지점)를 찾는다.
찾는 창은 truth 밑단 -60 ~ +70px (약 -12 ~ +14cm). truth 로 결과를 자르지 않는다."""
import csv, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
OUT = Path(__file__).resolve().parents[1]
SRC = OUT.parent / 'garment3d-step2-2026-12-28'
COMBOS = ('p1A', 'p2A', 'p1B', 'p2B'); LENS = ('Lm3', 'base', 'Lp3', 'Lp6'); SLV = ('Sm3', 'Sp3')
UP, DN = 60, 70
def rgb(p): return np.asarray(Image.open(p).convert('RGB')).astype(float)
def truth(n):
    t = json.loads((SRC / f'truth/{n}.json').read_text()); h = np.array(t['hem_front']['px'])
    lo, hi = int(np.ceil(h[:, 0].min())) + 2, int(h[:, 0].max()) - 2
    xs = np.array([x for x in range(lo, hi + 1) if not 368 <= x <= 399])
    o = np.argsort(h[:, 0]); return xs, np.interp(xs, h[o, 0], h[o, 1]), t['cm_per_px_at_front_hem']
def feat(a):  # 밝기보다 색을 크게 본다 (주름 그늘을 옷 밖으로 세지 않게)
    s = a.sum(-1, keepdims=True) + 30
    return np.concatenate([a / 255, 3 * a / s], -1)
def hem(img, n):
    """열마다 옷의 아래 끝 y (경계 픽셀, 소수). 못 찾으면 nan. 옷·바지·배경 색은 그림마다 다시 잡는다."""
    xs, ty, cm = truth(n); F = feat(img); ym = int(np.median(ty))
    body = np.concatenate([F[ym-90:ym-UP+5, x] for x in xs])
    m = (xs > 310) & (xs < 455)
    below = np.concatenate([F[ym+DN:ym+DN+50, x] for x in xs[m]])
    gc = np.median(body, 0); L = img[ym+DN:ym+DN+50][:, xs[m]].reshape(-1, 3)
    bg = np.median(F[ym-40:ym+120, 40:120].reshape(-1, 6), 0)
    far = np.linalg.norm(below - bg, axis=1) > .25
    pc = np.median(below[far], 0)
    out = np.full(len(xs), np.nan)
    for i, x in enumerate(xs):
        y0 = int(round(ty[i])) - UP; col = F[y0:y0+UP+DN, x]
        loc = np.median(F[y0-25:y0+5, x], 0); g = loc if np.linalg.norm(loc-gc) < .35 else gc
        dg = np.minimum(np.linalg.norm(col-g, axis=1), np.linalg.norm(col-gc, axis=1))
        # 3판: 그 열의 아래쪽(창 끝 15px)이 배경일 때만 배경색과 비교한다 (베이지 옷의 그늘이 배경색과 비슷함)
        low = np.median(col[-15:], 0); onbg = np.linalg.norm(low-bg) < np.linalg.norm(low-pc)
        dn = np.linalg.norm(col-(bg if onbg else pc), axis=1)
        if onbg: dn = np.minimum(dn, np.linalg.norm(col-pc, axis=1))
        dn = np.minimum(dn, np.linalg.norm(col-np.array([.15, .15, .16, 1, 1, 1.05]), axis=1))  # 밑단 그림자
        s = dg - dn; ins = s < 0
        if not ins[:5].all(): continue
        # 2판: 옷 픽셀이 8개 이상 이어지는 가장 아래 토막의 끝 (1판은 옆선의 진한 그늘에서 멈춤)
        e = next((k for k in range(len(s)-1, 7, -1) if not ins[k] and ins[k-8:k].all()), None)
        if e is None or ins[-1]: continue
        out[i] = y0 + e - 1 + (-s[e-1]) / (s[e]-s[e-1])
    # 3판: 이웃 21열의 중앙값에서 8px 넘게 벗어난 열은 뺀다 (다리 가장자리의 섞인 색). 잰 열 비율에 반영된다
    med = np.array([np.nanmedian(w) if np.isfinite(w := out[max(0, i-10):i+11]).any() else np.nan for i in range(len(out))])
    out[np.abs(out-med) > 8] = np.nan
    return xs, ty, cm, out
def step(a, b, cm):  # 두 그림의 함께 있는 열에서 평균 차이(cm)
    c = sorted(set(a) & set(b)); return float(np.mean([b[x]-a[x] for x in c])) * cm
if __name__ == '__main__':
    d = SRC / 'front'; E = []
    for c in COMBOS:
        H = {}
        for l in LENS + SLV:
            xs, ty, cm, h = hem(rgb(d / f'{c}_{l}.png'), f'{c}_{l}'); ok = ~np.isnan(h); e = (h-ty)[ok]*cm
            H[l] = dict(zip(xs[ok], h[ok])); E.append(e.mean())
            print(c, l, f'열 {ok.mean():.2f} 평균 {e.mean():+.3f} 절대평균 {abs(e).mean():.3f} 최대 {abs(e).max():.2f}')
        print('  단계', [round(step(H[a], H[b], cm), 2) for a, b in zip(LENS, LENS[1:])])
    print('24장: 부호 평균 %.3f, 그림별 |평균| 의 평균 %.3f, 최대 %.3f' % (np.mean(E), np.mean(np.abs(E)), np.max(np.abs(E))))
