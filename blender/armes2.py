"""TREMPE - weapons, set 2 -> public/assets/models/armes2.glb
Fusion forms and new weapons: espadon, faux, fleau_manche / fleau_maillon / fleau_tete, enclume,
lance_maree, gantelet_forge, croissant.

Blender side: Z up. Weapons: grip along local Z, blade toward +Z, cutting edges +-X, flats +-Y,
origin at the main (right) hand grip.  three.js side (x, z, -y): grip axis / blade +Y, edges +-X,
flats +-Z.  Every object has an identity transform; origins are baked into the mesh.
Run: blender -b --factory-startup --python armes2.py [-- name name ...]"""
import sys; sys.dont_write_bytecode = True
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils import Matrix, Vector
from lib import *
from armes import revolve, ring, oct_section, crossguard, peen
from armure import half_pipe, limb_ring

SW = ('acier', 'cuir', 'laiton')
EDGE = lambda m: abs(m.y) < 1e-5          # cutting edges are built on the y = 0 plane


# =========================================================================== helpers
def smooth01(x, a, b):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bezier(P, t):
    P = np.asarray(P, float)
    t = np.asarray(t, float)[:, None]
    return ((1 - t) ** 3) * P[0] + 3 * ((1 - t) ** 2) * t * P[1] + 3 * (1 - t) * t * t * P[2] + t ** 3 * P[3]


def curve_at(dense, s):
    """Point(s) at arc-length fraction s (0..1, extrapolated linearly outside) of a dense polyline."""
    seg = np.linalg.norm(np.diff(dense, axis=0), axis=1)
    L = seg.sum()
    cs = np.concatenate([[0], np.cumsum(seg)]) / L
    s = np.atleast_1d(np.asarray(s, float))
    out = np.stack([np.interp(np.clip(s, 0, 1), cs, dense[:, k]) for k in range(3)], 1)
    t0 = unit(dense[1] - dense[0])
    t1 = unit(dense[-1] - dense[-2])
    lo = s < 0
    hi = s > 1
    out[lo] = dense[0] + np.outer(s[lo] * L, t0)
    out[hi] = dense[-1] + np.outer((s[hi] - 1) * L, t1)
    return out


def curve_tan(dense, s, h=2e-3):
    return unit(curve_at(dense, np.asarray(s) + h) - curve_at(dense, np.asarray(s) - h))


def up_xz(T):
    """In-plane normal of an XZ curve: tangent rotated +90 deg (T=+X -> +Z)."""
    T = np.atleast_2d(T)
    return np.stack([-T[:, 2], np.zeros(len(T)), T[:, 0]], 1)


def loft(pc, rows, tip=None, mat='acier', sharp=38, sharp_pred=None, cap=True, ref=None):
    R = [np.asarray(r, float) for r in rows]
    if tip is not None:
        R.append(np.tile(np.asarray(tip, float), (len(R[0]), 1)))
    pc.solid(np.array(R), closed_u=True, mat=mat, cap0=cap, sharp=sharp, sharp_pred=sharp_pred, ref=ref)


def grip(pc, z0, z1, r0, r1=None, pitch=0.028, amp=0.0014, n=12, step=0.007, mat='cuir', oval=0.88,
         swell=0.0015):
    """Leather spiral wrap (like armes.wrapped_grip, with a coarser, configurable row step)."""
    r1 = r0 if r1 is None else r1
    nz = max(6, int(round((z1 - z0) / step)))
    th = np.arange(n) * 2 * math.pi / n
    rows = []
    for k in range(nz + 1):
        z = z0 + (z1 - z0) * k / nz
        base = r0 + (r1 - r0) * (k / nz) + swell * math.sin(math.pi * k / nz)
        ph = th / (2 * math.pi) + z / pitch
        r = base + amp * np.sin(np.pi * ph) ** 2
        rows.append(stack(r * np.cos(th), oval * r * np.sin(th), np.full(n, z)))
    pc.solid(np.array(rows), closed_u=True, mat=mat, cap0=True, cap1=True, sharp=60)


def hoop(pc, c, u, v, R, r, n=24, sides=8, mat='metal', Rv=None):
    """Closed wire ring (torus) in the plane (u, v) around c."""
    c = np.asarray(c, float)
    u = unit(u)
    v = unit(v)
    a = np.arange(n) * 2 * math.pi / n
    Rv = R if Rv is None else Rv
    C = c + np.outer(R * np.cos(a), u) + np.outer(Rv * np.sin(a), v)
    pc.tube(C, r, sides=sides, closed=True, mat=mat)


def ball(pc, c, r, n=10, nr=6, mat='laiton', squash=1.0):
    al = np.linspace(0, math.pi, nr + 1)
    prof = [(r * math.sin(a), squash * r * math.cos(a)) for a in al]
    P = revolve(prof, n)
    P = P + np.asarray(c, float)
    pc.solid(P, closed_u=True, ref=ref_point(tuple(map(float, c))), mat=mat, sharp=70)


def cone_spike(pc, base, axis, L, r0, sides=6, mat='acier', sink=0.004, flange=1.4):
    """Forged spike: washer flange, collar, faceted cone."""
    ax = unit(axis)
    t1, t2 = perp(ax)
    b = np.asarray(base, float) - ax * sink
    prof = [(r0 * flange, 0.0), (r0 * flange, 0.10 * r0 + sink), (r0, 0.32 * r0 + sink), (r0 * 0.93, 0.28 * L + sink),
            (r0 * 0.55, 0.62 * L + sink), (0.0, L + sink)]
    a = np.arange(sides) * 2 * math.pi / sides + math.pi / sides
    rows = [b + ax * h + r * (np.cos(a)[:, None] * t1 + np.sin(a)[:, None] * t2) for r, h in prof]
    pc.solid(np.array(rows), closed_u=True, ref=ref_line(tuple(b), tuple(b + ax)), mat=mat, cap0=True, sharp=50)


def sec8(hu, hv, e=1.0, n=8):
    """Closed section in the (u, v) sweep frame; vertices at v = +-hv with u = 0 (edges)."""
    th = np.arange(n) * 2 * math.pi / n
    s, c = np.sin(th), np.cos(th)
    return np.stack([hu * np.sign(s) * np.abs(s) ** e, hv * np.sign(c) * np.abs(c) ** e], 1)


def rrect(xc, hx, hy, M=24, n=4.5):
    """Rounded rectangle (superellipse) in XY, centred on (xc, 0)."""
    th = np.arange(M) * 2 * math.pi / M + math.pi / M
    c, s = np.cos(th), np.sin(th)
    e = 2.0 / n
    return np.stack([xc + hx * np.sign(c) * np.abs(c) ** e, hy * np.sign(s) * np.abs(s) ** e], 1)


def sweep_taper(pc, path, f_sec, step=0.006, mat='acier', smooth=1, sharp=40):
    path = resample(np.asarray(path, float), step, closed=False, smooth=smooth)
    f = np.linspace(0, 1, len(path))
    pc.sweep(path, [f_sec(x) for x in f], mat=mat, n0=(0, 1, 0), sharp=sharp)
    return path


def faceted_pommel(pc, prof, sides=8, mat='laiton', zc=None):
    zc = np.mean([h for _, h in prof]) if zc is None else zc
    pc.solid(revolve(prof, sides, phase=math.pi / sides), closed_u=True, ref=ref_point((0, 0, zc)), mat=mat, sharp=30)


# =========================================================================== 1. espadon (flamberge)
def flame_ring(hw, t, fd, shift, k, f=0.30):
    """Blade section (18 verts): edges at x=+-hw (y=0), central fuller, edge band shifted by `shift`
    (both edges in phase -> the flamberge snake).  k: 0 = blunt ricasso, 1 = sharpened blade."""
    rs = np.array([-1.0, -0.74, -0.46, -f, -0.45 * f, 0.45 * f, f, 0.46, 0.74, 1.0])
    a = np.abs(rs)
    gb = np.clip(1 - a ** 2.2, 0, 1) ** 0.6
    gr = np.where(a <= 0.741, 1.0, 0.0)
    y = 0.5 * t * (k * gb + (1 - k) * gr)
    y = y - fd * (a < 0.45 * f + 1e-6)
    x = rs * hw + shift * np.clip((a - 0.40) / 0.34, 0, 1)
    top = np.stack([x, y], 1)
    bot = np.stack([x[1:-1][::-1], -y[1:-1][::-1]], 1)
    return np.concatenate([top, bot])


def scroll_guard(pc, z0, Ls, rise, Rc, turns, sec, mat='laiton', knob=0.0064):
    """Bar crossguard along X whose quillons end in scrolls curling down toward the grip."""
    nb, nc = 12, 21
    xb = np.linspace(0, Ls, nb)
    bar = np.stack([xb, np.zeros(nb), z0 + rise * (xb / Ls) ** 2], 1)
    tt = np.linspace(0, 1, nc)[1:]
    th = math.pi / 2 - math.radians(turns) * tt
    rr = Rc * (1 - 0.5 * tt)
    cz = z0 + rise - Rc
    curl = np.stack([Ls + rr * np.cos(th), np.zeros(nc - 1), cz + rr * np.sin(th)], 1)
    right = np.concatenate([bar, curl])
    fr = np.concatenate([xb / Ls * 0.5, 0.5 + 0.5 * tt])
    left = right[::-1].copy()
    left[:, 0] *= -1
    path = np.concatenate([left[:-1], right])
    fp = np.concatenate([fr[::-1][:-1], fr])
    pc.sweep(path, [sec(f) for f in fp], mat=mat, n0=(0, 1, 0), sharp=40)
    for s in (1, -1):
        tip = right[-1].copy()
        tip[0] *= s
        ball(pc, tip, knob, mat=mat)
    return right


def espadon():
    pc = Piece('espadon', slots=SW)
    # ---- blade: long blunt ricasso, shoulder with parrying lugs, flame-waved edges, fuller
    lam, A = 0.10, 0.0065
    zs = np.array([0.064, 0.09, 0.13, 0.17, 0.205, 0.232, 0.244, 0.252, 0.260, 0.268, 0.278, 0.290]
                  + list(np.arange(0.302, 1.192, lam / 7))
                  + [1.200, 1.214, 1.228, 1.241, 1.253, 1.264, 1.273])
    hw = 0.5 * pchip([0.064, 0.236, 0.250, 0.262, 0.278, 0.33, 0.6, 0.9, 1.10, 1.19, 1.24, 1.273],
                     [0.044, 0.043, 0.050, 0.061, 0.067, 0.067, 0.063, 0.057, 0.049, 0.039, 0.024, 0.009], zs)
    t = pchip([0.064, 0.236, 0.29, 0.7, 1.1, 1.273], [0.0118, 0.0112, 0.0105, 0.0082, 0.0060, 0.0030], zs)
    fd = pchip([0.064, 0.285, 0.32, 0.80, 0.98, 1.273], [0.0, 0.0, 0.0016, 0.0013, 0.0, 0.0], zs)
    k = smooth01(zs, 0.240, 0.268)
    env = smooth01(zs, 0.29, 0.37) * (1 - smooth01(zs, 1.00, 1.19))
    ph = 2 * math.pi * (zs - 0.302) / lam
    shift = A * env * (np.sin(ph) - 0.22 * np.sin(2 * ph))
    rows = []
    for i, z in enumerate(zs):
        sec = flame_ring(hw[i], t[i], fd[i], shift[i], k[i])
        rows.append(stack(sec[:, 0], sec[:, 1], np.full(len(sec), z)))
    loft(pc, rows, tip=(0, 0, 1.287), mat='acier', sharp=38, sharp_pred=EDGE)
    # ---- parrying lugs (Parierhaken) at the top of the ricasso, curving toward the tip
    for s in (1, -1):
        path = np.array([(0.012, 0, 0.247), (0.026, 0, 0.247), (0.040, 0, 0.246), (0.052, 0, 0.249),
                         (0.060, 0, 0.257), (0.064, 0, 0.268), (0.065, 0, 0.278)])
        path[:, 0] *= s
        sweep_taper(pc, path, lambda f: oct_section(0.0048 * (1 - 0.72 * f), 0.0068 * (1 - 0.80 * f), 0.35),
                    step=0.006, mat='acier')
    # ---- guard: central block with langets, scrolled quillons, side rings
    blk = [(0.0, 0.026), (0.030, 0.028), (0.037, 0.040), (0.037, 0.074), (0.029, 0.088), (0.0, 0.090)]
    P = revolve(blk, 4, phase=math.pi / 4)
    P[..., 0] *= 0.98
    P[..., 1] *= 0.60
    pc.solid(P, closed_u=True, ref=ref_point((0, 0, 0.058)), mat='laiton', sharp=30)
    for s in (1, -1):
        pc.rivet((0, s * 0.0157, 0.058), (0, s, 0), r=0.0062, h=0.0034, mat='laiton')

    def gsec(f):
        if f <= 0.5:
            g = f / 0.5
            return oct_section(0.0125 - 0.0035 * g, 0.0115 - 0.0032 * g, 0.32)
        g = (f - 0.5) / 0.5
        return oct_section(0.0090 - 0.0042 * g, 0.0083 - 0.0040 * g, 0.32)
    scroll_guard(pc, 0.058, 0.165, 0.014, 0.028, 320, gsec, mat='laiton')
    c15, s15 = math.cos(math.radians(15)), math.sin(math.radians(15))
    for s in (1, -1):
        hoop(pc, (0, s * 0.0405, 0.057), (1, 0, 0), (0, s * c15, -s15), 0.026, 0.0047, n=18, sides=6, mat='laiton')
    # ---- two-hand grip: two swelling leather sections around a central brass ferrule
    grip(pc, -0.165, 0.030, 0.0158, 0.0166, pitch=0.032, step=0.0082, oval=0.86)
    grip(pc, -0.398, -0.178, 0.0166, 0.0158, pitch=0.032, step=0.0082, oval=0.86)
    ring(pc, 0.031, 0.0176, 0.011, n=16)
    ring(pc, -0.172, 0.0180, 0.016, n=16)
    ring(pc, -0.398, 0.0174, 0.010, n=16)
    # ---- heavy faceted pear pommel + peen block
    faceted_pommel(pc, [(0.0, -0.402), (0.019, -0.402), (0.0225, -0.408), (0.031, -0.424), (0.0365, -0.442),
                        (0.0335, -0.459), (0.0245, -0.471), (0.012, -0.477), (0.0, -0.478)], sides=8)
    peen(pc, -0.479, 0.008)
    return pc.build((0, 0, 0))


# =========================================================================== 2. faux (war scythe)
def scythe_section(w, tk, fdep):
    """(v, y) section: v = 0 at the spine, v = -w at the cutting edge (y = 0)."""
    q = min(1.0, w / 0.06)
    fb = 0.0030 - 0.0013 * fdep
    st = [(0.0, 0.0028), (-0.0035 * q, 0.0049), (-0.011 * q, 0.0049), (-0.016 * q, 0.0030),
          (-0.30 * w, 0.0030), (-0.36 * w, fb), (-0.46 * w, fb), (-0.52 * w, 0.0029),
          (-0.78 * w, 0.0023), (-0.92 * w, 0.0009)]
    top = [(v, y * tk) for v, y in st]
    bot = [(v, -y * tk) for v, y in st[::-1]]
    return top + [(-w, 0.0)] + bot


def faux():
    pc = Piece('faux', slots=('acier', 'bois', 'cuir', 'laiton', 'metal'))
    # ---- shaft (butt at -0.45, top inside the collar)
    pc.solid(revolve([(0.0, -0.425), (0.0178, -0.425), (0.0186, -0.10), (0.0184, 0.30), (0.0180, 0.70),
                      (0.0175, 1.00), (0.0170, 1.25), (0.0168, 1.30), (0.0, 1.30)], 12),
             closed_u=True, ref=ref_axis(0, 0), mat='bois', sharp=60)
    pc.solid(revolve([(0.0, -0.450), (0.012, -0.450), (0.0185, -0.446), (0.0200, -0.438), (0.0200, -0.405),
                      (0.0213, -0.400), (0.0213, -0.394), (0.0190, -0.389), (0.0, -0.389)], 14),
             closed_u=True, ref=ref_axis(0, 0), mat='metal', sharp=40)
    # ---- grips: main (origin) and upper hand 0.55 higher
    grip(pc, -0.11, 0.11, 0.0198, pitch=0.03, step=0.0075, oval=1.0, swell=0.001)
    grip(pc, 0.475, 0.625, 0.0194, pitch=0.03, step=0.0075, oval=1.0, swell=0.001)
    for z in (-0.115, 0.115, 0.470, 0.630):
        ring(pc, z, 0.0206, 0.010, n=14)
    for z in (1.02, 1.17):
        ring(pc, z, 0.0190, 0.008, n=14)
    # ---- iron collar + langets
    pc.solid(revolve([(0.0, 1.195), (0.0185, 1.195), (0.0235, 1.200), (0.0245, 1.210), (0.0226, 1.222),
                      (0.0222, 1.378), (0.0243, 1.388), (0.0237, 1.398), (0.0160, 1.410), (0.0, 1.414)], 16),
             closed_u=True, ref=ref_axis(0, 0), mat='metal', sharp=40)
    for s in (1, -1):
        zz = np.linspace(1.06, 1.205, 8)
        path = np.stack([np.zeros(8), np.full(8, s * 0.0181), zz], 1)
        secs = []
        for z in zz:
            f = (z - 1.06) / 0.145
            wd = 0.0035 + 0.0060 * min(1.0, f * 3)
            secs.append(np.array([(-0.0012, -wd), (0.0012, -wd), (0.0012, wd), (-0.0012, wd)]))
        pc.sweep(path, secs, mat='metal', n0=(0, s, 0), sharp=40)
        for z in (1.095, 1.165):
            pc.rivet((0, s * 0.0193, z), (0, s, 0), r=0.0036, h=0.0022, mat='metal')
    # ---- blade: spine curve (convex up), edge on the concave lower side, rib + fuller
    dense = bezier([(0.0, 0, 1.372), (0.27, 0, 1.445), (0.60, 0, 1.375), (0.755, 0, 1.10)], np.linspace(0, 1, 600))
    ss = np.concatenate([np.linspace(0.0, 0.90, 52), [0.925, 0.947, 0.965, 0.979, 0.990]])
    S = curve_at(dense, ss)
    B = up_xz(curve_tan(dense, ss))
    w = pchip([0.0, 0.06, 0.35, 0.65, 0.85, 0.95, 1.0], [0.100, 0.106, 0.088, 0.066, 0.040, 0.018, 0.0], ss)
    tk = pchip([0.0, 0.5, 0.9, 1.0], [1.0, 0.85, 0.6, 0.4], ss)
    fdep = smooth01(ss, 0.06, 0.15) * (1 - smooth01(ss, 0.70, 0.86))
    Y = np.array([0.0, 1.0, 0.0])
    rows = []
    for i in range(len(ss)):
        sec = scythe_section(w[i], tk[i], fdep[i])
        rows.append(np.array([S[i] + v * B[i] + y * Y for v, y in sec]))
    loft(pc, rows, tip=tuple(dense[-1]), mat='acier', sharp=38, sharp_pred=EDGE)
    # ---- iron clamp (chape) gripping the blade root, riveted
    cs = np.array([-0.018, 0.0, 0.02, 0.045, 0.068, 0.080, 0.088])
    Sc = curve_at(dense, cs)
    Bc = up_xz(curve_tan(dense, np.clip(cs, 0, 1)))
    wc = pchip([0.0, 0.06, 0.35], [0.100, 0.106, 0.088], np.clip(cs, 0, 1))
    rows = []
    for i in range(len(cs)):
        sh = 0.0 if i < len(cs) - 2 else (0.002 if i == len(cs) - 2 else 0.0045)
        vt, vb = 0.0075 - sh, -(wc[i] + 0.0075) + sh
        sec = rrect(0.5 * (vt + vb), 0.5 * (vt - vb), 0.0108 - 0.6 * sh, M=20, n=5.0)
        rows.append(np.array([Sc[i] + v * Bc[i] + y * Y for v, y in sec]))
    loft(pc, rows, mat='metal', sharp=40)
    for sc_ in (0.028, 0.060):
        p = curve_at(dense, sc_)[0]
        b = up_xz(curve_tan(dense, sc_))[0]
        wv = float(pchip([0.0, 0.06, 0.35], [0.100, 0.106, 0.088], np.array([sc_]))[0])
        for v in (-0.30 * wv, -0.72 * wv):
            for s in (1, -1):
                q = p + v * b + Y * s * 0.0108
                pc.rivet(q, (0, s, 0), r=0.0048, h=0.0028, mat='laiton')
    return pc.build((0, 0, 0))


# =========================================================================== 3. flail "Fleau-Cloche"
LINK_R = 0.0068           # forged link wire radius
LINK_L = 0.075            # outer length
LINK_W = 0.044            # outer width
RING_TOP = 0.500          # handle ring: top of the wire centreline (three +Y)


def fleau_manche():
    pc = Piece('fleau_manche', slots=('bois', 'metal', 'cuir'))
    pc.solid(revolve([(0.0, -0.036), (0.0165, -0.036), (0.0172, 0.10), (0.0180, 0.25), (0.0174, 0.39),
                      (0.0, 0.40)], 12), closed_u=True, ref=ref_axis(0, 0), mat='bois', sharp=60)
    grip(pc, -0.034, 0.128, 0.0182, pitch=0.026, step=0.0065, oval=1.0, swell=0.0012)
    faceted_pommel(pc, [(0.0, -0.052), (0.012, -0.052), (0.0195, -0.048), (0.0212, -0.042), (0.0212, -0.034),
                        (0.0192, -0.030), (0.0, -0.030)], sides=8, mat='metal')
    for z in (0.133, 0.272):
        ring(pc, z, 0.0198, 0.010, n=14, mat='metal')
    # iron straps along the shaft, riveted
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        d = np.array([math.cos(a), math.sin(a), 0.0])
        zz = np.linspace(0.128, 0.405, 10)
        rr = np.interp(zz, [0.10, 0.25, 0.39], [0.0172, 0.0180, 0.0174])
        path = np.array([d * (r + 0.0010) + np.array([0, 0, z]) for r, z in zip(rr, zz)])
        sec = np.array([(-0.0013, -0.0052), (0.0013, -0.0052), (0.0013, 0.0052), (-0.0013, 0.0052)])
        pc.sweep(path, sec, mat='metal', n0=tuple(d), sharp=40)
        for z in (0.165, 0.235, 0.31, 0.375):
            r = float(np.interp(z, [0.10, 0.25, 0.39], [0.0172, 0.0180, 0.0174]))
            pc.rivet(d * (r + 0.0023) + np.array([0, 0, z]), d, r=0.0034, h=0.0020, mat='metal')
    # top cap, eye lug (XZ plane) and the hanging ring (YZ plane) threaded through the eye
    pc.solid(revolve([(0.0, 0.392), (0.0172, 0.392), (0.0207, 0.397), (0.0216, 0.408), (0.0206, 0.418),
                      (0.0176, 0.432), (0.0120, 0.444), (0.0075, 0.450), (0.0, 0.452)], 12),
             closed_u=True, ref=ref_axis(0, 0), mat='metal', sharp=40)
    hoop(pc, (0, 0, 0.4615), (1, 0, 0), (0, 0, 1), 0.0105, 0.0046, n=18, sides=8, mat='metal')
    Rr = 0.0195
    hoop(pc, (0, 0, RING_TOP - Rr), (0, 1, 0), (0, 0, 1), Rr, 0.0045, n=24, sides=8, mat='metal')
    return pc.build((0, 0, 0))


def fleau_maillon():
    pc = Piece('fleau_maillon', slots=('metal',))
    r = LINK_R
    Lc, Wc = LINK_L - 2 * r, LINK_W - 2 * r
    rc = Wc / 2
    Ls = Lc - Wc
    per = 2 * Ls + 2 * math.pi * rc
    n = 52
    rng = np.random.default_rng(7)
    pts = []
    for si in np.arange(n) * per / n:
        d = si
        if d < Ls / 2:
            p = (rc, 0, d)
        elif d < Ls / 2 + math.pi * rc:
            a = (d - Ls / 2) / rc
            p = (rc * math.cos(a), 0, Ls / 2 + rc * math.sin(a))
        elif d < 1.5 * Ls + math.pi * rc:
            p = (-rc, 0, Ls / 2 - (d - Ls / 2 - math.pi * rc))
        elif d < 1.5 * Ls + 2 * math.pi * rc:
            a = math.pi + (d - 1.5 * Ls - math.pi * rc) / rc
            p = (rc * math.cos(a), 0, -Ls / 2 + rc * math.sin(a))
        else:
            p = (rc, 0, -Ls / 2 + (d - 1.5 * Ls - 2 * math.pi * rc))
        pts.append(p)
    C = np.array(pts, float)
    # hammered irregularity (in-plane only, keeps the outer size)
    nz = rng.normal(0, 1, n)
    nz = np.convolve(np.concatenate([nz[-3:], nz, nz[:3]]), np.ones(5) / 5, 'same')[3:-3]
    radial = unit(C * np.array([1, 0, 0.35]))
    C = C - radial * (0.00045 * (nz - nz.min()) / (np.ptp(nz) + 1e-9))[:, None]
    secs = []
    for i, p in enumerate(C):
        weld = math.exp(-((p[2] / 0.010) ** 2)) * (p[0] < 0)          # forge-weld bulge on one side
        sq = 1.0 + 0.10 * weld
        secs.append(sec8(r * sq * (0.98 + 0.02 * nz[i] / 3), r * 0.93 * sq, e=0.8, n=10))
    pc.sweep(C, secs, mat='metal', n0=(0, 1, 0), closed=True, sharp=50)
    return pc.build((0, 0, 0))


def fleau_tete():
    pc = Piece('fleau_tete', slots=('bronze', 'acier'))
    k = 0.0821
    outer = [(1.455, -3.200), (1.470, -3.160), (1.468, -3.095), (1.440, -3.010), (1.455, -2.985), (1.440, -2.960),
             (1.380, -2.840), (1.290, -2.680), (1.170, -2.460), (1.060, -2.200), (0.985, -1.950), (0.930, -1.650),
             (0.895, -1.350), (0.872, -1.050), (0.860, -0.880), (0.875, -0.860), (0.858, -0.835), (0.840, -0.700),
             (0.805, -0.560), (0.745, -0.470), (0.640, -0.405), (0.480, -0.368), (0.260, -0.352), (0.0, -0.350)]
    inner = [(0.0, -0.470), (0.300, -0.480), (0.520, -0.520), (0.660, -0.600), (0.735, -0.720), (0.770, -0.900),
             (0.790, -1.150), (0.815, -1.500), (0.860, -1.850), (0.930, -2.200), (1.040, -2.520), (1.160, -2.780),
             (1.250, -2.980), (1.290, -3.120), (1.300, -3.190)]
    full = outer[::-1] + [(1.400, -3.212), (1.310, -3.207)] + inner[::-1]
    sc = lambda r, z: (r * k, (z + 0.35) * k)
    pc.solid(revolve([sc(r, z) for r, z in full], 40), closed_u=True, ref=None, mat='bronze', sharp=40)
    # cast beads framing the inscription band
    for zz in (-1.30, -1.95):
        rr = float(np.interp(-zz, [-z for _, z in outer[::-1]], [r for r, _ in outer[::-1]]))
        R, Z = sc(rr, zz)
        hoop(pc, (0, 0, Z), (1, 0, 0), (0, 1, 0), R + 0.0006, 0.0019, n=40, sides=5, mat='bronze')
    # crown boss + hanging ring (XZ plane)
    pc.solid(revolve([(0.0, -0.002), (0.030, -0.002), (0.0285, 0.006), (0.021, 0.013), (0.0185, 0.024),
                      (0.0215, 0.029), (0.0205, 0.034), (0.0, 0.035)], 16),
             closed_u=True, ref=ref_axis(0, 0), mat='bronze', sharp=40)
    Rr = 0.022
    zc = 0.035 + Rr - 0.004
    hoop(pc, (0, 0, zc), (1, 0, 0), (0, 0, 1), Rr, 0.0064, n=24, sides=8, mat='bronze')
    top = zc + Rr
    # iron spikes around the lip (sound bow)
    for i in range(12):
        a = i * 2 * math.pi / 12 + math.pi / 12
        d = np.array([math.cos(a), math.sin(a), 0.0])
        base = d * 0.1170 + np.array([0, 0, sc(0, -3.01)[1]])
        cone_spike(pc, base, d + np.array([0, 0, -0.38]), 0.056, 0.0086, sides=6, mat='acier', sink=0.003)
    # clapper hanging inside (visible from below)
    pc.tube(np.array([(0, 0, -0.008), (0, 0, -0.07), (0, 0, -0.13), (0, 0, -0.176)]), 0.0048, sides=6,
            closed=False, mat='acier')
    ball(pc, (0, 0, -0.192), 0.019, n=12, nr=7, mat='acier', squash=1.15)
    ob = pc.build((0, 0, 0))
    ob.data.transform(Matrix.Translation((0, 0, -top)))     # origin = top of the hanging ring (wire centreline)
    ob['ring_top_offset'] = 0.0
    return ob


# =========================================================================== 4. enclume (anvil cleaver)
def cleaver_ring(xs_, xe, sp, fd):
    us = np.array([0.0, 0.035, 0.12, 0.155, 0.235, 0.27, 0.5, 0.75, 0.86, 0.94, 1.0])
    ys = np.array([0.30, 0.50, 0.49, 0.49 - 0.11 * fd, 0.49 - 0.11 * fd, 0.47, 0.42, 0.33, 0.26, 0.10, 0.0]) * sp
    x = xs_ + (xe - xs_) * us
    top = np.stack([x, ys], 1)
    bot = np.stack([x[:-1][::-1], -ys[:-1][::-1]], 1)
    return np.concatenate([top, bot])


def enclume():
    pc = Piece('enclume', slots=SW)
    # ---- cleaver blade: spine -X, edge +X, widening toward the head
    zs = np.array([0.068, 0.080, 0.095, 0.110, 0.130] + list(np.linspace(0.16, 0.71, 20)))
    xe = pchip([0.068, 0.095, 0.13, 0.25, 0.45, 0.60, 0.71], [0.026, 0.060, 0.080, 0.104, 0.118, 0.110, 0.094], zs)
    xs_ = pchip([0.068, 0.095, 0.13, 0.71], [-0.024, -0.034, -0.038, -0.041], zs)
    sp = pchip([0.068, 0.12, 0.71], [0.018, 0.017, 0.015], zs)
    fd = smooth01(zs, 0.12, 0.20) * (1 - smooth01(zs, 0.55, 0.66))
    rows = []
    for i, z in enumerate(zs):
        sec = cleaver_ring(xs_[i], xe[i], sp[i], fd[i])
        rows.append(stack(sec[:, 0], sec[:, 1], np.full(len(sec), z)))
    loft(pc, rows, mat='acier', sharp=34, sharp_pred=EDGE)
    # ---- anvil block: neck flaring out of the blade, feet, waist, heel (-X); all acier (heats with the blade)
    body = [(0.676, -0.0425, 0.0990, 0.0084), (0.700, -0.050, 0.100, 0.016), (0.724, -0.066, 0.104, 0.033),
            (0.748, -0.077, 0.107, 0.044), (0.770, -0.065, 0.091, 0.041), (0.792, -0.053, 0.073, 0.035),
            (0.812, -0.051, 0.069, 0.033), (0.832, -0.069, 0.083, 0.037), (0.852, -0.109, 0.095, 0.042),
            (0.870, -0.133, 0.100, 0.045), (0.887, -0.142, 0.100, 0.046), (0.905, -0.142, 0.100, 0.046)]
    rows = []
    for z, xl, xr, hy in body:
        sec = rrect(0.5 * (xl + xr), 0.5 * (xr - xl), hy, M=24, n=4.5)
        rows.append(stack(sec[:, 0], sec[:, 1], np.full(len(sec), z)))
    loft(pc, rows, mat='acier', sharp=40)
    # horn toward +X, conical, slightly drooping
    dense = bezier([(0.055, 0, 0.888), (0.15, 0, 0.890), (0.24, 0, 0.884), (0.318, 0, 0.866)], np.linspace(0, 1, 200))
    ss = np.linspace(0, 0.965, 16)
    Ch = curve_at(dense, ss)
    Bh = up_xz(curve_tan(dense, ss))
    rows = []
    for i, s in enumerate(ss):
        hz = 0.0305 * (1 - s) ** 0.85 + 0.0012
        hyy = 0.0435 * (1 - s) ** 0.95 + 0.0012
        th = np.arange(16) * 2 * math.pi / 16
        c, sn = np.cos(th), np.sin(th)
        e = 2.0 / 2.4
        yy = hyy * np.sign(c) * np.abs(c) ** e
        vv = hz * np.sign(sn) * np.abs(sn) ** e
        rows.append(Ch[i] + np.outer(vv, Bh[i]) + np.outer(yy, [0, 1, 0]))
    loft(pc, rows, tip=tuple(dense[-1]), mat='acier', sharp=45)
    # hardened steel face plate on top (the striking face)
    face = [(0.900, -0.1390, 0.0965, 0.0445), (0.915, -0.1435, 0.1010, 0.0478), (0.926, -0.1405, 0.0980, 0.0448)]
    rows = []
    for z, xl, xr, hy in face:
        sec = rrect(0.5 * (xl + xr), 0.5 * (xr - xl), hy, M=24, n=6.0)
        rows.append(stack(sec[:, 0], sec[:, 1], np.full(len(sec), z)))
    loft(pc, rows, mat='acier', sharp=40)
    # rivets: blade root and under the anvil neck
    for (x, z) in ((0.0, 0.135), (0.0, 0.195), (0.012, 0.635), (0.060, 0.635)):
        zz = np.array([z])
        x0_ = float(pchip([0.068, 0.095, 0.13, 0.71], [-0.024, -0.034, -0.038, -0.041], zz)[0])
        x1_ = float(pchip([0.068, 0.095, 0.13, 0.25, 0.45, 0.60, 0.71], [0.026, 0.060, 0.080, 0.104, 0.118, 0.110, 0.094], zz)[0])
        sec = cleaver_ring(x0_, x1_, float(pchip([0.068, 0.12, 0.71], [0.018, 0.017, 0.015], zz)[0]), 0.0)
        top_ = sec[:11]
        y = float(np.interp(x, top_[:, 0], top_[:, 1])) - 0.0006
        for s in (1, -1):
            pc.rivet((x, s * y, z), (0, s, 0), r=0.0075, h=0.0038, mat='laiton')
    # ---- heavy bar guard + block, long two-hand grip, octagonal pommel
    crossguard(pc, 0.056, 0.27, 0.0135, 0.0168, 0.0115, 0.0138, curl=-0.012, knob=1.18)
    blk = [(0.0, 0.034), (0.030, 0.036), (0.034, 0.046), (0.034, 0.068), (0.027, 0.080), (0.0, 0.082)]
    P = revolve(blk, 4, phase=math.pi / 4)
    P[..., 0] *= 1.05
    P[..., 1] *= 0.64
    pc.solid(P, closed_u=True, ref=ref_point((0, 0, 0.058)), mat='laiton', sharp=30)
    grip(pc, -0.445, 0.044, 0.0172, 0.0182, pitch=0.030, step=0.0075, oval=0.88)
    for z in (0.040, -0.200, -0.440):
        ring(pc, z, 0.0196, 0.012, n=16)
    faceted_pommel(pc, [(0.0, -0.522), (0.022, -0.520), (0.032, -0.507), (0.032, -0.470), (0.024, -0.455),
                        (0.018, -0.448), (0.0, -0.447)], sides=8)
    return pc.build((0, 0, 0))


# =========================================================================== 5. lance_maree (trident)
def lance_maree():
    pc = Piece('lance_maree', slots=('acier', 'bois', 'cuir', 'laiton'))
    pc.solid(revolve([(0.0, -0.455), (0.0178, -0.455), (0.0184, 0.20), (0.0175, 0.90), (0.0166, 1.46),
                      (0.0, 1.46)], 12), closed_u=True, ref=ref_axis(0, 0), mat='bois', sharp=60)
    # brass butt cap with a short point
    pc.solid(revolve([(0.0, -0.500), (0.006, -0.495), (0.0135, -0.474), (0.0186, -0.460), (0.0200, -0.454),
                      (0.0200, -0.424), (0.0212, -0.419), (0.0212, -0.413), (0.0188, -0.409), (0.0, -0.409)], 12),
             closed_u=True, ref=ref_axis(0, 0), mat='laiton', sharp=40)
    # grips (rear hand = origin, front hand) and brass rings
    grip(pc, -0.13, 0.13, 0.0195, pitch=0.028, step=0.0075, oval=1.0, swell=0.001)
    grip(pc, 0.56, 0.76, 0.0186, pitch=0.028, step=0.0075, oval=1.0, swell=0.001)
    for z in (-0.135, 0.135, 0.555, 0.765, 1.10, 1.25, 1.33):
        ring(pc, z, 0.0198 if abs(z) < 0.2 else 0.0190, 0.010 if z < 1.0 else 0.008, n=14)
    # socket + langets
    pc.solid(revolve([(0.0, 1.420), (0.0178, 1.420), (0.0192, 1.430), (0.0176, 1.448), (0.0162, 1.490),
                      (0.0150, 1.512), (0.0, 1.516)], 12), closed_u=True, ref=ref_axis(0, 0), mat='acier', sharp=40)
    ring(pc, 1.422, 0.0200, 0.012, n=14)
    for s in (1, -1):
        zz = np.linspace(1.345, 1.425, 6)
        path = np.stack([np.zeros(6), np.full(6, s * 0.0172), zz], 1)
        secs = [np.array([(-0.0011, -w), (0.0011, -w), (0.0011, w), (-0.0011, w)])
                for w in np.interp(zz, [1.345, 1.37, 1.425], [0.0025, 0.0055, 0.0060])]
        pc.sweep(path, secs, mat='acier', n0=(0, s, 0), sharp=40)
        pc.rivet((0, s * 0.0185, 1.392), (0, s, 0), r=0.0035, h=0.002, mat='laiton')
    # ---- central prong: square shank then a barbed leaf point (edges +-X)
    zc = [1.495, 1.52, 1.60, 1.68, 1.715, 1.728, 1.742, 1.755, 1.770, 1.785, 1.797]
    hx = [0.0105, 0.0085, 0.0075, 0.0072, 0.0078, 0.0115, 0.0135, 0.0125, 0.0095, 0.0060, 0.0030]
    hy = [0.0095, 0.0078, 0.0068, 0.0064, 0.0062, 0.0058, 0.0055, 0.0050, 0.0042, 0.0032, 0.0018]
    rows = []
    for z, a, b in zip(zc, hx, hy):
        e = 0.6 if z < 1.72 else 1.6
        s8 = sec8(b, a, e)                       # (u -> y, v -> x)
        rows.append(stack(s8[:, 1], s8[:, 0], np.full(8, z)))
    loft(pc, rows, tip=(0, 0, 1.806), mat='acier', sharp=40, sharp_pred=EDGE)
    for s in (1, -1):
        path = np.array([(0.009, 0, 1.745), (0.014, 0, 1.737), (0.018, 0, 1.726), (0.0205, 0, 1.714), (0.0215, 0, 1.704)])
        path[:, 0] *= s
        sweep_taper(pc, path, lambda f: sec8(0.0034 * (1 - 0.78 * f), 0.0040 * (1 - 0.8 * f), 1.3),
                    step=0.004, mat='acier', smooth=0)
    # ---- side prongs rising from the socket, leaf points, outward barbs
    for s in (1, -1):
        path = np.array([(0.0, 0, 1.506), (0.025, 0, 1.511), (0.050, 0, 1.523), (0.070, 0, 1.545), (0.083, 0, 1.576),
                         (0.089, 0, 1.615), (0.091, 0, 1.660), (0.091, 0, 1.700), (0.0905, 0, 1.722),
                         (0.090, 0, 1.742), (0.0895, 0, 1.760)])
        path[:, 0] *= s

        def psec(f):
            if f < 0.72:
                g = f / 0.72
                return sec8(0.0082 - 0.0024 * g, 0.0105 - 0.0040 * g, 0.62)
            g = (f - 0.72) / 0.28
            hv = 0.0065 + 0.0048 * math.sin(math.pi * min(1.0, g * 1.6) * 0.5) if g < 0.62 else \
                0.0113 * (1 - (g - 0.62) / 0.38) ** 1.1 + 0.0006
            return sec8(max(0.0007, 0.0058 * (1 - 0.88 * g)), hv, 0.6 + 0.9 * g)
        sweep_taper(pc, path, psec, step=0.0075, mat='acier', smooth=1)
        path = np.array([(0.0925, 0, 1.718), (0.0985, 0, 1.710), (0.103, 0, 1.699), (0.1055, 0, 1.688), (0.1065, 0, 1.679)])
        path[:, 0] *= s
        sweep_taper(pc, path, lambda f: sec8(0.0032 * (1 - 0.78 * f), 0.0040 * (1 - 0.8 * f), 1.3),
                    step=0.004, mat='acier', smooth=0)
    return pc.build((0, 0, 0))


# =========================================================================== 6. gantelet_forge
def gantelet_forge():
    """Oversized forge gauntlet (LEFT hand), same pivot as armure.glb/gantelet: origin at the wrist,
    hand hanging toward -Z (three -Y), back of the hand toward -Y (three +Z), thumb on -X,
    fingers curled around a grip axis along X through (0, 0, -0.08) (three (0, -0.08, 0)).
    Bulk is added outward; the curl around the grip is kept so weapons still fit."""
    pc = Piece('gantelet_forge')
    O = np.array(tuple(JOINTS['poignet_g']))
    nu = 28
    phi = np.arange(nu) * 2 * math.pi / nu
    pt = np.clip(np.sin(phi) * 0.8 + np.cos(phi) * 0.6, 0, 1) ** 5
    zr = [None, 0.078, 0.069, 0.060, 0.052, 0.043, 0.035, 0.026, 0.018, 0.009, 0.000, -0.009, -0.017]
    Ws = [0.0935, 0.0900, 0.0866, 0.0836, 0.0810, 0.0786, 0.0764, 0.0744, 0.0726, 0.0708, 0.0690, 0.0676, 0.0680]
    spec = [(z, W, W - 0.0080) for z, W in zip(zr, Ws)]
    # forged medial ridge down the back of the cuff (phi = 0 -> -Y)
    dphi = (phi + math.pi) % (2 * math.pi) - math.pi
    ridge = 0.0038 * np.exp(-(dphi / 0.20) ** 2)
    rows = []
    for zr_, W, Dd in spec:
        z = (0.086 + 0.030 * pt) if zr_ is None else np.full(nu, zr_)
        P = limb_ring(O[0], O[1] - 0.004, phi, O[2] + z, W, Dd, Dd, 2.15)
        rad = unit(np.stack([P[:, 0] - O[0], P[:, 1] - O[1] + 0.004, 0 * P[:, 0]], 1))
        rows.append(P + rad * ridge[:, None])
    # heat vents: three tiers of slots on the back / outer side of the cuff
    keep = np.ones((len(spec), nu), bool)
    deg = (np.degrees(phi) + 180) % 360 - 180
    cols = [i for i in range(nu) if -72 <= deg[i] <= 112]
    for band, off in ((3, 0), (5, 2), (7, 0)):
        for i in cols:
            if (i + off) % 4 != 0:
                keep[band, i] = False
    pc.shell(np.array(rows), keep=keep, closed_u=True, ref=ref_axis(O[0], O[1]), t=0.0055, rim='interieur',
             roll=True, roll_step=0.026, roll_r=0.0046, roll_sides=5,
             roll_filter=lambda co, nr, ou: len(co) > 20, sharp=38)
    # glowing liner right behind the vents (so they glow whatever is inside the cuff)
    lphi = np.radians(np.linspace(-84, 124, 10))
    lrows = []
    for zr_, W, Dd in spec[2:10]:
        lrows.append(limb_ring(O[0], O[1] - 0.004, lphi, O[2] + zr_, W - 0.0098, Dd - 0.0098, Dd - 0.0098, 2.15))
    pc.shell(np.array(lrows), ref=ref_axis(O[0], O[1]), t=0.0015, mat='interieur', inner='interieur',
             rim='interieur', sharp=50)
    # cuff rivets between the vents
    for zz in (0.0735, 0.0475, 0.0135):
        for g in (-30.0, 50.0):
            gr = math.radians(g)
            Wz = float(np.interp(zz, [s[0] for s in spec[1:]][::-1], [s[1] for s in spec[1:]][::-1]))
            Dz = float(np.interp(zz, [s[0] for s in spec[1:]][::-1], [s[2] for s in spec[1:]][::-1]))
            X, Y = se_xy(np.array([gr]), Wz, Dz, Dz, n=2.15, cx=O[0], cy=O[1] - 0.004)
            nrm = np.array([X[0] - O[0], Y[0] - O[1] + 0.004, 0.0])
            pc.rivet((X[0], Y[0], O[2] + zz), nrm, r=0.0052, h=0.0032)
    # metacarpal lames (each lower lame outside the upper one)
    yb = lambda z: -0.0565 + 0.07 * z
    X = np.linspace(-0.061, 0.062, 13)
    for k, (z0, z1) in enumerate(((-0.006, -0.036), (-0.029, -0.060), (-0.052, -0.083))):
        rows = []
        for v in (0, 0.5, 1):
            z = z0 + (z1 - z0) * v
            y = yb(z) - 0.0046 * k + 0.019 * (X / 0.062) ** 2 + 0.010 * np.clip((-X - 0.038) / 0.022, 0, 1) ** 2
            y = y - 0.0016 * math.sin(math.pi * v)
            rows.append(stack(O[0] + X, O[1] + y, O[2] + z + 0.0 * X))
        pc.shell(np.array(rows), ref=lambda c: Vector((c.x, 0.03, c.z)), t=0.0045, bevel=0.0011, sharp=40)
        pc.rivet(O + np.array([0.0, yb(0.5 * (z0 + z1)) - 0.0046 * k - 0.0022, 0.5 * (z0 + z1)]), (0, -1, 0),
                 r=0.0050, h=0.0030)
    # overlapping knuckle plates around the grip axis, gadling spikes on the outer one
    xs = np.linspace(-0.058, 0.058, 17)
    fx = [-0.036, -0.012, 0.013, 0.037]
    bump = sum(0.0058 * np.exp(-((xs - f) / 0.0085) ** 2) for f in fx)
    Gc = lambda c: Vector((c.x, O[1], O[2] - 0.08))
    for pss, R0, bm in ((np.radians([-16, -8, 0, 6]), 0.0640, 0.35), (np.radians([-3, 7, 17, 26]), 0.0668, 1.0)):
        rows = []
        for ps in pss:
            R = R0 + bump * bm - 0.002 * math.sin(ps * 3)
            rows.append(stack(O[0] + xs, O[1] - R * math.cos(ps), O[2] - 0.08 - R * math.sin(ps)))
        pc.shell(np.array(rows), ref=Gc, t=0.0045, bevel=0.0011, sharp=40)
    for f in fx:
        ps = math.radians(10)
        d = np.array([0.0, -math.cos(ps), -math.sin(ps)])
        R = 0.0668 + 0.0058 - 0.002 * math.sin(ps * 3)
        cone_spike(pc, O + np.array([f, 0, -0.08]) + d * R, d, 0.021, 0.0058, sides=6, mat='metal', sink=0.0035)
    # fingers: three plates each, curling around the grip
    Rf = lambda ps: pchip([14, 60, 120, 180, 235], [0.0455, 0.0372, 0.0345, 0.0332, 0.0310], ps)
    for xf, rad, end in ((-0.036, 0.0128, 232), (-0.012, 0.0132, 236), (0.013, 0.0128, 230), (0.037, 0.0112, 216)):
        for si_, (p0, p1) in enumerate(((14, 82), (89, 156), (163, end))):
            pss = np.linspace(p0, p1, 4)
            path = [O + np.array([xf, -Rf(p) * math.cos(math.radians(p)), -0.08 - Rf(p) * math.sin(math.radians(p))])
                    for p in pss]
            r = rad * (1.0 - 0.07 * si_) * np.linspace(1.0, 0.95, 4)
            if si_ == 2:
                r = r * np.array([1, 0.98, 0.88, 0.7])
            half_pipe(pc, path, r, lambda p, xf=xf: O + np.array([xf, 0.0, -0.08]), chi=98, nchi=6, t=0.0036)
    # thumb (on -X), wrapping over the fingers at the back of the grip
    tp = np.array([(-0.046, -0.024, -0.026), (-0.053, -0.014, -0.044), (-0.055, 0.002, -0.058),
                   (-0.050, 0.022, -0.068), (-0.038, 0.040, -0.074), (-0.022, 0.050, -0.077),
                   (-0.006, 0.052, -0.078)]) * np.array([1.18, 1.20, 1.0]) + np.array([-0.004, -0.004, 0.0])
    for (i0, i1) in ((0, 3), (3, 5), (5, 7)):
        seg = [O + tp[i] for i in range(i0, i1)]
        seg = resample(np.array(seg), 0.008, closed=False, smooth=0) if len(seg) > 2 else np.array(seg)
        if len(seg) < 3:
            seg = np.array([seg[0], (seg[0] + seg[-1]) / 2, seg[-1]])
        half_pipe(pc, seg, 0.0152, lambda p: O + np.array([-0.030, 0.014, -0.072]), chi=100, nchi=6, t=0.0038)
    return pc.build(JOINTS['poignet_g'])


# =========================================================================== 7. croissant (spell projectile)
def croissant():
    """Molten crescent blade: in Blender XZ (= three XY), thickness along Blender Y (= three Z).
    Tips at (+-0.6, -0.125), outer (convex) edge apex at (0, +0.125) in three XY; bbox centred on the origin."""
    pc = Piece('croissant', slots=('acier',))
    tipz, top, depth = -0.125, 0.125, 0.082
    # circle through (+-0.6, tipz) and (0, top): centre (0, yc)
    yc_o = (top ** 2 - tipz ** 2 - 0.36) / (2 * (top - tipz))
    R_o = top - yc_o
    ti = top - depth
    yc_i = (ti ** 2 - tipz ** 2 - 0.36) / (2 * (ti - tipz))
    R_i = ti - yc_i
    tho = math.asin(0.6 / R_o)
    thi = math.asin(0.6 / R_i)
    nU = 84
    us = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, nU))
    vs = np.array([0.0, 0.10, 0.30, 0.5, 0.70, 0.90, 1.0])
    hs = np.array([0.0, 0.42, 0.88, 1.0, 0.88, 0.42, 0.0])
    rows = []
    for u in us:
        ao = (2 * u - 1) * tho
        ai = (2 * u - 1) * thi
        Po = np.array([R_o * math.sin(ao), 0.0, yc_o + R_o * math.cos(ao)])
        Pi = np.array([R_i * math.sin(ai), 0.0, yc_i + R_i * math.cos(ai)])
        T = 0.0085 * math.sin(math.pi * u) ** 0.55
        top_ = [Pi + v * (Po - Pi) + np.array([0, h * T, 0]) for v, h in zip(vs, hs)]
        bot = [Pi + v * (Po - Pi) - np.array([0, h * T, 0]) for v, h in zip(vs[1:-1][::-1], hs[1:-1][::-1])]
        rows.append(np.array(top_ + bot))
    P = np.array(rows)
    pc.solid(P, closed_u=True, mat='acier', sharp=38, sharp_pred=EDGE)
    return pc.build((0, 0, 0))


BUILDERS = [espadon, faux, fleau_manche, fleau_maillon, fleau_tete, enclume, lance_maree, gantelet_forge, croissant]


def main(only=None):
    reset()
    objs = []
    for b in BUILDERS:
        if only and b.__name__ not in only:
            continue
        objs.append(b())
    export_glb(os.path.join(MODELS, 'armes2.glb'), objs)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    main(argv or None)
