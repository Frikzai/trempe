// Squelette d'armure : articulations imbriquées, pièces rigides, IK à deux segments pour les bras,
// arme pilotée directement (position de la poignée + direction de la lame) pour des arcs de taille précis.
import * as THREE from 'three/webgpu';
import { kit, ARTICULATIONS } from './kit.js';
import { materiauArmurePartage, materiauInterieurPartage, materiauLame, jeuPBR, etatArmure } from '../rendu/materiaux.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion();

let matsPartages = null;
function materiauxAnnexes() {
  if (matsPartages) return matsPartages;
  const cuir = jeuPBR('cuir', [2, 2]);
  const bois = jeuPBR('bois', [1, 1]);
  matsPartages = {
    cuir: new THREE.MeshStandardMaterial({ map: cuir.map, normalMap: cuir.normalMap, roughnessMap: cuir.roughnessMap, color: 0x6a5a50, roughness: 1, metalness: 0 }),
    laiton: new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: 1, roughness: 0.38 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x5f4a30, metalness: 1, roughness: 0.45 }),
    bois: new THREE.MeshStandardMaterial({ map: bois.map, normalMap: bois.normalMap, roughnessMap: bois.roughnessMap, color: 0x9a8a7a, roughness: 1 }),
    acierFroid: new THREE.MeshStandardMaterial({ color: 0x8a8a8e, metalness: 1, roughness: 0.42 }),
  };
  return matsPartages;
}

const DEFAUT = {
  heaume: 'heaume_creux', arme: 'epee_creux', echelle: 1, couleur: 0x9a9690, roughness: 0.8, armeMain: 'droite',
  bouclier: false, sansJambes: false, spalieres: true, braise: new THREE.Color(1.0, 0.32, 0.07),
};

export class Squelette {
  constructor(opts = {}) {
    this.o = Object.assign({}, DEFAUT, opts);
    const s = (this.s = this.o.echelle);
    this.racine = new THREE.Group();
    this.corps = new THREE.Group();          // décalage (penchés, sauts) indépendant de la racine
    this.racine.add(this.corps);
    // état de rendu lu par les matériaux partagés (fêlures, flash, braise…)
    this.ar = etatArmure(this.o.couleur, this.o.braise);
    this.metal = this.ar.metal; this.interieur = this.ar.interieur;
    this.matMetal = materiauArmurePartage(this.o.tex || 'metal_armure');
    this.pieces = [];

    const J = (nom, parent, pos) => { const o = new THREE.Object3D(); o.name = nom; o.position.set(pos[0] * s, pos[1] * s, pos[2] * s); parent.add(o); return o; };
    const A = ARTICULATIONS;
    const rel = (a, b) => [A[a][0] - A[b][0], A[a][1] - A[b][1], A[a][2] - A[b][2]];
    const j = (this.j = {});
    j.bassin = J('bassin', this.corps, A.bassin);
    j.torse = J('torse', j.bassin, rel('torse', 'bassin'));
    j.tete = J('tete', j.torse, rel('tete', 'torse'));
    for (const [cote, sx] of [['G', 1], ['D', -1]]) {
      const ep = A.epaule_g, co = A.coude_g, po = A.poignet_g;
      j['epaule' + cote] = J('epaule' + cote, j.torse, [ep[0] * sx, ep[1] - A.torse[1], ep[2]]);
      j['coude' + cote] = J('coude' + cote, j['epaule' + cote], [0, co[1] - ep[1], 0]);
      j['poignet' + cote] = J('poignet' + cote, j['coude' + cote], [0, po[1] - co[1], 0]);
      const ha = A.hanche_g, ge = A.genou_g, ch = A.cheville_g;
      j['hanche' + cote] = J('hanche' + cote, j.bassin, [ha[0] * sx, ha[1] - A.bassin[1], ha[2]]);
      j['genou' + cote] = J('genou' + cote, j['hanche' + cote], [0, ge[1] - ha[1], 0]);
      j['cheville' + cote] = J('cheville' + cote, j['genou' + cote], [0, ch[1] - ge[1], 0]);
    }
    this.longBras = (A.epaule_g[1] - A.coude_g[1]) * s;
    this.longAvant = (A.coude_g[1] - A.poignet_g[1]) * s;

    const P = (nom, joint, miroir = false) => this.ajouterPiece(nom, joint, miroir);
    P('torse', j.torse); P('bassin', j.bassin); this.pieceTete = P(this.o.heaume, j.tete);
    for (const [cote, mir] of [['G', false], ['D', true]]) {
      if (this.o.spalieres) P('spaliere', j['epaule' + cote], mir);
      P('brassard', j['epaule' + cote], mir); P('coudiere', j['coude' + cote], mir); P('canon', j['coude' + cote], mir);
      P('gantelet', j['poignet' + cote], mir);
      P('cuissard', j['hanche' + cote], mir); P('genouillere', j['genou' + cote], mir); P('greve', j['genou' + cote], mir);
      P('soleret', j['cheville' + cote], mir);
    }

    // arme pilotée
    this.arme = new THREE.Group();
    this.racine.add(this.arme);
    if (this.o.arme) {
      this.lameMat = this.o.armeChaude ? materiauLame() : null;
      this.armeMesh = this.construire(this.o.arme, true);
      this.arme.add(this.armeMesh);
    }
    this.bouclier = null;
    if (this.o.bouclier) {
      this.bouclier = new THREE.Group(); this.racine.add(this.bouclier);
      this.bouclier.add(this.construire('bouclier', true));
    }
    this.racine.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  construire(nom, arme = false) {
    const g = new THREE.Group(); g.name = nom;
    const ann = materiauxAnnexes();
    for (const p of kit.piece(nom)) {
      let mat;
      switch (p.materiau) {
        case 'interieur': mat = materiauInterieurPartage(!!p.dos); break;
        case 'acier': mat = this.lameMat || ann.acierFroid; break;
        case 'cuir': mat = ann.cuir; break;
        case 'laiton': mat = ann.laiton; break;
        case 'bronze': mat = ann.bronze; break;
        case 'bois': mat = ann.bois; break;
        default: mat = this.matMetal;
      }
      const m = new THREE.Mesh(p.geometrie, mat);
      m.userData.ar = this.ar;
      if (this.s !== 1) m.scale.setScalar(this.s);
      g.add(m);
    }
    return g;
  }

  ajouterPiece(nom, joint, miroir) {
    const g = this.construire(nom);
    if (miroir) g.scale.x = -1;
    joint.add(g);
    this.pieces.push({ objet: g, joint, nom });
    return g;
  }

  /** Donne une finition propre à certaines pièces (équipement visible) : teinte du métal, lueur intérieure. */
  teinterPieces(noms, teinte, lueur = null) {
    const base = this.ar;
    const ar = {
      metal: { userData: base.metal.userData, color: new THREE.Color(teinte ?? base.metal.color) },
      interieur: lueur ? { emissive: new THREE.Color(lueur), get emissiveIntensity() { return base.interieur.emissiveIntensity * 1.6; }, set emissiveIntensity(v) {}, userData: base.interieur.userData } : base.interieur,
      graine: base.graine,
    };
    for (const p of this.pieces) if (noms.includes(p.nom) || (noms.includes('heaume') && p.objet === this.pieceTete)) p.objet.traverse((o) => { if (o.isMesh) o.userData.ar = ar; });
  }
  changerHeaume(nom) {
    const ancien = this.pieceTete; this.j.tete.remove(ancien);
    this.pieces = this.pieces.filter((p) => p.objet !== ancien);
    this.pieceTete = this.ajouterPiece(nom, this.j.tete, false);
    this.pieceTete.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  }

  // ------------------------------------------------------------ poses
  /** Oriente une articulation pour que son -Y local pointe vers `dir` (monde), avec un indice d'axe. */
  orienter(joint, dir, indice, indiceEstX = false) {
    const y = _a.copy(dir).normalize().negate();
    let x, z;
    if (indiceEstX) {
      x = _b.copy(indice).addScaledVector(y, -indice.dot(y));
      if (x.lengthSq() < 1e-6) x.set(1, 0, 0).addScaledVector(y, -y.x);
      x.normalize(); z = _c.crossVectors(x, y);
    } else {
      z = _c.copy(indice).addScaledVector(y, -indice.dot(y));
      if (z.lengthSq() < 1e-6) z.set(0, 0, 1).addScaledVector(y, -y.z);
      z.normalize(); x = _b.crossVectors(y, z);
    }
    _m.makeBasis(x, y, z);
    _q.setFromRotationMatrix(_m);
    joint.parent.getWorldQuaternion(_qp);
    joint.quaternion.copy(_qp.invert().multiply(_q));
    joint.updateMatrixWorld(true);
  }

  /**
   * IK du bras : la main va sur `cible` (monde) ; `axe` = direction de la poignée (monde) ; `coudeVers` = où pointe le coude.
   */
  ikBras(cote, cible, axe, coudeVers) {
    const ep = this.j['epaule' + cote], co = this.j['coude' + cote], po = this.j['poignet' + cote];
    ep.parent.updateMatrixWorld(true);
    const S = ep.getWorldPosition(_d);
    const a = this.longBras, b = this.longAvant;
    const dirST = _e.subVectors(cible, S); const dST = dirST.length(); dirST.divideScalar(dST || 1);
    // poignet un peu en retrait de la poignée
    const W = new THREE.Vector3().copy(cible).addScaledVector(dirST, -0.075 * this.s);
    let L = W.distanceTo(S);
    const Lmax = (a + b) * 0.999, Lmin = Math.abs(a - b) + 0.02;
    const axeSW = new THREE.Vector3().subVectors(W, S).normalize();
    if (L > Lmax) { L = Lmax; W.copy(S).addScaledVector(axeSW, L); }
    if (L < Lmin) { L = Lmin; W.copy(S).addScaledVector(axeSW, L); }
    const cosA = (a * a + L * L - b * b) / (2 * a * L);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const pole = new THREE.Vector3().copy(coudeVers).addScaledVector(axeSW, -coudeVers.dot(axeSW)).normalize();
    const E = new THREE.Vector3().copy(S).addScaledVector(axeSW, a * cosA).addScaledVector(pole, a * sinA);
    const avant = pole.clone().negate();
    this.orienter(ep, E.clone().sub(S), avant);
    this.orienter(co, W.clone().sub(E), avant);
    const dirMain = new THREE.Vector3().subVectors(cible, W);
    this.orienter(po, dirMain.lengthSq() > 1e-6 ? dirMain : W.clone().sub(E), axe, true);
  }

  /** Place l'arme dans l'espace de la racine : poignée P, lame D, tranchant T (direction du mouvement). */
  placerArme(P, D, T) {
    const y = _a.copy(D).normalize();
    const x = _b.copy(T).addScaledVector(y, -T.dot(y));
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0).addScaledVector(y, -y.x);
    x.normalize();
    const z = _c.crossVectors(x, y);
    _m.makeBasis(x, y, z);
    this.arme.quaternion.setFromRotationMatrix(_m);
    this.arme.position.copy(P);
  }

  /** Points du tranchant en coordonnées monde : base et pointe. */
  lameMonde(base, pointe, longueur = 1.12) {
    this.arme.updateMatrixWorld(true);
    base.set(0, 0.2 * this.s, 0).applyMatrix4(this.arme.matrixWorld);
    pointe.set(0, longueur * this.s, 0).applyMatrix4(this.arme.matrixWorld);
  }

  /** Jambes en cinématique directe : cycle de marche/course ou posture fixe. */
  jambes(phase, ampl, flexion = 0, ecartG = 0, ecartD = 0) {
    const j = this.j;
    const sG = Math.sin(phase), sD = Math.sin(phase + Math.PI);
    const cG = Math.cos(phase), cD = Math.cos(phase + Math.PI);
    j.hancheG.rotation.set(-sG * 0.75 * ampl - flexion * 0.5 + ecartG, 0, 0.04);
    j.hancheD.rotation.set(-sD * 0.75 * ampl - flexion * 0.5 + ecartD, 0, -0.04);
    j.genouG.rotation.set(Math.max(0, cG) * 1.25 * ampl + flexion * 0.9 + ampl * 0.15, 0, 0);
    j.genouD.rotation.set(Math.max(0, cD) * 1.25 * ampl + flexion * 0.9 + ampl * 0.15, 0, 0);
    j.chevilleG.rotation.set(-j.genouG.rotation.x * 0.45 - j.hancheG.rotation.x * 0.5, 0, 0);
    j.chevilleD.rotation.set(-j.genouD.rotation.x * 0.45 - j.hancheD.rotation.x * 0.5, 0, 0);
  }

  maj() { this.racine.updateMatrixWorld(true); }
}
