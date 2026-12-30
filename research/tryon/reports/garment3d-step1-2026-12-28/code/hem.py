"""python hem.py a.json a_mask.png b.json b_mask.png body.npz : hem shift in 3D and in the picture (cm)"""
import sys, json, numpy as np
from PIL import Image
ja, ma, jb, mb = sys.argv[1:5]; A, Bj = json.load(open(ja)), json.load(open(jb))
d3 = {k: A['hem_cm'][k]-Bj['hem_cm'][k] for k in A['hem_cm']}
def bottom(f):
    m = np.asarray(Image.open(f).convert('L')) > 127; h, w = m.shape; c = w//2; cols = range(c-int(w*.09), c+int(w*.09)); return np.array([np.nonzero(m[:, x])[0].max()+1 for x in cols], float), h
a, h = bottom(ma); b, _ = bottom(mb); S = np.load(ja.replace('.json', '.npz')); y = S['V'][S['pid'] == 0]; depth = 4.0+y[y[:, 2] < y[:, 2].min()+.03][:, 1].mean()
cm = depth*100*36/70/h; s = (b-a)*cm
print('HEM', json.dumps(dict(shift3d_cm={k: round(float(v), 2) for k, v in d3.items()}, image_shift_cm_mean=round(float(s.mean()), 2), image_shift_px=round(float((b-a).mean()), 1), cm_per_px=round(cm, 3), columns=len(a))))

for n, j in ((ja, A), (jb, Bj)):   # length on the cloth surface, front, straight down the pattern from the shoulder/neck point and from the front neck
    from scipy.interpolate import LinearNDInterpolator
    q = np.load(n.replace('.json', '.npz')); f = q['pid'] == 0; I = LinearNDInterpolator(q['V2'][f], q['V'][f]); L = j['pattern']['length']
    def ln(x, z0): c = I(np.c_[np.full(300, x), np.linspace(z0, -L+.05, 300)]); c = c[~np.isnan(c[:, 0])]; c = c[::6]; return float(np.linalg.norm(np.diff(c, axis=0), axis=1).sum()*100)
    print('LENGTH', json.dumps(dict(file=n, pattern_cm=L, front_center_pattern=L-j['pattern']['neck_f'], front_center_on_cloth=round(ln(0., -j['pattern']['neck_f']-.05), 2), hps_on_cloth=round((ln(j['pattern']['neck']/2, -1.2)+1.2+ln(-j['pattern']['neck']/2, -1.2)+1.2)/2, 2))))
