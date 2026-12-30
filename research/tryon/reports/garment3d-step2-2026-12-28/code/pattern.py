"""T-shirt pattern in cm -> triangulated flat panels + stitches (npz).  No GarmentCode code used.
Panel 2D coords: x = right, z = up, HPS (neck/shoulder point) is z=0.  Run: python pattern.py out.npz length=70 ..."""
import sys, json, numpy as np
from scipy.spatial import Delaunay
P = dict(length=70., chest=54., shoulder=46., neck=18.5, drop=4.5, neck_f=9.5, neck_b=2.5,
         armhole=24., sleeve=22., bicep=41., cuff=36., res=1.2)

def seglen(c): return np.linalg.norm(np.diff(c, axis=0), axis=1)
def resample(c, n):
    s = np.r_[0, np.cumsum(seglen(c))]; t = np.linspace(0, s[-1], n + 1)
    return np.c_[np.interp(t, s, c[:, 0]), np.interp(t, s, c[:, 1])]
def bez(a, b, c, d, n=200):
    t = np.linspace(0, 1, n)[:, None]; a, b, c, d = map(np.array, (a, b, c, d))
    return (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d
def line(a, b): return np.array([a, b], float)

def inside(poly, pts):
    x, y = pts.T; r = np.zeros(len(pts), bool); a = poly; b = np.roll(poly, -1, 0)
    for (x1, y1), (x2, y2) in zip(a, b):
        c = (y1 > y) != (y2 > y)
        with np.errstate(divide='ignore', invalid='ignore'):
            r ^= c & (x < (x2-x1)*(y-y1)/(y2-y1) + x1)
    return r

def mesh_panel(edges, res):
    """edges: list of (name, curve, n) forming a closed CCW loop."""
    pts, idx = [], {}
    k = 0; total = sum(e[2] for e in edges)
    for name, c, n in edges:
        r = resample(c, n); pts.append(r[:-1]); idx[name] = [(k+i) % total for i in range(n+1)]; k += n
    B = np.vstack(pts); lo, hi = B.min(0), B.max(0); h = res*np.sqrt(3)/2; G = []
    # rows start from the top so that changing the length does not move the upper mesh
    for j, z in enumerate(np.arange(hi[1], lo[1], -h)):
        x = np.arange(0, hi[0]+res, res) + (res/2 if j % 2 else 0); x = np.unique(np.r_[-x, x])
        G.append(np.c_[x, np.full(len(x), z)])
    G = np.vstack(G); G = G[inside(B, G)]
    d = np.min(np.linalg.norm(G[:, None]-B[None], axis=2), 1); G = G[d > res*0.62]
    V = np.vstack([B, G]); T = Delaunay(V).simplices
    T = T[inside(B, V[T].mean(1))]
    a = V[T[:, 1]]-V[T[:, 0]]; b = V[T[:, 2]]-V[T[:, 0]]; ar = (a[:, 0]*b[:, 1]-a[:, 1]*b[:, 0])/2
    T[ar < 0] = T[ar < 0][:, ::-1]; T = T[np.abs(ar) > 1e-4]
    E = {tuple(sorted(e)) for t in T for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
    miss = sum(tuple(sorted((i, (i+1) % total))) not in E for i in range(total))
    assert miss == 0, f'{miss} boundary edges missing'
    return V, T, idx

def build(**kw):
    p = {**P, **kw}; r = p['res']; n = lambda c: max(2, int(round(seglen(c).sum()/r)))
    W, S, N, D, L, A = p['chest']/2, p['shoulder']/2, p['neck']/2, p['drop'], p['length'], p['armhole']
    arm = bez((W, -A), (W-3.5, -A+1.5), (S-2.5, -A+8), (S, -D)); sh = line((S, -D), (N, 0)); side = line((W, -L), (W, -A))
    flip = lambda c: (c*[-1, 1])[::-1]
    na, ns, nd = n(arm), n(sh), n(side)
    def body(depth):
        nk = bez((N, 0), (N, -depth*.62), (N*.62, -depth), (0, -depth)); hem = line((-W, -L), (W, -L))
        nk = np.vstack([nk, flip(nk)[1:]])
        return mesh_panel([('hem', hem, n(hem)), ('sideR', side, nd), ('armR', arm, na), ('shR', sh, ns), ('neck', nk, n(nk)),
                           ('shL', flip(sh), ns), ('armL', flip(arm), na), ('sideL', flip(side), nd)], r)
    F, K = body(p['neck_f']), body(p['neck_b'])
    b, c, need = p['bicep']/2, p['cuff']/2, 2*seglen(arm).sum()
    x = np.linspace(b, -b, 401); cap = lambda h: np.c_[x, h*(np.cos(np.pi*x/b)+1)/2]
    lo, hi = 0., 30.
    for _ in range(60):
        m = (lo+hi)/2; lo, hi = (m, hi) if seglen(cap(m)).sum() < need else (lo, m)
    h = lo; zc = h-p['sleeve']; C = cap(h); assert zc < -3, 'sleeve too short for this cap'
    us = line((c, zc), (b, 0)); nu = n(us); cuff = line((-c, zc), (c, zc))
    # +x half of the cap goes to the front panel
    SL = mesh_panel([('cuff', cuff, n(cuff)), ('underF', us, nu), ('capF', C[:201], na), ('capB', C[200:], na), ('underB', flip(us), nu)], r)
    names = ['front', 'back', 'sleeveR', 'sleeveL']; panels = [F, K, SL, SL]
    off = np.r_[0, np.cumsum([len(q[0]) for q in panels])]
    V = np.vstack([q[0] for q in panels]); T = np.vstack([q[1]+o for q, o in zip(panels, off)])
    pid = np.repeat(range(4), [len(q[0]) for q in panels])
    e = lambda k, nm: [off[k]+i for i in panels[k][2][nm]]
    st = {'sideR': (e(0, 'sideR'), e(1, 'sideR')), 'sideL': (e(0, 'sideL'), e(1, 'sideL')),
          'shR': (e(0, 'shR'), e(1, 'shR')), 'shL': (e(0, 'shL'), e(1, 'shL')),
          # armR runs underarm->shoulder; capF runs underarm->top, capB top->underarm
          'armFR': (e(0, 'armR'), e(2, 'capF')), 'armBR': (e(1, 'armR'), e(2, 'capB')[::-1]),
          'armFL': (e(0, 'armL')[::-1], e(3, 'capF')), 'armBL': (e(1, 'armL')[::-1], e(3, 'capB')[::-1]),
          'underR': (e(2, 'underF'), e(2, 'underB')[::-1]), 'underL': (e(3, 'underF'), e(3, 'underB')[::-1])}
    sew = np.array([q for a, b_ in st.values() for q in zip(a, b_)]); sn = np.array([k for k, (a, _) in st.items() for _ in a])
    info = dict(p, cap_height=h, armhole_len=need, verts=len(V), tris=len(T), stitches=len(sew))
    return dict(V=V, T=T, pid=pid, sew=sew, sew_name=sn, hemF=e(0, 'hem'), hemB=e(1, 'hem'), neckF=e(0, 'neck'), neckB=e(1, 'neck'),
                cuffR=e(2, 'cuff'), cuffL=e(3, 'cuff'), hpsR=e(0, 'shR')[-1], info=json.dumps(info))
if __name__ == '__main__':
    d = build(**{k: float(v) for k, v in (a.split('=') for a in sys.argv[2:])}); np.savez(sys.argv[1], **d); print(d['info'])
