"""blender -b -t 7 -P render.py -- body.npz pants_key sim.npz out.png [view=front|side|back|threeq] [w=768 h=1024 spp=48]"""
import bpy, sys, json, time, numpy as np
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
a = sys.argv[sys.argv.index('--')+1:]; body_f, pk, sim_f, out = a[:4]; o = dict(view='front', w='768', h='1024', spp='48', key='V', color='0.10,0.20,0.42'); o.update(s.split('=') for s in a[4:])
t0 = time.time(); B = np.load(body_f); S = np.load(sim_f); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def mat(name, col, rough, noise=0, bump=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    if bump:
        t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = noise; c = nt.nodes.new('ShaderNodeTexCoord'); u = nt.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .001
        nt.links.new(c.outputs['Object'], t.inputs['Vector']); nt.links.new(t.outputs[0], u.inputs['Height']); nt.links.new(u.outputs['Normal'], b.inputs['Normal'])
    return m
def mk(name, V, F, m, sub=0):
    d = bpy.data.meshes.new(name); d.from_pydata(np.asarray(V, float).tolist(), [], [tuple(map(int, f)) for f in F]); d.polygons.foreach_set('use_smooth', [True]*len(d.polygons)); d.update(); d.materials.append(m)
    q = bpy.data.objects.new(name, d); sc.collection.objects.link(q)
    if sub: s = q.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = sub
    return q
mk('body', B['V'], B['F_vis'], mat('skin', (.62, .40, .29), .55), 1); mk('pants', B[pk+'_V'], B[pk+'_F'], mat('denim', (.045, .045, .055), .9, 900, .3), 1)
# weld stitched vertex pairs (union-find) only for the picture; measurements use the raw result
V = S[o['key']].astype(float); T = S['T']; par = np.arange(len(V))
def root(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
if o['key'] == 'V':
    for i, j in S['sew']: par[root(i)] = root(j)
r = np.array([root(i) for i in range(len(V))]); W = np.zeros_like(V); n = np.zeros(len(V)); np.add.at(W, r, V); np.add.at(n, r, 1); W[n > 0] /= n[n > 0][:, None]
u, inv = np.unique(r, return_inverse=True); F = inv[r[T]] if False else np.searchsorted(u, r[T]); F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
Q = W[u]; N = [set() for _ in Q]; ed = {}
for t in F:
    for a_, b_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): N[a_].add(b_); N[b_].add(a_); k_ = (min(a_, b_), max(a_, b_)); ed[k_] = ed.get(k_, 0)+1
rim = {i for e, c_ in ed.items() if c_ == 1 for i in e}   # hem, cuffs, neck: never moved
near = {int(np.searchsorted(u, r[i])) for i in S['sew'].ravel()} if o['key'] == 'V' else set(); near |= {j for i in near for j in N[i]}; near = [i for i in near if i not in rim]
for _ in range(4): Q0 = Q.copy(); Q[near] = [.5*Q0[i]+.5*Q0[list(N[i])].mean(0) for i in near]   # iron the seam (picture only)
sh = mk('shirt', Q, F, mat('cotton', tuple(map(float, o['color'].split(','))), .85, 700, .4), 1)
import bmesh
bm = bmesh.new(); bm.from_mesh(sh.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(sh.data); bm.free()   # panels are wound differently; make all faces point outwards
so = sh.modifiers.new('t', 'SOLIDIFY'); so.thickness = .0012; so.offset = 1
H = float(B['V'][:, 2].max()); tz = H*.52
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 70; cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 36
ang = dict(front=0, threeq=40, side=90, back=180)[o['view']]*np.pi/180; D = 4.0; p = Vector((D*np.sin(ang), -D*np.cos(ang), tz)); cam.location = p; cam.rotation_euler = (Vector((0, 0, tz))-p).to_track_quat('-Z', 'Y').to_euler()
def area(loc, size, e):
    l = bpy.data.lights.new('l', 'AREA'); l.size = size; l.energy = e; q = bpy.data.objects.new('l', l); q.location = loc; q.rotation_euler = (Vector((0, 0, 1.1))-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(q)
rot = lambda x, y, z: (x*np.cos(ang)-y*np.sin(ang), x*np.sin(ang)+y*np.cos(ang), z)
area(rot(-2.6, -2.6, 2.8), 1.2, 170); area(rot(2.8, -2.2, 1.6), 2.2, 45)
wl = bpy.data.worlds.new('w'); sc.world = wl; wl.use_nodes = True; bg = next(x for x in wl.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.8, .82, .85, 1); bg.inputs[1].default_value = .55
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(o['spp']); sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = int(o['w']), int(o['h']), 100; sc.render.filepath = out; sc.render.image_settings.file_format = 'PNG'
if o.get('mask'):   # mark front and back panels
    me_ = sh.data
    key = lambda pid_: {tuple(sorted(np.searchsorted(u, r[t]).tolist())) for t in T[S['pid'][T[:, 0]] == pid_]}
    for slot, (nm, pid_) in enumerate((('cottonfront', 0), ('cottonback', 1)), 1):
        m2 = bpy.data.materials.new(nm); m2.use_nodes = True; me_.materials.append(m2); K = key(pid_)
        for q_ in me_.polygons:
            if tuple(sorted(q_.vertices)) in K: q_.material_index = slot
if o.get('mask'):   # shirt = white, everything else = black, 1 sample per pixel: used to read the hem from the picture
    for m in bpy.data.materials:
        nt = m.node_tree; e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (1, 1, 1, 1) if m.name.startswith('cotton') else (0, 0, 0, 1)
        nt.links.new(e.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    bg.inputs[1].default_value = 0; sc.cycles.samples = 1; sc.cycles.use_denoising = False; sc.cycles.pixel_filter_type = 'BOX'
t1 = time.time(); bpy.ops.render.render(write_still=True)
if o.get('mask'):   # second mask: front panel only (the back hem can show between the legs)
    for nm in ('cotton', 'cottonback'): next(n for n in bpy.data.materials[nm].node_tree.nodes if n.type == 'EMISSION').inputs[0].default_value = (0, 0, 0, 1)
    sc.render.filepath = out.replace('_mask.png', '_maskfront.png'); bpy.ops.render.render(write_still=True)
px = lambda q: [round(float(c), 3) for c in (lambda v: (v.x*int(o['w']), (1-v.y)*int(o['h'])))(world_to_camera_view(sc, cam, Vector(q)))]
if o.get('truth'):   # 3D answers in cm and pixels, from the raw (not ironed) simulation
    P = np.load(o['truth']); R3 = S['V'].astype(float); pts = lambda k: dict(px=[px(R3[i]) for i in P[k]], cm=(R3[P[k]]*100).round(3).tolist())
    J_ = {k: B['J_'+k] for k in ('shR', 'elR', 'shL', 'elL')}
    def cuff(sd):
        c = R3[P['cuff'+sd]].mean(0); a = J_['sh'+sd]; d = J_['el'+sd]-a; d = d/np.linalg.norm(d); return dict(center_cm=(c*100).round(3).tolist(), center_px=px(c), along_arm_cm=float((c-a)@d*100))
    F_ = R3[P['hemF']]; K_ = R3[P['hemB']]; d_ = 4.0+float(F_[:, 1].mean())
    from mathutils.bvhtree import BVHTree
    bv = BVHTree.FromPolygons(B[pk+'_V'].tolist(), B[pk+'_F'].tolist()); lim = B[pk+'_V'][:, 2].max()-.02; deep = 0   # no distance cut-off
    for w_ in np.vstack([R3, R3[T].mean(1)]):
        if w_[2] < lim: l_, n_, _, d2 = bv.find_nearest(Vector(w_)); deep += (Vector(w_)-l_).dot(n_) < 0 and d2 > .001
    json.dump(dict(pants_inside_over1mm_all=int(deep), body_hps_cm=float(B['z_hps'])*100, image=[int(o['w']), int(o['h'])], axes='cm: x=picture right, y=away from camera, z=up from floor; px: x right, y down', cm_per_px_at_front_hem=d_*100*36/70/int(o['h']), hem_front=pts('hemF'), hem_back=pts('hemB'), neck_front=pts('neckF'), cuff_right_of_picture=pts('cuffR'), cuff_left_of_picture=pts('cuffL'),
        cuffR=cuff('R'), cuffL=cuff('L'), hem3d_front_mean_cm=float(F_[:, 2].mean()*100), hem3d_back_mean_cm=float(K_[:, 2].mean()*100), hem3d_front_center_cm=float(F_[len(F_)//2, 2]*100), pattern=json.loads(str(P['info']))), open(out.replace('_mask.png', '_truth.json'), 'w'), indent=1)
print('RENDER', json.dumps(dict(out=out, render_s=round(time.time()-t1, 1), total_s=round(time.time()-t0, 1), px_per_cm_at_body=int(o['h'])/(36/70*D*100))), flush=True)
