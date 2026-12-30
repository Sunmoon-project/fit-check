"""재는 도구 시험: 아는 만큼 밑단을 옮기고, 색·잡음·흐림·주름 그늘을 바꾼 뒤 옮긴 양을 맞히는지 본다."""
import numpy as np
from PIL import Image, ImageFilter
from measure import *
rng = np.random.default_rng(0); err = []; cov = []
def look(a, k):
    im = Image.fromarray(a.clip(0, 255).astype('uint8'))
    if k: im = im.filter(ImageFilter.GaussianBlur(1))
    b = np.asarray(im).astype(float)
    if k:
        b = (b-128)*1.15+128+np.array([8, 0, -8]) + rng.normal(0, 6, b.shape)
        b *= 1 + .12*np.sin(np.arange(b.shape[1])/9)[None, :, None]
    return b.clip(0, 255)
for c in COMBOS:
    for l in LENS:
        n = f'{c}_{l}'; a = rgb(SRC/f'front/{n}.png'); xs, _, cm, h0 = hem(a, n)
        for dy in (-25, -10, -3, 0, 3, 10, 25):
            b = a.copy(); y0 = 330  # 330행 아래만 dy 만큼 옮김
            b[y0+max(dy, 0):1024+min(dy, 0)] = a[y0-min(dy, 0):1024-max(dy, 0)]
            if dy > 0: b[y0:y0+dy] = a[y0]
            for k in (0, 1):
                h = hem(look(b, k), n)[3]; ok = ~np.isnan(h) & ~np.isnan(h0); cov.append(ok.mean())
                e = ((h-h0)[ok].mean()-dy)*cm; err.append(e)
                if abs(e) > .2 or ok.mean() < .8: print(n, dy, k, round(e, 2), round(ok.mean(), 2))
print('시험', len(err), '번, 오차 절대평균 %.3fcm 최대 %.3fcm, 열 비율 최소 %.2f' % (np.mean(np.abs(err)), np.max(np.abs(err)), min(cov)))
