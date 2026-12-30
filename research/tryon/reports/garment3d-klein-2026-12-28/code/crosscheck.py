"""색을 쓰지 않는 확인: 열마다 truth ±30px 에서 밝기가 가장 크게 어두워지는 자리의 전후 차이(열 중앙값, cm). 다리 위 열만 쓴다."""
import numpy as np
from measure import *
def edge(a, n):
    xs, ty, cm = truth(n); g = a.mean(-1); out = []
    for x, y in zip(xs, ty): c = g[int(y)-30:int(y)+31, x]; d = c[:-2]-c[2:]; out.append(int(y)-30+1+d.argmax())
    return np.array(out, float), cm
M = {}
for c in COMBOS:
    for l in LENS:
        n = f'{c}_{l}'; h0, cm = edge(rgb(SRC/f'front/{n}.png'), n); h1, _ = edge(rgb(OUT/f'klein/S3/{n}.png'), n); M[n] = np.median(h1-h0)*cm
    print(c, [round(M[f'{c}_{l}'], 2) for l in LENS])
print('최대 |이동|', round(max(map(abs, M.values())), 2))
