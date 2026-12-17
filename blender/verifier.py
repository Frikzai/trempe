"""TREMPE - verification of the exported GLBs (fresh Blender session).
* parses each GLB directly (three.js space): names, triangles, node transforms, bounds, materials
* checks spec constraints, writes public/assets/models/armure.json
* re-imports armure.glb, assembles the knight on the joint table and reports
  triangle-triangle intersections between neighbouring pieces (BVH overlap).
Run: blender -b --factory-startup --python verifier.py"""
import sys; sys.dont_write_bytecode = True
import bpy, sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from lib import MODELS, JOINTS_THREE, JOINTS, reset, log
import glb

PIVOTS = {
    'torse': 'torse', 'bassin': 'bassin', 'heaume_creux': 'tete', 'heaume_bassinet': 'tete',
    'heaume_couronne': 'tete', 'heaume_forgeron': 'tete', 'spaliere': 'epaule_g',
    'brassard': 'epaule_g', 'coudiere': 'coude_g', 'canon': 'coude_g', 'gantelet': 'poignet_g',
    'cuissard': 'hanche_g', 'genouillere': 'genou_g', 'greve': 'genou_g', 'soleret': 'cheville_g',
}
for k in range(1, 9):
    PIVOTS['eclat_%d' % k] = None

EXPECT = {
    'armure.glb': list(PIVOTS.keys()),
    'armes.glb': ['lame_braise', 'fendoir', 'epee_creux', 'lance', 'bouclier', 'encensoir', 'cloche'],
    'armes2.glb': ['espadon', 'faux', 'fleau_manche', 'fleau_maillon', 'fleau_tete', 'enclume', 'lance_maree',
                   'gantelet_forge', 'croissant'],
    'cathedrale.glb': ['pilier', 'arc', 'fenetre', 'mur', 'dalle_1', 'dalle_2', 'dalle_3', 'dalle_4',
                       'gravats_1', 'gravats_2', 'gravats_3', 'gravats_4', 'banc'],
}
LIMIT_MB = {'armure.glb': 6.0, 'armes.glb': 8.0, 'armes2.glb': 8.0, 'cathedrale.glb': 8.0}
SLOTS = {'armure.glb': {'metal', 'interieur'},
         'armes.glb': {'acier', 'cuir', 'laiton', 'bois', 'metal', 'bronze'},
         'armes2.glb': {'acier', 'cuir', 'laiton', 'bois', 'metal', 'bronze', 'interieur'},
         'cathedrale.glb': {'pierre', 'bois'}}

problems = []


def warn(msg):
    problems.append(msg)
    log('WARNING', msg)


def check_file(fname):
    path = os.path.join(MODELS, fname)
    if not os.path.exists(path):
        warn('%s missing' % fname)
        return None
    size = os.path.getsize(path) / 1e6
    js, nodes, mats = glb.summarize(path)
    log('=' * 100)
    log('%s  %.2f MB  materials=%s' % (fname, size, mats))
    if size > LIMIT_MB[fname]:
        warn('%s is %.2f MB (> %.1f)' % (fname, size, LIMIT_MB[fname]))
    bad = [m for m in mats if m not in SLOTS[fname]]
    if bad:
        warn('%s unexpected material names %s' % (fname, bad))
    if js.get('images') or js.get('textures'):
        warn('%s embeds textures' % fname)
    log('%-18s %7s %7s  %-26s %-26s %-26s %s' % ('object', 'tris', 'verts', 'origin(three)', 'bbox min', 'bbox max', 'materials'))
    names = []
    for n in nodes:
        names.append(n['name'])
        log('%-18s %7d %7d  %-26s %-26s %-26s %s' % (n['name'], n['tris'], n['verts'], str([round(v, 3) for v in n['translation']]),
                                                   str(n['bbox_min']), str(n['bbox_max']), ','.join(n['materials'])))
        if any(abs(v) > 1e-6 for v in n['translation']) or any(abs(a - b) > 1e-6 for a, b in zip(n['rotation'], [0, 0, 0, 1])) \
                or any(abs(v - 1) > 1e-6 for v in n['scale']):
            warn('%s/%s has a non-identity transform' % (fname, n['name']))
        if not n['uv_normals']:
            warn('%s/%s lacks UV or normals' % (fname, n['name']))
        if fname == 'armure.glb' and not n['name'].startswith('eclat') and not (1000 <= n['tris'] <= 6000):
            warn('%s tris=%d outside 1k-6k' % (n['name'], n['tris']))
        if fname == 'armes2.glb' and not (1000 <= n['tris'] <= 7000):
            warn('%s tris=%d outside 1k-7k' % (n['name'], n['tris']))
    exp = EXPECT[fname]
    miss = [e for e in exp if e not in names]
    extra = [e for e in names if e not in exp]
    if miss:
        warn('%s missing objects %s' % (fname, miss))
    if extra:
        warn('%s unexpected objects %s' % (fname, extra))
    return dict(size=size, nodes=nodes, mats=mats)


def write_armure_json(info, abduction=None):
    pieces = []
    for n in info['nodes']:
        pieces.append(dict(nom=n['name'], pivot=PIVOTS.get(n['name']), triangles=n['tris'],
                           bbox_min=n['bbox_min'], bbox_max=n['bbox_max'],
                           materiaux=sorted(set(n['materials']))))
    data = dict(
        description='TREMPE - kit d\'armure en pieces rigides. Coordonnees three.js (Y haut, le personnage '
                    'regarde +Z, sa gauche = +X, pieds a y=0). Chaque piece a son origine sur son pivot ; '
                    'bbox relatives au pivot. Pieces paires : version gauche seulement (miroir x -> -x pour la droite). '
                    'Les eclats ont leur origine en leur centre.',
        unites='metres',
        axes=dict(haut='+Y', avant='+Z', gauche='+X'),
        articulations={k: list(v) for k, v in JOINTS_THREE.items()},
        prise_gantelet=dict(point=[0.0, -0.08, 0.0], axe=[1.0, 0.0, 0.0],
                            note='axe de la poignee relatif au pivot poignet_g ; dos de la main vers +Z, pouce vers -X'),
        materiaux=dict(metal='surface exterieure', interieur='surface interieure de la coque (braises)'),
        pose_repos=dict(abduction_bras_deg=abduction,
                        note='Pose exacte de la table : gantelets/canons penetrent la braconniere et les cuissards '
                             '(poignet x=0.22 dans l\'enveloppe des hanches). Ecarter toute la chaine du bras '
                             '(spaliere..gantelet) de cet angle autour de l\'axe avant de epaule_g supprime toute collision.'),
        fichier='armure.glb', taille_mo=round(info['size'], 3),
        pieces=pieces)
    p = os.path.join(MODELS, 'armure.json')
    with open(p, 'w', encoding='utf8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    log('wrote', p)


def world_tree(ob):
    me = ob.data
    M = ob.matrix_world
    verts = [M @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    return BVHTree.FromPolygons(verts, polys, all_triangles=False), verts


def intersection_check():
    reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, 'armure.glb'))
    objs = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}
    placed = []
    for name, jn in [('torse', 'torse'), ('bassin', 'bassin'), ('heaume_creux', 'tete'),
                     ('heaume_bassinet', 'tete'), ('heaume_couronne', 'tete'), ('heaume_forgeron', 'tete'),
                     ('spaliere', 'epaule_g'), ('brassard', 'epaule_g'), ('coudiere', 'coude_g'),
                     ('canon', 'coude_g'), ('gantelet', 'poignet_g'), ('cuissard', 'hanche_g'),
                     ('genouillere', 'genou_g'), ('greve', 'genou_g'), ('soleret', 'cheville_g')]:
        o = objs.get(name)
        if o is None:
            continue
        o.location = JOINTS[jn]
        placed.append((name, o))
        if jn.endswith('_g'):
            m = o.copy()
            bpy.context.scene.collection.objects.link(m)
            m.location = Vector((-JOINTS[jn].x, JOINTS[jn].y, JOINTS[jn].z))
            m.scale = (-1, 1, 1)
            placed.append((name + '_D', m))
    bpy.context.view_layer.update()
    trees = {n: world_tree(o) for n, o in placed}
    helms = {'heaume_creux', 'heaume_bassinet', 'heaume_couronne', 'heaume_forgeron'}
    names = [n for n, _ in placed]
    res = {}
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            a, b = names[i], names[j]
            if a in helms and b in helms:
                continue
            ta, va = trees[a]
            tb, vb = trees[b]
            amin = np.min(np.array(va), 0)
            amax = np.max(np.array(va), 0)
            bmin = np.min(np.array(vb), 0)
            bmax = np.max(np.array(vb), 0)
            if np.any(amax < bmin) or np.any(bmax < amin):
                continue
            ov = ta.overlap(tb)
            if ov:
                oa = dict(placed)[a]
                pts = [oa.matrix_world @ oa.data.polygons[i].center for i, _ in ov[:400]]
                c = sum(pts, Vector()) / len(pts)
                res[(a, b)] = (len(ov), tuple(round(v, 3) for v in (c.x, c.z, -c.y)))
    log('-' * 100)
    known = lambda a, b: ({a.split('_D')[0], b.split('_D')[0]} & {'gantelet', 'canon'}) and \
        ({a.split('_D')[0], b.split('_D')[0]} & {'bassin', 'cuissard'})
    log('rest-pose intersections between pieces (triangle pairs):')
    if not res:
        log('  none')
    unexpected = 0
    for (a, b), (c, w) in sorted(res.items(), key=lambda kv: -kv[1][0]):
        tag = 'KNOWN joint-table conflict (wrist x=0.22 inside hip envelope)' if known(a, b) else 'UNEXPECTED'
        if not known(a, b):
            unexpected += 1
        log('  %-18s x %-18s %5d   around three%s   %s' % (a, b, c, str(w), tag))
    if unexpected:
        warn('%d unexpected rest-pose intersections' % unexpected)
    # idle-pose test: abduct the arm chains (brassard..gantelet) outward about the shoulder's forward axis
    pd = dict(placed)
    arm = ['spaliere', 'brassard', 'coudiere', 'canon', 'gantelet']
    base = {n: o.matrix_world.copy() for n, o in placed}
    others = [n for n, _ in placed if n.split('_D')[0] not in arm and n.split('_D')[0] not in helms] + ['heaume_creux']
    found = None
    for deg in (2, 3, 4, 5, 6, 7, 8, 10, 12):
        for side, sgn in (('', -1), ('_D', 1)):
            sh = JOINTS['epaule_g'].copy()
            if side:
                sh.x = -sh.x
            R = Matrix.Translation(sh) @ Matrix.Rotation(math.radians(sgn * deg), 4, 'Y') @ Matrix.Translation(-sh)
            for n in arm:
                pd[n + side].matrix_world = R @ base[n + side]
        bpy.context.view_layer.update()
        tot = 0
        pairs = {}
        for n in arm:
            for side in ('', '_D'):
                ta, _ = world_tree(pd[n + side])
                for o in others:
                    tb, _ = world_tree(pd[o])
                    c = len(ta.overlap(tb))
                    if c:
                        pairs[n + side + ' x ' + o] = c
                    tot += c
        log('  arm chain (spaliere..gantelet) abducted %2d deg -> %d intersecting triangle pairs %s' % (deg, tot, pairs))
        if tot == 0:
            found = deg
            break
    for n, o in placed:
        o.matrix_world = base[n]
    if found:
        log('  => the rest-pose conflict disappears with the arms abducted by %d deg (recommended idle pose)' % found)
    else:
        warn('arm abduction up to 12 deg does not clear the hips')
    return res, found


if __name__ == '__main__':
    infos = {}
    for f in ('armure.glb', 'armes.glb', 'armes2.glb', 'cathedrale.glb'):
        infos[f] = check_file(f)
    if infos.get('armure.glb'):
        res, found = intersection_check()
        write_armure_json(infos['armure.glb'], found)
    log('=' * 100)
    log('problems: %d' % len(problems))
    for p in problems:
        log('  -', p)
