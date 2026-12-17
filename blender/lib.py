"""TREMPE - shared Blender helpers for procedural asset building.

Conventions (Blender side): metres, Z up, the character faces -Y, its left is +X.
The glTF exporter (+Y up) maps Blender (x, y, z) -> glTF/three (x, z, -y).
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix

D2R = math.pi / 180.0
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MODELS = os.path.join(ROOT, 'public', 'assets', 'models')


def log(*a):
    print('[trempe]', *a, flush=True)


# --------------------------------------------------------------------------- joints
JOINTS_THREE = {
    'bassin': (0.0, 0.98, 0.0),
    'torse': (0.0, 1.05, 0.0),
    'tete': (0.0, 1.56, 0.0),
    'epaule_g': (0.22, 1.46, 0.0),
    'coude_g': (0.22, 1.18, 0.0),
    'poignet_g': (0.22, 0.92, 0.0),
    'hanche_g': (0.11, 0.96, 0.0),
    'genou_g': (0.11, 0.52, 0.0),
    'cheville_g': (0.11, 0.10, 0.0),
}


def three_to_bl(p):
    return Vector((p[0], -p[2], p[1]))


def bl_to_three(p):
    return (p[0], p[2], -p[1])


JOINTS = {k: three_to_bl(v) for k, v in JOINTS_THREE.items()}

# --------------------------------------------------------------------------- materials
MATS = {
    'metal': dict(c=(0.40, 0.41, 0.43), m=1.0, r=0.36),
    'interieur': dict(c=(0.04, 0.03, 0.025), m=0.2, r=0.85, e=(1.0, 0.30, 0.05), es=0.35),
    'acier': dict(c=(0.56, 0.57, 0.59), m=1.0, r=0.24),
    'cuir': dict(c=(0.13, 0.075, 0.045), m=0.0, r=0.72),
    'laiton': dict(c=(0.80, 0.60, 0.30), m=1.0, r=0.32),
    'bois': dict(c=(0.26, 0.16, 0.09), m=0.0, r=0.78),
    'bronze': dict(c=(0.58, 0.40, 0.24), m=1.0, r=0.42),
    'pierre': dict(c=(0.46, 0.44, 0.41), m=0.0, r=0.88),
}


def material(name):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    d = MATS[name]
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = None
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            bsdf = n
    if bsdf is None:
        bsdf = m.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
        out = [n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL'][0]
        m.node_tree.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs['Base Color'].default_value = (*d['c'], 1.0)
    bsdf.inputs['Metallic'].default_value = d['m']
    bsdf.inputs['Roughness'].default_value = d['r']
    if 'e' in d:
        bsdf.inputs['Emission Color'].default_value = (*d['e'], 1.0)
        bsdf.inputs['Emission Strength'].default_value = d.get('es', 1.0)
    m.diffuse_color = (*d['c'], 1.0)
    m.metallic = d['m']
    m.roughness = d['r']
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# --------------------------------------------------------------------------- math helpers
def pchip(xs, ys, x, flat_ends=False):
    """Monotone cubic interpolation (no overshoot)."""
    xs = np.asarray(xs, float)
    ys = np.asarray(ys, float)
    x = np.asarray(x, float)
    n = len(xs)
    h = np.diff(xs)
    d = np.diff(ys) / h
    m = np.zeros(n)
    for k in range(1, n - 1):
        if d[k - 1] * d[k] > 0:
            w1 = 2 * h[k] + h[k - 1]
            w2 = h[k] + 2 * h[k - 1]
            m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k])
    if not flat_ends:
        m[0] = d[0]
        m[-1] = d[-1]
    xc = np.clip(x, xs[0], xs[-1])
    i = np.clip(np.searchsorted(xs, xc, side='right') - 1, 0, n - 2)
    t = (xc - xs[i]) / h[i]
    t2 = t * t
    t3 = t2 * t
    return ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
            + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1])


def sym_deg(phi):
    """Angle (rad, 0 = front) -> 0..180 degrees, symmetric left/right."""
    p = np.mod(np.asarray(phi, float), 2 * math.pi)
    return np.degrees(np.minimum(p, 2 * math.pi - p))


def se_xy(phi, W, Df, Db, n=2.3, cx=0.0, cy=0.0):
    """Superellipse cross-section. phi=0 -> front (-Y), phi=90deg -> left (+X)."""
    s = np.sin(phi)
    c = np.cos(phi)
    e = 2.0 / n
    x = W * np.sign(s) * np.abs(s) ** e
    D = np.where(c >= 0, Df, Db)
    y = -D * np.sign(c) * np.abs(c) ** e
    return cx + x, cy + y


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-12)


def perp(n):
    n = unit(n)
    a = np.array([0.0, 0.0, 1.0]) if abs(n[2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    t = unit(np.cross(n, a))
    return t, np.cross(n, t)


def rot_about(v, axis, ang):
    axis = unit(axis)
    v = np.asarray(v, float)
    return (v * math.cos(ang) + np.cross(axis, v) * math.sin(ang)
            + axis * np.dot(axis, v) * (1 - math.cos(ang)))


def stack(X, Y, Z):
    X, Y, Z = np.broadcast_arrays(np.asarray(X, float), np.asarray(Y, float), np.asarray(Z, float))
    return np.stack([X, Y, Z], axis=-1)


# --------------------------------------------------------------------------- reference fns (orientation)
def ref_axis(x0=0.0, y0=0.0):
    """Interior = vertical axis through (x0, y0)."""
    return lambda c: Vector((x0, y0, c.z))


def ref_point(p):
    p = Vector(p)
    return lambda c: p


def ref_dir(d):
    """Normals should point along d."""
    d = Vector(d)
    return lambda c: c - d


def ref_line(a, b):
    a = Vector(a)
    u = (Vector(b) - a).normalized()
    return lambda c: a + u * (c - a).dot(u)


# --------------------------------------------------------------------------- grid -> bmesh
def grid_bm(P, closed_u=False, closed_v=False, keep=None, UV=None):
    """P: (nv, nu, 3). Face (j,i) = (j,i)->(j,i+1)->(j+1,i+1)->(j+1,i).
    UV optional (nv(+1), nu+1, 2): per-corner UVs (extra column/row for seams)."""
    nv, nu = P.shape[0], P.shape[1]
    bm = bmesh.new()
    vs = [bm.verts.new((float(p[0]), float(p[1]), float(p[2]))) for p in P.reshape(-1, 3)]
    uvl = bm.loops.layers.uv.new('UVMap') if UV is not None else None
    iu = nu if closed_u else nu - 1
    jv = nv if closed_v else nv - 1
    for j in range(jv):
        for i in range(iu):
            if keep is not None and not keep[j, i]:
                continue
            i2 = (i + 1) % nu
            j2 = (j + 1) % nv
            q = [vs[j * nu + i], vs[j * nu + i2], vs[j2 * nu + i2], vs[j2 * nu + i]]
            try:
                f = bm.faces.new(q)
            except ValueError:
                continue
            if uvl is not None:
                cs = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
                for lp, (a, b) in zip(f.loops, cs):
                    lp[uvl].uv = (float(UV[a, b, 0]), float(UV[a, b, 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.normal_update()
    return bm


def orient(bm, ref):
    if ref is None:
        return
    bm.normal_update()
    s = 0.0
    for f in bm.faces:
        c = f.calc_center_median()
        s += f.normal.dot(c - ref(c)) * f.calc_area()
    if s < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.normal_update()


def grid_normals(P, closed_u=False, ref=None):
    if closed_u:
        du = np.roll(P, -1, axis=1) - np.roll(P, 1, axis=1)
    else:
        du = np.gradient(P, axis=1)
    dv = np.gradient(P, axis=0)
    N = unit(np.cross(du, dv))
    if ref is not None:
        flat = P.reshape(-1, 3)
        Nf = N.reshape(-1, 3)
        step = max(1, len(flat) // 300)
        s = 0.0
        for k in range(0, len(flat), step):
            r = ref(Vector(flat[k]))
            s += float(np.dot(Nf[k], flat[k] - np.array(r)))
        if s < 0:
            N = -N
    return N


def boundary_loops(bm):
    """Closed boundary loops of an open surface: list of (co[N,3], nrm[N,3], out[N,3])."""
    bedges = [e for e in bm.edges if e.is_boundary]
    adj = {}
    for e in bedges:
        for v in e.verts:
            adj.setdefault(v.index, []).append(e)
    used = set()
    loops = []
    bm.verts.index_update()
    for e0 in bedges:
        if e0.index in used:
            continue
        used.add(e0.index)
        start = e0.verts[0]
        cur = e0.verts[1]
        seq = [start, cur]
        edges = [e0]
        while True:
            nxt = [e for e in adj[cur.index] if e.index not in used]
            if not nxt:
                break
            e = nxt[0]
            used.add(e.index)
            edges.append(e)
            cur = e.other_vert(cur)
            if cur == start:
                break
            seq.append(cur)
        if len(seq) < 3:
            continue
        # outward (beyond the edge, in the surface tangent plane) per vertex
        outs = {v.index: Vector((0, 0, 0)) for v in seq}
        for e in edges:
            f = e.link_faces[0]
            a, b = e.verts
            mid = (a.co + b.co) * 0.5
            d = mid - f.calc_center_median()
            ed = (b.co - a.co).normalized()
            d = d - ed * d.dot(ed)
            if d.length > 1e-9:
                d.normalize()
            for v in (a, b):
                if v.index in outs:
                    outs[v.index] += d
        co = np.array([tuple(v.co) for v in seq])
        nr = np.array([tuple(v.normal) for v in seq])
        ou = np.array([tuple(outs[v.index].normalized()) for v in seq])
        loops.append((co, nr, ou))
    return loops


def resample(pts, step, closed=True, smooth=1):
    pts = np.asarray(pts, float)
    P = np.vstack([pts, pts[:1]]) if closed else pts
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    L = seg.sum()
    n = max(6 if closed else 3, int(round(L / step)))
    s = np.concatenate([[0], np.cumsum(seg)])
    t = np.linspace(0, L, n, endpoint=not closed)
    out = np.stack([np.interp(t, s, P[:, k]) for k in range(3)], 1)
    for _ in range(smooth):
        if closed:
            out = 0.5 * out + 0.25 * (np.roll(out, 1, 0) + np.roll(out, -1, 0))
        else:
            o2 = out.copy()
            o2[1:-1] = 0.5 * out[1:-1] + 0.25 * (out[:-2] + out[2:])
            out = o2
    return out


def tube_geom(C, r, sides=6, closed=True, caps=True, twist0=0.0):
    """Returns verts (list), faces (list of tuples) for a tube along C."""
    C = np.asarray(C, float)
    N = len(C)
    if closed:
        T = np.roll(C, -1, 0) - np.roll(C, 1, 0)
    else:
        T = np.gradient(C, axis=0)
    T = unit(T)
    n0, _ = perp(T[0])
    Ns = [n0]
    for k in range(1, N):
        n = Ns[-1] - T[k] * np.dot(T[k], Ns[-1])
        if np.linalg.norm(n) < 1e-9:
            n, _ = perp(T[k])
        Ns.append(unit(n))
    Ns = np.array(Ns)
    if closed:
        ne = Ns[-1] - T[0] * np.dot(T[0], Ns[-1])
        ne = unit(ne)
        ang = math.atan2(np.dot(np.cross(ne, Ns[0]), T[0]), np.dot(ne, Ns[0]))
        for k in range(N):
            Ns[k] = rot_about(Ns[k], T[k], ang * k / N)
    B = np.cross(T, Ns)
    rr = np.broadcast_to(np.asarray(r, float), (N,))
    V = []
    for k in range(N):
        for s in range(sides):
            a = twist0 + 2 * math.pi * s / sides
            V.append(tuple(C[k] + rr[k] * (math.cos(a) * Ns[k] + math.sin(a) * B[k])))
    F = []
    kmax = N if closed else N - 1
    for k in range(kmax):
        k2 = (k + 1) % N
        for s in range(sides):
            s2 = (s + 1) % sides
            F.append((k * sides + s, k * sides + s2, k2 * sides + s2, k2 * sides + s))
    if caps and not closed:
        F.append(tuple(range(sides - 1, -1, -1)))
        F.append(tuple((N - 1) * sides + s for s in range(sides)))
    return V, F


# --------------------------------------------------------------------------- object helpers
def _link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _eval_mesh(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(dg))


def _kill(ob):
    me = ob.data
    bpy.data.objects.remove(ob, do_unlink=True)
    if me is not None and me.users == 0 and isinstance(me, bpy.types.Mesh):
        bpy.data.meshes.remove(me)


def mesh_from(V, F, name='_m'):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(f) for f in F])
    me.validate()
    return me


def select_only(obs):
    bpy.context.view_layer.update()
    for o in list(bpy.context.view_layer.objects):
        if o is not None:
            o.select_set(False)
    for o in obs:
        o.select_set(True)
    if obs:
        bpy.context.view_layer.objects.active = obs[0]


def tri_count(me):
    return int(sum(len(p.vertices) - 2 for p in me.polygons))


def uv_density_scale(me, density):
    """Uniformly scale UVs so that `density` UV units = 1 m (consistent texel density)."""
    me.calc_loop_triangles()
    nl = len(me.loops)
    uv = np.zeros(nl * 2)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    lt = np.zeros(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get('loops', lt)
    lt = lt.reshape(-1, 3)
    a = uv[lt[:, 0]]
    b = uv[lt[:, 1]]
    c = uv[lt[:, 2]]
    sa = 0.5 * ((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]))
    auv = np.abs(sa).sum()
    a3 = sum(p.area for p in me.polygons)
    if auv > 1e-12:
        s = density * math.sqrt(a3 / auv)
        uv *= s
        me.uv_layers.active.data.foreach_set('uv', uv.reshape(-1))
    flipped = float((sa < 0).sum()) / max(1, len(sa))
    return flipped


def smart_uv(ob, density, angle=60.0, margin=0.003):
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    select_only([ob])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return uv_density_scale(me, density)


def apply_all_modifiers(ob):
    select_only([ob])
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


# --------------------------------------------------------------------------- the Piece builder
class Piece:
    """Accumulates shell components / extra geometry, then builds one object."""

    def __init__(self, name, slots=('metal', 'interieur'), density=2.0):
        self.name = name
        self.slots = list(slots)
        self.density = density
        self.meshes = []
        self.ev = []
        self.ef = []
        self.em = []
        self.euv = []

    def si(self, name):
        return self.slots.index(name)

    # ---- low level: add a finished bpy mesh (material indices already in piece order)
    def add_mesh(self, me, sharp=35.0, sharp_pred=None, all_smooth=False):
        bm = bmesh.new()
        bm.from_mesh(me)
        th = math.radians(sharp)
        for e in bm.edges:
            sm = True
            if not all_smooth and len(e.link_faces) == 2:
                if e.calc_face_angle(0.0) > th:
                    sm = False
                elif sharp_pred is not None:
                    m = (e.verts[0].co + e.verts[1].co) * 0.5
                    if sharp_pred(m):
                        sm = False
            e.smooth = sm
        for f in bm.faces:
            f.smooth = True
        bm.to_mesh(me)
        bm.free()
        self.meshes.append(me)

    def _new_mesh_from_bm(self, bm, mat):
        me = bpy.data.meshes.new('_s')
        bm.to_mesh(me)
        for s in self.slots:
            me.materials.append(material(s))
        mi = self.si(mat)
        me.polygons.foreach_set('material_index', [mi] * len(me.polygons))
        return me

    # ---- hollow shell from a parametric grid (outer surface), solidified inward
    def shell(self, P, keep=None, closed_u=False, closed_v=False, ref=None, t=0.0045,
              mat='metal', inner='interieur', rim=None, bevel=0.0, sharp=35.0, sharp_pred=None,
              offset=-1.0, roll=None, roll_r=0.0038, roll_sides=6, roll_step=0.025,
              roll_filter=None, roll_in=0.55, roll_out=0.35, UV=None, cutter=None,
              rim_only=False, even=True):
        bm = grid_bm(P, closed_u, closed_v, keep, UV=UV)
        orient(bm, ref)
        if roll:
            for (co, nr, ou) in boundary_loops(bm):
                if roll_filter is not None and not roll_filter(co, nr, ou):
                    continue
                C = co + nr * (roll_r - roll_in * t) + ou * (roll_out * roll_r)
                C = resample(C, roll_step, closed=True, smooth=2)
                self.tube(C, roll_r, sides=roll_sides, closed=True, mat=mat)
        me = self._new_mesh_from_bm(bm, mat)
        bm.free()
        ob = _link(bpy.data.objects.new('_tmp', me))
        sol = ob.modifiers.new('sol', 'SOLIDIFY')
        sol.thickness = t
        sol.offset = offset
        sol.use_rim = True
        sol.use_even_offset = even
        sol.use_quality_normals = True
        sol.use_rim_only = rim_only
        mi = self.si(mat)
        sol.material_offset = self.si(inner) - mi
        sol.material_offset_rim = self.si(rim or mat) - mi
        cob = None
        if cutter is not None:
            cme = mesh_from(cutter[0], cutter[1], '_cut')
            for s in self.slots:
                cme.materials.append(material(s))
            cme.polygons.foreach_set('material_index', [mi] * len(cme.polygons))
            cob = _link(bpy.data.objects.new('_cut', cme))
            cob.hide_render = True
            bo = ob.modifiers.new('bool', 'BOOLEAN')
            bo.operation = 'DIFFERENCE'
            bo.solver = 'EXACT'
            bo.object = cob
            try:
                bo.material_mode = 'INDEX'
            except Exception:
                pass
        if bevel > 0:
            bv = ob.modifiers.new('bev', 'BEVEL')
            bv.width = bevel
            bv.segments = 1
            bv.limit_method = 'ANGLE'
            bv.angle_limit = 60 * D2R
        out = _eval_mesh(ob)
        _kill(ob)
        if cob is not None:
            _kill(cob)
        self.add_mesh(out, sharp=sharp, sharp_pred=sharp_pred)
        return out

    # ---- closed solid surface from grid (no solidify): e.g. lofted blade, revolve
    def solid(self, P, closed_u=True, closed_v=False, keep=None, ref=None, mat='metal',
              cap0=False, cap1=False, sharp=35.0, sharp_pred=None, UV=None, flip=False):
        bm = grid_bm(P, closed_u, closed_v, keep, UV=UV)
        nv, nu = P.shape[0], P.shape[1]
        if cap0 or cap1:
            bm.verts.ensure_lookup_table()
            # find boundary loops and fill them
            loops = []
            for e in bm.edges:
                pass
            bedges = [e for e in bm.edges if e.is_boundary]
            if bedges:
                res = bmesh.ops.holes_fill(bm, edges=bedges, sides=0)
                _ = res
        if ref is not None:
            orient(bm, ref)
        else:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        if flip:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        me = self._new_mesh_from_bm(bm, mat)
        bm.free()
        self.add_mesh(me, sharp=sharp, sharp_pred=sharp_pred)
        return me

    # ---- extra (smooth) geometry: tubes, rivets, spikes
    def extra(self, V, F, mat='metal'):
        base = len(self.ev)
        self.ev.extend([tuple(map(float, v)) for v in V])
        self.ef.extend([tuple(i + base for i in f) for f in F])
        self.em.extend([self.si(mat)] * len(F))

    def tube(self, C, r, sides=6, closed=True, mat='metal', caps=True):
        V, F = tube_geom(C, r, sides=sides, closed=closed, caps=caps)
        self.extra(V, F, mat)

    def rivet(self, p, n, r=0.0055, h=0.0032, seg=6, mat='metal', sink=0.001):
        p = np.asarray(p, float)
        n = unit(n)
        t1, t2 = perp(n)
        V = []
        for (rad, hh) in ((r, -sink), (0.78 * r, 0.6 * h)):
            for s in range(seg):
                a = 2 * math.pi * s / seg
                V.append(p + n * hh + rad * (math.cos(a) * t1 + math.sin(a) * t2))
        V.append(p + n * h)
        F = []
        for s in range(seg):
            s2 = (s + 1) % seg
            F.append((s, s2, seg + s2, seg + s))
            F.append((seg + s, seg + s2, 2 * seg))
        self.extra(V, F, mat)

    def spike(self, base, axis, length, w, d, side_dir, mat='metal', mid=0.5, mid_scale=0.55):
        """4-sided spike (diamond section) from base along axis."""
        base = np.asarray(base, float)
        ax = unit(axis)
        sd = unit(np.asarray(side_dir, float) - ax * np.dot(side_dir, ax))
        dd = np.cross(ax, sd)
        ring0 = [base + sd * w, base + dd * d, base - sd * w, base - dd * d]
        cm = base + ax * length * mid
        ring1 = [cm + (r - base) * mid_scale for r in ring0]
        tip = base + ax * length
        V = ring0 + ring1 + [tip]
        F = []
        for s in range(4):
            s2 = (s + 1) % 4
            F.append((s, s2, 4 + s2, 4 + s))
            F.append((4 + s, 4 + s2, 8))
        F.append((3, 2, 1, 0))
        self.extra(V, F, mat)

    # ---- swept solid: polygon sections along a path (frame by parallel transport)
    def sweep(self, path, sections, mat='metal', caps=True, sharp=40.0, sharp_pred=None, n0=None, closed=False):
        path = np.asarray(path, float)
        N = len(path)
        T = unit(np.roll(path, -1, 0) - np.roll(path, 1, 0)) if closed else unit(np.gradient(path, axis=0))
        if n0 is None:
            n, _ = perp(T[0])
        else:
            n = unit(np.asarray(n0, float) - T[0] * np.dot(n0, T[0]))
        Ns = [n]
        for k in range(1, N):
            m = Ns[-1] - T[k] * np.dot(T[k], Ns[-1])
            Ns.append(unit(m))
        Ns = np.array(Ns)
        B = np.cross(T, Ns)
        if not isinstance(sections, (list, tuple)) or np.asarray(sections[0]).ndim == 1:
            sections = [sections] * N
        M = len(sections[0])
        V = []
        for k in range(N):
            sec = np.asarray(sections[k], float)
            for (u, v) in sec:
                V.append(path[k] + Ns[k] * u + B[k] * v)
        F = []
        kmax = N if closed else N - 1
        for k in range(kmax):
            k2 = (k + 1) % N
            for s_ in range(M):
                s2 = (s_ + 1) % M
                F.append((k * M + s_, k * M + s2, k2 * M + s2, k2 * M + s_))
        if caps and not closed:
            F.append(tuple(range(M - 1, -1, -1)))
            F.append(tuple((N - 1) * M + s_ for s_ in range(M)))
        me = mesh_from(V, F)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
        for s_ in self.slots:
            me.materials.append(material(s_))
        me.polygons.foreach_set('material_index', [self.si(mat)] * len(me.polygons))
        self.add_mesh(me, sharp=sharp, sharp_pred=sharp_pred)
        return me

    # ---- final object
    def build(self, pivot=(0, 0, 0), uv='smart', uv_angle=60.0, weighted=True):
        bm = bmesh.new()
        for me in self.meshes:
            bm.from_mesh(me)
        if self.ev:
            me = mesh_from(self.ev, self.ef)
            me.polygons.foreach_set('material_index', self.em)
            bm.from_mesh(me)
            bpy.data.meshes.remove(me)
        bmesh.ops.translate(bm, verts=bm.verts[:], vec=-Vector(pivot))
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in self.meshes:
            if m.users == 0:
                bpy.data.meshes.remove(m)
        self.meshes = []
        ob = _link(bpy.data.objects.new(self.name, me))
        for s in self.slots:
            me.materials.append(material(s))
        flipped = 0.0
        if uv == 'smart':
            flipped = smart_uv(ob, self.density, angle=uv_angle)
        elif uv == 'keep':
            if me.uv_layers:
                flipped = uv_density_scale(me, self.density) if False else 0.0
        if weighted:
            wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
            wn.keep_sharp = True
            wn.mode = 'FACE_AREA'
            wn.weight = 50
            apply_all_modifiers(ob)
        ob['uv_flipped'] = flipped
        log('built %-18s tris=%6d  uv_flipped=%.3f' % (self.name, tri_count(me), flipped))
        return ob


def export_glb(path, objects):
    select_only(objects)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_yup=True, export_normals=True, export_texcoords=True, export_tangents=False,
        export_materials='EXPORT', export_animations=False, export_skins=False,
        export_morph=False, export_cameras=False, export_lights=False, export_extras=False,
        export_image_format='NONE', export_draco_mesh_compression_enable=False)
    log('exported', path, '%.2f MB' % (os.path.getsize(path) / 1e6))
