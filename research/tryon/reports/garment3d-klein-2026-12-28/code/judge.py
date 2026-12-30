"""판정. python judge.py sel (p1A 설정 비교) | python judge.py final <설정>"""
import csv, json, sys
import numpy as np
from PIL import Image, ImageDraw
from measure import *
KL = OUT/'klein'
def path(s, n): return KL/('S1' if s == 'S2' and n.endswith('_base') else s)/f'{n}.png'
def edges(a): g = a.mean(-1); gy, gx = np.gradient(g); return np.hypot(gx, gy)
def shift(a, b, box):  # box 안 윤곽의 밀림 (dx, dy) px
    x0, y0, x1, y1 = box; M = 12; A = edges(a)[y0:y1, x0:x1]; E = edges(b); A = A-A.mean(); S = np.full((2*M+1,)*2, -9.)
    for dy in range(-M, M+1):
        for dx in range(-M, M+1):
            B = E[y0+dy:y1+dy, x0+dx:x1+dx]; B = B-B.mean(); S[dy+M, dx+M] = (A*B).sum()/np.sqrt((A**2).sum()*(B**2).sum())
    j, i = np.unravel_index(S.argmax(), S.shape); sub = lambda v, k: 0 if k in (0, 2*M) else (v[k-1]-v[k+1])/(2*(v[k-1]-2*v[k]+v[k+1]))
    return i-M+sub(S[j], i), j-M+sub(S[:, i], j)
def frame(n, k):
    a, b = rgb(SRC/f'front/{n}.png'), rgb(k); p = np.abs(a-a[10, 10]).max(-1) > 25; ys, xs = np.where(p); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    R = dict(head=(320, y0-10, 448, y0+90), handL=(x0-5, 0, x0+75, 0), handR=(x1-75, 0, x1+5, 0), feet=(200, y1-90, 568, min(y1+10, 1011)))
    for h in ('handL', 'handR'):
        u, _, v, _ = R[h]; u, v = max(u, 13), min(v, 755); q = np.where(p[:, u:v].any(1))[0]; R[h] = (u, max(q.min()-5, 13), v, q.max()+5)
    return {h: tuple(round(float(t), 1) for t in shift(a, b, r)) for h, r in R.items()}
def one(s, n):
    xs, ty, cm, h0 = hem(rgb(SRC/f'front/{n}.png'), n); h1 = hem(rgb(path(s, n)), n)[3]; ok = ~np.isnan(h0) & ~np.isnan(h1); d = (h1-h0)[ok]*cm
    return dict(n=n, move=float(d.mean()), vs_truth=float(np.nanmean(h1-ty)*cm), maxcol=float(np.abs(d).max()), cover=float(ok.sum()/(~np.isnan(h0)).sum()),
                H0=dict(zip(xs, h0)), H1={x: v for x, v in zip(xs, h1) if not np.isnan(v)}, cm=cm, **frame(n, path(s, n)))
def pairs(R, c, k='H1'):
    f = lambda a, b: step({x: v for x, v in R[f'{c}_{a}'][k].items() if not np.isnan(v)}, R[f'{c}_{b}'][k], R[f'{c}_{a}']['cm'])
    f2 = lambda a, b: float(np.nanmean([R[f'{c}_{b}'][k][x]-R[f'{c}_{a}'][k][x] for x in set(R[f'{c}_{a}'][k]) & set(R[f'{c}_{b}'][k])]))*R[f'{c}_{a}']['cm']
    return [f2(a, b) for a, b in zip(LENS, LENS[1:])], f2('Lm3', 'Lp6')
def overlay(s, R, out, ns, box=(270, 440, 500, 660), z=2):
    w, h = (box[2]-box[0])*z, (box[3]-box[1])*z; W = Image.new('RGB', (len(ns)*w, 2*h), 'white')
    for i, n in enumerate(ns):
        for j, (p, H) in enumerate(((SRC/f'front/{n}.png', 'H0'), (path(s, n), 'H1'))):
            im = Image.open(p).convert('RGB').crop(box).resize((w, h), Image.LANCZOS); D = ImageDraw.Draw(im)
            for x, y in R[n][H].items():
                if not np.isnan(y): D.point([((x-box[0])*z+q, int((y-box[1]+.5)*z)) for q in (0, 1)], 'red')
            D.text((4, 4), f'{n} {s if j else "3D"}', 'yellow'); W.paste(im, (i*w, j*h))
    W.save(out, quality=92)
def show(r): print(f"{r['n']:9s} 이동 {r['move']:+.2f} truth대비 {r['vs_truth']:+.2f} 열최대 {r['maxcol']:.2f} 열비율 {r['cover']:.2f} | 머리{r['head']} 왼손{r['handL']} 오른손{r['handR']} 발{r['feet']}")
if __name__ == '__main__':
    if sys.argv[1] == 'sel':
        for s in ('S1', 'S2', 'S3'):
            ns = [f'p1A_{l}' for l in LENS]; R = {n: one(s, n) for n in ns}; print('==', s); [show(R[n]) for n in ns]
            st, tot = pairs(R, 'p1A'); m = [abs(R[n]['move']) for n in ns]; print('  0.5 이하', sum(v <= .5 for v in m), '/4, 평균|이동| %.2f' % np.mean(m), '단계', np.round(st, 2), '전체 %.2f' % tot)
            overlay(s, R, OUT/f'sel_{s}.jpg', ns)
    else:
        s = sys.argv[2]; R = {f'{c}_{l}': one(s, f'{c}_{l}') for c in COMBOS for l in LENS+SLV}; [show(r) for r in R.values()]
        for l in LENS: v = [R[f'{c}_{l}']['move'] for c in COMBOS]; print(l, '통과', sum(abs(x) <= .5 for x in v), '/4 (p1A 뺌', sum(abs(x) <= .5 for x in v[1:]), '/3) 평균 %+.2f' % np.mean(v), np.round(v, 2))
        P = {c: pairs(R, c) for c in COMBOS}; Q = {c: pairs(R, c, 'H0') for c in COMBOS}
        for c in COMBOS: print(c, '단계', np.round(P[c][0], 2), '원본', np.round(Q[c][0], 2), '전체 %.2f / 원본 %.2f' % (P[c][1], Q[c][1]))
        print('순서', sum(v > 0 for c in COMBOS for v in P[c][0]), '/12, p1A 뺌', sum(v > 0 for c in COMBOS[1:] for v in P[c][0]), '/9, 단계 평균 %.2f' % np.mean([P[c][0] for c in COMBOS]), '전체 평균 %.2f / 원본 %.2f, 가장 작은 것 %.2f' % (np.mean([P[c][1] for c in COMBOS]), np.mean([Q[c][1] for c in COMBOS]), min(P[c][1] for c in COMBOS)))
        with open(OUT/'values.csv', 'w', newline='', encoding='utf-8-sig') as f:
            w = csv.writer(f); w.writerow(['그림', '밑단 이동 cm', 'truth 대비 cm', '열별 최대 차이 cm', '잰 열 비율', '머리 밀림 px', '왼손', '오른손', '발', '0.5cm 이하', '판정에 씀'])
            for n, r in R.items(): w.writerow([n]+[round(r[k], 3) for k in ('move', 'vs_truth', 'maxcol', 'cover')]+[r[k] for k in ('head', 'handL', 'handR', 'feet')]+[int(abs(r['move']) <= .5), int('_S' not in n)])
        with open(OUT/'steps.csv', 'w', newline='', encoding='utf-8-sig') as f:
            w = csv.writer(f); w.writerow(['조합', '-3→0', '0→+3', '+3→+6', '-3→+6', '원본 -3→0', '원본 0→+3', '원본 +3→+6', '원본 -3→+6'])
            for c in COMBOS: w.writerow([c]+[round(v, 3) for v in P[c][0]+[P[c][1]]+Q[c][0]+[Q[c][1]]])
        for c in COMBOS: overlay(s, R, OUT/f'overlay_{c}.jpg', [f'{c}_{l}' for l in LENS], box=(265, 480, 505, 680) if c[1] == '2' else (265, 440, 505, 640))
