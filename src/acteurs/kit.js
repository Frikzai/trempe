// Kit d'armure : pièces rigides chargées depuis Blender (armure.glb, armes.glb), avec repli procédural.
// Convention : chaque pièce a son origine sur son articulation ; personnage tourné vers +Z, gauche = +X.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const ARTICULATIONS = {
  bassin: [0, 0.98, 0], torse: [0, 1.05, 0], tete: [0, 1.56, 0],
  epaule_g: [0.22, 1.46, 0], coude_g: [0.22, 1.18, 0], poignet_g: [0.22, 0.92, 0],
  hanche_g: [0.11, 0.96, 0], genou_g: [0.11, 0.52, 0], cheville_g: [0.11, 0.10, 0],
};

class Kit {
  constructor() { this.pieces = new Map(); this.charge = { armure: false, armes: false, cathedrale: false }; this.archi = new Map(); }

  async charger(progression = () => {}) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const lire = async (fichier, cible, cle) => {
      try {
        // versions compressées (meshopt, glTF-Transform) si présentes
        const g = await loader.loadAsync('assets/models/opt/' + fichier).catch(() => loader.loadAsync('assets/models/' + fichier));
        g.scene.updateMatrixWorld(true);
        for (const enfant of g.scene.children) this._extraire(enfant, cible);
        this.charge[cle] = true;
      } catch (e) { /* pas encore disponible : repli procédural */ }
      progression();
    };
    await Promise.all([lire('armure.glb', this.pieces, 'armure'), lire('armes.glb', this.pieces, 'armes'), lire('armes2.glb', this.pieces, 'armes2'), lire('cathedrale.glb', this.archi, 'cathedrale')]);
  }

  _extraire(noeud, cible) {
    // la translation du nœud = position du pivot : on l'ignore ; on garde rotation et échelle.
    const parts = [];
    const base = new THREE.Matrix4().compose(new THREE.Vector3(), noeud.quaternion, noeud.scale);
    noeud.updateMatrix();
    const inv = new THREE.Matrix4().copy(noeud.matrixWorld).invert();
    noeud.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone();
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(base, m));
      if (!g.attributes.normal) g.computeVertexNormals();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.length > 1 && g.groups.length) {
        g.groups.forEach((gr) => {
          const sub = g.clone(); sub.clearGroups(); sub.setDrawRange(gr.start, gr.count);
          parts.push({ geometrie: sub, materiau: nomMat(mats[gr.materialIndex]) });
        });
      } else parts.push({ geometrie: g, materiau: nomMat(mats[0]) });
    });
    if (parts.length) cible.set(noeud.name, parts);
  }

  a(nom) { return this.pieces.has(nom); }
  /** [{geometrie, materiau}] */
  piece(nom) {
    if (this.pieces.has(nom)) return this.pieces.get(nom);
    if (!this.proc) this.proc = new Map();
    if (!this.proc.has(nom)) this.proc.set(nom, repli(nom));
    return this.proc.get(nom);
  }
  architecture(nom) { return this.archi.get(nom) || null; }
}
const nomMat = (m) => {
  const n = (m && m.name ? m.name : 'metal').toLowerCase();
  for (const k of ['interieur', 'acier', 'cuir', 'laiton', 'bois', 'bronze', 'pierre', 'metal']) if (n.startsWith(k)) return k;
  return 'metal';
};

export const kit = new Kit();

// ---------------------------------------------------------------- repli procédural
function lathe(profil, seg = 18, sz = 1, sx = 1) {
  if (profil[profil.length - 1][1] < profil[0][1]) profil = profil.slice().reverse(); // normales vers l'extérieur
  const g = new THREE.LatheGeometry(profil.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.scale(sx, 1, sz); return g;
}
function coque(geo) { return [{ geometrie: geo, materiau: 'metal' }, { geometrie: geo, materiau: 'interieur', dos: true }]; }
function boite(w, h, d, y = 0, z = 0) { const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1); g.translate(0, y, z); return g; }

function repli(nom) {
  switch (nom) {
    case 'torse': return coque(lathe([[0.15, -0.03], [0.19, 0.08], [0.225, 0.25], [0.23, 0.38], [0.2, 0.46], [0.1, 0.5], [0.08, 0.52]], 20, 0.62));
    case 'bassin': return coque(lathe([[0.16, 0.06], [0.2, -0.06], [0.24, -0.2]], 16, 0.75));
    case 'heaume_creux': case 'heaume_bassinet': case 'heaume_couronne': case 'heaume_forgeron': {
      const pts = nom === 'heaume_bassinet' ? [[0.11, -0.04], [0.13, 0.08], [0.125, 0.2], [0.08, 0.3], [0.0, 0.36]]
        : nom === 'heaume_forgeron' ? [[0.12, -0.02], [0.135, 0.1], [0.13, 0.2], [0.1, 0.27], [0.0, 0.3]]
        : [[0.12, -0.04], [0.13, 0.1], [0.13, 0.26], [0.1, 0.29], [0.0, 0.3]];
      const g = lathe(pts, 18, 1.05);
      const res = coque(g);
      res.push({ geometrie: boite(0.2, 0.018, 0.02, 0.15, 0.13), materiau: 'interieur' });
      return res;
    }
    case 'spaliere': { const g = new THREE.SphereGeometry(0.12, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55); g.scale(1.15, 0.9, 1.05); g.translate(0.03, -0.02, 0); return coque(g); }
    case 'brassard': return coque(lathe([[0.058, 0.0], [0.06, -0.14], [0.055, -0.27]], 12));
    case 'coudiere': { const g = new THREE.SphereGeometry(0.06, 10, 8); g.scale(1, 1, 0.8); g.translate(0, 0, -0.03); return coque(g); }
    case 'canon': return coque(lathe([[0.052, 0.0], [0.055, -0.1], [0.045, -0.25]], 12));
    case 'gantelet': return [{ geometrie: boite(0.075, 0.15, 0.09, -0.07, 0), materiau: 'metal' }];
    case 'cuissard': return coque(lathe([[0.09, 0.0], [0.085, -0.2], [0.07, -0.42]], 12));
    case 'genouillere': { const g = new THREE.SphereGeometry(0.065, 10, 8); g.scale(1, 1, 0.8); g.translate(0, 0, 0.03); return coque(g); }
    case 'greve': return coque(lathe([[0.065, 0.0], [0.07, -0.12], [0.05, -0.4]], 12));
    case 'soleret': return [{ geometrie: boite(0.1, 0.1, 0.28, -0.05, 0.07), materiau: 'metal' }];
    case 'lame_braise': return epee(1.15, 0.065, 0.22, 0.26);
    case 'fendoir': return epee(1.1, 0.16, 0.12, 0.3);
    case 'epee_creux': return epee(0.95, 0.05, 0.18, 0.18);
    case 'lance': { const g = new THREE.CylinderGeometry(0.02, 0.02, 2.4, 6); g.translate(0, 0.7, 0); const p = new THREE.ConeGeometry(0.04, 0.3, 6); p.translate(0, 2.05, 0); return [{ geometrie: g, materiau: 'bois' }, { geometrie: p, materiau: 'acier' }]; }
    case 'bouclier': return [{ geometrie: boite(0.6, 1.0, 0.05, 0, 0.06), materiau: 'metal' }];
    case 'encensoir': { const g = new THREE.SphereGeometry(0.16, 14, 10); g.translate(0, -0.3, 0); return [{ geometrie: g, materiau: 'bronze' }]; }
    case 'cloche': { const g = lathe([[0.02, 0], [0.7, -0.1], [0.9, -0.8], [1.1, -2.2], [1.5, -3.0], [1.55, -3.2]], 28); return coque(g); }
    default:
      if (nom.startsWith('eclat_')) { const g = new THREE.TetrahedronGeometry(0.05 + Math.random() * 0.04); g.scale(1, 0.3, 1.4); return [{ geometrie: g, materiau: 'metal' }]; }
      return [{ geometrie: boite(0.1, 0.1, 0.1), materiau: 'metal' }];
  }
}

function epee(long, larg, garde, poignee) {
  const lame = new THREE.BoxGeometry(larg, long - poignee, 0.012, 2, 8, 1);
  const pos = lame.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / (long - poignee) + 0.5; // 0..1
    pos.setX(i, pos.getX(i) * (1 - Math.pow(y, 6) * 0.95));
    if (Math.abs(pos.getX(i)) < larg * 0.3) pos.setZ(i, pos.getZ(i) * 1.8);
  }
  lame.translate(0, (long - poignee) / 2 + 0.12, 0);
  lame.computeVertexNormals();
  const g = boite(garde, 0.035, 0.04, 0.1);
  const p = new THREE.CylinderGeometry(0.018, 0.02, poignee, 8); p.translate(0, 0.1 - poignee / 2 - 0.02, 0);
  const pom = new THREE.SphereGeometry(0.035, 10, 8); pom.translate(0, 0.08 - poignee - 0.02, 0);
  return [{ geometrie: mergeVertices(lame), materiau: 'acier' }, { geometrie: g, materiau: 'laiton' }, { geometrie: p, materiau: 'cuir' }, { geometrie: pom, materiau: 'laiton' }];
}
