import bpy, numpy as np
def run(tag, order, edges, key_frame, value=0., comp=40., pre=None, dyn=False, sq=.65):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    n = 21; g = np.array([(x/100, 0, z/100) for z in range(n) for x in range(n)], float); F = [(j*n+i, j*n+i+1, (j+1)*n+i+1) for j in range(n-1) for i in range(n-1)]+[(j*n+i, (j+1)*n+i+1, (j+1)*n+i) for j in range(n-1) for i in range(n-1)]
    X = g*[1, 1, sq]; X[:, 1] = .0005*np.sin(np.arange(len(X)))
    m = bpy.data.meshes.new('m'); m.from_pydata(X.tolist(), [], F); o = bpy.data.objects.new('o', m); sc.collection.objects.link(o)
    def keys():
        o.shape_key_add(name='Basis'); k = o.shape_key_add(name='rest'); k.data.foreach_set('co', g.ravel()); k.value = value; return k
    if order == 'key_first': k = keys()
    if pre: o.modifiers.new('p', pre)
    if order == 'key_first': md = o.modifiers.new('c', 'CLOTH')
    else: md = o.modifiers.new('c', 'CLOTH'); k = keys()
    s = md.settings; s.quality = 10; s.mass = .15; s.tension_stiffness = 40; s.compression_stiffness = comp; s.shear_stiffness = 20; s.bending_stiffness = .5; s.rest_shape_key = k; s.use_sewing_springs = edges; s.effector_weights.gravity = 0
    if key_frame: s.sewing_force_max = 1; s.keyframe_insert('sewing_force_max', frame=1)
    if dyn:
        s.use_dynamic_mesh = True
        for f, v in ((1, 0.), (20, 1.)): k.value = v; k.keyframe_insert('value', frame=f)
    got = s.rest_shape_key.name if s.rest_shape_key else None; bpy.context.view_layer.update()
    for f in range(1, 41): sc.frame_set(f)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); q = np.empty(len(e.data.vertices)*3); e.data.vertices.foreach_get('co', q); q = q.reshape(-1, 3)
    c = q[[j*n+10 for j in range(n)]]; print('TEST', tag, 'key', got, 'dynamic', s.use_dynamic_mesh, 'length %.1f cm (start 13.0, rest 20.0)' % (np.linalg.norm(np.diff(c, axis=0), axis=1).sum()*100), flush=True)
run('stretched start 1.4x', 'key_first', False, False, sq=1.4)
run('pre TRIANGULATE', 'key_first', False, False, pre='TRIANGULATE')
run('pre WELD-free EDGE_SPLIT', 'key_first', False, False, pre='EDGE_SPLIT')
run('dynamic mesh', 'key_first', False, False, dyn=True)
run('dynamic mesh + sewing', 'key_first', True, True, dyn=True)
