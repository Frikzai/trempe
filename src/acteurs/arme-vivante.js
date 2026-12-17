// Arme vivante : le modèle de l'arme suit la chaleur (forme froide ↔ fusion, avec transformation visible),
// le fléau a une vraie chaîne physique, les gantelets de forge grossissent et rougeoient.
import * as THREE from 'three';
import { kit } from './kit.js';
import { ameDe, idAme, SEUIL_FUSION, SEUIL_REFROIDI } from '../combat/ames.js';
import { ease } from '../moteur/outils.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
const HAUT = new THREE.Vector3(0, 1, 0), BAS = new THREE.Vector3(0, -1, 0);

export class ArmeVivante {
  constructor(joueur, objet) {
    this.j = joueur; this.objet = objet || { ame: 'braise' };
    this.ame = ameDe(this.objet); this.id = idAme(this.objet);
    this.forme = 'froide'; this.k = 0; this.kCible = 0;
    this.groupe = new THREE.Group(); this.groupe.name = 'arme-' + this.id;
    const sq = joueur.sq;
    this.meshFroide = this._mesh(this.ame.froide);
    this.meshFusion = this.ame.fusion.mesh === this.ame.froide.mesh ? null : this._mesh(this.ame.fusion);
    if (this.meshFroide) this.groupe.add(this.meshFroide);
    if (this.meshFusion) { this.meshFusion.visible = false; this.groupe.add(this.meshFusion); }
    // fléau : chaîne et tête simulées dans le monde
    if (this.id === 'fleau') {
      this.tete = this._piece('fleau_tete', () => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), sq.lameMat); m.position.y = -0.14; g.add(m); return g; });
      this.maillons = Array.from({ length: 7 }, () => this._piece('fleau_maillon', () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 10), sq.lameMat)); return g; }));
      this.H = null; this.Hp = null;
    }
  }
  _piece(nom, repli) {
    const sq = this.j.sq;
    const g = kit.a(nom) ? sq.construire(nom, true) : repli();
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ar = sq.ar; } });
    return g;
  }
  _mesh(def) {
    if (!def.mesh || def.mesh === 'poings') return null;
    const sq = this.j.sq;
    let nom = def.mesh === 'fleau' ? 'fleau_manche' : def.mesh;
    let echelle = def.echelle || null;
    if (!kit.a(nom) && def.repli) { nom = def.repli.mesh; echelle = def.repli.echelle; }
    const g = kit.a(nom) ? sq.construire(nom, true) : nom === 'fleau_manche'
      ? (() => { const gg = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.55, 8), sq.lameMat); m.position.y = 0.2; gg.add(m); return gg; })()
      : sq.construire(nom, true);
    if (echelle) g.scale.set(...echelle);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ar = sq.ar; } });
    return g;
  }

  get def() { return this.ame[this.forme]; }

  activer() {
    const sq = this.j.sq;
    if (sq.armeMesh && sq.armeMesh.parent === sq.arme && sq.armeMesh !== this.meshFroide) sq.arme.remove(sq.armeMesh);
    sq.arme.add(this.groupe);
    sq.armeMesh = this.forme === 'fusion' && this.meshFusion ? this.meshFusion : this.meshFroide;
    sq.arme.visible = this.id !== 'poings';
    if (this.tete) { this.j.jeu.rendu.scene.add(this.tete, ...this.maillons); this.H = null; this._chaine(1 / 60); }
    this._gants();
  }
  desactiver() {
    const sq = this.j.sq;
    sq.arme.remove(this.groupe);
    if (this.tete) this.j.jeu.rendu.scene.remove(this.tete, ...this.maillons);
    if (this.id === 'poings') this._gants(true);
  }
  /** À la mort : la cloche et la chaîne deviennent des pièces de l'arme (elles tombent avec elle). */
  lacherChaine() {
    if (!this.tete) return;
    const arme = this.j.sq.arme;
    arme.attach(this.tete); for (const m of this.maillons) arme.attach(m);
    this.tete = null; this.maillons = [];
  }
  /** Gantelets : plus gros et rougeoyants avec les Gantelets de forge. */
  _gants(reinit = false) {
    const sq = this.j.sq;
    const poings = !reinit && this.id === 'poings';
    // gantelets de forge (modèle Blender) à la place des gantelets d'armure
    if (poings && !this.forges && kit.a('gantelet_forge')) {
      this.forges = [];
      for (const p of sq.pieces) if (p.nom === 'gantelet') {
        p.objet.visible = false;
        const g = sq.construire('gantelet_forge');
        if (p.objet.scale.x < 0) g.scale.x = -1;
        g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ar = sq.ar; } });
        p.joint.add(g); this.forges.push({ g, p });
      }
    } else if (!poings && this.forges) {
      for (const { g, p } of this.forges) { if (g.parent) g.parent.remove(g); p.objet.visible = true; }
      this.forges = null;
    }
    const k = !poings ? 1 : (this.forges ? 0.85 : 1) * (1 + ((this.ame.froide.echelleGants || 1) - 1) * (1 - this.k) + ((this.ame.fusion.echelleGants || 1) - 1) * this.k);
    for (const p of sq.pieces) if (p.nom === 'gantelet' || p.nom === 'canon') p.objet.scale.set(Math.sign(p.objet.scale.x) * k, k, k);
    if (this.forges) for (const { g } of this.forges) g.scale.set(Math.sign(g.scale.x) * k, k, k);
  }

  /** Passe en fusion ou refroidit selon la chaleur ; renvoie 'fusion' | 'froide' au changement. */
  majForme(chaleur) {
    let change = null;
    if (this.forme === 'froide' && chaleur >= SEUIL_FUSION) { this.forme = 'fusion'; change = 'fusion'; }
    else if (this.forme === 'fusion' && chaleur < SEUIL_REFROIDI) { this.forme = 'froide'; change = 'froide'; }
    this.kCible = this.forme === 'fusion' ? 1 : 0;
    if (change) this.j.sq.armeMesh = this.forme === 'fusion' && this.meshFusion ? this.meshFusion : this.meshFroide;
    return change;
  }

  maj(dt) {
    // transformation : la forme de fusion jaillit de la forme froide
    const avant = this.k;
    this.k += Math.sign(this.kCible - this.k) * Math.min(Math.abs(this.kCible - this.k), dt / 0.28);
    if (this.meshFusion && this.meshFroide) {
      const e = ease.outBack(this.k);
      this.meshFusion.visible = this.k > 0.02; this.meshFroide.visible = this.k < 0.98;
      const base = this.ame.fusion.echelle || (this.ame.fusion.repli && !kit.a(this.ame.fusion.mesh) ? this.ame.fusion.repli.echelle : [1, 1, 1]);
      this.meshFusion.scale.set(base[0] * (0.55 + 0.45 * e), base[1] * (0.55 + 0.45 * e), base[2] * (0.55 + 0.45 * e));
      this.meshFroide.scale.setScalar(1 - 0.4 * this.k);
    } else if (this.meshFroide && this.ame.fusion.echelle) {
      const f = this.ame.fusion.echelle, e = ease.outBack(this.k);
      this.meshFroide.scale.set(1 + (f[0] - 1) * e, 1 + (f[1] - 1) * e, 1 + (f[2] - 1) * e);
    }
    if (this.id === 'poings' && avant !== this.k) this._gants();
    this.groupe.scale.set(1, this.j.echelleArme || 1, 1);
    if (this.tete) this._chaine(dt);
  }

  /** Fléau : la tête est une masse au bout d'une chaîne, tirée vers l'axe de la frappe. */
  _chaine(dt) {
    const j = this.j, sq = j.sq;
    sq.arme.updateMatrixWorld(true);
    const A = _a.set(0, 0.5, 0).applyMatrix4(sq.arme.matrixWorld);
    const D = _b.set(0, 1, 0).transformDirection(sq.arme.matrixWorld);
    const L = (this.def.chaine || 0.85) * (j.sq.s || 1);
    if (!this.H) { this.H = A.clone().addScaledVector(D, L); this.Hp = this.H.clone(); }
    const vel = _c.subVectors(this.H, this.Hp).multiplyScalar(0.985);
    this.Hp.copy(this.H);
    this.H.add(vel); this.H.y -= 9.8 * dt * dt * 1.6;
    // pendant une frappe, la tête est tirée vers le bout de l'arc
    const tire = j.phaseCoup === 'actif' ? 0.42 : j.etat === 'attaque' || j.etat === 'competence' ? 0.16 : 0.05;
    const cible = _c.copy(A).addScaledVector(D, L);
    this.H.lerp(cible, tire);
    // contrainte de corde + sol
    const d = _c.subVectors(this.H, A); const l = d.length();
    if (l > L) this.H.copy(A).addScaledVector(d, L / l);
    if (this.H.y < 0.12) this.H.y = 0.12;
    // orientation de la tête et des maillons
    const dir = _c.subVectors(this.H, A).normalize();
    this.tete.position.copy(this.H);
    this.tete.quaternion.setFromUnitVectors(BAS, dir);
    const sTete = 1 + ((this.ame.fusion.echelleTete || 1) - 1) * this.k;
    this.tete.scale.setScalar(sTete * (j.sq.s || 1));
    const n = this.maillons.length;
    const mil = _b.lerpVectors(A, this.H, 0.5); mil.y -= Math.max(0, L - A.distanceTo(this.H)) * 0.6;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, u = 1 - t;
      const p = this.maillons[i].position;
      p.set(u * u * A.x + 2 * u * t * mil.x + t * t * this.H.x, u * u * A.y + 2 * u * t * mil.y + t * t * this.H.y, u * u * A.z + 2 * u * t * mil.z + t * t * this.H.z);
      this.maillons[i].quaternion.setFromUnitVectors(HAUT, dir);
      if (i % 2) this.maillons[i].rotateY(Math.PI / 2);
    }
  }

  /** Base et pointe de la partie tranchante, en coordonnées monde. */
  segmentMonde(base, pointe) {
    const sq = this.j.sq;
    sq.arme.updateMatrixWorld(true);
    if (this.tete && this.H) {
      base.set(0, 0.5, 0).applyMatrix4(sq.arme.matrixWorld);
      pointe.copy(this.H);
      return;
    }
    const s = this.def.segment;
    base.set(...s[0]).applyMatrix4(sq.arme.matrixWorld);
    pointe.set(...s[1]).applyMatrix4(sq.arme.matrixWorld);
  }

  detruire() { this.desactiver(); }
}
