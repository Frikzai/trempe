"""TREMPE - armour kit -> public/assets/models/armure.glb
Run: blender -b --factory-startup --python armure.py [-- piece piece ...]
All pieces are modelled in place around the rest pose (Blender coords: Z up, faces -Y,
left = +X), then re-centred on their pivot joint (object transform = identity)."""
import sys; sys.dont_write_bytecode = True
import bpy, sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from lib import *
from mathutils import Euler

TH = 0.0045      # plate thickness (m)
J = JOINTS


def surf_pn(f, u, v, ref, du=1e-3, dv=1e-4):
    g = lambda a, b: np.asarray(f(np.array([a]), np.array([b]))).reshape(3)
    p = g(u, v)
    n = unit(np.cross(g(u + du, v) - g(u - du, v), g(u, v + dv) - g(u, v - dv)))
    if np.dot(n, p - np.array(ref(Vector(p)))) < 0:
        n = -n
    return p, n


def offset_grid(P, d, closed_u=False, ref=None):
    return P + grid_normals(P, closed_u, ref) * d


def rows_between(z0, z1, n):
    return [z0 + (z1 - z0) * k / (n - 1) for k in range(n)]


def limb_ring(cx, cy, phi, z, W, Df, Db, n=2.2):
    X, Y = se_xy(phi, W, Df, Db, n=n, cx=cx, cy=cy)
    return stack(X, Y, np.broadcast_to(z, np.shape(X)))


def half_pipe(pc, path, radius, inside, chi=100.0, nchi=7, ref_pt=None, t=0.0032,
              flare=1.08, bevel=0.0007, roll=False):
    """Open half-tube plate along a polyline, its open side facing `inside(p)` point."""
    path = np.asarray(path, float)
    n = len(path)
    T = unit(np.gradient(path, axis=0))
    rows = []
    rr = np.broadcast_to(np.asarray(radius, float), (n,))
    for k in range(n):
        p = path[k]
        o = p - np.asarray(inside(p), float)
        o = unit(o - T[k] * np.dot(o, T[k]))
        b = np.cross(T[k], o)
        r = rr[k] * (flare if k == 0 else 1.0)
        row = []
        for c in np.radians(np.linspace(-chi, chi, nchi)):
            row.append(p + r * (math.cos(c) * o + math.sin(c) * b))
        rows.append(row)
    P = np.array(rows)
    cen = path.mean(0)
    pc.shell(P, ref=lambda c: Vector(inside(np.array(c))), t=t, bevel=bevel, sharp=40,
             roll=roll, roll_r=0.0022, roll_step=0.012, roll_sides=5)
    return P


# =========================================================================== TORSE
def torso_surface(phi, Z):
    zk = [1.00, 1.012, 1.03, 1.06, 1.12, 1.20, 1.28, 1.36, 1.44, 1.50, 1.56]
    W = pchip(zk, [0.170, 0.163, 0.154, 0.149, 0.148, 0.149, 0.152, 0.170, 0.190, 0.198, 0.198], Z)
    Df = pchip(zk, [0.128, 0.121, 0.113, 0.110, 0.116, 0.131, 0.146, 0.150, 0.140, 0.121, 0.097], Z)
    Db = pchip(zk, [0.118, 0.112, 0.104, 0.100, 0.102, 0.110, 0.120, 0.124, 0.120, 0.108, 0.092], Z)
    X, Y = se_xy(phi, W, Df, Db, n=2.3)
    R = pchip([1.0, 1.06, 1.15, 1.30, 1.45, 1.56], [0.0, 0.003, 0.007, 0.009, 0.006, 0.002], Z)
    Y = Y - R * np.clip(1 - np.abs(X) / 0.055, 0, 1) * (Y < 0)
    return stack(X, Y, Z)


def torse():
    pc = Piece('torse')
    ref = ref_axis(0, 0)
    nu = 48
    phi = np.arange(nu) * 2 * math.pi / nu
    a = sym_deg(phi)
    ztop = pchip([0, 15, 28, 42, 58, 74, 90, 106, 122, 138, 152, 165, 180],
                 [1.462, 1.482, 1.476, 1.452, 1.39, 1.32, 1.285, 1.32, 1.39, 1.452, 1.474, 1.484, 1.47],
                 a, flat_ends=True)
    rows = [np.full(nu, z) for z in (1.00, 1.012, 1.025, 1.042, 1.07, 1.11, 1.16, 1.21)]
    for k in range(1, 6):
        rows.append(1.21 + (ztop - 1.21) * k / 5.0)
    Z = np.array(rows)
    P = torso_surface(phi[None, :], Z)
    crease = lambda m: abs(m.x) < 2e-4 and m.y < 0 and m.z < 1.50
    pc.shell(P, closed_u=True, ref=ref, t=TH, roll=True, roll_step=0.04, roll_sides=6,
             sharp=38, sharp_pred=crease)
    # plackart: lower overlay plate with an ogival point
    ad = np.linspace(-78, 78, 17)
    zt = 1.11 + 0.21 * (1 - np.abs(ad) / 78.0) ** 1.5
    rows = [1.048 + (zt - 1.048) * k / 4.0 for k in range(5)]
    Pp = offset_grid(torso_surface(np.radians(ad)[None, :], np.array(rows)), 0.0062, False, ref)
    pc.shell(Pp, ref=ref, t=0.004, rim_only=True, roll=True, roll_step=0.03, roll_r=0.0034,
             roll_sides=5, sharp=38, sharp_pred=crease)
    for ang in (35, 70, 110, 145, 215, 250, 290, 325):
        p, n = surf_pn(torso_surface, math.radians(ang), 1.07, ref)
        pc.rivet(p, n, r=0.0062, h=0.0035)
    for ang in (-52, -26, 26, 52):
        p, n = surf_pn(torso_surface, math.radians(ang), 1.078, ref)
        pc.rivet(p + n * 0.0062, n, r=0.006, h=0.0035)
    p, n = surf_pn(torso_surface, 0.0, 1.282, ref)
    pc.rivet(p + n * 0.0062, n, r=0.0085, h=0.0045)
    # gorget: two lames around the neck (the lower one outside)
    gphi = np.arange(28) * 2 * math.pi / 28

    def lame(zs, Ws, Dfs, Dbs):
        return np.array([limb_ring(0, 0, gphi, z, w, df, db, 2.1) for z, w, df, db in zip(zs, Ws, Dfs, Dbs)])
    low = lambda co, nr, ou: co[:, 2].mean() < (co[:, 2].min() + 0.01)
    G1 = lame([1.452, 1.478, 1.505, 1.528], [0.121, 0.114, 0.106, 0.100],
              [0.114, 0.108, 0.100, 0.094], [0.108, 0.103, 0.097, 0.092])
    pc.shell(G1, closed_u=True, ref=ref, t=TH, roll=True, roll_filter=low, roll_step=0.032, roll_sides=5)
    G2 = lame([1.518, 1.548, 1.584, 1.598], [0.0965, 0.0925, 0.0905, 0.0925],
              [0.0915, 0.0885, 0.0865, 0.0885], [0.0885, 0.0855, 0.0835, 0.0855])
    pc.shell(G2, closed_u=True, ref=ref, t=TH, roll=True, roll_filter=low, roll_step=0.032, roll_sides=5)
    for ang in (0, 90, 180, 270):
        ph = math.radians(ang)
        P1 = limb_ring(0, 0, np.array([ph]), 1.488, 0.1105, 0.1045, 0.100, 2.1)[0]
        pc.rivet(P1, unit(P1 * np.array([1, 1, 0])), r=0.005, h=0.003)
    return pc.build(J['torse'])


# =========================================================================== BASSIN
def bassin():
    pc = Piece('bassin')
    ref = ref_axis(0, 0)
    nu = 48
    phi = np.arange(nu) * 2 * math.pi / nu
    front = np.maximum(np.cos(phi), 0) ** 2
    lames = [  # z_top, z_bot, W0, W1, Df0, Df1, Db0, Db1
        (1.040, 0.987, 0.137, 0.153, 0.101, 0.113, 0.091, 0.101),
        (0.996, 0.944, 0.163, 0.178, 0.124, 0.136, 0.110, 0.120),
        (0.955, 0.903, 0.180, 0.192, 0.140, 0.150, 0.124, 0.133),
        (0.914, 0.862, 0.195, 0.204, 0.154, 0.162, 0.137, 0.145),
    ]
    for k, (z0, z1, W0, W1, Df0, Df1, Db0, Db1) in enumerate(lames):
        rows = []
        for v in (0.0, 0.5, 1.0):
            z = z0 + (z1 - z0) * v - 0.010 * front * v
            bul = 0.0025 * math.sin(math.pi * v)
            X, Y = se_xy(phi, W0 + (W1 - W0) * v + bul, Df0 + (Df1 - Df0) * v + bul,
                         Db0 + (Db1 - Db0) * v + bul, n=2.3)
            rows.append(stack(X, Y, z))
        P = np.array(rows)
        botf = lambda co, nr, ou: co[:, 2].mean() < co[:, 2].max() - 0.02
        pc.shell(P, closed_u=True, ref=ref, t=TH, roll=True, roll_filter=botf, roll_step=0.034,
                 roll_r=0.0032, roll_sides=5)
        zr = z0 + (z1 - z0) * 0.35
        for ang in (0, 50, 100, 150, 210, 260, 310):
            ph = math.radians(ang)
            X, Y = se_xy(np.array([ph]), W0 + (W1 - W0) * 0.35, Df0 + (Df1 - Df0) * 0.35,
                         Db0 + (Db1 - Db0) * 0.35, n=2.3)
            p = np.array([X[0], Y[0], zr - 0.0035 * max(math.cos(ph), 0) ** 2])
            n = unit(np.array([X[0], Y[0], -0.3 * math.hypot(X[0], Y[0]) * (W1 - W0) / (z0 - z1)]))
            pc.rivet(p + n * 0.0025, n, r=0.0055, h=0.003)
    # tassets: two lames per side, hanging in front of the thighs
    for s in (1, -1):
        g = np.radians(np.linspace(-38, 38, 13))
        for (z0, z1, dr) in ((0.892, 0.826, 0.0), (0.840, 0.772, 0.0075)):
            rows = []
            for v in np.linspace(0, 1, 4):
                zb = z1 + (0.022 * (g / math.radians(38)) ** 2 if dr > 0 else 0.0 * g)
                z = z0 + (zb - z0) * v
                r = 0.132 + (0.892 - z) * 0.17 + dr + 0.002 * math.sin(math.pi * v)
                rows.append(stack(s * 0.10 + r * np.sin(g), 0.02 - r * np.cos(g), z))
            P = np.array(rows)
            pc.shell(P, ref=ref_axis(s * 0.10, 0.02), t=TH, roll=True, roll_step=0.032, roll_r=0.0032,
                     roll_sides=5)
            zz = z0 - 0.012
            r = 0.132 + (0.892 - zz) * 0.17 + dr
            for gg in (-0.45, 0.45):
                p = np.array([s * 0.10 + r * math.sin(gg), 0.02 - r * math.cos(gg), zz])
                pc.rivet(p, np.array([math.sin(gg), -math.cos(gg), 0.0]), r=0.0055, h=0.003)
    return pc.build(J['bassin'])


# =========================================================================== HELMS
def heaume_creux():
    """Great helm: flat top, cross-shaped reinforcement, eye slits, cross breaths."""
    pc = Piece('heaume_creux')
    ref = ref_point((0, 0, 1.66))
    phd = np.array(sorted((set(np.arange(0, 360, 9.0).tolist()) - {9.0, 351.0}) | {5.0, 355.0}))
    phi = np.radians(phd)
    nu = len(phi)
    zr = [1.500, 1.512, 1.535, 1.565, 1.600, 1.635, 1.660, 1.674, 1.686, 1.702, 1.714, 1.737,
          1.770, 1.800, 1.825, 1.843]
    zk = [1.50, 1.53, 1.60, 1.70, 1.80, 1.843]

    def side(ph, z):
        W = pchip(zk, [0.123, 0.121, 0.120, 0.117, 0.110, 0.105], z)
        Df = pchip(zk, [0.131, 0.134, 0.137, 0.134, 0.125, 0.118], z)
        Db = pchip(zk, [0.127, 0.125, 0.126, 0.123, 0.115, 0.109], z)
        X, Y = se_xy(ph, W, Df, Db, n=2.2)
        Y = Y - 0.011 * np.clip(1 - np.abs(X) / 0.042, 0, 1) * (Y < 0)
        return stack(X, Y, z)
    rows = [side(phi, np.full(nu, z)) for z in zr]
    frontness = np.clip(np.cos(phi), 0, 1) ** 0.5
    for z, d in ((1.674, 0.0025), (1.686, 0.0055)):
        j = zr.index(z)
        rows[j] = rows[j] + unit(rows[j] * np.array([1, 1, 0])) * (d * frontness)[:, None]
    top = side(phi, np.full(nu, 1.843))
    for s, z in ((0.965, 1.856), (0.80, 1.861), (0.52, 1.864), (0.22, 1.8655), (0.0, 1.866)):
        rr = top.copy()
        rr[:, 0] *= s
        rr[:, 1] *= s
        rr[:, 2] = z
        rows.append(rr)
    P = np.array(rows)
    keep = np.ones((len(P), nu), bool)
    js = zr.index(1.686)
    for i in range(nu):
        a0 = phd[i]
        a1 = phd[i + 1] if i + 1 < nu else 360.0
        if (a0 >= 5 and a1 <= 72) or (a0 >= 288 and a1 <= 355):
            keep[js, i] = False
    cutV, cutF = [], []
    for ang in (298, 314, 330):
        for z in (1.578, 1.616):
            p, n = surf_pn(side, math.radians(ang), z, ref)
            t1 = unit(np.cross(n, [0, 0, 1.0]))
            t2 = np.cross(n, t1)
            L, w = 0.0085, 0.0022
            pts2 = [(w, w), (w, L), (-w, L), (-w, w), (-L, w), (-L, -w), (-w, -w), (-w, -L), (w, -L),
                    (w, -w), (L, -w), (L, w)]
            base = len(cutV)
            for dz in (-0.02, 0.02):
                for (a_, b_) in pts2:
                    cutV.append(p + t1 * a_ + t2 * b_ + n * dz)
            m = len(pts2)
            cutF.append(tuple(base + k for k in range(m - 1, -1, -1)))
            cutF.append(tuple(base + m + k for k in range(m)))
            for k in range(m):
                k2 = (k + 1) % m
                cutF.append((base + k, base + k2, base + m + k2, base + m + k))
    keel = lambda m: abs(m.x) < 2e-4 and m.y < 0 and m.z < 1.85
    pc.shell(P, keep=keep, closed_u=True, ref=ref, t=TH, roll=True,
             roll_filter=lambda co, nr, ou: co[:, 2].mean() < 1.52, roll_step=0.024, roll_r=0.0045,
             sharp=40, sharp_pred=keel, cutter=(cutV, cutF))
    cols = [nu - 1, 0, 1]
    for (za, zb) in ((1.500, 1.702), (1.737, 1.825)):
        j0, j1 = zr.index(za), zr.index(zb)
        S = offset_grid(P[j0:j1 + 1][:, cols], 0.0022, False, ref)
        pc.shell(S, ref=ref, t=0.003, rim_only=True, bevel=0.0008, sharp=40, sharp_pred=keel)
    bc = [i for i in range(nu) if phd[i] >= 279] + [i for i in range(nu) if phd[i] <= 81]
    j0, j1 = zr.index(1.702), zr.index(1.737)
    B = offset_grid(P[j0:j1 + 1][:, bc], 0.0022, False, ref)
    pc.shell(B, ref=ref, t=0.003, rim_only=True, bevel=0.0008, sharp=40)
    for z in (1.53, 1.59, 1.645, 1.76, 1.80):
        p, n = surf_pn(side, 0.0, z, ref)
        pc.rivet(p + n * 0.005, n, r=0.0058, h=0.0034)
    for ang in (-72, -48, -24, 24, 48, 72):
        p, n = surf_pn(side, math.radians(ang), 1.7195, ref)
        pc.rivet(p + n * 0.005, n, r=0.0055, h=0.0032)
    for ang in range(15, 360, 30):
        p, n = surf_pn(side, math.radians(ang), 1.833, ref)
        pc.rivet(p, n, r=0.0055, h=0.0032)
    for ang in (105, 255):
        for z in (1.53, 1.575, 1.62, 1.665, 1.71, 1.755, 1.80):
            p, n = surf_pn(side, math.radians(ang), z, ref)
            pc.rivet(p, n, r=0.005, h=0.003)
    return pc.build(J['tete'])


def heaume_bassinet():
    """Pointed bassinet with a pig-face (hounskull) visor."""
    pc = Piece('heaume_bassinet')
    ref = ref_point((0, 0.01, 1.66))
    nu = 40
    phd = np.arange(nu) * 360.0 / nu
    phi = np.radians(phd)
    zk = [1.49, 1.56, 1.65, 1.74, 1.80, 1.85, 1.89, 1.925]

    def skull(ph, z):
        W = pchip(zk, [0.118, 0.122, 0.120, 0.112, 0.098, 0.075, 0.042, 0.0], z)
        Df = pchip(zk, [0.132, 0.137, 0.135, 0.125, 0.108, 0.080, 0.045, 0.0], z)
        Db = pchip(zk, [0.128, 0.131, 0.129, 0.123, 0.110, 0.088, 0.055, 0.0], z)
        cy = pchip(zk, [0.0, 0.0, 0.002, 0.008, 0.016, 0.026, 0.036, 0.045], z)
        X, Y = se_xy(ph, W, Df, Db, n=2.05, cy=cy)
        rid = pchip(zk, [0, 0, 0, 0.002, 0.004, 0.004, 0.003, 0.0], z)
        Y = Y - rid * np.clip(1 - np.abs(X) / 0.03, 0, 1) * np.sign(np.cos(ph))
        return stack(X, Y, z)
    zr = [1.50, 1.513, 1.535, 1.57, 1.61, 1.65, 1.69, 1.725, 1.76, 1.79, 1.82, 1.85, 1.875, 1.90, 1.925]
    P = np.array([skull(phi, np.full(nu, z)) for z in zr])
    keep = np.ones((len(zr), nu), bool)
    jt = zr.index(1.76)
    for i in range(nu):
        a0 = phd[i]
        a1 = phd[i + 1] if i + 1 < nu else 360.0
        if a0 >= 306 or a1 <= 54:
            keep[:jt, i] = False
    ridge = lambda m: abs(m.x) < 2e-4 and m.z > 1.73
    pc.shell(P, keep=keep, closed_u=True, ref=ref, t=TH, roll=True, roll_step=0.026, roll_r=0.0042,
             sharp=40, sharp_pred=ridge)
    # visor (snout)
    ns, nt = 25, 19
    S = np.linspace(-1, 1, ns)
    tz = [1.497, 1.512, 1.527, 1.542, 1.557, 1.572, 1.587, 1.602, 1.617, 1.632, 1.648, 1.664,
          1.680, 1.694, 1.703, 1.716, 1.735, 1.755, 1.776]
    rows = []
    for z in tz:
        ph = np.radians(60.0) * S
        base = skull(ph, np.full(ns, z))
        rad = unit(base * np.array([1, 1, 0]) - np.array([0, 0.0, 0]))
        t = (z - 1.497) / (1.776 - 1.497)
        rho = np.sqrt(S ** 2 + ((t - 0.40) / 0.62) ** 2)
        g = np.clip(1 - rho, 0, 1) ** 1.15
        snout = 0.115 * g
        side = 0.010 * (1 - np.abs(S) ** 6)
        pt = base + rad * side[:, None]
        pt[:, 1] -= snout
        pt[:, 2] -= 0.012 * g
        rows.append(pt)
    V = np.array(rows)
    keep = np.ones((len(tz), ns), bool)
    j0 = tz.index(1.694)
    for i in range(ns - 1):
        sa, sb = S[i], S[i + 1]
        if (0.12 <= sa and sb <= 0.76) or (-0.76 <= sa and sb <= -0.12):
            keep[j0, i] = False
        for jb in range(2, 8):
            if (jb % 2 == 0) and (i % 2 == (jb // 2) % 2):
                if 0.2 <= abs((sa + sb) / 2) <= 0.62:
                    keep[jb, i] = False
    rv = lambda c: Vector((0.0, 0.03, 1.64))
    pc.shell(V, keep=keep, ref=rv, t=0.0042, roll=True, roll_step=0.024, roll_r=0.004,
             roll_filter=lambda co, nr, ou: len(co) > 40, sharp=42)
    for s in (1, -1):
        p, n = surf_pn(skull, math.radians(s * 72.0), 1.735, ref)
        pc.rivet(p + n * 0.004, n, r=0.0105, h=0.005, seg=8)
        pc.rivet(p + n * 0.009, n, r=0.0048, h=0.003)
    for ang in range(0, 360, 24):
        if ang < 60 or ang > 300:
            continue
        p, n = surf_pn(skull, math.radians(ang), 1.515, ref)
        pc.rivet(p, n, r=0.0048, h=0.003)
    return pc.build(J['tete'])


def heaume_couronne():
    """Elite helm: rounded armet with sparrow-beak visor and a spiked crown."""
    pc = Piece('heaume_couronne')
    ref = ref_point((0, 0, 1.66))
    nu = 36
    phd = np.arange(nu) * 360.0 / nu
    phi = np.radians(phd)
    zk = [1.50, 1.56, 1.64, 1.72, 1.78, 1.82, 1.85, 1.868]

    def skull(ph, z):
        W = pchip(zk, [0.117, 0.122, 0.124, 0.119, 0.107, 0.088, 0.060, 0.0], z)
        Df = pchip(zk, [0.128, 0.134, 0.137, 0.131, 0.117, 0.095, 0.064, 0.0], z)
        Db = pchip(zk, [0.125, 0.130, 0.132, 0.127, 0.115, 0.095, 0.066, 0.0], z)
        X, Y = se_xy(ph, W, Df, Db, n=2.1)
        rid = pchip(zk, [0, 0, 0, 0.002, 0.005, 0.007, 0.007, 0.0], z)
        Y = Y - rid * np.clip(1 - np.abs(X) / 0.028, 0, 1) * np.sign(np.cos(ph))
        return stack(X, Y, z)
    zr = [1.508, 1.522, 1.545, 1.58, 1.62, 1.66, 1.70, 1.735, 1.755, 1.775, 1.80, 1.82, 1.838, 1.853, 1.863, 1.868]
    P = np.array([skull(phi, np.full(nu, z)) for z in zr])
    keep = np.ones((len(zr), nu), bool)
    jt = zr.index(1.755)
    for i in range(nu):
        a0 = phd[i]
        a1 = phd[i + 1] if i + 1 < nu else 360.0
        if a0 >= 297 or a1 <= 63:
            keep[:jt, i] = False
    ridge = lambda m: abs(m.x) < 2e-4 and m.z > 1.70
    pc.shell(P, keep=keep, closed_u=True, ref=ref, t=TH, roll=True, roll_step=0.036, roll_r=0.0042,
             sharp=40, sharp_pred=ridge)
    # visor: sparrow beak with a keel, top edge leaves an eye slit under the brow
    ns, nt = 21, 13
    S = np.linspace(-1, 1, ns)
    tz = np.linspace(1.503, 1.737, nt)
    rows = []
    for z in tz:
        base = skull(np.radians(67.0) * S, np.full(ns, z))
        rad = unit(base * np.array([1, 1, 0]))
        t = (z - tz[0]) / (tz[-1] - tz[0])
        bump = np.sin(np.pi * np.clip(t * 0.92 + 0.04, 0, 1)) ** 0.9
        g = np.clip(1 - np.abs(S), 0, 1) ** 1.25 * bump
        pt = base + rad * (0.008 * (1 - np.abs(S) ** 6))[:, None]
        pt[:, 1] -= 0.074 * g
        rows.append(pt)
    V = np.array(rows)
    keep = np.ones((nt, ns), bool)
    for j in (3, 5, 7):
        for i in list(range(3, 8, 2)):
            keep[j, i] = False
    pc.shell(V, keep=keep, ref=lambda c: Vector((0, 0.03, 1.62)), t=0.0042, roll=True,
             roll_filter=lambda co, nr, ou: len(co) > 30, roll_step=0.024, roll_r=0.004,
             sharp=34, sharp_pred=lambda m: abs(m.x) < 2e-4 and m.y < -0.1)
    # crown: band + 8 spikes
    cph = np.arange(40) * 2 * math.pi / 40
    band = []
    for z in (1.772, 1.787, 1.802):
        b = skull(cph, np.full(40, z))
        b = b + unit(b * np.array([1, 1, 0])) * 0.0085
        band.append(b)
    band[1] = band[1] + unit(band[1] * np.array([1, 1, 0])) * 0.002
    pc.shell(np.array(band), closed_u=True, ref=ref_axis(0, 0), t=0.004, roll=True, roll_step=0.03,
             roll_r=0.0035, roll_sides=5, sharp=40, roll_filter=lambda co, nr, ou: co[:, 2].mean() > 1.79)
    for k in range(8):
        ang = k * 45.0
        ph = math.radians(ang)
        b = skull(np.array([ph]), np.array([1.80]))[0]
        out = unit(b * np.array([1, 1, 0]))
        b = b + out * 0.0085
        L = 0.105 if k % 2 == 0 else 0.065
        ax = unit(np.array([0, 0, 1.0]) + out * 0.22)
        side = np.cross(np.array([0, 0, 1.0]), out)
        pc.spike(b - ax * 0.004, ax, L, 0.013, 0.006, side, mid=0.45, mid_scale=0.5)
        pc.rivet(b + out * 0.0012 + np.array([0, 0, -0.016]), out, r=0.0062, h=0.0042, seg=8)
    # neck lames
    lph = np.arange(40) * 2 * math.pi / 40
    lph = np.arange(32) * 2 * math.pi / 32
    for (z0, z1, w0, w1, d0, d1) in ((1.532, 1.502, 0.125, 0.132, 0.131, 0.138),):
        L = np.array([limb_ring(0, 0.004, lph, z, w0 + (w1 - w0) * v, d0 + (d1 - d0) * v, d0 + (d1 - d0) * v - 0.004, 2.1)
                      for v, z in ((0, z0), (0.5, (z0 + z1) / 2), (1, z1))])
        pc.shell(L, closed_u=True, ref=ref_axis(0, 0.004), t=TH, roll=True,
                 roll_filter=lambda co, nr, ou: co[:, 2].mean() < co[:, 2].min() + 0.01,
                 roll_step=0.03, roll_r=0.0035, roll_sides=5)
    for s in (1, -1):
        p, n = surf_pn(skull, math.radians(s * 75.0), 1.70, ref)
        pc.rivet(p + n * 0.003, n, r=0.0095, h=0.005, seg=8)
    return pc.build(J['tete'])


def heaume_forgeron():
    """Player helm: sallet with long swept tail, narrow vision slit, comb ridge, bevor."""
    pc = Piece('heaume_forgeron')
    ref = ref_point((0, 0.02, 1.68))
    nu = 44
    phd = np.arange(nu) * 360.0 / nu
    phi = np.radians(phd)
    a = sym_deg(phi)
    zk = [1.53, 1.58, 1.63, 1.67, 1.72, 1.77, 1.81, 1.84, 1.862, 1.872]
    zb = pchip([0, 40, 75, 100, 130, 160, 180], [1.652, 1.648, 1.625, 1.60, 1.565, 1.540, 1.535], a,
               flat_ends=True)
    back = np.clip(-np.cos(phi), 0, 1)

    def shape(ph, z, bk):
        W = pchip(zk, [0.150, 0.140, 0.130, 0.126, 0.123, 0.115, 0.100, 0.080, 0.050, 0.0], z)
        Df = pchip(zk, [0.140, 0.139, 0.137, 0.135, 0.131, 0.120, 0.103, 0.082, 0.052, 0.0], z)
        Db = pchip(zk, [0.290, 0.240, 0.190, 0.160, 0.138, 0.124, 0.106, 0.086, 0.056, 0.0], z)
        X, Y = se_xy(ph, W, Df, Db, n=2.15, cy=0.012)
        rid = pchip([1.53, 1.60, 1.70, 1.78, 1.84, 1.872], [0.003, 0.005, 0.0055, 0.006, 0.005, 0.0], z)
        Y = Y - rid * np.clip(1 - np.abs(X) / 0.022, 0, 1) * np.sign(np.cos(ph))
        return stack(X, Y, z)
    fixed = [1.672, 1.690, 1.703, 1.716, 1.735, 1.765, 1.795, 1.82, 1.84, 1.855, 1.866, 1.872]
    rows = []
    for k in range(4):
        z = zb + (1.672 - zb) * k / 4.0
        rows.append(shape(phi, z, back))
    for z in fixed:
        rows.append(shape(phi, np.full(nu, z), back))
    P = np.array(rows)
    # brow over the slit pushed forward, lower lip pulled in
    frontness = np.clip(np.cos(phi), 0, 1) ** 0.7
    j_up = 4 + fixed.index(1.716)
    j_lo = 4 + fixed.index(1.703)
    P[j_up] = P[j_up] + unit(P[j_up] * np.array([1, 1, 0])) * (0.006 * frontness)[:, None]
    P[j_up + 1] = P[j_up + 1] + unit(P[j_up + 1] * np.array([1, 1, 0])) * (0.0025 * frontness)[:, None]
    keep = np.ones((len(P), nu), bool)
    for i in range(nu):
        a0 = phd[i]
        a1 = phd[i + 1] if i + 1 < nu else 360.0
        if a0 >= 286 or a1 <= 74:
            keep[j_lo, i] = False
    comb = lambda m: abs(m.x) < 2e-4 and (m.z > 1.74 or m.y > 0.05)
    pc.shell(P, keep=keep, closed_u=True, ref=ref, t=TH, roll=True,
             roll_filter=lambda co, nr, ou: co[:, 2].min() < 1.60, roll_step=0.024, roll_r=0.0045,
             sharp=40, sharp_pred=comb)
    # bevor (chin defence) under the visor, open at the back
    bd = np.linspace(-112, 112, 23)
    bph = np.radians(bd)
    ztop = pchip([0, 40, 80, 112], [1.682, 1.676, 1.645, 1.62], np.abs(bd))
    bk = [1.46, 1.50, 1.55, 1.60, 1.65, 1.69]

    def bev(ph, z):
        W = pchip(bk, [0.140, 0.130, 0.118, 0.116, 0.118, 0.118], z)
        Df = pchip(bk, [0.138, 0.134, 0.132, 0.137, 0.132, 0.124], z)
        X, Y = se_xy(ph, W, Df, Df, n=2.2, cy=0.004)
        rid = 0.006 * np.clip(1 - np.abs(X) / 0.03, 0, 1)
        return stack(X, Y - rid, z)
    rows = [bev(bph, 1.488 + (ztop - 1.488) * k / 8.0) for k in range(9)]
    Bv = np.array(rows)
    pc.shell(Bv, ref=ref_axis(0, 0.004), t=TH, roll=True, roll_step=0.026, roll_r=0.004,
             sharp=40, sharp_pred=lambda m: abs(m.x) < 2e-4 and m.y < 0)
    # rivets: brow line, visor pivots, tail edge
    for ang in (-60, -40, -20, 20, 40, 60):
        p, n = surf_pn(lambda u, v: shape(u, v, 0), math.radians(ang), 1.745, ref)
        pc.rivet(p, n, r=0.005, h=0.003)
    for s in (1, -1):
        p, n = surf_pn(lambda u, v: shape(u, v, 0), math.radians(s * 88.0), 1.70, ref)
        pc.rivet(p + n * 0.002, n, r=0.0105, h=0.0052, seg=8)
        p, n = surf_pn(bev, math.radians(s * 95.0), 1.60, ref_axis(0, 0.004))
        pc.rivet(p, n, r=0.0075, h=0.004, seg=8)
    for ang in range(120, 250, 26):
        zz = float(pchip([0, 40, 75, 100, 130, 160, 180], [1.652, 1.648, 1.625, 1.60, 1.565, 1.540, 1.535],
                         np.array([sym_deg(math.radians(ang))]), flat_ends=True)[0]) + 0.016
        p, n = surf_pn(lambda u, v: shape(u, v, 0), math.radians(ang), zz, ref)
        pc.rivet(p, n, r=0.0048, h=0.003)
    return pc.build(J['tete'])


# =========================================================================== SHOULDER / ARM
def spaliere():
    pc = Piece('spaliere')
    C = np.array([0.232, 0.0, 1.440])
    tilt = math.radians(22)
    e_up = np.array([math.sin(tilt), 0, math.cos(tilt)])
    e_out = np.array([math.cos(tilt), 0, -math.sin(tilt)])
    e_y = np.array([0, -1.0, 0])
    ax, ay, az = 0.136, 0.125, 0.128

    def cop(al, be):
        al = np.asarray(al)
        be = np.asarray(be)
        sa = np.sin(np.minimum(al, math.pi / 2))
        ca = np.cos(np.minimum(al, math.pi / 2))
        P = (C + (ax * sa * np.cos(be))[..., None] * e_out + (ay * sa * np.sin(be))[..., None] * e_y
             + (az * ca)[..., None] * e_up)
        # below the equator the wings hang straight down over chest / shoulder blade
        P = P + (np.maximum(al - math.pi / 2, 0) * az * 1.05)[..., None] * np.array([0, 0, -1.0])
        d = np.abs(ax * sa * np.cos(be))
        rid = 0.006 * np.clip(1 - d / 0.03, 0, 1) * np.clip(np.cos(al) * 1.4, 0, 1)
        return P + rid[..., None] * unit(P - C)
    nb = 40
    be = np.arange(nb) * 2 * math.pi / nb
    bdeg = np.degrees(be)
    amax = np.radians(pchip([0, 50, 90, 125, 155, 180, 205, 235, 270, 310, 360],
                            [102, 106, 110, 90, 62, 49, 62, 88, 104, 102, 102], bdeg))
    rows = [cop(amax * v, be) for v in np.linspace(0, 1, 12)]
    rib = cop(amax * 0.86, be)
    pc.tube(rib + unit(rib - C) * 0.0008, 0.0032, sides=6, closed=True)
    P = np.array(rows)
    refc = ref_point(tuple(C))
    crest = lambda m: abs(float(np.dot(np.array(m) - C, e_out))) < 0.0015 and float(np.dot(np.array(m) - C, e_up)) > 0.03
    pc.shell(P, closed_u=True, ref=refc, t=TH, roll=True, roll_step=0.026, roll_r=0.0045,
             sharp=40, sharp_pred=crest)
    # lames hanging around the upper arm (upper overlaps lower)
    A = np.array([0.22, 0.0])
    lames = [(1.430, 1.374, 0.124, 0.118, 124), (1.386, 1.330, 0.114, 0.108, 116),
             (1.342, 1.286, 0.104, 0.098, 108), (1.298, 1.244, 0.095, 0.089, 100)]
    for (z0, z1, r0, r1, span) in lames:
        g = np.radians(np.linspace(-span, span, 19))
        rows = []
        for v in (0.0, 0.5, 0.82, 1.0):
            z = z0 + (z1 - z0) * v - 0.008 * np.cos(g) ** 2 * v
            r = r0 + (r1 - r0) * v + 0.002 * math.sin(math.pi * v) + (0.0035 if v == 1.0 else 0.0)
            rows.append(stack(A[0] + r * np.cos(g), -r * np.sin(g), z))
        pc.shell(np.array(rows), ref=ref_axis(*A), t=TH, bevel=0.0012, sharp=40)
        zz = z0 + (z1 - z0) * 0.4
        rr = r0 + (r1 - r0) * 0.4 + 0.002
        for gg in (-(span - 9), 0, span - 9):
            gr = math.radians(gg)
            pc.rivet((A[0] + rr * math.cos(gr), -rr * math.sin(gr), zz), (math.cos(gr), -math.sin(gr), 0), r=0.0052, h=0.003)
    # haute-piece: upstanding flange guarding the neck
    hb = np.radians(np.linspace(132, 228, 11))
    base = cop(np.full(11, math.radians(36)), hb) - unit(cop(np.full(11, math.radians(36)), hb) - C) * 0.004
    rows = [base, base + np.array([0.004, 0, 0.026]), base + np.array([0.010, 0, 0.052])]
    Hp = np.array(rows)
    pc.shell(Hp, ref=lambda c: Vector((c.x + 0.2, c.y, c.z)), t=0.004, inner='metal', roll=True,
             roll_step=0.022, roll_r=0.0038, sharp=40)
    for bb in (0, 40, -40, 80, -80):
        p = cop(np.array(math.radians(86 if abs(bb) < 60 else 84)), np.array(math.radians(bb)))
        pc.rivet(p, unit(p - C), r=0.006, h=0.0035)
    p = cop(np.array(math.radians(30)), np.array(0.0))
    pc.rivet(p, unit(p - C), r=0.009, h=0.005, seg=8)
    return pc.build(J['epaule_g'])


def brassard():
    pc = Piece('brassard')
    A = (0.22, 0.0)
    nu = 28
    phi = np.arange(nu) * 2 * math.pi / nu
    out = np.clip(np.sin(phi), 0, 1)
    ztop = 1.420 + 0.016 * out
    zr = [None, 1.402, 1.394, 1.386, 1.37, 1.33, 1.285, 1.25, 1.234, 1.222]
    rk = pchip([1.216, 1.24, 1.30, 1.40, 1.436], [0.0565, 0.0548, 0.0560, 0.0585, 0.0595], np.array([1.0]))
    rows = []
    for k, z in enumerate(zr):
        zz = ztop if z is None else np.full(nu, z)
        r = pchip([1.20, 1.24, 1.30, 1.40, 1.44], [0.0565, 0.0548, 0.0560, 0.0585, 0.0595], zz)
        if z == 1.394:
            r = r + 0.0032
        if z == 1.222:
            r = r + 0.002
        rows.append(limb_ring(A[0], A[1], phi, zz, r, r * 0.97, r * 0.99, 2.0))
    P = np.array(rows)
    pc.shell(P, closed_u=True, ref=ref_axis(*A), t=TH, roll=True, roll_step=0.026, roll_r=0.0038,
             roll_sides=6, sharp=38)
    for z in (1.36, 1.31, 1.26):
        r = 0.0565
        pc.rivet((A[0] - r, 0.0, z), (-1, 0, 0), r=0.005, h=0.003)
    for ang in (30, 150):
        g = math.radians(ang)
        pc.rivet((A[0] + 0.059 * math.sin(g), -0.057 * math.cos(g), 1.375), (math.sin(g), -math.cos(g), 0), r=0.0048, h=0.003)
    return pc.build(J['epaule_g'])


def fan_plate(pc, center, normal, up, R, dome=0.012, flutes=8, flute_h=0.0035, nth=32, nr=6,
              shape=lambda th: 1.0, roll=True):
    """Fluted, domed fan (coudiere / genouillere wing)."""
    center = np.asarray(center, float)
    nrm = unit(normal)
    u = unit(np.asarray(up, float) - nrm * np.dot(up, nrm))
    w = np.cross(nrm, u)
    th = np.arange(nth) * 2 * math.pi / nth
    rows = []
    for k in range(nr + 1):
        f = k / nr
        rm = np.array([R * shape(t) for t in th])
        rho = rm * f
        h = dome * (1 - f ** 2) + flute_h * np.cos(flutes * th) * f * (1 - 0.3 * f)
        rows.append(center + nrm * h[:, None] + (rho * np.cos(th))[:, None] * u + (rho * np.sin(th))[:, None] * w)
    P = np.array(rows)
    pc.shell(P, closed_u=True, ref=lambda c: Vector(center - nrm * 0.05), t=0.004, roll=roll,
             roll_step=0.022, roll_r=0.0035, roll_sides=5, sharp=40)
    pc.rivet(center + nrm * dome, nrm, r=0.0085, h=0.0045, seg=8)


def coudiere():
    pc = Piece('coudiere')
    E = np.array([0.22, 0.006, 1.18])
    ax_, ay_, az_ = 0.078, 0.080, 0.080

    def cup(al, be):
        al = np.asarray(al)
        be = np.asarray(be)
        sa = np.sin(al)
        pt = np.cos(al) ** 6 * 0.017
        return E + stack(ax_ * sa * np.cos(be), (ay_ + pt) * np.cos(al), az_ * sa * np.sin(be))
    nb = 32
    be = np.arange(nb) * 2 * math.pi / nb
    bdeg = np.degrees(be)
    amax = np.radians(pchip([0, 45, 90, 135, 180, 225, 270, 315, 360], [80, 58, 40, 42, 45, 42, 40, 58, 80], bdeg))
    P = np.array([cup(amax * v, be) for v in np.linspace(0, 1, 9)])
    rib = cup(amax * 0.78, be)
    pc.tube(rib + unit(rib - E) * 0.0008, 0.0026, sides=6, closed=True)
    pc.shell(P, closed_u=True, ref=ref_point(tuple(E)), t=TH, roll=True, roll_step=0.024, roll_r=0.004,
             sharp=40)
    # articulation lames (back side, around the arm axis)
    for (z0, z1, r0, r1, g0, g1) in ((1.238, 1.212, 0.0712, 0.0702, -48, 140), (1.146, 1.124, 0.0605, 0.0595, -110, 140)):
        span = None
        g = np.radians(np.linspace(g0, g1, 17))
        rows = []
        for v in (0, 0.5, 1):
            r = r0 + (r1 - r0) * v + 0.0015 * math.sin(math.pi * v)
            rows.append(stack(0.22 + r * np.sin(g), r * np.cos(g), z0 + (z1 - z0) * v))
        pc.shell(np.array(rows), ref=ref_axis(0.22, 0), t=TH, bevel=0.001, sharp=40)
        for gg in (g0 + 10, g1 - 10):
            gr = math.radians(gg)
            rr = (r0 + r1) / 2 + 0.0015
            pc.rivet((0.22 + rr * math.sin(gr), rr * math.cos(gr), (z0 + z1) / 2), (math.sin(gr), math.cos(gr), 0), r=0.0045, h=0.0028)
    # fan on the outer side
    fan_plate(pc, (0.22 + 0.081, 0.012, 1.18), (1, 0, 0), (0, 0, 1), 0.060, dome=0.011, flutes=9,
              shape=lambda t: 0.86 + 0.14 * math.cos(2 * t) - 0.12 * math.sin(t))
    return pc.build(J['coude_g'])


def canon():
    pc = Piece('canon')
    A = (0.22, 0.0)
    nu = 28
    phi = np.arange(nu) * 2 * math.pi / nu
    back = np.clip(-np.cos(phi), 0, 1)
    ztop = 1.150 + 0.022 * back ** 1.5
    zr = [None, 1.13, 1.09, 1.05, 1.01, 0.978, 0.970, 0.962, 0.952, 0.944]
    rows = []
    for z in zr:
        zz = ztop if z is None else np.full(nu, z)
        W = pchip([0.94, 0.98, 1.06, 1.13, 1.18], [0.0425, 0.0415, 0.0465, 0.0500, 0.0510], zz)
        D = pchip([0.94, 0.98, 1.06, 1.13, 1.18], [0.0365, 0.0355, 0.0405, 0.0450, 0.0465], zz)
        if z == 0.970:
            W = W + 0.003
            D = D + 0.003
        if z == 0.944:
            W = W + 0.0015
            D = D + 0.0015
        rows.append(limb_ring(A[0], A[1], phi, zz, W, D, D, 2.1))
    P = np.array(rows)
    pc.shell(P, closed_u=True, ref=ref_axis(*A), t=TH, roll=True, roll_step=0.024, roll_r=0.0036, sharp=38)
    for z in (1.10, 1.04, 0.99):
        pc.rivet((A[0] - 0.046 if z > 1.05 else A[0] - 0.043, 0.0, z), (-1, 0, 0), r=0.0045, h=0.0028)
    return pc.build(J['coude_g'])


def gantelet():
    """Gauntlet: flared pointed cuff, metacarpal lames, knuckle plate, articulated finger plates.
    Back of the hand faces -Y (three +Z); fingers curl around a grip axis along X through
    (0, 0, -0.08) relative to the wrist (Blender), i.e. three (0, -0.08, 0)."""
    pc = Piece('gantelet')
    O = np.array([0.22, 0.0, 0.92])
    G = lambda x: O + np.array([x, 0.0, -0.08])
    nu = 28
    phi = np.arange(nu) * 2 * math.pi / nu
    pt = np.clip(np.sin(phi) * 0.8 + np.cos(phi) * 0.6, 0, 1) ** 5
    rows = []
    for zr_, W, D in ((None, 0.064, 0.057), (0.048, 0.060, 0.053), (0.030, 0.0545, 0.048),
                      (0.012, 0.0500, 0.0445), (-0.004, 0.0485, 0.043), (-0.014, 0.0485, 0.043)):
        z = (0.056 + 0.026 * pt) if zr_ is None else np.full(nu, zr_)
        rows.append(limb_ring(O[0], O[1] - 0.004, phi, O[2] + z, W, D, D, 2.15))
    pc.shell(np.array(rows), closed_u=True, ref=ref_axis(O[0], O[1]), t=0.004, roll=True,
             roll_step=0.022, roll_r=0.0034, roll_sides=6, sharp=38)
    # metacarpal lames (lower lame outside the upper one)
    yb = lambda z: -0.031 + 0.21 * z
    X = np.linspace(-0.047, 0.050, 15)
    for k, (z0, z1) in enumerate(((-0.004, -0.031), (-0.025, -0.053), (-0.047, -0.076))):
        rows = []
        for v in (0, 0.5, 1):
            z = z0 + (z1 - z0) * v
            y = yb(z) - 0.0046 * k + 0.013 * (X / 0.05) ** 2 + 0.008 * np.clip((-X - 0.03) / 0.017, 0, 1) ** 2
            y = y - 0.0012 * math.sin(math.pi * v)
            rows.append(stack(O[0] + X, O[1] + y, O[2] + z + 0.0 * X))
        pc.shell(np.array(rows), ref=lambda c: Vector((c.x, 0.03, c.z)), t=0.0036, bevel=0.0009, sharp=40)
    # knuckle plate with bumps
    xs = np.linspace(-0.046, 0.046, 19)
    fx = [-0.030, -0.009, 0.012, 0.031]
    bump = sum(0.0042 * np.exp(-((xs - f) / 0.0072) ** 2) for f in fx)
    rows = []
    for ps in np.radians([-4, 6, 16, 24]):
        R = 0.0505 + bump - 0.002 * math.sin(ps * 3)
        rows.append(stack(O[0] + xs, O[1] - R * math.cos(ps), O[2] - 0.08 - R * math.sin(ps)))
    pc.shell(np.array(rows), ref=lambda c: Vector((c.x, O[1], O[2] - 0.08)), t=0.0036, bevel=0.0009, sharp=40)
    # fingers: three plates each, curling around the grip
    Rf = lambda ps: pchip([14, 60, 120, 180, 235], [0.0365, 0.0300, 0.0290, 0.0282, 0.0262], ps)
    for xf, rad, end in ((-0.030, 0.0102, 232), (-0.009, 0.0106, 236), (0.012, 0.0101, 230), (0.031, 0.0088, 216)):
        segs = [(14, 82), (89, 156), (163, end)]
        for si_, (p0, p1) in enumerate(segs):
            pss = np.linspace(p0, p1, 5)
            path = [O + np.array([xf, -Rf(p) * math.cos(math.radians(p)), -0.08 - Rf(p) * math.sin(math.radians(p))]) for p in pss]
            r = rad * (1.0 - 0.07 * si_) * np.linspace(1.0, 0.95, 5)
            if si_ == 2:
                r = r * np.array([1, 1, 0.98, 0.9, 0.7])
            half_pipe(pc, path, r, lambda p, xf=xf: O + np.array([xf, 0.0, -0.08]), chi=98, nchi=6, t=0.003)
    # thumb (on -X side), wrapping over the fingers at the back of the grip
    tp = np.array([(-0.046, -0.024, -0.026), (-0.053, -0.014, -0.044), (-0.055, 0.002, -0.058),
                   (-0.050, 0.022, -0.068), (-0.038, 0.040, -0.074), (-0.022, 0.050, -0.077),
                   (-0.006, 0.052, -0.078)])
    from_ = lambda p: O + np.array([p[0] * 0.3 - 0.01, 0.004, -0.07])
    for (i0, i1) in ((0, 3), (3, 5), (5, 7)):
        seg = [O + tp[i] for i in range(i0, i1)]
        seg = resample(np.array(seg), 0.008, closed=False, smooth=0) if len(seg) > 2 else np.array(seg)
        if len(seg) < 3:
            seg = np.array([seg[0], (seg[0] + seg[-1]) / 2, seg[-1]])
        half_pipe(pc, seg, 0.0118, lambda p: O + np.array([-0.025, 0.012, -0.072]), chi=100, nchi=6, t=0.0032)
    pc.rivet(O + np.array([0.0, yb(-0.016) - 0.001, -0.016]), (0, -1, 0), r=0.0048, h=0.003)
    pc.rivet(O + np.array([0.040, yb(-0.016) + 0.006, -0.016]), (0.5, -1, 0), r=0.0045, h=0.0028)
    return pc.build(J['poignet_g'])


# =========================================================================== LEG
def cuissard():
    pc = Piece('cuissard')
    A = (0.11, -0.006)
    phd = np.linspace(-95, 128, 30)
    phi = np.radians(phd)
    zt = pchip([-95, -45, 0, 45, 90, 128], [0.850, 0.874, 0.890, 0.888, 0.874, 0.868], phd)
    zb = pchip([-95, -40, 0, 40, 128], [0.605, 0.588, 0.578, 0.588, 0.605], phd)

    def f(ph, z):
        W = pchip([0.57, 0.66, 0.78, 0.86, 0.91], [0.0735, 0.0760, 0.0800, 0.0815, 0.0820], z)
        X, Y = se_xy(ph, W, W + 0.004, W * 0.95, n=2.1, cx=A[0], cy=A[1])
        rid = 0.006 * np.clip(1 - np.abs(X - A[0]) / 0.03, 0, 1) * (Y < A[1])
        return stack(X, Y - rid, z)
    P = np.array([f(phi, zb + (zt - zb) * k / 11.0) for k in range(12)])
    pc.shell(P, ref=ref_axis(*A), t=TH, roll=True, roll_step=0.03, roll_r=0.0042, sharp=40,
             sharp_pred=lambda m: abs(m.x - A[0]) < 2e-4 and m.y < A[1])
    for ang, z in ((-88, 0.66), (-88, 0.79), (120, 0.66), (120, 0.80), (-30, 0.87), (30, 0.868)):
        p, n = surf_pn(f, math.radians(ang), z, ref_axis(*A))
        pc.rivet(p, n, r=0.0055, h=0.0032)
    return pc.build(J['hanche_g'])


def genouillere():
    pc = Piece('genouillere')
    K = np.array([0.11, -0.002, 0.522])
    ax_, ay_, az_ = 0.072, 0.066, 0.078

    def cup(al, be):
        al = np.asarray(al)
        be = np.asarray(be)
        sa = np.sin(al)
        pt = np.cos(al) ** 6 * 0.013
        X = ax_ * sa * np.cos(be)
        rid = 0.008 * np.clip(1 - np.abs(X) / 0.028, 0, 1) * np.cos(al) ** 0.5
        return K + stack(X, -(ay_ + pt + rid) * np.cos(al) ** 0.8, az_ * sa * np.sin(be))
    nb = 32
    be = np.arange(nb) * 2 * math.pi / nb
    bdeg = np.degrees(be)
    amax = np.radians(pchip([0, 45, 90, 135, 180, 225, 270, 315, 360], [62, 54, 46, 52, 58, 44, 29, 44, 62], bdeg))
    P = np.array([cup(amax * v, be) for v in np.linspace(0, 1, 9)])
    rib = cup(amax * 0.78, be)
    pc.tube(rib - (rib - K) * 0.0 + unit(rib - K) * 0.0008, 0.0026, sides=6, closed=True)
    pc.shell(P, closed_u=True, ref=ref_point(tuple(K)), t=TH, roll=True, roll_step=0.024, roll_r=0.0042,
             sharp=40, sharp_pred=lambda m: abs(m.x - K[0]) < 2e-4 and m.y < -0.03)
    # lower lame over the greave front
    g = np.radians(np.linspace(-78, 78, 15))
    rows = []
    for v in (0, 0.5, 1):
        r = 0.0705 - 0.0015 * v + 0.0015 * math.sin(math.pi * v)
        rows.append(stack(0.11 + r * np.sin(g), -r * np.cos(g), 0.461 - 0.024 * v))
    pc.shell(np.array(rows), ref=ref_axis(0.11, 0), t=TH, bevel=0.001, sharp=40)
    for gg in (-68, 68):
        gr = math.radians(gg)
        pc.rivet((0.11 + 0.072 * math.sin(gr), -0.072 * math.cos(gr), 0.449), (math.sin(gr), -math.cos(gr), 0), r=0.0045, h=0.0028)
    fan_plate(pc, (0.11 + 0.071, 0.010, 0.522), (1, 0, 0), (0, 0, 1), 0.050, dome=0.010, flutes=7,
              shape=lambda t: 0.86 + 0.14 * math.cos(2 * t) - 0.12 * math.sin(t))
    return pc.build(J['genou_g'])


def greve():
    pc = Piece('greve')
    A = (0.11, 0.0)
    nu = 32
    phi = np.arange(nu) * 2 * math.pi / nu
    a = sym_deg(phi)
    zt = pchip([0, 90, 180], [0.464, 0.476, 0.484], a, flat_ends=True)
    zb = pchip([0, 50, 90, 130, 180], [0.145, 0.130, 0.110, 0.118, 0.128], a, flat_ends=True)
    zk = [0.10, 0.125, 0.16, 0.21, 0.28, 0.36, 0.42, 0.49]

    def f(ph, z):
        W = pchip(zk, [0.0505, 0.0475, 0.0425, 0.0440, 0.0500, 0.0550, 0.0565, 0.0550], z)
        Df = pchip(zk, [0.0500, 0.0470, 0.0430, 0.0445, 0.0490, 0.0525, 0.0530, 0.0515], z)
        Db = pchip(zk, [0.0530, 0.0500, 0.0460, 0.0520, 0.0660, 0.0760, 0.0700, 0.0590], z)
        X, Y = se_xy(ph, W, Df, Db, n=2.05, cx=A[0], cy=A[1])
        rid = 0.0045 * np.clip(1 - np.abs(X - A[0]) / 0.022, 0, 1) * (Y < 0)
        return stack(X, Y - rid, z)
    P = np.array([f(phi, zb + (zt - zb) * k / 15.0) for k in range(16)])
    pc.shell(P, closed_u=True, ref=ref_axis(*A), t=TH, roll=True, roll_step=0.026, roll_r=0.0040,
             sharp=40, sharp_pred=lambda m: abs(m.x - A[0]) < 2e-4 and m.y < 0)
    # hinge beads along both sides
    for side in (1, -1):
        zz = np.linspace(0.135, 0.468, 14)
        pts = []
        for z in zz:
            p, n = surf_pn(f, side * math.pi / 2, z, ref_axis(*A))
            pts.append(p + n * 0.0012)
        pc.tube(np.array(pts), 0.0026, sides=5, closed=False)
        if side == 1:
            for z in (0.18, 0.30, 0.42):
                p, n = surf_pn(f, math.pi / 2, z, ref_axis(*A))
                pc.rivet(p + n * 0.002, n, r=0.0058, h=0.0034)
    return pc.build(J['genou_g'])


def soleret():
    pc = Piece('soleret')
    cx = 0.11
    us = [-0.07, -0.05, 0.0, 0.08, 0.14, 0.19, 0.215, 0.235, 0.245]
    ws = [0.030, 0.040, 0.044, 0.048, 0.050, 0.040, 0.028, 0.013, 0.0]
    hu = [-0.01, 0.04, 0.08, 0.12, 0.16, 0.20, 0.225, 0.245]
    hz = [0.106, 0.088, 0.073, 0.061, 0.050, 0.038, 0.029, 0.016]
    w = lambda u: pchip(us, ws, u)
    h = lambda u: pchip(hu, hz, u)
    th = np.radians(np.linspace(0, 180, 13))

    def arch(u, off):
        ww = w(u) + off
        hh = h(u) + off
        c = np.cos(th)
        s = np.sin(th)
        X = cx + ww * np.sign(c) * np.abs(c) ** 0.8
        Z = 0.011 + (hh - 0.011) * np.abs(s) ** 0.85
        return stack(X, np.full_like(X, -u), Z)
    lam = [(-0.010, 0.042), (0.034, 0.080), (0.072, 0.118), (0.110, 0.155), (0.147, 0.190)]
    for k, (u0, u1) in enumerate(lam):
        rows = []
        for v in (0.0, 0.25, 0.6, 1.0):
            u = u0 + (u1 - u0) * v
            off = -0.0052 * (1 - v) ** 1.5 + 0.0012 * (v >= 0.99)
            rows.append(arch(u, off))
        pc.shell(np.array(rows), ref=lambda c: Vector((cx, c.y, 0.0)), t=0.0040, bevel=0.0009, sharp=40)
        pc.rivet(arch(u0 + (u1 - u0) * 0.5, 0.0)[0] + np.array([0.0005, 0, 0.004]), (-1, 0, 0.1), r=0.0042, h=0.0026)
        pc.rivet(arch(u0 + (u1 - u0) * 0.5, 0.0)[-1] + np.array([-0.0005, 0, 0.004]), (1, 0, 0.1), r=0.0042, h=0.0026)
    # toe cap (closes to a point)
    rows = []
    for v in np.linspace(0, 1, 7):
        u = 0.182 + (0.2455 - 0.182) * v
        off = -0.0052 * max(0, 1 - v * 3) ** 1.5
        a_ = arch(min(u, 0.2449), off)
        if v == 1.0:
            a_[:, 0] = cx
            a_[:, 2] = np.linspace(0.011, 0.016, len(a_)) * 0 + 0.014
        rows.append(a_)
    pc.shell(np.array(rows), ref=lambda c: Vector((cx, c.y + 0.02, 0.0)), t=0.0040, bevel=0.0009, sharp=40)
    # heel cup
    hph = np.radians(np.linspace(62, 298, 19))
    rows = []
    for z in (0.011, 0.04, 0.07, 0.092):
        X, Y = se_xy(hph, 0.0465, 0.04, 0.066, n=2.2, cx=cx, cy=0.004)
        zz = z + (0.004 * np.cos(hph) if z > 0.08 else 0.0 * hph)
        rows.append(stack(X, Y, zz))
    pc.shell(np.array(rows), ref=ref_axis(cx, 0.004), t=0.0042, roll=True, roll_step=0.024, roll_r=0.0036,
             roll_sides=5, sharp=40)
    # sole plate
    uu = np.linspace(-0.07, 0.245, 24)
    ww = w(uu) + 0.003
    left = [(cx + a, -u, 0.0) for a, u in zip(ww, uu)]
    right = [(cx - a, -u, 0.0) for a, u in zip(ww, uu)][::-1]
    outline = left + right[1:-1]
    hx = np.array([0.0, 0.0, 0.010])
    V = [np.array(p) for p in outline] + [np.array(p) + hx for p in outline]
    m = len(outline)
    F = [tuple(range(m - 1, -1, -1)), tuple(m + k for k in range(m))]
    for k in range(m):
        k2 = (k + 1) % m
        F.append((k, k2, m + k2, m + k))
    me = mesh_from(V, F)
    for s_ in pc.slots:
        me.materials.append(material(s_))
    pc.add_mesh(me, sharp=30)
    return pc.build(J['cheville_g'])


# =========================================================================== SHARDS
def eclats():
    out = []
    rng = np.random.default_rng(7)
    sizes = [0.048, 0.058, 0.07, 0.082, 0.095, 0.108, 0.125, 0.064]
    for k in range(8):
        pc = Piece('eclat_%d' % (k + 1), slots=('metal',))
        R = sizes[k] / 2
        n = int(rng.integers(7, 11))
        gaps = rng.uniform(0.6, 1.4, n)
        ang = np.cumsum(gaps) / gaps.sum() * 2 * math.pi
        rad = R * rng.uniform(0.62, 1.0, n)
        rad[rng.integers(0, n)] = R * 1.15
        dense = []
        for i in range(n):
            a0, a1 = ang[i], ang[(i + 1) % n] + (2 * math.pi if i == n - 1 else 0)
            r0, r1 = rad[i], rad[(i + 1) % n]
            for t in (0.0, 0.5):
                aa = a0 + (a1 - a0) * t
                rr = r0 + (r1 - r0) * t
                if t > 0:
                    rr *= rng.uniform(0.86, 1.06)
                dense.append((rr * math.cos(aa), rr * math.sin(aa)))
        dense = np.array(dense)
        kx, ky = rng.uniform(-5, 5), rng.uniform(2, 9) * (1 if k % 2 else -1)
        tw = rng.uniform(-3, 3)
        rows = []
        for f in (0.0, 0.5, 1.0):
            pts = dense * f
            z = kx * pts[:, 0] ** 2 + ky * pts[:, 1] ** 2 + tw * pts[:, 0] * pts[:, 1]
            rows.append(np.stack([pts[:, 0], pts[:, 1], z], 1))
        rot = np.array(Euler((rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(0, 6.28))).to_matrix())
        P = np.array(rows) @ rot.T
        up = rot @ np.array([0, 0, 1.0])
        pc.shell(P, closed_u=True, ref=ref_dir(tuple(up)), t=0.0035, mat='metal', inner='metal', sharp=30, even=False,
                 roll=(k % 3 == 1), roll_r=0.003, roll_step=0.012, roll_sides=5,
                 roll_filter=None)
        if k % 2 == 0:
            q = dense[0] * 0.6
            qq = rot @ np.array([q[0], q[1], kx * q[0] ** 2 + ky * q[1] ** 2 + tw * q[0] * q[1]])
            pc.rivet(qq, up, r=0.005, h=0.003)
        ob = pc.build((0, 0, 0))
        me = ob.data
        co = np.array([v.co[:] for v in me.vertices])
        c = (co.min(0) + co.max(0)) / 2
        me.transform(Matrix.Translation(Vector(-c)))
        me.update()
        out.append(ob)
    return out


BUILDERS = [torse, bassin, heaume_creux, heaume_bassinet, heaume_couronne, heaume_forgeron,
            spaliere, brassard, coudiere, canon, gantelet, cuissard, genouillere, greve, soleret, eclats]


def main(only=None):
    reset()
    objs = []
    for b in BUILDERS:
        if only and b.__name__ not in only:
            continue
        r = b()
        objs.extend(r if isinstance(r, list) else [r])
    export_glb(os.path.join(MODELS, 'armure.glb'), objs)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    main(argv or None)
