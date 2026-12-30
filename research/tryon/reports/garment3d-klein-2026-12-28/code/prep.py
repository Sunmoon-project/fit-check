"""달라진 자리 마스크와 다른 크기의 시작 그림을 만든다. python prep.py <설정> <조합> [크기,..]"""
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import maximum_filter
from measure import OUT, SRC, LENS, SLV, rgb
def gmask(n): return np.asarray(Image.open(SRC/f'mask_garment/{n}.png').convert('L')) > 127
def grow(m, r): return maximum_filter(m, 2*r+1, mode='nearest')
def region(c):
    m = grow(np.any([gmask(f'{c}_{l}') for l in LENS+SLV], 0), 12); d = m.copy()
    for k in range(1, 49): d[k:] |= m[:-k]
    return d
def parts(a, g):  # 3D 원본을 옷·바지·피부·배경으로 나눔
    s = a.max(-1)-a.min(-1); dark = a.mean(-1) < 125
    return dict(g=g, pants=~g & dark, skin=~g & ~dark & (s > 25), bg=~g & ~dark & (s <= 25))
def init(base_out, c, l):
    a0, a1 = rgb(SRC/f'front/{c}_base.png'), rgb(SRC/f'front/{c}_{l}.png'); g0, g1 = gmask(f'{c}_base'), gmask(f'{c}_{l}')
    p0, p1 = parts(a0, g0), parts(a1, g1); r = region(c); new = base_out.copy()
    need = r & (g1 | grow(g0, 4))  # 옷이 놓일 자리와 기준 옷이 비켜난 자리만 바꿈. 나머지는 바뀐 기준 그림
    near = grow(g0, 60)
    for k in p1:
        t = need & p1[k]; s = p0[k] & near & ~grow(~p0[k], 3)
        if not t.any(): continue
        if s.sum() < 50: new[t] = a1[t]; continue
        A, B = a0[s], base_out[s]; f = np.clip(B.std(0)/(A.std(0)+1e-3), .6, 1.6)
        new[t] = (a1[t]-np.median(A, 0))*f+np.median(B, 0)
    return new.clip(0, 255), r
def paste(res, base_out, r):  # 자리 밖은 바뀐 기준 그림
    w = np.asarray(Image.fromarray(r.astype('uint8')*255).filter(ImageFilter.GaussianBlur(3))).astype(float)[..., None]/255
    return res*w+base_out*(1-w)
def save(a, p): p.parent.mkdir(parents=True, exist_ok=True); Image.fromarray(np.uint8(np.round(a))).save(p)
