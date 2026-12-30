"""Blender: place panels round the body, sew them, drape, measure, save.
blender -b -t 7 -P sim.py -- body.npz pants_key pattern.npz out_prefix [key=value ...]"""
import bpy, sys, json, time, os, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--')+1:]; body_f, pants_key, pat_f, out = a[:4]
C = dict(nA=50, nB=45, nC=110, damp=10., quality=20, colq=6, wrap=.94, mass=.15, tension=40., bend=.5, sewf=20., dist=.004, selfd=.002, lift=.035, gap=.02, fric=4., air=1., sewk=3., seamfree=1., sfric=0., sclamp=0., off=103.)
C.update({k: float(v) for k, v in (s.split('=') for s in a[4:])})
t0 = time.time(); B = np.load(body_f); P = np.load(pat_f)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def mk(name, V, F, E=()):
    m = bpy.data.meshes.new(name); m.from_pydata(np.asarray(V, float).tolist(), [tuple(map(int, e)) for e in E], [tuple(map(int, f)) for f in F]); m.update()
    o = bpy.data.objects.new(name, m); sc.collection.objects.link(o); return o
def sd(V, F, pts):
    t = BVHTree.FromPolygons(V.tolist(), F.tolist()); r = np.empty(len(pts))
    for i, p in enumerate(pts):
        l, nr, _, dist = t.find_nearest(Vector(p)); r[i] = dist if (Vector(p)-l).dot(nr) >= 0 else -dist
    return r*1000
def collider(o, out_t):
    o.modifiers.new('col', 'COLLISION'); o.collision.thickness_outer = out_t; o.collision.cloth_friction = C['fric']; o.collision.damping = .5
bo = mk('body', B['V'], B['F']); pa = mk('pants', B[pants_key+'_V'], B[pants_key+'_F'])
collider(bo, .002); collider(pa, .002)
# --- placement (metres; body faces -Y, Z up)
V2, pid, T, sew = P['V']/100, P['pid'], P['T'], P['sew']; J = {k: B['J_'+k] for k in ('shR', 'elR', 'shL', 'elL')}
torso = B['torso_V']; yf, yb = torso[:, 1].min()-C['gap'], torso[:, 1].max()+C['gap']
info = json.loads(str(P['info'])); zh = float(B['z_hps'])+C['lift']
X = np.zeros((len(V2), 3)); X0 = X.copy()
for k, y in ((0, yf), (1, yb)):
    i = pid == k; X[i] = X0[i] = np.c_[V2[i, 0], np.full(i.sum(), y), V2[i, 1]+zh]
caph, bi, cu, zc = info['cap_height']/100, info['bicep']/200, info['cuff']/200, (info['cap_height']-info['sleeve'])/100
AV = B['V'][np.abs(B['V'][:, 0]) > .15]
for k, side in ((2, 'R'), (3, 'L')):
    i = pid == k; a0 = J['sh'+side]; d = J['el'+side]-a0; L = np.linalg.norm(d); d /= L; up = np.cross(d, [0, 1, 0]); up *= np.sign(up[2]); up /= np.linalg.norm(up); fr = np.cross(up, d); fr *= -np.sign(fr[1])
    q = AV-a0; al = q@d; rad = np.linalg.norm(q-al[:, None]*d, axis=1); g_ = L/.2678; ok = (al > .11*g_) & (al < .25*g_) & (rad < .07); off = q[ok]-al[ok][:, None]*d; ce = a0+(off.max(0)+off.min(0))/2   # centre of the upper arm
    x, z = V2[i, 0], V2[i, 1]; w = np.interp(z, [zc, 0], [cu, bi]); th = x/w*C['wrap']*np.pi; Rz = w/(C['wrap']*np.pi)   # nearly closed cone; +x half = front
    base = ce+(Rz*np.cos(th))[:, None]*up+(Rz*np.sin(th))[:, None]*fr
    # between armpit (about 10 cm down the arm) and elbow, squeezed lengthwise; stage C brings it back to its true length (X0)
    k0, end = .105*g_, L-.03*g_; sq = min(1., (end-k0)/-zc); X[i] = base+(k0-z*sq)[:, None]*d; X0[i] = base+(k0-z)[:, None]*d
    print('SLEEVE', side, 'squeeze', round(sq, 2), 'min clearance mm', round(sd(B['V'], B['F'], X[i]).min(), 1), flush=True)
hF_ = P['hemF']; names = P['sew_name']; late = np.char.startswith(names.astype(str), 'arm')
def get(co):
    e = co.evaluated_get(bpy.context.evaluated_depsgraph_get()); q = np.empty(len(e.data.vertices)*3); e.data.vertices.foreach_get('co', q); return q.reshape(-1, 3)
def cloth(tag, X, edges, n, force, grav, selfcol, ramp=None):
    """one Blender cloth run from positions X; ramp=(f0, f1): the spring lengths go to the true pattern lengths between these frames. force/grav/selfcol: [(frame, value)]"""
    global mv
    co = mk('shirt_'+tag, X, T, edges); co.shape_key_add(name='Basis'); rk = co.shape_key_add(name='rest'); rk.data.foreach_set('co', X0.ravel()); rk.value = 0
    md = co.modifiers.new('cloth', 'CLOTH'); s, c = md.settings, md.collision_settings
    s.quality = int(C['quality']); s.mass = C['mass']; s.air_damping = C['air']; s.use_dynamic_mesh = bool(ramp)   # rest_shape_key is ignored by Blender 5.2.6 (tested); a dynamic base mesh does set the spring lengths
    if ramp:   # frame 2: lengths of the placed panels X (sleeves short); until ramp[1]: sleeves grow to the true pattern X0
        k2 = co.shape_key_add(name='placed'); k2.data.foreach_set('co', XP.ravel())
        for k_, keys in ((rk, ((1, 0.), (ramp[0], 0.), (ramp[1], 1.))), (k2, ((1, 0.), (2, 1.), (ramp[0], 1.), (ramp[1], 0.)))):
            for f, v in keys: k_.value = v; k_.keyframe_insert('value', frame=f)
        for lay in co.data.shape_keys.animation_data.action.layers:
            for st_ in lay.strips:
                for bag in st_.channelbags:
                    for fc in bag.fcurves:
                        for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
        rk.value = k2.value = 0
    s.tension_stiffness = s.compression_stiffness = C['tension']; s.shear_stiffness = C['tension']/2; s.bending_stiffness = C['bend']
    s.tension_damping = s.compression_damping = s.shear_damping = C['damp']; s.bending_damping = .5; s.use_sewing_springs = True
    c.collision_quality = int(C['colq']); c.distance_min = C['dist']; c.self_distance_min = C['selfd']; c.self_friction = C['sfric']; c.self_impulse_clamp = C['sclamp']
    if C['seamfree']:   # stitched points must meet (0 mm), self-collision would keep them selfd apart: leave them out of self-collision only
        vg = co.vertex_groups.new(name='seam'); vg.add(np.unique(sew).tolist(), 1., 'REPLACE'); c.vertex_group_self_collisions = 'seam'
    sc.frame_start, sc.frame_end = 1, n; md.point_cache.frame_start, md.point_cache.frame_end = 1, n; g = s.effector_weights
    for f, v in force: s.sewing_force_max = v; s.keyframe_insert('sewing_force_max', frame=f)
    for f, v in grav: g.gravity = v; g.keyframe_insert('gravity', frame=f)
    for f, v in selfcol: c.use_self_collision = v; c.keyframe_insert('use_self_collision', frame=f)
    prev = X
    for f in range(1, n+1):
        sc.frame_set(f)
        if f % 10 == 0 or f == n:
            Y = get(co); gap = np.linalg.norm(Y[edges[:, 0]]-Y[edges[:, 1]], axis=1)*1000; mv = np.linalg.norm(Y-prev, axis=1); prev = Y
            print(f'F{f} {tag} t={time.time()-ts:.0f}s gapmax={gap.max():.1f}mm gapmean={gap.mean():.1f} move_max={mv.max()*1000:.1f} move_med={np.median(mv)*1000:.1f} hemF={Y[hF_, 2].mean():.4f} neck={Y[int(P["hpsR"]), 2]:.4f}', flush=True)
    bpy.data.objects.remove(co); return Y
setup = time.time()-t0; ts = time.time(); XP = X.copy(); snaps = dict(start=X.astype('f4')); q = C['sewf']; mv = None
RESUME = os.environ.get('SIM_RESUME')   # tests only: start from the stage B state of an earlier run
if RESUME and os.path.isdir(RESUME): RESUME = os.path.join(RESUME, os.path.basename(out).split('-')[-1]+'.npz')
if RESUME: Y = np.load(RESUME)['stageB'].astype(float)
else:
    Y = cloth('A', X, sew[~late], int(C['nA']), [(1, .5), (25, q)], [(1, 0.), (2, 0.)], [(1, False)]); snaps['stageA'] = Y.astype('f4')
    Y = cloth('B', Y, sew, int(C['nB']), [(1, .5), (30, q)], [(1, 0.), (2, 0.)], [(1, False)]); snaps['stageB'] = Y.astype('f4')
Y = cloth('C', Y, sew, int(C['nC']), [(1, q), (15, q*3), (45, q*3), (55, q*C['sewk'])], [(1, .1), (20, 1.)], [(1, False), (49, False), (50, True)]+([(int(C['off'])-1, True), (int(C['off']), False)] if C['off'] < C['nC'] else []), (3, 38))
sim_s = time.time()-ts; np.savez(out+'.tmp.npz', V=Y, T=T, sew=sew, pid=pid, V2=P['V'], **snaps)
# --- measurements
gap = np.linalg.norm(Y[sew[:, 0]]-Y[sew[:, 1]], axis=1)*1000
pts = np.vstack([Y, Y[T].mean(1)]); 
wz = B[pants_key+'_V'][:, 2].max()-.02   # trousers are an open shell: only test points below the waist rim, within 4 cm
pen = {k: sd(np.asarray(v, float), f, pts) for k, v, f in (('body', B['V'], B['F']), ('pants', B[pants_key+'_V'], B[pants_key+'_F']))}
E = np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); l0 = np.linalg.norm(V2[E[:, 0]]-V2[E[:, 1]], axis=1); st = np.linalg.norm(Y[E[:, 0]]-Y[E[:, 1]], axis=1)/l0-1
root = np.arange(len(Y)); root[sew[:, 1]] = sew[:, 0]; root = root[root]; TR = root[T]; bv = BVHTree.FromPolygons(Y.tolist(), T.tolist())   # cloth faces that cross other cloth faces (neighbours and faces sharing a seam left out)
cross = sum(1 for i, j in bv.overlap(bv) if i < j and not set(TR[i]) & set(TR[j]))
hF, hB = Y[P['hemF']], Y[P['hemB']]; mid = len(hF)//2
m_ = pts[:, 2] < wz; pen['pants'] = pen['pants'][m_]; pen['pants'] = pen['pants'][np.abs(pen['pants']) < 40]
r = dict(self_cross_pairs=cross, cfg=C, pattern=info, setup_s=round(setup, 1), sim_s=round(sim_s, 1), total_s=round(time.time()-t0, 1),
         seam_gap_mm=dict(mean=gap.mean(), max=gap.max(), over5=int((gap > 5).sum()), n=len(gap), by={k: float(gap[P['sew_name'] == k].max()) for k in sorted(set(P['sew_name'].tolist()))}),
         pen={k: dict(inside_pts=int((v < 0).sum()), over1mm=int((v < -1).sum()), deepest_mm=float(v.min()) if len(v) else 0., pts=len(v)) for k, v in pen.items()},
         strain=dict(mean=st.mean(), p95=np.quantile(st, .95), max=st.max()), last10_move_mm=dict(max=float(mv.max()*1000), median=float(np.median(mv)*1000)),
         hem_cm=dict(front_center=hF[mid, 2]*100, back_center=hB[len(hB)//2, 2]*100, front_mean=hF[:, 2].mean()*100, back_mean=hB[:, 2].mean()*100), nan=bool(np.isnan(Y).any()))
os.replace(out+'.tmp.npz', out+'.npz'); json.dump(r, open(out+'.json', 'w'), indent=1, default=float); print('RESULT', json.dumps(r, default=float), flush=True)
