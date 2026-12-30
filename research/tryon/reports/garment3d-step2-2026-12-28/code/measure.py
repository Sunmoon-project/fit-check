"""python measure.py DIR combo [combo ...] : judge value = shift of the front hem, whole width, in the front-panel-only mask"""
import sys, json, csv, os, numpy as np
from PIL import Image
D = sys.argv[1]; rows = []; steps = []
def bottom(f):   # lowest front-panel pixel edge per column (nan = none)
    m = np.asarray(Image.open(f).convert('L')) > 127; h = m.shape[0]; b = h-np.argmax(m[::-1], axis=0).astype(float); b[~m.any(0)] = np.nan; return b
def proj(t, w=768):   # projected 3D hem polyline: lowest y per pixel column
    p = np.array(t['hem_front']['px']); y = np.full(w, np.nan)
    for (x0, y0), (x1, y1) in zip(p[:-1], p[1:]):
        if x0 > x1: x0, y0, x1, y1 = x1, y1, x0, y0
        for x in range(int(np.ceil(x0-.5)), int(np.floor(x1-.5))+1): v = y0 if x1 == x0 else y0+(x+.5-x0)/(x1-x0)*(y1-y0); y[x] = np.fmax(y[x], v)
    return y
for co in sys.argv[2:]:
    q = {}
    for z in ('base', 'Lm3', 'Lp3', 'Lp6', 'Sm3', 'Sp3'):
        n = f'{D}/{co}_{z}'
        if not os.path.exists(n+'_truth.json'): continue
        r, t = json.load(open(n+'.json')), json.load(open(n+'_truth.json')); g = r['seam_gap_mm']; p = r['pen']
        q[z] = dict(t=t, m=bottom(n+'_maskfront.png'), p=proj(t))
        in1 = p['body']['over1mm']+t['pants_inside_over1mm_all']; nk = [t['neck_front']['cm'][k][2]-t['body_hps_cm'] for k in (0, -1)]; hz = np.array(t['hem_front']['cm']); tilt = hz[hz[:, 0] < 0, 2].mean()-hz[hz[:, 0] >= 0, 2].mean(); cd = t['cuffR']['along_arm_cm']-t['cuffL']['along_arm_cm']
        why = [w for w, b in (('neck height', max(map(abs, nk)) > 4), ('cuffs uneven', abs(cd) > 2), ('hem tilted', abs(tilt) > 3), ('nan', r['nan']), ('seam>10mm', g['max'] > 10), ('seam>5mm over 1%', g['over5'] > .01*g['n']), ('inside body', in1 > 5)) if b]
        rows.append(dict(item=f'{co}_{z}', length=t['pattern']['length'], sleeve=t['pattern']['sleeve'], sim_s=r['total_s'], seam_max_mm=round(g['max'], 1), seam_over5=g['over5'], seams=g['n'], inside_pts=p['body']['inside_pts']+p['pants']['inside_pts'], inside_over1mm=in1, move_med_mm=round(r['last10_move_mm']['median'], 1), move_max_mm=round(r['last10_move_mm']['max'], 1),
            neck_vs_body_cm='/'.join(f'{v:.1f}' for v in nk), hem_tilt_cm=round(float(tilt), 2), mask_vs_proj_px=round(float(np.nanmean(q[z]['m']-q[z]['p'])), 2), hem_front_cm=round(t['hem3d_front_mean_cm'], 2), cuffR_arm_cm=round(t['cuffR']['along_arm_cm'], 2), cuffL_arm_cm=round(t['cuffL']['along_arm_cm'], 2), auto_fail='; '.join(why)))
    for a, b, k in (('Lm3', 'base', 'step'), ('base', 'Lp3', 'step'), ('Lp3', 'Lp6', 'step'), ('base', 'Lp6', 'total+6'), ('Sm3', 'base', 'sleeve'), ('base', 'Sp3', 'sleeve')):
        if a not in q or b not in q: continue
        A, B = q[a], q[b]; cm = A['t']['cm_per_px_at_front_hem']; 
        ok = ~np.isnan(A['p']+B['p']+A['m']+B['m']); x_ = np.nonzero(ok)[0]; ok[:x_[0]+2] = False; ok[x_[-1]-1:] = False   # whole hem common to both sizes, 2 px trimmed at each end
        d = dict(combo=co, pair=f'{a}->{b}', kind=k)
        d.update(image_cm=float((B['m']-A['m'])[ok].mean()*cm), projected_cm=float((B['p']-A['p'])[ok].mean()*cm), columns=int(ok.sum()), d3_front_mean=A['t']['hem3d_front_mean_cm']-B['t']['hem3d_front_mean_cm'], d3_front_center=A['t']['hem3d_front_center_cm']-B['t']['hem3d_front_center_cm'], d3_back_mean=A['t']['hem3d_back_mean_cm']-B['t']['hem3d_back_mean_cm'],
                 cuffR=B['t']['cuffR']['along_arm_cm']-A['t']['cuffR']['along_arm_cm'], cuffL=B['t']['cuffL']['along_arm_cm']-A['t']['cuffL']['along_arm_cm']); steps.append({k_: round(v, 2) if isinstance(v, float) else v for k_, v in d.items()})
def dump(f, R):
    if R: w = csv.DictWriter(open(f, 'w', newline='', encoding='utf-8-sig'), R[0].keys()); w.writeheader(); w.writerows(R)
dump(D+'/items.csv', rows); dump(D+'/shifts.csv', steps)
for R in (rows, steps):
    if R: print(' | '.join(R[0]))
    for x in R: print(' | '.join(str(v) for v in x.values()))
s = [x for x in steps if x['kind'] == 'step']
if s: print('JUDGE image shift mean of', len(s), 'steps =', round(float(np.mean([x['image_cm'] for x in s])), 3), 'cm; min', min(x['image_cm'] for x in s), 'max', max(x['image_cm'] for x in s), '| projected', round(float(np.mean([x['projected_cm'] for x in s])), 3), '| 3D front mean', round(float(np.mean([x['d3_front_mean'] for x in s])), 3))
print('AUTO FAIL', sum(bool(r['auto_fail']) for r in rows), 'of', len(rows))
