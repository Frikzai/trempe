"""TREMPE - preview renders, built from the exported GLBs (re-imported in a fresh session).
Run: blender -b --factory-startup --python apercu.py -- [knight|pieces|armes|armes2|cathedrale|all]"""
import sys; sys.dont_write_bytecode = True
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils import Vector, Matrix, Euler
from lib import *

OUT = HERE
TMP = os.path.join(os.environ.get('TEMP', HERE), 'trempe_prev')
os.makedirs(TMP, exist_ok=True)


def import_glb(name):
    path = os.path.join(MODELS, name)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    return {o.name: o for o in new if o.type == 'MESH'}


def world_and_render(res=(900, 1200), samples=48, strength=1.0):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    try:
        sc.eevee.taa_render_samples = samples
    except Exception:
        pass
    for attr in ('use_raytracing',):
        try:
            setattr(sc.eevee, attr, True)
        except Exception:
            pass
    try:
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        try:
            sc.view_settings.view_transform = 'Filmic'
        except Exception:
            pass
    w = bpy.data.worlds.new('W')
    sc.world = w
    if w.node_tree is None:
        w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    mr.inputs['From Min'].default_value = -0.3
    mr.inputs['From Max'].default_value = 1.0
    ins = [s for s in mix.inputs if s.enabled]
    # enabled inputs: Factor, A, B
    nt.links.new(mr.outputs['Result'], ins[0])
    ins[1].default_value = (0.004, 0.004, 0.005, 1)
    ins[2].default_value = (0.10, 0.10, 0.11, 1)
    outs = [s for s in mix.outputs if s.enabled]
    nt.links.new(outs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    nt.links.new(bg.outputs[0], out.inputs[0])


def area_light(name, loc, target, power, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = power
    ld.size = size
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob


def three_point(center, dist=4.0, scale=1.0):
    c = Vector(center)
    area_light('key', c + Vector((2.2, -3.0, 2.4)) * dist / 4, c, 320 * scale * (dist / 4) ** 2, 2.0 * dist / 4, (1.0, 0.93, 0.85))
    area_light('fill', c + Vector((-3.2, -1.6, 0.6)) * dist / 4, c, 90 * scale * (dist / 4) ** 2, 3.0 * dist / 4, (0.75, 0.85, 1.0))
    area_light('rim', c + Vector((-1.0, 3.4, 2.8)) * dist / 4, c, 450 * scale * (dist / 4) ** 2, 1.5 * dist / 4, (1.0, 0.95, 0.9))


def camera(loc, target, lens=50, ortho=None):
    cd = bpy.data.cameras.new('cam')
    cd.lens = lens
    cd.clip_start = 0.01
    cd.clip_end = 200
    if ortho:
        cd.type = 'ORTHO'
        cd.ortho_scale = ortho
    ob = bpy.data.objects.new('cam', cd)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    d = Vector(target) - Vector(loc)
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = ob
    return ob


def floor(z=0.0, size=200, color=(0.012, 0.012, 0.013)):
    me = bpy.data.meshes.new('floor')
    s = size / 2
    me.from_pydata([(-s, -s, z), (s, -s, z), (s, s, z), (-s, s, z)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('floor', me)
    bpy.context.scene.collection.objects.link(ob)
    m = bpy.data.materials.new('floor_mat')
    if m.node_tree is None:
        m.use_nodes = True
    b = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = 0.55
    me.materials.append(m)
    return ob


def render(path):
    sc = bpy.context.scene
    sc.render.filepath = path
    sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    return path


def combine(grid, out, bg=0.0):
    """grid: list of rows (list of png paths)."""
    rows = []
    for row in grid:
        arrs = []
        for p in row:
            im = bpy.data.images.load(p)
            w, h = im.size
            a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
            arrs.append(a)
            bpy.data.images.remove(im)
        H = max(a.shape[0] for a in arrs)
        arrs = [np.pad(a, ((H - a.shape[0], 0), (0, 0), (0, 0))) for a in arrs]
        rows.append(np.concatenate(arrs, axis=1))
    W = max(r.shape[1] for r in rows)
    rows = [np.pad(r, ((0, 0), (0, W - r.shape[1]), (0, 0))) for r in rows]
    full = np.concatenate(rows[::-1], axis=0)  # blender images are bottom-up
    full[..., 3] = 1.0
    h, w = full.shape[:2]
    img = bpy.data.images.new('combo', w, h, alpha=False)
    img.pixels.foreach_set(full.ravel())
    img.filepath_raw = out
    img.file_format = 'PNG'
    img.save()
    log('preview ->', out, '%dx%d' % (w, h))


def label(text, loc, size=0.04, rot=(math.pi / 2, 0, 0)):
    cu = bpy.data.curves.new('lbl', 'FONT')
    cu.body = text
    cu.size = size
    cu.align_x = 'CENTER'
    ob = bpy.data.objects.new('lbl', cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    m = bpy.data.materials.new('lblm')
    if m.node_tree is None:
        m.use_nodes = True
    b = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    b.inputs['Emission Color'].default_value = (0.8, 0.8, 0.8, 1)
    b.inputs['Emission Strength'].default_value = 1.0
    cu.materials.append(m)
    return ob


def inst(src, loc, mirror=False, rot=None):
    o = src.copy()
    bpy.context.scene.collection.objects.link(o)
    o.hide_render = False
    o.location = loc
    if mirror:
        o.scale = (-1, 1, 1)
    if rot is not None:
        o.rotation_euler = rot
    return o


# --------------------------------------------------------------------------- knight
KNIGHT = [('torse', 'torse'), ('bassin', 'bassin'), ('heaume_creux', 'tete'),
          ('spaliere', 'epaule_g'), ('brassard', 'epaule_g'), ('coudiere', 'coude_g'),
          ('canon', 'coude_g'), ('gantelet', 'poignet_g'), ('cuissard', 'hanche_g'),
          ('genouillere', 'genou_g'), ('greve', 'genou_g'), ('soleret', 'cheville_g')]


def assemble_knight(objs, weapons, helm='heaume_creux', at=(0, 0, 0), sword='epee_creux'):
    at = Vector(at)
    placed = []
    for name, jn in KNIGHT:
        if name == 'heaume_creux':
            name = helm
        src = objs.get(name)
        if src is None:
            continue
        j = JOINTS[jn]
        if jn.endswith('_g'):
            if name == 'gantelet':
                placed.append(inst(src, at + j))
                continue
            placed.append(inst(src, at + j))
            placed.append(inst(src, at + Vector((-j.x, j.y, j.z)), mirror=True))
        else:
            placed.append(inst(src, at + j))
    # right hand: rotated wrist holding the sword (preview only)
    g = objs.get('gantelet')
    if g is not None:
        jw = JOINTS['poignet_g']
        wr = at + Vector((-jw.x, jw.y, jw.z))
        Rw = Matrix.Rotation(math.radians(25), 4, 'X') @ Matrix.Rotation(math.radians(-90), 4, 'Z')
        o = g.copy()
        bpy.context.scene.collection.objects.link(o)
        o.hide_render = False
        o.matrix_world = Matrix.Translation(wr) @ Rw @ Matrix.Diagonal((-1, 1, 1, 1))
        placed.append(o)
        sw = weapons.get(sword) if weapons else None
        if sw is not None:
            s = sw.copy()
            bpy.context.scene.collection.objects.link(s)
            s.hide_render = False
            Rg = Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.radians(90), 4, 'Y')
            # right hand = mirrored left: blade exits on the thumb side (+X in the right hand)
            s.matrix_world = Matrix.Translation(wr) @ Rw @ Matrix.Translation((0, 0, -0.08)) @ Rg
            placed.append(s)
    return placed


def knight_preview(helm='heaume_creux', out='preview_armure.png'):
    reset()
    objs = import_glb('armure.glb')
    weapons = {}
    if os.path.exists(os.path.join(MODELS, 'armes.glb')):
        weapons = import_glb('armes.glb')
    for o in list(objs.values()) + list(weapons.values()):
        o.hide_render = True
    assemble_knight(objs, weapons, helm=helm)
    world_and_render((900, 1200), samples=48, strength=1.0)
    floor()
    three_point((0, 0, 1.0), 4.0)
    paths = []
    camera((1.75, -3.1, 1.45), (0, 0, 0.98), lens=50)
    paths.append(render(os.path.join(TMP, 'k_front.png')))
    camera((3.6, 0.0, 1.05), (0, 0, 0.96), lens=50)
    paths.append(render(os.path.join(TMP, 'k_side.png')))
    combine([paths], os.path.join(OUT, out))


def pieces_preview(out="preview_pieces.png", names=None, tile=560, back=True):
    reset()
    objs = import_glb('armure.glb')
    world_and_render((tile, tile), samples=32, strength=1.2)
    for o in objs.values():
        o.hide_render = True
    names = names or list(objs.keys())
    rows = []
    cur = []
    cam = camera((1, -1, 1), (0, 0, 0), lens=50)
    lights = []
    for nm in names:
        o = objs[nm]
        o.hide_render = False
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        c = sum(bb, Vector()) / 8
        r = max((v - c).length for v in bb)
        for L in lights:
            bpy.data.objects.remove(L)
        lights = []
        for i, view in enumerate([(1.0, -1.6, 0.7), (-1.1, 1.5, 0.5)] if back else [(1.0, -1.6, 0.7)]):
            d = Vector(view).normalized()
            dist = r / math.tan(math.radians(18)) * 1.05
            cam.location = c + d * dist
            cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
            for L in lights:
                bpy.data.objects.remove(L)
            lights = []
            k = c + Vector((d.x * 2 + 1.5 * d.y, d.y * 2 - 1.5 * d.x, 2.0)).normalized() * dist
            lights.append(area_light('k', k, c, 45 * dist ** 2, dist * 0.6, (1, 0.93, 0.85)))
            lights.append(area_light('f', c + Vector((-d.y, d.x, 0.2)).normalized() * dist, c, 14 * dist ** 2, dist, (0.75, 0.85, 1)))
            lights.append(area_light('r', c - d * dist + Vector((0, 0, dist * 0.6)), c, 70 * dist ** 2, dist * 0.5))
            cur.append(render(os.path.join(TMP, 'p_%s_%d.png' % (nm, i))))
        o.hide_render = True
        if len(cur) >= 6:
            rows.append(cur)
            cur = []
    if cur:
        rows.append(cur)
    combine(rows, os.path.join(OUT, out))


def frame_cam(cam, c, r, view, fov_half=18):
    d = Vector(view).normalized()
    dist = r / math.tan(math.radians(fov_half))
    cam.location = Vector(c) + d * dist
    cam.rotation_euler = (Vector(c) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    return dist


def armes_preview(out='preview_armes.png'):
    reset()
    objs = import_glb('armes.glb')
    world_and_render((1800, 1000), samples=48, strength=1.2)
    floor()
    layout = [('lame_braise', 0.0), ('epee_creux', 0.30), ('fendoir', 0.62), ('lance', 0.98),
              ('bouclier', 1.50), ('encensoir', 2.15), ('cloche', 4.30)]
    for name, x in layout:
        o = objs.get(name)
        if o is None:
            continue
        bb = [Vector(c) for c in o.bound_box]
        zmin = min(v.z for v in bb)
        o.location = (x, 0, -zmin + (0.02 if name != 'encensoir' else 0.35))
    bpy.context.view_layer.update()
    three_point((1.9, 0, 1.2), 6.5, scale=1.0)
    paths = []
    cam = camera((2.3, -8.6, 2.1), (2.3, 0, 1.45), lens=32)
    paths.append(render(os.path.join(TMP, 'a_wide.png')))
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 600, 600
    for o in objs.values():
        o.hide_render = True
    close = [('lame_braise', (0, 0, 0.02), 0.16, (0.6, -1.0, 0.35)),
             ('lame_braise', (0, 0, 0.55), 0.38, (0.25, -1.0, 0.25)),
             ('fendoir', (0.05, 0, 0.55), 0.55, (0.5, -1.0, 0.3)),
             ('epee_creux', (0, 0, -0.02), 0.13, (0.6, -1.0, 0.35)),
             ('encensoir', (0, 0, -0.25), 0.26, (0.6, -1.0, 0.3)),
             ('bouclier', (0, 0, -0.15), 0.6, (-0.8, 1.0, 0.3))]
    row = []
    for L in [l for l in bpy.data.objects if l.type == 'LIGHT']:
        bpy.data.objects.remove(L)
    lights = []
    for name, c, r, view in close:
        o = objs[name]
        o.hide_render = False
        cw = o.matrix_world @ Vector(c)
        for L in lights:
            bpy.data.objects.remove(L)
        d = Vector(view).normalized()
        dist = frame_cam(cam, cw, r, view)
        lights = [area_light('k', cw + Vector((d.x * 2 + 1.5 * d.y, d.y * 2 - 1.5 * d.x, 2.0)).normalized() * dist, cw, 45 * dist ** 2, dist * 0.6, (1, 0.93, 0.85)),
                  area_light('f', cw + Vector((-d.y, d.x, 0.2)).normalized() * dist, cw, 14 * dist ** 2, dist, (0.75, 0.85, 1)),
                  area_light('r', cw - d * dist + Vector((0, 0, dist * 0.6)), cw, 70 * dist ** 2, dist * 0.5)]
        row.append(render(os.path.join(TMP, 'a_%s_%d.png' % (name, len(row)))))
        o.hide_render = True
    combine([paths, row[:3], row[3:]], os.path.join(OUT, out))


def placed(src, M):
    o = src.copy()
    bpy.context.scene.collection.objects.link(o)
    o.hide_render = False
    o.matrix_world = M
    return o


def assemble_fleau(objs, top, nlinks=4):
    """Hang the flail from its handle butt at `top` using ONLY the published origins / offsets:
    handle ring top (wire centreline) at local +0.500, link = 0.075 x 0.044 with wire r 0.0068,
    head origin = its ring top (wire centreline).  Links alternate 90 deg."""
    out = []
    r_ring, r_link, r_bell = 0.0045, 0.0068, 0.0064
    a = (0.075 - 2 * r_link) / 2
    pitch = 2 * a - 2 * r_link
    H = Matrix.Translation(Vector(top)) @ Matrix.Rotation(math.pi, 4, 'Y')
    out.append(placed(objs['fleau_manche'], H))
    pr = H @ Vector((0, 0, 0.500))
    c = pr + Vector((0, 0, r_ring + r_link - a))
    for k in range(nlinks):
        R = Matrix.Rotation(math.pi / 2 * (k % 2), 4, 'Z')
        out.append(placed(objs['fleau_maillon'], Matrix.Translation(c) @ R))
        if k < nlinks - 1:
            c = c - Vector((0, 0, pitch))
    pb = c - Vector((0, 0, a)) + Vector((0, 0, r_link + r_bell))
    Rb = Matrix.Rotation(math.pi / 2 * (nlinks % 2), 4, 'Z')
    out.append(placed(objs['fleau_tete'], Matrix.Translation(pb) @ Rb))
    return out


def closeup(cam, cw, r, view, path):
    for L in [l for l in bpy.data.objects if l.type == 'LIGHT']:
        bpy.data.objects.remove(L)
    d = Vector(view).normalized()
    dist = frame_cam(cam, cw, r, view)
    area_light('k', cw + Vector((d.x * 2 + 1.5 * d.y, d.y * 2 - 1.5 * d.x, 2.0)).normalized() * dist, cw, 45 * dist ** 2, dist * 0.6, (1, 0.93, 0.85))
    area_light('f', cw + Vector((-d.y, d.x, 0.2)).normalized() * dist, cw, 14 * dist ** 2, dist, (0.75, 0.85, 1))
    area_light('r', cw - d * dist + Vector((0, 0, dist * 0.6)), cw, 70 * dist ** 2, dist * 0.5)
    return render(path)


def armes2_preview(out='preview_armes2.png'):
    reset()
    objs = import_glb('armes2.glb')
    for o in objs.values():
        o.hide_render = True
    world_and_render((1800, 1000), samples=48, strength=1.2)
    floor()
    T = Matrix.Translation
    wide = []

    def stand(name, x, extra=0.02):
        o = objs[name]
        zmin = min(v.co.z for v in o.data.vertices)
        return placed(o, T((x, 0, -zmin + extra)))
    wide.append(stand('espadon', 0.0))
    wide.append(stand('enclume', 0.42))
    wide.append(stand('faux', 0.85))
    wide.append(stand('lance_maree', 2.02))
    wide += assemble_fleau(objs, (2.45, 0, 1.55))
    wide.append(placed(objs['gantelet_forge'], T((2.95, 0, 0.95))))
    wide.append(placed(objs['croissant'], T((3.75, 0, 0.75))))
    three_point((1.9, 0, 1.0), 6.5, scale=1.0)
    paths = []
    cam = camera((1.9, -7.6, 1.15), (1.9, 0, 0.95), lens=32)
    paths.append(render(os.path.join(TMP, 'b_wide.png')))
    for o in wide:
        o.hide_render = True
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 600, 600
    row = []

    def show(lst):
        for o in lst:
            o.hide_render = False

    def hide(lst):
        for o in lst:
            o.hide_render = True
    # each close-up: (objects, world centre, radius, view)
    esp = [placed(objs['espadon'], T((0, 0, 1.0)))]
    hide(esp)
    shots = [(esp, (0, 0, 0.95), 0.27, (0.6, -1.0, 0.35)),
             (esp, (0, 0, 1.72), 0.36, (0.15, -1.0, 0.12))]
    fx = [placed(objs['faux'], T((10, 0, 0)))]
    hide(fx)
    shots.append((fx, (10.38, 0, 1.26), 0.44, (0.25, -1.0, 0.3)))
    enc = [placed(objs['enclume'], T((20, 0, 0)))]
    hide(enc)
    shots.append((enc, (20.06, 0, 0.78), 0.24, (0.6, -1.0, 0.45)))
    lm = [placed(objs['lance_maree'], T((30, 0, 0)))]
    hide(lm)
    shots.append((lm, (30, 0, 1.63), 0.21, (0.45, -1.0, 0.3)))
    fl = assemble_fleau(objs, (40, 0, 1.6))
    hide(fl)
    shots.append((fl, (40, 0, 0.88), 0.36, (0.5, -1.0, 0.25)))
    gf = [placed(objs['gantelet_forge'], T((50, 0, 1.0)))]
    hide(gf)
    shots.append((gf, (50, 0, 0.99), 0.15, (0.75, -1.0, 0.35)))
    Wg = Vector((60, 0, 1.0))
    Rg = Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.radians(-90), 4, 'Y')
    hold = [placed(objs['gantelet_forge'], T(Wg)), placed(objs['espadon'], T(Wg) @ T((0, 0, -0.08)) @ Rg)]
    hide(hold)
    shots.append((hold, (59.95, 0, 0.93), 0.22, (-0.35, 1.0, 0.25)))
    cr = [placed(objs['croissant'], T((70, 0, 1.0)))]
    hide(cr)
    shots.append((cr, (70, 0, 1.0), 0.64, (0.25, -1.0, 0.35)))
    for k, (lst, c, r, view) in enumerate(shots):
        show(lst)
        row.append(closeup(cam, Vector(c), r, view, os.path.join(TMP, 'b_%d.png' % k)))
        hide(lst)
    combine([paths, row[0:3], row[3:6], row[6:9]], os.path.join(OUT, out))


def cathedrale_preview(out='preview_cathedrale.png'):
    reset()
    objs = import_glb('cathedrale.glb')
    world_and_render((1800, 1100), samples=48, strength=0.8)
    floor(color=(0.03, 0.03, 0.032))
    for o in objs.values():
        o.hide_render = True
    P = objs['pilier']
    inst(P, (-3.0, 0, 0))
    inst(P, (3.0, 0, 0))
    inst(objs['arc'], (-3.0, 0, 9.0))
    inst(objs['mur'], (-3.0, 1.6, 0))
    inst(objs['mur'], (3.0, 1.6, 0))
    inst(objs['fenetre'], (8.0, 1.6, 0))
    inst(objs['mur'], (-9.0, 1.6, 0))
    xs = [-2.0, -0.4, 1.3, 2.9]
    for k, x in enumerate(xs):
        inst(objs['dalle_%d' % (k + 1)], (x, -2.2 - 0.3 * (k % 2), 0.32 + 0.05 * k), rot=(0.08 * (k - 1.5), 0.05 * k, 0.4 * k))
    for k, (x, y) in enumerate([(-5.0, -1.8), (-3.6, -3.2), (4.6, -2.8), (6.0, -1.6)]):
        inst(objs['gravats_%d' % (k + 1)], (x, y, 0), rot=(0, 0, 0.5 * k))
    inst(objs['banc'], (0.0, -4.2, 0), rot=(0, 0, 0.25))
    area_light('key', (6, -12, 12), (0, 0, 4), 3200, 6, (1.0, 0.92, 0.82))
    area_light('fill', (-12, -6, 4), (0, 0, 4), 700, 8, (0.7, 0.8, 1.0))
    area_light('rim', (-2, 10, 14), (0, 0, 4), 2500, 5, (0.9, 0.95, 1.0))
    area_light('win', (8, 8, 5), (8, 0, 4), 2500, 3, (0.75, 0.85, 1.0))
    paths = []
    cam = camera((2.0, -17.5, 5.2), (1.6, 0, 5.0), lens=28)
    paths.append(render(os.path.join(TMP, 'c_wide.png')))
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 600, 600
    row = []
    for (c, r, view) in (((-3, 0, 0.6), 0.9, (0.5, -1, 0.35)), ((-3, 0, 8.8), 1.1, (0.6, -1, -0.2)),
                         ((8, 1.6, 4.8), 2.2, (0.25, -1, 0.05)), ((-5.0, -1.8, 0.3), 0.8, (0.4, -1, 0.6)),
                         ((0.0, -4.2, 0.4), 1.4, (0.6, -1, 0.6)), ((-0.4, -2.5, 0.3), 1.1, (0.3, -1, 0.8))):
        frame_cam(cam, Vector(c), r, view)
        row.append(render(os.path.join(TMP, 'c_%d.png' % len(row))))
    combine([paths, row[:3], row[3:]], os.path.join(OUT, out))


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['all']
    mode = argv[0]
    if mode in ('knight', 'all'):
        knight_preview()
    if mode in ('armes', 'all'):
        armes_preview()
    if mode in ('armes2', 'all'):
        armes2_preview()
    if mode in ('cathedrale', 'all'):
        cathedrale_preview()
    if mode == 'pieces':
        pieces_preview(names=argv[1:] or None)
