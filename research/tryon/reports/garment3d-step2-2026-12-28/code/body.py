"""Anny body (default 'anny' topology only) + two fixed trousers.  python body.py out.npz height=174 gender=0 ...
Trousers are shells grown from this body's own surface (not sewn): p1 slim, p2 straight."""
import sys, json, os, torch, anny, numpy as np
from collections import defaultdict
o = dict(height=174., gender=0., age=.67, muscle=.5, weight=.5, proportions=.5); o.update({k: float(v) for k, v in (s.split('=') for s in sys.argv[2:])})
m = anny.Anny(rig='anny', topology='anny').to(dtype=torch.float32); pose = torch.eye(4)[None, None].repeat(1, m.bone_count, 1, 1)
def run(h):
    q = m(pose_parameters=pose, phenotype_kwargs={k: (h if k == 'height' else o[k]) for k in m.phenotype_labels}); return q['vertices'][0].numpy().astype(float), q['bone_poses'][0].numpy()
lo, hi = 0., 1.
for _ in range(14):
    h = (lo+hi)/2; V, BP = run(h); lo, hi = (h, hi) if np.ptp(V[:, 2])*100 < o['height'] else (lo, h)
F = np.asarray(m.faces); F = F.numpy() if hasattr(F, 'numpy') else F; g = V[:, 2].min(); V[:, 2] -= g
J = {n: BP[i][:3, 3]-[0, 0, g] for i, n in enumerate(m.bone_labels)}
seg = lambda P, a, b: (lambda t: np.linalg.norm(P-(a+t[:, None]*(b-a)), axis=1))(np.clip((P-a)@(b-a)/((b-a)@(b-a)), 0, 1))
sh, el = J['upperarm01.L'], J['lowerarm01.L']; t = (V-sh)@(el-sh)/((el-sh)@(el-sh)); arm = (t > .45) & (t < 1) & (seg(V, sh, el) < .09); arm_r = np.quantile(seg(V[arm], sh, el), .95)
k = (np.abs(np.abs(V[:, 0])-.0925) < .012) & (V[:, 2] < J['neck02'][2]+.02) & (V[:, 2] > J['clavicle.L'][2]-.05); z_hps = V[k, 2].max()
tor = V[(np.abs(V[:, 0]) < .17) & (V[:, 2] > J['upperleg01.L'][2]) & (V[:, 2] < J['neck01'][2])]
nb = defaultdict(set)
for a, b, c in F: nb[a] |= {b, c}; nb[b] |= {a, c}; nb[c] |= {a, b}
def normals(V, F):
    n = np.zeros_like(V); f = np.cross(V[F[:, 1]]-V[F[:, 0]], V[F[:, 2]]-V[F[:, 0]])
    for i in range(3): np.add.at(n, F[:, i], f)
    return n/np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
S_ = o['height']/174.; waist = J['upperleg01.L'][2]+.095*S_; hand = np.abs(V[:, 0]) > .27*S_
sel = (V[:, 2] < waist) & (V[:, 2] > J['foot.L'][2]+.015) & ~hand; pf = F[sel[F].all(1)]
u = np.unique(pf); ix = -np.ones(len(V), int); ix[u] = range(len(u)); PF = ix[pf]; PN = [[ix[j] for j in nb[i] if ix[j] >= 0] for i in u]; BN = normals(V, F)[u]
crotch = V[(np.abs(V[:, 0]) < .01) & (V[:, 2] > .5) & (V[:, 2] < waist), 2].min()
def smooth(Q, n):
    for _ in range(n): Q = np.array([.5*Q[i]+.5*Q[p].mean(0) if p else Q[i] for i, p in enumerate(PN)])
    return Q
ec = defaultdict(int)
for t_ in PF:
    for a, b in ((0, 1), (1, 2), (2, 0)): ec[tuple(sorted((t_[a], t_[b])))] += 1
rim = np.array(sorted({i for e, c_ in ec.items() if c_ == 1 for i in e})); rim = rim[V[u][rim, 2] < .3]
def trousers(ease, tube):
    Q = V[u]+BN*ease
    if tube:
        s = np.sign(Q[:, 0]); s[s == 0] = 1; A = np.array([J['upperleg02.L'], J['lowerleg01.L'], J['foot.L']]); z = Q[:, 2]; ax = np.c_[s*np.interp(-z, -A[:, 2], A[:, 0]), np.interp(-z, -A[:, 2], A[:, 1])]
        d = Q[:, :2]-ax; r = np.linalg.norm(d, axis=1); w = np.clip((crotch+.02-z)/.12, 0, 1); rn = np.maximum(r, r*(1-w)+tube*w); Q[:, :2] = ax+d/np.maximum(r, 1e-6)[:, None]*rn[:, None]
        b = z < crotch-.01; Q[b, 0] = s[b]*np.maximum(np.abs(Q[b, 0]), .004)
    Q = smooth(Q, 12 if tube else 6)
    d = ((Q-V[u])*BN).sum(1); low = d < ease*.6; Q[low] += BN[low]*(ease*.6-d[low])[:, None]   # keep it outside the skin
    Q = smooth(Q, 1); Q[rim, 2] = J['foot.L'][2]+.02; return Q   # straight ankle hem
vis = ~(sel & (V[:, 2] < waist-.02) & (V[:, 2] > J['foot.L'][2]+.04))
chest = V[(np.abs(V[:, 2]-(sh[2]-.13)) < .012) & (np.abs(V[:, 0]) < .19)]; from scipy.spatial import ConvexHull
girth = lambda P: ConvexHull(P[:, :2]).area*100
i = dict(o, height_param=h, height_cm=np.ptp(V[:, 2])*100, chest_cm=girth(chest), shoulder_joint_cm=sh[0]*200, z_hps_cm=z_hps*100, waist_cm_z=waist*100, crotch_z=crotch*100, arm_r_cm=arm_r*100, anny=anny.__version__ if hasattr(anny, '__version__') else '')
np.savez(sys.argv[1], V=V, F=F, F_vis=F[vis[F].any(1)], p1_V=trousers(.008, 0), p1_F=PF, p2_V=trousers(.012, .098*S_), p2_F=PF, torso_V=tor, z_hps=z_hps, arm_r=arm_r,
         J_shR=sh, J_elR=el, J_shL=J['upperarm01.R'], J_elL=J['lowerarm01.R'], info=json.dumps(i, default=float)); print(json.dumps(i, default=float))
c = os.environ['ANNY_CACHE_DIR']; bad = [p for p, d, f in os.walk(c) if 'noncommercial' in p.lower() or any('noncommercial' in x.lower() or 'smpl' in x.lower() for x in f)]; print('noncommercial files in cache:', bad); assert not bad
