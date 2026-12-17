"""TREMPE - drowned cathedral kit -> public/assets/models/cathedrale.glb
Material slot `pierre` (and `bois` for the pew). UV density: 1 UV unit = 1 m (tiled textures).
Origins at the base centre unless stated (arc: left springing point; dalles: centre of the flat top).
Run: blender -b --factory-startup --python cathedrale.py"""
import sys; sys.dont_write_bytecode = True
import bpy, bmesh, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils import Vector, Matrix, noise
from lib import *

ST = ('pierre',)


def grid_uv(P, closed_u=True, avg_v=True):
    """UV in metres: u = arc length along each row, v = mean arc length along columns."""
    nv, nu = P.shape[:2]
    Pc = np.concatenate([P, P[:, :1]], axis=1) if closed_u else P
    du = np.linalg.norm(np.diff(Pc, axis=1), axis=2)
    U = np.concatenate([np.zeros((nv, 1)), np.cumsum(du, axis=1)], axis=1)
    dv = np.linalg.norm(np.diff(Pc, axis=0), axis=2)
    if avg_v:
        dvm = dv.mean(axis=1, keepdims=True) * np.ones_like(dv)
    else:
        dvm = dv
    Vv = np.concatenate([np.zeros((1, Pc.shape[1])), np.cumsum(dvm, axis=0)], axis=0)
    return np.stack([U, Vv], axis=2)


def fix_cap_uvs(ob, density=1.0):
    """Planar (box) UVs for faces left without UVs (filled caps)."""
    me = ob.data
    uvl = me.uv_layers.active.data
    for p in me.polygons:
        ls = list(range(p.loop_start, p.loop_start + p.loop_total))
        uvs = [uvl[i].uv.copy() for i in ls]
        area = 0.0
        for k in range(1, len(uvs) - 1):
            a, b, c = uvs[0], uvs[k], uvs[k + 1]
            area += abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y))
        if area > 1e-10:
            continue
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in ls:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 2:
                uv = (co.x * (1 if n.z > 0 else -1), co.y)
            elif ax == 0:
                uv = (co.y * (1 if n.x > 0 else -1), co.z)
            else:
                uv = (co.x * (-1 if n.y > 0 else 1), co.z)
            uvl[li].uv = (uv[0] * density, uv[1] * density)


def finish_keep_uv(pc, pivot=(0, 0, 0)):
    ob = pc.build(pivot, uv='keep')
    fix_cap_uvs(ob)
    return ob


# =========================================================================== PILIER
def circles_r(th, circles, Rc):
    r = np.full_like(th, Rc)
    for (d, ang, rs) in circles:
        D = th - ang
        sd = d * np.sin(D)
        ok = rs >= np.abs(sd)
        t = d * np.cos(D) + np.sqrt(np.clip(rs * rs - sd * sd, 0, None))
        r = np.where(ok, np.maximum(r, t), r)
    return r


def oct_r(th, R, rot=math.pi / 8):
    a = np.mod(th - rot + math.pi / 8, math.pi / 4) - math.pi / 8
    return R * math.cos(math.pi / 8) / np.cos(a)


def pilier():
    pc = Piece('pilier', slots=ST, density=1.0)
    nu = 112
    th = np.arange(nu) * 2 * math.pi / nu
    # profile keys: z -> (core add, main shaft add, minor shaft add, blend to octagon (0..1), octagon R)
    keys = [
        (0.00, 0, 0, 0, 1.0, 0.70), (0.30, 0, 0, 0, 1.0, 0.70), (0.38, 0, 0, 0, 1.0, 0.62),
        (0.40, 0.10, 0.10, 0.10, 0.0, 0), (0.46, 0.085, 0.085, 0.07, 0.0, 0), (0.52, 0.035, 0.035, 0.03, 0.0, 0),
        (0.56, 0.005, 0.005, 0.003, 0.0, 0), (0.60, 0.04, 0.04, 0.03, 0.0, 0), (0.65, 0.03, 0.03, 0.022, 0.0, 0),
        (0.69, 0.008, 0.008, 0.006, 0.0, 0), (0.72, 0.0, 0.0, 0.0, 0.0, 0),
        (8.10, 0.0, 0.0, 0.0, 0.0, 0), (8.13, 0.025, 0.025, 0.02, 0.0, 0), (8.17, 0.025, 0.025, 0.02, 0.0, 0),
        (8.20, 0.0, 0.0, 0.0, 0.0, 0), (8.40, 0.03, 0.035, 0.03, 0.25, 0.60), (8.58, 0.10, 0.10, 0.08, 0.75, 0.68),
        (8.68, 0.16, 0.15, 0.12, 1.0, 0.72), (8.70, 0, 0, 0, 1.0, 0.80), (8.76, 0, 0, 0, 1.0, 0.80),
        (8.80, 0, 0, 0, 1.0, 0.76), (9.00, 0, 0, 0, 1.0, 0.76)]
    rows = []
    for (z, ca, ma, mi, bl, R) in keys:
        circ = [(0.40, k * math.pi / 2, 0.165 + ma) for k in range(4)] + \
               [(0.45, k * math.pi / 2 + math.pi / 4, 0.095 + mi) for k in range(4)]
        rc = circles_r(th, circ, 0.40 + ca)
        if bl > 0:
            ro = oct_r(th, R)
            r = rc * (1 - bl) + ro * bl
        else:
            r = rc
        rows.append(stack(r * np.cos(th), r * np.sin(th), np.full(nu, z)))
    # extra intermediate rows along the shaft for vertex density (lighting)
    P = np.array(rows)
    zi = [k for k, r in enumerate(keys) if r[0] == 0.72][0]
    mids = [P[zi] + (P[zi + 1] - P[zi]) * f for f in (0.25, 0.5, 0.75)]
    P = np.concatenate([P[:zi + 1], np.array(mids), P[zi + 1:]], axis=0)
    UV = grid_uv(P, closed_u=True)
    pc.solid(P, closed_u=True, ref=ref_axis(0, 0), mat='pierre', cap1=True, sharp=32, UV=UV)
    return finish_keep_uv(pc)


# =========================================================================== ARC
def arc_profile():
    """Closed moulding profile (u radial: + = extrados, v = depth Y)."""
    pts = [(0.33, 0.35), (0.13, 0.35), (0.07, 0.29), (0.07, 0.235)]
    # cavetto (hollow) from (0.07, 0.235) to (-0.13, 0.115)
    c = np.array([0.07, 0.115])
    for a in np.linspace(math.pi / 2, math.pi, 5)[1:]:
        pts.append((c[0] + 0.20 * math.cos(a) * 1.0, c[1] + 0.12 * math.sin(a)))
    pts += [(-0.15, 0.10), (-0.17, 0.085)]
    for a in np.linspace(math.pi / 2, -math.pi / 2, 9):
        pts.append((-0.225 - 0.09 * math.cos(a) * 1.0, 0.085 * math.sin(a)))
    # mirror back
    half = pts[:]
    mirror = [(u, -v) for (u, v) in half[::-1] if v > 1e-6]
    prof = half + mirror
    out = []
    for p in prof:
        if not out or (abs(p[0] - out[-1][0]) + abs(p[1] - out[-1][1])) > 1e-6:
            out.append(p)
    return np.array(out)


def arc():
    pc = Piece('arc', slots=ST, density=1.0)
    S = 6.0
    R = S
    prof = arc_profile()
    phisL = np.radians(np.linspace(180, 120, 22))
    phisR = np.radians(np.linspace(60, 0, 22))
    Cl = np.array([S, 0, 0])
    Cr = np.array([0.0, 0, 0])
    apex = np.array([S / 2, 0, math.sqrt(R * R - (S / 2) ** 2)])
    rows = []
    path = []
    for ph in phisL[:-1]:
        n = np.array([math.cos(ph), 0, math.sin(ph)])
        c = Cl + R * n
        rows.append(np.array([c + u * n + np.array([0, v, 0]) for (u, v) in prof]))
        path.append(c)
    nl = (apex - Cl) / R
    m = np.array([0, 0, 1.0])
    cs = float(np.dot(nl, m))
    rows.append(np.array([apex + (u / cs) * m + np.array([0, v, 0]) for (u, v) in prof]))
    path.append(apex)
    for ph in phisR[1:]:
        n = np.array([math.cos(ph), 0, math.sin(ph)])
        c = Cr + R * n
        rows.append(np.array([c + u * n + np.array([0, v, 0]) for (u, v) in prof]))
        path.append(c)
    P = np.array(rows)
    # keep the springing faces exactly at z=0
    P[0, :, 2] = 0.0
    P[-1, :, 2] = 0.0
    # rows = along the arch, columns = profile ring (closed): extra UV column for the seam
    ring = np.concatenate([prof, prof[:1]])
    pu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    pth = np.array(path)
    pv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pth, axis=0), axis=1))])
    UV = np.stack(np.meshgrid(pu, pv), axis=2)
    pc.solid(P, closed_u=True, ref=None, mat='pierre', cap0=True, cap1=True, sharp=32, UV=UV)
    return finish_keep_uv(pc)


# =========================================================================== curve-based slabs (window)
def lancet_pts(w, z0, z1, n_arc=14, scale_r=1.0):
    """Lancet (equilateral pointed arch) outline, width w, from sill z0 to apex z1 (x,z)."""
    R = w * scale_r
    rise = math.sqrt(R * R - (R - w / 2) ** 2)
    zs = z1 - rise
    pts = [(-w / 2, z0), (w / 2, z0), (w / 2, zs)]
    # right arc: centre at (w/2 - R, zs)
    cx = w / 2 - R
    a0 = 0.0
    a1 = math.atan2(rise, -cx)
    for a in np.linspace(a0, a1, n_arc)[1:]:
        pts.append((cx + R * math.cos(a), zs + R * math.sin(a)))
    cx2 = -w / 2 + R
    b1 = math.pi - math.atan2(rise, cx2)
    for a in np.linspace(b1, math.pi, n_arc)[1:]:
        pts.append((cx2 + R * math.cos(a), zs + R * math.sin(a)))
    return pts


def circle_pts(cx, cz, r, n=32, lobes=0, la=0.0):
    pts = []
    for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
        rr = r
        if lobes:
            rr = r * (0.78 + 0.22 * abs(math.cos(lobes / 2 * (a - la))) ** 0.6)
        pts.append((cx + rr * math.cos(a), cz + rr * math.sin(a)))
    return pts


def curve_slab(loops, depth, bevel=0.0, name='_crv', y0=0.0):
    """2D loops in (x, z) (first = outer, others = holes) -> extruded mesh (depth along Y)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = depth / 2 - bevel
    cu.bevel_depth = bevel
    cu.bevel_resolution = 0
    if bevel > 0:
        cu.offset = -bevel      # keep the outline (and openings) at their exact size
    for lp in loops:
        sp = cu.splines.new('POLY')
        sp.points.add(len(lp) - 1)
        for i, (x, z) in enumerate(lp):
            sp.points[i].co = (x, z, 0, 1)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    me.transform(Matrix.Rotation(math.radians(90), 4, 'X'))
    me.transform(Matrix.Translation((0, y0, 0)))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return me


def add_mesh_mat(pc, me, mat, sharp=30):
    for s in pc.slots:
        me.materials.append(material(s))
    me.polygons.foreach_set('material_index', [pc.si(mat)] * len(me.polygons))
    pc.add_mesh(me, sharp=sharp)


def fenetre():
    pc = Piece('fenetre', slots=ST, density=1.0)
    W, H, T = 3.0, 7.5, 0.6
    outer = [(-W / 2, 0), (W / 2, 0), (W / 2, H), (-W / 2, H)]
    hole = lancet_pts(2.16, 0.86, 6.72, n_arc=16)
    add_mesh_mat(pc, curve_slab([outer, hole[::-1]], T, bevel=0.035), 'pierre')
    # moulded frame (order) whose inner edge is the 1.8 x 5.5 light opening
    fr_out = lancet_pts(2.20, 0.84, 6.76, n_arc=16)
    fr_in = lancet_pts(1.80, 1.00, 6.50, n_arc=16)
    add_mesh_mat(pc, curve_slab([fr_out, fr_in[::-1]], 0.44, bevel=0.03), 'pierre')
    # tracery: mullion + two sub-lancets + quatrefoil oculus
    tr_out = lancet_pts(1.84, 0.98, 6.54, n_arc=18)
    sub_l = [(x - 0.45, z) for (x, z) in lancet_pts(0.74, 1.0, 5.22, n_arc=12)]
    sub_r = [(x + 0.45, z) for (x, z) in lancet_pts(0.74, 1.0, 5.22, n_arc=12)]
    ocu = circle_pts(0.0, 5.80, 0.34, n=40, lobes=4, la=math.pi / 4)
    add_mesh_mat(pc, curve_slab([tr_out, sub_l[::-1], sub_r[::-1], ocu[::-1]], 0.22, bevel=0.025), 'pierre')
    # sill drip
    sill = [(-1.2, 0.78), (1.2, 0.78), (1.2, 0.86), (-1.2, 0.86)]
    add_mesh_mat(pc, curve_slab([sill], T + 0.12, bevel=0.02), 'pierre')
    ob = pc.build((0, 0, 0), uv='smart', uv_angle=50)
    return ob


def mur():
    pc = Piece('mur', slots=ST, density=1.0)
    W, H, T = 6.0, 9.0, 0.8
    h = T / 2
    # (y, z) profile: wall with a plinth moulding on both faces
    f = [(h + 0.15, 0.0), (h + 0.15, 0.36), (h + 0.12, 0.40), (h + 0.12, 0.44), (h + 0.085, 0.47),
         (h + 0.06, 0.52), (h + 0.05, 0.56), (h + 0.02, 0.58), (h + 0.02, 0.62), (h, 0.64)]
    prof = f + [(h, H), (-h, H)] + [(-y, z) for (y, z) in f[::-1]]
    xs = np.linspace(-W / 2, W / 2, 7)
    P = np.array([[(x, y, z) for (y, z) in prof] for x in xs])
    pc.solid(P, closed_u=True, closed_v=False, ref=None, mat='pierre', cap0=True, cap1=True, sharp=30)
    return pc.build((0, 0, 0), uv='smart', uv_angle=50)


# =========================================================================== broken slabs / rubble
def rock_mesh(rng, size, rough=0.25, subdiv=3, squash=1.0, seed=0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    off = Vector((rng.uniform(0, 100), rng.uniform(0, 100), rng.uniform(0, 100)))
    for v in bm.verts:
        d = v.co.normalized()
        n1 = noise.noise(d * 1.3 + off)
        n2 = noise.noise(d * 3.1 + off * 1.7)
        k = 1 + rough * n1 + rough * 0.4 * n2
        v.co = Vector((d.x * size[0], d.y * size[1], d.z * size[2] * squash)) * k
    # flatten a few facets (fracture planes)
    for _ in range(3):
        pn = Vector(unit(rng.normal(0, 1, 3)))
        lim = 0.55 + 0.25 * rng.uniform()
        for v in bm.verts:
            dd = v.co.dot(pn) / max(size)
            if dd > lim:
                v.co -= pn * (dd - lim) * max(size)
    me = bpy.data.meshes.new('_rock')
    bm.to_mesh(me)
    bm.free()
    return me


def place(me, M):
    me.transform(M)
    return me


def dalle(k, rng):
    """Broken floor slab: rectangular tile with 2-3 fractured sides, flat top at z=0."""
    pc = Piece('dalle_%d' % k, slots=ST, density=1.0)
    w, d = {1: (1.60, 1.05), 2: (1.20, 0.95), 3: (0.85, 0.80), 4: (1.45, 0.70)}[k]
    broken = {1: (1, 2), 2: (0, 1, 2), 3: (2, 3, 0), 4: (1, 3)}[k]
    C = [np.array(c) for c in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))]
    pts, brk = [], []
    for sd in range(4):
        a_, b_ = C[sd], C[(sd + 1) % 4]
        e = b_ - a_
        L = np.linalg.norm(e)
        inward = np.array([-e[1], e[0]]) / L
        if sd in broken:
            n = max(5, int(L / 0.12))
            walk = 0.0
            for i in range(n):
                t = i / n
                if i == 0:
                    off = 0.0
                else:
                    walk = np.clip(walk + rng.normal(0, 0.05), 0.0, 0.22 * min(w, d))
                    off = walk * math.sin(math.pi * t) ** 0.4 + rng.uniform(0, 0.03)
                pts.append(a_ + e * t + inward * off)
                brk.append(i > 0)
        else:
            for t in (0.0, 0.25, 0.5, 0.75):
                pts.append(a_ + e * t)
                brk.append(False)
    pts = np.array(pts)
    brk = np.array(brk)
    m = len(pts)
    cen = pts.mean(0)
    rows = []
    for (z, jit, chip) in ((0.0, 0.0, 0.0), (-0.02, 0.0, 0.025), (-0.10, 0.03, 0.0), (-0.20, 0.035, 0.0), (-0.28, 0.03, 0.0)):
        dirs = pts - cen
        dirs = dirs / np.linalg.norm(dirs, axis=1, keepdims=True)
        q = pts.copy()
        q[brk] += dirs[brk] * (rng.normal(0, 1, (brk.sum(), 1)) * jit - chip * rng.uniform(0.3, 1, (brk.sum(), 1)))
        q[~brk] -= dirs[~brk] * (0.006 if z == -0.02 else 0.0)
        zz = np.full(m, z) + (rng.normal(0, 0.01, m) * brk if z < -0.15 else 0.0)
        rows.append(stack(q[:, 0], q[:, 1], zz))
    rows.append(stack(cen[0] + (pts[:, 0] - cen[0]) * 0.9, cen[1] + (pts[:, 1] - cen[1]) * 0.9,
                      -0.30 + rng.normal(0, 0.015, m)))
    rows.append(stack(np.full(m, cen[0]), np.full(m, cen[1]), np.full(m, -0.305)))
    P = np.array(rows)
    pc.solid(P, closed_u=True, ref=None, mat='pierre', cap0=True, sharp=30)
    ob = pc.build((0, 0, 0), uv='smart', uv_angle=50)
    me = ob.data
    co = np.array([v.co[:] for v in me.vertices])
    c = (co.min(0) + co.max(0)) / 2
    me.transform(Matrix.Translation((-c[0], -c[1], 0.0)))
    return ob


def gravats(k, rng):
    pc = Piece('gravats_%d' % k, slots=ST, density=1.0)
    if k == 1:
        # rubble pile ~1.1 m
        for i in range(9):
            s = rng.uniform(0.12, 0.30)
            me = rock_mesh(rng, (s * rng.uniform(0.8, 1.3), s * rng.uniform(0.8, 1.2), s * rng.uniform(0.5, 0.8)), rough=0.22)
            r = rng.uniform(0, 0.42) * (1 if i else 0)
            a = rng.uniform(0, 2 * math.pi)
            z = s * 0.45 + (0.18 if i == 0 else 0.0) * 0 + max(0, 0.25 - r) * 0.6
            M = Matrix.Translation((r * math.cos(a), r * math.sin(a), z)) @ Matrix.Rotation(rng.uniform(0, 6.3), 4, 'Z') @ Matrix.Rotation(rng.uniform(-0.4, 0.4), 4, 'X')
            add_mesh_mat(pc, place(me, M), 'pierre', sharp=40)
    elif k == 2:
        # fallen clustered-column drum, broken end
        nu = 64
        th = np.arange(nu) * 2 * math.pi / nu
        circ = [(0.24, j * math.pi / 2, 0.10) for j in range(4)] + [(0.27, j * math.pi / 2 + math.pi / 4, 0.058) for j in range(4)]
        r = circles_r(th, circ, 0.24)
        rows = []
        L = 0.85
        for t in np.linspace(0, 1, 6):
            x = -L / 2 + L * t
            jag = (rng.normal(0, 0.05, nu) if t == 1.0 else 0)
            rows.append(stack(np.full(nu, x) + jag, r * np.cos(th), r * np.sin(th)))
        P = np.array(rows)
        zmin = P[..., 2].min()
        P[..., 2] -= zmin
        pc.solid(P, closed_u=True, ref=None, mat='pierre', cap0=True, cap1=True, sharp=30)
        me = rock_mesh(rng, (0.16, 0.12, 0.08), rough=0.25)
        add_mesh_mat(pc, place(me, Matrix.Translation((0.62, 0.15, 0.07))), 'pierre', sharp=40)
    elif k == 3:
        # broken voussoir of the arch moulding, lying on its flank
        prof = arc_profile()
        rows = []
        for t in np.linspace(0, 1, 7):
            ph = math.radians(100 + 14 * t)
            n = np.array([math.cos(ph), math.sin(ph), 0.0])
            c = np.array([0, -2.4, 0]) + 2.4 * n
            ring = np.array([c + u * n + np.array([0, 0, v]) for (u, v) in prof])
            if t == 1.0:
                ring += np.array([0.0, 0.0, 0.0]) + unit(np.cross(n, [0, 0, 1]))[None, :] * rng.normal(0, 0.04, (len(prof), 1))
            rows.append(ring)
        P = np.array(rows)
        P[..., 2] -= P[..., 2].min()
        P[..., 0] -= P[..., 0].mean()
        P[..., 1] -= P[..., 1].mean()
        pc.solid(P, closed_u=True, ref=None, mat='pierre', cap0=True, cap1=True, sharp=30)
    else:
        # tumbled ashlar blocks
        for i, (sx, sy, sz, x, y, z, rz, rx) in enumerate([(0.45, 0.30, 0.25, 0.0, 0.0, 0.125, 0.2, 0.0),
                                                           (0.35, 0.28, 0.22, 0.32, 0.22, 0.11, -0.5, 0.0),
                                                           (0.30, 0.25, 0.20, 0.08, 0.05, 0.36, 0.9, 0.35),
                                                           (0.22, 0.18, 0.15, -0.30, 0.20, 0.075, 1.4, 0.0)]):
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.06, segments=1, affect='EDGES')
            for v in bm.verts:
                v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
                v.co += Vector(rng.normal(0, 0.008, 3))
            me = bpy.data.meshes.new('_blk')
            bm.to_mesh(me)
            bm.free()
            M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X')
            add_mesh_mat(pc, place(me, M), 'pierre', sharp=30)
    ob = pc.build((0, 0, 0), uv='smart', uv_angle=50)
    me = ob.data
    co = np.array([v.co[:] for v in me.vertices])
    c = (co.min(0) + co.max(0)) / 2
    me.transform(Matrix.Translation((-c[0], -c[1], -co[:, 2].min())))
    return ob


# =========================================================================== broken pew
def plank(pc, L, Wd, Th, M, rng, broken=False, chamfer=0.006, nl=6):
    sec = [(Wd / 2, Th / 2 - chamfer), (Wd / 2 - chamfer, Th / 2), (-Wd / 2 + chamfer, Th / 2), (-Wd / 2, Th / 2 - chamfer),
           (-Wd / 2, -Th / 2 + chamfer), (-Wd / 2 + chamfer, -Th / 2), (Wd / 2 - chamfer, -Th / 2), (Wd / 2, -Th / 2 + chamfer)]
    sec = np.array(sec)
    rows = []
    for k in range(nl + 1):
        x = L * k / nl
        row = np.array([(x, a, b) for (a, b) in sec])
        if broken and k == nl:
            row[:, 0] += rng.uniform(-0.12, 0.10, len(sec))
            row[::2, 0] += 0.06
        if broken and k == nl - 1:
            row[:, 0] += rng.uniform(-0.03, 0.03, len(sec))
        rows.append(row)
    P = np.array(rows)
    flat = P.reshape(-1, 3)
    flat = np.array([tuple(M @ Vector(p)) for p in flat])
    P = flat.reshape(P.shape)
    pc.solid(P, closed_u=True, ref=None, mat='bois', cap0=True, cap1=True, sharp=30)


def end_panel(pc, M, depth=0.52, height=0.98, Th=0.06):
    # bench end outline (y, z) with a rounded, carved top
    pts = [(-depth / 2, 0.0), (depth / 2, 0.0), (depth / 2, 0.06), (depth / 2 - 0.04, 0.10), (depth / 2 - 0.04, 0.42),
           (depth / 2, 0.46), (depth / 2, 0.52)]
    for a in np.linspace(0, math.pi / 2, 7)[1:]:
        pts.append((depth / 2 - 0.16 + 0.16 * math.cos(a) * 1.0, 0.52 + 0.30 * math.sin(a)))
    pts += [(depth / 2 - 0.20, height - 0.05), (-depth / 2 + 0.05, height), (-depth / 2, height - 0.05), (-depth / 2, 0.0)]
    pts = pts[:-1]
    me = curve_slab([[(y, z) for (y, z) in pts]], Th, bevel=0.008)
    # curve_slab builds in (x,z) plane with thickness along Y; rotate so the panel lies in YZ
    me.transform(Matrix.Rotation(math.radians(90), 4, 'Z'))
    me.transform(M)
    add_mesh_mat(pc, me, 'bois', sharp=30)


def banc():
    pc = Piece('banc', slots=('bois',), density=1.0)
    rng = np.random.default_rng(5)
    # left end panel upright at x=-1.05
    end_panel(pc, Matrix.Translation((-1.05, 0.0, 0.0)))
    # seat: left part still attached, sagging to the floor; right part lying on the floor
    M = Matrix.Translation((-1.02, 0.02, 0.45)) @ Matrix.Rotation(math.radians(-17), 4, 'Y')
    plank(pc, 1.30, 0.40, 0.05, M, rng, broken=True)
    M = Matrix.Translation((0.35, -0.10, 0.03)) @ Matrix.Rotation(math.radians(8), 4, 'Z') @ Matrix.Rotation(math.radians(4), 4, 'X')
    plank(pc, 0.80, 0.40, 0.05, M, rng, broken=True)
    # backrest planks
    M = Matrix.Translation((-1.02, 0.21, 0.72)) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.radians(-6), 4, 'Z')
    plank(pc, 1.05, 0.16, 0.035, M, rng, broken=True)
    M = Matrix.Translation((-1.02, 0.21, 0.90)) @ Matrix.Rotation(math.radians(90), 4, 'X')
    plank(pc, 0.55, 0.12, 0.035, M, rng, broken=True)
    M = Matrix.Translation((-0.25, 0.42, 0.018)) @ Matrix.Rotation(math.radians(-14), 4, 'Z')
    plank(pc, 1.20, 0.16, 0.035, M, rng, broken=True)
    # kneeler rail
    M = Matrix.Translation((-1.02, -0.20, 0.10)) @ Matrix.Rotation(math.radians(-4), 4, 'Y')
    plank(pc, 0.9, 0.08, 0.06, M, rng, broken=True)
    # right end panel fallen flat on the floor
    end_panel(pc, Matrix.Translation((0.80, 0.30, 0.03)) @ Matrix.Rotation(math.radians(90), 4, 'Y') @ Matrix.Rotation(math.radians(20), 4, 'X'))
    ob = pc.build((0, 0, 0), uv='smart', uv_angle=50)
    me = ob.data
    co = np.array([v.co[:] for v in me.vertices])
    c = (co.min(0) + co.max(0)) / 2
    me.transform(Matrix.Translation((-c[0], -c[1], -co[:, 2].min())))
    return ob


def main():
    reset()
    objs = [pilier(), arc(), fenetre(), mur()]
    rng = np.random.default_rng(21)
    objs += [dalle(k, rng) for k in range(1, 5)]
    objs += [gravats(k, rng) for k in range(1, 5)]
    objs.append(banc())
    export_glb(os.path.join(MODELS, 'cathedrale.glb'), objs)


if __name__ == '__main__':
    main()
