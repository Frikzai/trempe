"""TREMPE - weapons -> public/assets/models/armes.glb
Blender: grip along local Z, blade toward +Z, origin at the grip point (three: local Y, blade +Y).
Run: blender -b --factory-startup --python armes.py"""
import sys; sys.dont_write_bytecode = True
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils import Matrix
from lib import *

SW = ('acier', 'cuir', 'laiton')


def revolve(profile, n, axis='Z', phase=0.0):
    """profile: [(r, h)] -> grid (len(profile), n, 3) around axis."""
    th = phase + np.arange(n) * 2 * math.pi / n
    rows = []
    for r, h in profile:
        if axis == 'Z':
            rows.append(stack(r * np.cos(th), r * np.sin(th), np.full(n, h)))
        elif axis == 'Y':
            rows.append(stack(r * np.cos(th), np.full(n, h), r * np.sin(th)))
        else:
            rows.append(stack(np.full(n, h), r * np.cos(th), r * np.sin(th)))
    return np.array(rows)


def blade_ring(w, t, M=20, fw=0.0, fd=0.0, x0=0.0, edge_pow=0.75):
    """Closed section in XY: double-edged blade, width w (X), thickness t (Y), fuller."""
    th = np.linspace(0, 2 * math.pi, M, endpoint=False)
    x = 0.5 * w * np.cos(th)
    y = np.sign(np.sin(th)) * 0.5 * t * np.abs(np.sin(th)) ** edge_pow
    if fw > 0 and fd > 0:
        g = fd * np.clip(1 - (x / (0.5 * fw)) ** 2, 0, 1) ** 0.5
        y = y - np.sign(y) * np.minimum(g, np.abs(y) * 0.6)
    return np.stack([x + x0, y], 1)


def loft_blade(pc, zs, rings, mat='acier', sharp=38, tip=None):
    rows = [stack(r[:, 0], r[:, 1], np.full(len(r), z)) for z, r in zip(zs, rings)]
    if tip is not None:
        rows.append(np.tile(np.asarray(tip, float), (len(rings[0]), 1)))
    P = np.array(rows)
    pc.solid(P, closed_u=True, ref=None, mat=mat, cap0=True, sharp=sharp,
             sharp_pred=lambda m: abs(m.y) < 1e-5)


def wrapped_grip(pc, z0, z1, r0, r1=None, pitch=0.018, amp=0.0013, n=16, mat='cuir', oval=1.0):
    r1 = r0 if r1 is None else r1
    nz = max(8, int((z1 - z0) / 0.004))
    th = np.arange(n) * 2 * math.pi / n
    rows = []
    for k in range(nz + 1):
        z = z0 + (z1 - z0) * k / nz
        base = r0 + (r1 - r0) * (k / nz) + 0.0015 * math.sin(math.pi * k / nz)
        ph = th / (2 * math.pi) + z / pitch
        r = base + amp * np.sin(np.pi * ph) ** 2
        rows.append(stack(r * np.cos(th), oval * r * np.sin(th), np.full(n, z)))
    pc.solid(np.array(rows), closed_u=True, mat=mat, cap0=True, cap1=True, sharp=60)


def ring(pc, z, r, h, mat='laiton', n=20, bead=0.002):
    prof = [(r - 0.0005, z - h / 2), (r + bead, z - h / 2 + 0.0015), (r + bead, z + h / 2 - 0.0015),
            (r - 0.0005, z + h / 2)]
    P = revolve(prof, n)
    pc.solid(P, closed_u=True, mat=mat, cap0=True, cap1=True, sharp=50)


def oct_section(a, b, c=0.3):
    """Octagon with half sizes a (u), b (v), chamfer ratio c."""
    pts = [(a, b * (1 - c)), (a * (1 - c), b), (-a * (1 - c), b), (-a, b * (1 - c)),
           (-a, -b * (1 - c)), (-a * (1 - c), -b), (a * (1 - c), -b), (a, -b * (1 - c))]
    return np.array(pts)


def crossguard(pc, z, L, a0, b0, a1, b1, curl=0.012, knob=1.25, mat='laiton', n=17):
    xs = np.linspace(-L / 2, L / 2, n)
    path = np.stack([xs, np.zeros(n), z + curl * (np.abs(xs) / (L / 2)) ** 3], 1)
    secs = []
    for x in xs:
        f = abs(x) / (L / 2)
        a = a0 + (a1 - a0) * f
        b = b0 + (b1 - b0) * f
        if f > 0.86:
            s = 1 + (knob - 1) * math.sin(math.pi * (f - 0.86) / 0.14 * 0.5) if f < 1 else knob * 0.6
            a *= s
            b *= s
        secs.append(oct_section(b, a))
    secs[0] = secs[0] * 0.6
    secs[-1] = secs[-1] * 0.6
    # frame: path along X, n0 = +Y so section u = Y (thickness), v = Z (height)
    pc.sweep(path, secs, mat=mat, n0=(0, 1, 0), sharp=40)


def wheel_pommel(pc, zc, R, T, boss=0.6, mat='laiton', n=24):
    """Wheel pommel: disc with bevelled rim and raised bosses, axis along Y."""
    h = T / 2
    prof = [(0.0, h * 1.05), (R * boss * 0.8, h * 1.05), (R * boss, h * 0.98), (R * boss * 1.04, h * 0.72),
            (R * 0.80, h * 0.70), (R * 0.93, h * 0.66), (R, h * 0.42), (R, -h * 0.42), (R * 0.93, -h * 0.66),
            (R * 0.80, -h * 0.70), (R * boss * 1.04, -h * 0.72), (R * boss, -h * 0.98), (R * boss * 0.8, -h * 1.05),
            (0.0, -h * 1.05)]
    P = revolve(prof, n, axis='Y')
    P[..., 2] += zc
    pc.solid(P, closed_u=True, ref=ref_point((0, 0, zc)), mat=mat, sharp=40)


def peen(pc, z, s, mat='laiton'):
    prof = [(0.0, z - s * 0.9), (s * 0.55, z - s * 0.8), (s * 0.7, z - s * 0.2), (s * 0.7, z + s * 0.4), (0.0, z + s * 0.4)]
    pc.solid(revolve(prof, 8, phase=math.pi / 8), closed_u=True, ref=ref_point((0, 0, z)), mat=mat, sharp=35)


# =========================================================================== swords
def lame_braise():
    pc = Piece('lame_braise', slots=SW)
    zb, zt = 0.062, 0.905
    zs = np.concatenate([[zb, 0.075, 0.09], np.linspace(0.11, 0.86, 22), [0.875, 0.888, 0.898]])
    w = pchip([zb, 0.09, 0.30, 0.55, 0.75, 0.86, 0.898], [0.054, 0.0565, 0.0525, 0.046, 0.037, 0.024, 0.009], zs)
    t = pchip([zb, 0.10, 0.5, 0.86, 0.898], [0.0085, 0.0078, 0.0062, 0.0050, 0.0028], zs)
    fw = pchip([zb, 0.09, 0.1, 0.55, 0.68], [0.0, 0.0, 0.021, 0.016, 0.0], zs)
    fd = pchip([zb, 0.09, 0.11, 0.5, 0.66], [0.0, 0.0, 0.0018, 0.0016, 0.0], zs)
    rings = [blade_ring(w[i], t[i], M=22, fw=fw[i], fd=fd[i]) for i in range(len(zs))]
    loft_blade(pc, zs, rings, tip=(0, 0, zt))
    # crossguard (chunky) + central block with langets
    crossguard(pc, 0.058, 0.26, 0.0105, 0.0125, 0.0080, 0.0095, curl=0.016, knob=1.3)
    blk = [(0.0, 0.040), (0.026, 0.042), (0.030, 0.050), (0.030, 0.066), (0.024, 0.074), (0.0, 0.076)]
    P = revolve(blk, 4, phase=math.pi / 4)
    P[..., 0] *= 0.95
    P[..., 1] *= 0.62
    pc.solid(P, closed_u=True, ref=ref_point((0, 0, 0.058)), mat='laiton', sharp=30)
    for s in (1, -1):
        pc.rivet((0, s * 0.0135, 0.058), (0, s, 0), r=0.0055, h=0.003, mat='laiton')
    # grip + ferrules
    wrapped_grip(pc, -0.172, 0.040, 0.0155, 0.0165, pitch=0.021, oval=0.86)
    ring(pc, 0.036, 0.0172, 0.010)
    ring(pc, -0.168, 0.0165, 0.010)
    # heavy wheel pommel
    wheel_pommel(pc, -0.207, 0.034, 0.030, boss=0.5)
    peen(pc, -0.243, 0.009)
    return pc.build((0, 0, 0))


def epee_creux():
    pc = Piece('epee_creux', slots=SW)
    rng = np.random.default_rng(11)
    zb, zt = 0.064, 0.826
    zs = np.concatenate([[zb, 0.08], np.linspace(0.10, 0.80, 26), [0.812, 0.82]])
    w = pchip([zb, 0.1, 0.4, 0.7, 0.80, 0.82], [0.046, 0.045, 0.039, 0.030, 0.019, 0.010], zs)
    t = pchip([zb, 0.4, 0.82], [0.0072, 0.0058, 0.0035], zs)
    fw = pchip([zb, 0.08, 0.1, 0.45, 0.58], [0.0, 0.0, 0.015, 0.011, 0.0], zs)
    fd = pchip([zb, 0.08, 0.1, 0.45, 0.58], [0.0, 0.0, 0.0014, 0.0012, 0.0], zs)
    rings = []
    for i, z in enumerate(zs):
        r = blade_ring(w[i], t[i], M=20, fw=fw[i], fd=fd[i])
        if 0.12 < z < 0.79:
            # corrosion nicks on both edges, slight bend
            for side in (1, -1):
                if rng.uniform() < 0.45:
                    sel = (np.sign(r[:, 0]) == side) & (np.abs(r[:, 0]) > 0.3 * w[i])
                    r[sel, 0] -= side * rng.uniform(0.0015, 0.0045)
            r[:, 0] += 0.010 * ((z - 0.06) / 0.76) ** 2
        rings.append(r)
    loft_blade(pc, zs, rings, tip=(0.0095, 0, zt))
    crossguard(pc, 0.054, 0.20, 0.0075, 0.009, 0.0062, 0.0072, curl=0.0, knob=1.2)
    blk = [(0.0, 0.044), (0.02, 0.045), (0.022, 0.054), (0.018, 0.064), (0.0, 0.065)]
    P = revolve(blk, 4, phase=math.pi / 4)
    P[..., 1] *= 0.55
    pc.solid(P, closed_u=True, ref=ref_point((0, 0, 0.054)), mat='laiton', sharp=30)
    wrapped_grip(pc, -0.088, 0.046, 0.0145, 0.0150, pitch=0.019, oval=0.86)
    ring(pc, 0.043, 0.0158, 0.008)
    wheel_pommel(pc, -0.105, 0.024, 0.026)
    peen(pc, -0.1245, 0.007)
    return pc.build((0, 0, 0))


def fendoir():
    pc = Piece('fendoir', slots=SW)
    # single-edged cleaver blade: spine at -X, edge at +X, clipped tip
    zs = np.concatenate([[0.07, 0.085, 0.10], np.linspace(0.13, 0.86, 18), np.linspace(0.885, 1.02, 7)])
    M = 18
    rings = []
    for z in zs:
        xs_ = -0.034
        xe = float(pchip([0.07, 0.10, 0.3, 0.6, 0.84, 0.86], [0.030, 0.075, 0.105, 0.13, 0.152, 0.152], z))
        if z > 0.86:
            xe = 0.152 + (-0.026 - 0.152) * (z - 0.86) / (1.02 - 0.86)
        if z < 0.10:
            xs_ = -0.022
        wdt = max(xe - xs_, 0.002)
        sp = 0.0115 if z < 0.9 else 0.0115 * max(0.25, 1 - (z - 0.9) / 0.13)
        u = np.linspace(0, 1, M // 2 + 1)
        x = xs_ + wdt * u
        prof = 0.5 * sp * (1 - u) ** 0.55
        bevel = 1 - np.clip((u - 0.86) / 0.14, 0, 1) ** 0.8
        y = prof * (0.35 + 0.65 * bevel)
        y[0] *= 0.85
        top = np.stack([x, y], 1)
        bot = np.stack([x[::-1][1:-1], -y[::-1][1:-1]], 1)
        rings.append(np.concatenate([top, bot]))
    rows = [stack(r[:, 0], r[:, 1], np.full(len(r), z)) for z, r in zip(zs, rings)]
    P = np.array(rows)
    pc.solid(P, closed_u=True, mat='acier', cap0=True, cap1=True, sharp=34)
    for z in (0.14, 0.20):
        for s in (1, -1):
            pc.rivet((0.0, s * 0.0058, z), (0, s, 0), r=0.007, h=0.0035, mat='laiton')
    # heavy bar guard
    crossguard(pc, 0.055, 0.24, 0.0135, 0.016, 0.012, 0.013, curl=-0.01, knob=1.15)
    wrapped_grip(pc, -0.345, 0.044, 0.0165, 0.0175, pitch=0.024, oval=0.88)
    for z in (0.04, -0.15, -0.34):
        ring(pc, z, 0.0185, 0.012)
    # octagonal block pommel
    prof = [(0.0, -0.420), (0.020, -0.418), (0.030, -0.405), (0.030, -0.372), (0.022, -0.355), (0.016, -0.348), (0.0, -0.347)]
    pc.solid(revolve(prof, 8, phase=math.pi / 8), closed_u=True, ref=ref_point((0, 0, -0.38)), mat='laiton', sharp=30)
    return pc.build((0, 0, 0))


def lance():
    pc = Piece('lance', slots=('acier', 'bois', 'cuir', 'laiton'))
    # shaft (butt at -0.5, socket at 1.50)
    n = 12
    prof = [(0.0, -0.455), (0.0175, -0.455), (0.0180, 0.2), (0.0170, 1.0), (0.0160, 1.52), (0.0, 1.52)]
    pc.solid(revolve(prof, n), closed_u=True, ref=ref_axis(0, 0), mat='bois', sharp=60)
    wrapped_grip(pc, -0.13, 0.13, 0.0192, 0.0192, pitch=0.022, mat='cuir', n=14)
    ring(pc, -0.135, 0.0195, 0.01, n=14)
    ring(pc, 0.135, 0.0195, 0.01, n=14)
    # butt spike
    prof = [(0.0, -0.50), (0.008, -0.494), (0.016, -0.47), (0.019, -0.456), (0.019, -0.43), (0.0175, -0.42), (0.0, -0.42)]
    pc.solid(revolve(prof, 10), closed_u=True, ref=ref_axis(0, 0), mat='acier', sharp=40)
    # socket + langets
    prof = [(0.0, 1.47), (0.0185, 1.47), (0.0195, 1.48), (0.0175, 1.50), (0.0150, 1.58), (0.0110, 1.62), (0.0, 1.62)]
    pc.solid(revolve(prof, 12), closed_u=True, ref=ref_axis(0, 0), mat='acier', sharp=40)
    ring(pc, 1.468, 0.020, 0.012, n=14)
    # leaf blade with mid-rib
    zs = np.linspace(1.60, 1.88, 16)
    w = pchip([1.60, 1.64, 1.72, 1.80, 1.86, 1.88], [0.016, 0.040, 0.054, 0.040, 0.016, 0.004], zs)
    t = pchip([1.60, 1.70, 1.88], [0.016, 0.011, 0.003], zs)
    rings = []
    for i in range(len(zs)):
        th = np.linspace(0, 2 * math.pi, 16, endpoint=False)
        x = 0.5 * w[i] * np.cos(th)
        y = np.sign(np.sin(th)) * 0.5 * t[i] * (1 - np.abs(np.cos(th))) ** 1.4
        rings.append(np.stack([x, y], 1))
    loft_blade(pc, zs, rings, tip=(0, 0, 1.90))
    return pc.build((0, 0, 0))


# =========================================================================== shield
def bouclier():
    pc = Piece('bouclier', slots=('bois', 'metal'))
    zs = np.linspace(-0.70, 0.40, 23)
    hw = pchip([-0.70, -0.62, -0.45, -0.2, 0.05, 0.25, 0.33, 0.375, 0.40],
               [0.004, 0.070, 0.165, 0.250, 0.300, 0.310, 0.285, 0.21, 0.0], zs)
    R, Rv = 0.62, 2.6
    ns = 19
    S = np.linspace(-1, 1, ns)

    def front(x, z):
        return -0.058 + x ** 2 / (2 * R) + z ** 2 / (2 * Rv)
    rows = []
    for z, h in zip(zs, hw):
        x = S * h
        rows.append(stack(x, front(x, z), np.full(ns, z)))
    P = np.array(rows)
    pc.shell(P, ref=ref_dir((0, -1, 0)), t=0.018, mat='bois', inner='bois', rim='bois', sharp=50, even=False)
    # metal edging along the outline
    left = [(h, z) for h, z in zip(hw, zs)]
    outline = [(h, z) for h, z in left] + [(-h, z) for h, z in left[::-1][1:-1]]
    C = np.array([(x, front(x, z) + 0.009, z) for x, z in outline])
    C = resample(C, 0.03, closed=True, smooth=1)
    pc.tube(C, 0.0125, sides=6, closed=True, mat='metal')
    # cross straps + boss on the face
    for (pts) in ([(0.0, z) for z in np.linspace(-0.62, 0.36, 15)], [(x, 0.08) for x in np.linspace(-0.29, 0.29, 11)]):
        path = np.array([(x, front(x, z) - 0.002, z) for x, z in pts])
        sec = np.array([(-0.0025, -0.024), (0.0025, -0.024), (0.0025, 0.024), (-0.0025, 0.024)])
        n0 = (0, -1, 0)
        pc.sweep(path, sec, mat='metal', n0=n0, sharp=40)
        for k in range(1, len(pts) - 1, 2):
            x, z = pts[k]
            if abs(x) < 0.07 and abs(z - 0.08) < 0.07:
                continue
            pc.rivet((x, front(x, z) - 0.0048, z), (0, -1, 0), r=0.0065, h=0.004, mat='metal')
    prof = [(0.0, -0.040), (0.025, -0.038), (0.045, -0.030), (0.060, -0.017), (0.078, -0.010), (0.088, -0.006), (0.088, 0.0), (0.0, 0.0)]
    P = revolve(prof, 24, axis='Y')
    P[..., 1] += front(0, 0.08) - 0.002
    P[..., 2] += 0.08
    pc.solid(P, closed_u=True, ref=ref_point((0, 0, 0.08)), mat='metal', sharp=40)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        x, z = 0.072 * math.cos(a), 0.08 + 0.072 * math.sin(a)
        pc.rivet((x, front(x, z) - 0.0085, z), (0, -1, 0.0), r=0.0055, h=0.0035, mat='metal')
    # handle on the back: vertical bar (grip along local Z = three Y, like every weapon) centred on
    # the origin, plus a vertical forearm strap bracket offset toward +X (elbow side, left arm)
    for (xc, half, depth, grip) in ((0.0, 0.065, 0.040, True), (0.19, 0.085, 0.048, False)):
        zz = np.linspace(-half, half, 13)
        yy = [front(xc, z) + 0.018 + (depth - 0.002) * min(1, (half - abs(z)) / 0.022) for z in zz]
        path = np.array([(xc, y, z) for y, z in zip(yy, zz)])
        if grip:
            path[:, 1] -= path[len(zz) // 2, 1]
            sec = oct_section(0.0085, 0.011, 0.35)
        else:
            sec = np.array([(-0.003, -0.017), (0.003, -0.017), (0.003, 0.017), (-0.003, 0.017)])
        pc.sweep(path, sec, mat='metal', n0=(0, 1, 0), sharp=40)
        for z in (-half + 0.008, half - 0.008):
            pc.rivet((xc, front(xc, z) + 0.018 + 0.0005, z), (0, 1, 0), r=0.008, h=0.003, mat='metal')
    return pc.build((0, 0, 0))


# =========================================================================== censer
def encensoir():
    pc = Piece('encensoir', slots=('laiton', 'acier'))
    Rb = 0.175
    zc = -0.335
    nu, nv = 32, 14
    th = np.arange(nu) * 2 * math.pi / nu
    al = np.radians(np.linspace(0, 180, nv + 1))
    rows = []
    for a in al:
        r = Rb * math.sin(a)
        z = zc + Rb * math.cos(a)
        rows.append(stack(r * np.cos(th), r * np.sin(th), np.full(nu, z)))
    P = np.array(rows)
    keep = np.ones((nv + 1, nu), bool)
    for j in (2, 3, 4):
        for i in range(nu):
            if i % 4 in (1, 2):
                keep[j, i] = False
    pc.shell(P, keep=keep, closed_u=True, ref=ref_point((0, 0, zc)), t=0.005, mat='laiton', inner='laiton',
             sharp=40, roll=True, roll_r=0.003, roll_step=0.012, roll_sides=5,
             roll_filter=lambda co, nr, ou: len(co) < 40)
    # equator band + top collar
    for (z0, h, r) in ((zc, 0.03, Rb + 0.004), (zc + Rb - 0.012, 0.03, 0.05)):
        prof = [(r - 0.004, z0 - h / 2), (r + 0.004, z0 - h / 2 + 0.004), (r + 0.004, z0 + h / 2 - 0.004), (r - 0.004, z0 + h / 2)]
        pc.solid(revolve(prof, nu), closed_u=True, mat='laiton', cap0=True, cap1=True, sharp=40)
    # spikes
    rng = np.random.default_rng(3)
    dirs = []
    for k in range(10):
        a = k * 2 * math.pi / 10
        dirs.append((math.cos(a), math.sin(a), 0.0))
    for k in range(6):
        a = k * 2 * math.pi / 6 + 0.3
        dirs.append((0.75 * math.cos(a), 0.75 * math.sin(a), -0.66))
    dirs.append((0, 0, -1))
    for d in dirs:
        d = unit(np.array(d))
        base = np.array([0, 0, zc]) + d * (Rb - 0.006)
        side = perp(d)[0]
        L = 0.075 if d[2] > -0.9 else 0.09
        pc.spike(base, d, L, 0.016, 0.016, side, mat='acier', mid=0.35, mid_scale=0.45)
    # top finial ring + chain stub (alternating links)
    ztop = zc + Rb + 0.02
    pc.tube(np.array([(0.022 * math.cos(a), 0.0, ztop + 0.022 + 0.022 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]),
            0.0055, sides=6, closed=True, mat='laiton')
    z = ztop + 0.036
    k = 0
    while z < -0.012:
        L, Wd = 0.028, 0.011
        pts = []
        for a in np.linspace(0, 2 * math.pi, 14, endpoint=False):
            x = Wd * math.cos(a)
            zz = z + L / 2 + (L / 2) * math.sin(a)
            pts.append((x, 0.0, zz) if k % 2 == 0 else (0.0, x, zz))
        pc.tube(np.array(pts), 0.0033, sides=6, closed=True, mat='acier')
        z += L - 0.008
        k += 1
    pc.tube(np.array([(0.012 * math.cos(a), 0.0, -0.012 + 0.012 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)]),
            0.0033, sides=6, closed=True, mat='acier')
    return pc.build((0, 0, 0))


# =========================================================================== bell
def cloche():
    pc = Piece('cloche', slots=('bronze',))
    outer = [(1.455, -3.200), (1.470, -3.160), (1.468, -3.095), (1.440, -3.010), (1.455, -2.985), (1.440, -2.960),
             (1.380, -2.840), (1.290, -2.680), (1.170, -2.460), (1.060, -2.200), (0.985, -1.950), (0.930, -1.650),
             (0.895, -1.350), (0.872, -1.050), (0.860, -0.880), (0.875, -0.860), (0.858, -0.835), (0.840, -0.700),
             (0.805, -0.560), (0.745, -0.470), (0.640, -0.405), (0.480, -0.368), (0.260, -0.352), (0.0, -0.350)]
    inner = [(0.0, -0.470), (0.300, -0.480), (0.520, -0.520), (0.660, -0.600), (0.735, -0.720), (0.770, -0.900),
             (0.790, -1.150), (0.815, -1.500), (0.860, -1.850), (0.930, -2.200), (1.040, -2.520), (1.160, -2.780),
             (1.250, -2.980), (1.290, -3.120), (1.300, -3.190)]
    # profile: top of the outer surface -> down to the lip -> lip underside -> up the inner surface
    full = outer[::-1] + [(1.400, -3.212), (1.310, -3.207)] + inner[::-1]
    P = revolve([(r, z) for r, z in full], 64)
    pc.solid(P, closed_u=True, ref=None, mat='bronze', sharp=40)
    # crown: central argent + 6 canons
    prof = [(0.0, -0.36), (0.16, -0.36), (0.15, -0.30), (0.11, -0.26), (0.10, -0.12), (0.12, -0.09), (0.12, -0.06), (0.0, -0.06)]
    pc.solid(revolve(prof, 20), closed_u=True, ref=ref_axis(0, 0), mat='bronze', sharp=40)
    for k in range(6):
        a = k * math.pi / 3 + math.pi / 6
        d = np.array([math.cos(a), math.sin(a), 0.0])
        pts = []
        for t in np.linspace(0, math.pi, 13):
            rr = 0.215 - 0.12 * math.cos(t)
            pts.append(d * rr + np.array([0, 0, -0.36 + 0.31 * math.sin(t)]))
        pc.tube(np.array(pts), 0.042, sides=8, closed=False, mat='bronze')
    pts = [np.array([0.0, 0.0, -0.06 + 0.06 * math.sin(t)]) + np.array([0.075 * math.cos(t), 0, 0]) for t in np.linspace(0, math.pi, 11)]
    pc.tube(np.array(pts), 0.03, sides=8, closed=False, mat='bronze')
    ob = pc.build((0, 0, 0))
    zmax = max(v.co.z for v in ob.data.vertices)
    ob.data.transform(Matrix.Translation((0, 0, -zmax)))   # origin = top centre of the crown
    return ob


BUILDERS = [lame_braise, fendoir, epee_creux, lance, bouclier, encensoir, cloche]


def main(only=None):
    reset()
    objs = []
    for b in BUILDERS:
        if only and b.__name__ not in only:
            continue
        objs.append(b())
    export_glb(os.path.join(MODELS, 'armes.glb'), objs)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    main(argv or None)
