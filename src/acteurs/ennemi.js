// Armures habitées par la Cendre. Recomposition à l'apparition (les pièces volent et s'assemblent),
// signal d'attaque lisible (fentes du heaume qui s'embrasent), jetons d'attaque, réactions physiques aux coups.
import * as THREE from 'three';
import { Squelette } from './squelette.js';
import { COUPS_ENNEMIS, evaluerCoup } from '../combat/coups.js';
import { clamp, sat, damp, dampAngle, wrap, ease, alea, lerp } from '../moteur/outils.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const GARDE_E = { P: new THREE.Vector3(-0.2, 1.0, 0.32), D: new THREE.Vector3(0.05, 0.75, 0.66).normalize() };

// coups spécifiques à certaines armes
COUPS_ENNEMIS.estocLong = Object.assign({}, COUPS_ENNEMIS.estoc, { nom: 'estocLong', armement: 0.75, actif: 0.16, recup: 0.6, portee: 4.6, angle: 22, avance: 4.2, degats: 16, ligne: true });
COUPS_ENNEMIS.estocLong.duree = COUPS_ENNEMIS.estocLong.armement + COUPS_ENNEMIS.estocLong.actif + COUPS_ENNEMIS.estocLong.recup;
COUPS_ENNEMIS.coupBouclier = Object.assign({}, COUPS_ENNEMIS.estoc, { nom: 'coupBouclier', armement: 0.45, actif: 0.12, recup: 0.5, portee: 2.0, angle: 60, avance: 1.6, degats: 10, bouclier: true });
COUPS_ENNEMIS.coupBouclier.duree = 1.07;

export const TYPES = {
  creux: { nom: 'Creux', pv: 55, vitesse: 3.3, heaume: 'heaume_creux', arme: 'epee_creux', coups: ['taille', 'taille', 'estoc'], posture: 26, scories: 6, couleur: 0x9a948c },
  rempart: { nom: 'Rempart', pv: 85, vitesse: 2.6, heaume: 'heaume_bassinet', arme: 'epee_creux', bouclier: true, coups: ['taille', 'coupBouclier', 'fracas'], posture: 60, scories: 10, couleur: 0x8a8478 },
  heron: { nom: 'Héron', pv: 48, vitesse: 3.8, heaume: 'heaume_bassinet', arme: 'lance', coups: ['estocLong'], posture: 22, scories: 8, couleur: 0x8c9098, portee: 4.2 },
  thurifere: { nom: 'Thurifère', pv: 40, vitesse: 3.0, heaume: 'heaume_creux', arme: 'encensoir', coups: ['taille'], posture: 18, scories: 9, couleur: 0x7d7468, distance: true, spalieres: false },
  noye: { nom: 'Noyé', pv: 30, vitesse: 5.0, heaume: 'heaume_creux', arme: null, coups: ['taille'], posture: 10, scories: 5, couleur: 0x5f6a68, rampant: true, spalieres: false },
};

let compteurId = 1;

export class Ennemi {
  constructor(jeu, type, x, z, opts = {}) {
    this.jeu = jeu; this.id = compteurId++;
    const T = (this.type = Object.assign({}, TYPES[type], opts.surcharge || {}));
    this.cle = type;
    this.elite = !!opts.elite;
    const echelle = (opts.echelle || 1) * (this.elite ? 1.18 : 1);
    this.sq = new Squelette({ heaume: this.elite ? 'heaume_couronne' : T.heaume, arme: T.arme, echelle, couleur: T.couleur, bouclier: T.bouclier, spalieres: T.spalieres !== false,
      braise: this.elite ? new THREE.Color(0.55, 0.25, 1.0) : new THREE.Color(1.0, 0.32, 0.07) });
    jeu.rendu.scene.add(this.sq.racine);
    this.pos = new THREE.Vector3(x, 0, z); this.vel = new THREE.Vector3();
    this.cap = Math.atan2(-x, -z);
    this.rayon = 0.45 * echelle;
    this.hauteur = 1.9 * echelle;
    this.pvMax = T.pv * (this.elite ? 2.2 : 1) * (opts.pvMult || 1);
    this.pv = this.pvMax;
    this.felures = 0;
    this.posture = T.posture * (this.elite ? 1.8 : 1); this.postureMax = this.posture;
    this.vivant = true; this.etat = 'apparition'; this.t = 0; this.tEtat = 0;
    this.coup = null; this.tCoup = 0; this.aTouche = false; this.jeton = false;
    this.cooldown = alea(0.6, 1.6);
    this.P = GARDE_E.P.clone(); this.D = GARDE_E.D.clone(); this.T = new THREE.Vector3(1, 0, 0);
    this.depart = { P: GARDE_E.P.clone(), D: GARDE_E.D.clone() };
    this.phase = Math.random() * 6; this.sensCercle = Math.random() < 0.5 ? 1 : -1;
    this.reaction = new THREE.Vector3(); this.flash = 0; this.signal = 0;
    this.vy = 0; this.y = 0;
    this.etourdi = 0; this.gardeBrisee = 0; this.froid = 0;
    this.degatsMult = opts.degatsMult || 1;
    this.base = new THREE.Vector3(); this.pointe = new THREE.Vector3();
    this._poser(0);
    this._preparerApparition();
  }

  // ----------------------------------------------------------- apparition : recomposition
  _preparerApparition() {
    this.sq.maj();
    this.assemblage = this.sq.pieces.map((p) => {
      const a = alea(0, 6.28), r = alea(0.6, 2.2);
      const monde = new THREE.Vector3(this.pos.x + Math.cos(a) * r, 0.06, this.pos.z + Math.sin(a) * r);
      const local = p.objet.parent.worldToLocal(monde.clone());
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(alea(-3, 3), alea(-3, 3), alea(-3, 3)));
      return { p, depart: local, qd: q, delai: alea(0, 0.45) };
    });
    for (const a of this.assemblage) { a.p.objet.position.copy(a.depart); a.p.objet.quaternion.copy(a.qd); }
    if (this.sq.armeMesh) this.sq.arme.visible = false;
    if (this.sq.bouclier) this.sq.bouclier.visible = false;
    this.sq.interieur.emissiveIntensity = 0;
  }
  _apparition(dt) {
    const J = this.jeu;
    const duree = 1.15;
    for (const a of this.assemblage) {
      const k = sat((this.tEtat - a.delai) / (duree - 0.45));
      const e = ease.inOutQuad(k);
      a.p.objet.position.copy(a.depart).multiplyScalar(1 - e);
      a.p.objet.position.y += Math.sin(k * Math.PI) * 0.6 * this.sq.s;
      a.p.objet.quaternion.copy(a.qd).slerp(_q0, e);
      if (k > 0 && k < 1 && Math.random() < 0.25) { a.p.objet.getWorldPosition(_v); J.particules.braises(_v, 1, 0.05, 0.5); }
    }
    this.sq.interieur.emissiveIntensity = sat((this.tEtat - 0.7) / 0.4) * this.sq.interieur.userData.base;
    if (this.tEtat >= duree) {
      for (const a of this.assemblage) { a.p.objet.position.set(0, 0, 0); a.p.objet.quaternion.identity(); }
      this.assemblage = null;
      if (this.sq.armeMesh) this.sq.arme.visible = true;
      if (this.sq.bouclier) this.sq.bouclier.visible = true;
      this.changer('approche');
      J.particules.braises(_v.copy(this.pos).setY(1.3), 10, 0.4, 1.2);
      J.lumieres.flash(_v, this.sq.o.braise, 12, 0.3, 6);
    }
  }

  changer(e) { this.etat = e; this.tEtat = 0; }

  // ----------------------------------------------------------- IA
  maj(dt) {
    const J = this.jeu, joueur = J.joueur;
    this.t += dt; this.tEtat += dt;
    this.flash = Math.max(0, this.flash - dt * 7);
    this.froid = Math.max(0, this.froid - dt * 0.25);
    this.cooldown -= dt;
    if (this.etat === 'apparition') { this._apparition(dt); this._poser(dt); return; }
    if (!this.vivant) {
      // les pièces tombées perdent leur éclat et leurs fissures refroidissent
      const u = this.sq.metal.userData.u; u.uFlash.value = this.flash; u.uFelure.value = Math.max(0, u.uFelure.value - dt * 0.05);
      return;
    }
    // garde-fou : une armure à 0 PV ne reste jamais debout
    if (this.pv <= 0 && this.etat !== 'apparition') { J.combat.effondrer(this, _w.set(0, 0, 0), null, joueur); return; }
    if (this.brulure) {
      this.brulure.t -= dt; this.pv -= this.brulure.dps * dt;
      if (Math.random() < dt * 18) J.particules.flammeche(_v.copy(this.pos).setY(alea(0.4, 1.8) * this.sq.s), this.vel);
      if (this.brulure.t <= 0) this.brulure = null;
      if (this.pv <= 0) { J.combat.effondrer(this, _w.set(0, 0, 0), null, joueur); return; }
    }
    const dx = joueur.pos.x - this.pos.x, dz = joueur.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const capJ = Math.atan2(dx, dz);
    const T = this.type;
    const vitesse = T.vitesse * (this.froid > 0 ? 0.7 : 1);

    // air (projeté)
    if (this.y > 0 || this.vy > 0) {
      this.vy -= 22 * dt; this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0; const choc = -this.vy; this.vy = 0;
        if (choc > 6) { J.particules.poussiere(this.pos, 14, 0.6, 3); J.juice.secouer(0.15); J.combat.chuteLourde(this, choc); if (J.arene.eau(this.pos.x, this.pos.z) > 0.2) J.particules.eclabousse(this.pos, 24, 4); }
        if (this.etat === 'projete') this.changer('etourdi'), this.etourdi = 0.6;
      }
    }
    switch (this.etat) {
      case 'approche': case 'cercle': {
        const ideal = T.distance ? 8 : (T.portee || 2.2);
        let vx = 0, vz = 0;
        if (T.distance) {
          if (dist < 5) { vx = -dx / dist; vz = -dz / dist; }
          else if (dist > 10) { vx = dx / dist; vz = dz / dist; }
          else { vx = -dz / dist * this.sensCercle * 0.6; vz = dx / dist * this.sensCercle * 0.6; }
          if (this.cooldown <= 0 && dist < 13) return this._lancerEncensoir(joueur);
          if (dist < 2.4 && this.cooldown <= 0 && J.combat.demanderJeton(this)) return this._armer('taille');
        } else {
          const veutAttaquer = this.cooldown <= 0 && dist < ideal + 1.8;
          if (veutAttaquer && J.combat.demanderJeton(this)) {
            const choix = T.coups[Math.floor(Math.random() * T.coups.length)];
            return this._armer(choix);
          }
          if (dist > ideal + 1.2 || (this.etat === 'approche' && dist > ideal)) { vx = dx / dist; vz = dz / dist; this.etat = 'approche'; }
          else {
            this.etat = 'cercle';
            const r = 3.2 + (this.id % 3) * 0.6;
            const radial = (dist - r) * 0.8;
            vx = dx / dist * radial - dz / dist * this.sensCercle * 0.55;
            vz = dz / dist * radial + dx / dist * this.sensCercle * 0.55;
            if (Math.random() < dt * 0.3) this.sensCercle *= -1;
          }
        }
        const l = Math.hypot(vx, vz) || 1, k = Math.min(1, l);
        this.vel.x = damp(this.vel.x, vx / l * vitesse * k, 6, dt); this.vel.z = damp(this.vel.z, vz / l * vitesse * k, 6, dt);
        this.cap = dampAngle(this.cap, capJ, 7, dt);
        break;
      }
      case 'armement': {
        this.vel.x = damp(this.vel.x, 0, 8, dt); this.vel.z = damp(this.vel.z, 0, 8, dt);
        const c = this.coup;
        if (this.tCoup < c.armement * 0.72) this.cap = dampAngle(this.cap, capJ, 9, dt);
        this.signal = sat(this.tCoup / c.armement);
        this.tCoup += dt;
        if (this.tCoup >= c.armement) { this.changer('attaque'); this.aTouche = false; this.avanceRestante = c.avance; }
        break;
      }
      case 'attaque': {
        const c = this.coup; const avant = this.tCoup;
        this.tCoup += dt;
        const k = sat((this.tCoup - c.armement) / c.actif);
        const pas = Math.min(this.avanceRestante, c.avance * dt / c.actif);
        if (dist > this.rayon + joueur.rayon + 0.3 || c.ligne) { this.pos.x += Math.sin(this.cap) * pas; this.pos.z += Math.cos(this.cap) * pas; }
        this.avanceRestante -= pas;
        this.signal = 1 - k;
        if (!this.aTouche && k >= 0.35) { this.aTouche = true; J.combat.coupEnnemi(this, c); }
        if (this.tCoup >= c.armement + c.actif) this.changer('recup');
        break;
      }
      case 'recup': {
        const c = this.coup;
        this.tCoup += dt; this.signal = 0;
        this.vel.x = damp(this.vel.x, 0, 8, dt); this.vel.z = damp(this.vel.z, 0, 8, dt);
        if (this.tCoup >= c.duree) { this.coup = null; J.combat.rendreJeton(this); this.cooldown = alea(0.9, 2.2); this.changer('cercle'); }
        break;
      }
      case 'chancelle': case 'etourdi': case 'projete': {
        this.vel.x = damp(this.vel.x, 0, 5, dt); this.vel.z = damp(this.vel.z, 0, 5, dt);
        const duree = this.etat === 'chancelle' ? 0.55 : this.etat === 'projete' ? 99 : this.etourdi;
        if (this.tEtat > duree && this.y <= 0) { this.changer('cercle'); this.cooldown = alea(0.3, 1.0); this.posture = this.postureMax; }
        break;
      }
      case 'lancer': {
        this.vel.x = damp(this.vel.x, 0, 8, dt); this.vel.z = damp(this.vel.z, 0, 8, dt);
        this.cap = dampAngle(this.cap, capJ, 6, dt);
        this.signal = sat(this.tEtat / 0.6);
        if (this.tEtat > 0.6 && !this.lance) { this.lance = true; J.combat.projectileEncensoir(this, joueur); }
        if (this.tEtat > 1.0) { this.lance = false; this.cooldown = alea(3.5, 5); this.changer('cercle'); }
        break;
      }
    }
    this.gardeBrisee = Math.max(0, this.gardeBrisee - dt);
    // séparation entre armures
    for (const o of J.ennemis) {
      if (o === this || !o.vivant) continue;
      const ex = this.pos.x - o.pos.x, ez = this.pos.z - o.pos.z, d = Math.hypot(ex, ez), m = this.rayon + o.rayon + 0.15;
      if (d < m && d > 1e-4) { const p = (m - d) * 0.5; this.pos.x += ex / d * p; this.pos.z += ez / d * p; }
    }
    // ne pas traverser le joueur
    {
      const ex = this.pos.x - joueur.pos.x, ez = this.pos.z - joueur.pos.z, d = Math.hypot(ex, ez), m = this.rayon + joueur.rayon;
      if (d < m && d > 1e-4) { this.pos.x += ex / d * (m - d); this.pos.z += ez / d * (m - d); }
    }
    this.pos.addScaledVector(this.vel, dt);
    J.arene.contraindre(this.pos, this.rayon);
    this._poser(dt);
  }

  _armer(cle) {
    const c = COUPS_ENNEMIS[cle];
    this.coup = c; this.tCoup = 0; this.changer('armement');
    this.depart.P.copy(this.P); this.depart.D.copy(this.D);
    const J = this.jeu;
    // reflet sur l'arme : signal visuel du coup
    this.sq.lameMonde(this.base, this.pointe, this.type.arme === 'lance' ? 2.1 : 0.9);
    J.particules.lum.emettre({ x: this.pointe.x, y: this.pointe.y, z: this.pointe.z, vie: 0.22, taille: c.imparable ? 0.9 : 0.6, tailleFin: 0.05, r: c.imparable ? 1 : 0.7, g: c.imparable ? 0.15 : 0.85, b: c.imparable ? 0.08 : 1, intensite: 14 });
    if (c.ligne) J.combat.ligneAlerte(this, c.portee + c.avance * 0.6);
    return true;
  }
  _lancerEncensoir() { this.changer('lancer'); this.lance = false; return true; }

  /** Interrompt l'action en cours (coup reçu). */
  interrompre(etat, duree = 0.5) {
    if (this.coup) { this.coup = null; this.jeu.combat.rendreJeton(this); }
    this.changer(etat); if (etat === 'etourdi') this.etourdi = duree;
    this.signal = 0;
  }

  // ----------------------------------------------------------- pose procédurale
  _poser(dt) {
    const sq = this.sq, j = sq.j;
    const vit = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * (2 + vit * 1.6);
    const marche = sat(vit / 3.5);
    let flexion = 0.15, penche = marche * 0.12, torsion = 0;
    const etat = this.etat;
    if ((etat === 'armement' || etat === 'attaque' || etat === 'recup') && this.coup) {
      const r = evaluerCoup(this.coup, this.tCoup, this.depart, this.P, this.D, this.T);
      torsion = clamp(-Math.atan2(this.P.x, this.P.z) * 0.4, -0.7, 0.7);
      flexion = r.phase === 'armement' ? 0.25 : 0.45; penche = r.phase === 'actif' ? 0.3 : 0.1;
      if (etat === 'armement') { // tremblement d'anticipation
        this.P.x += (Math.random() - 0.5) * 0.01 * this.signal; this.P.y += (Math.random() - 0.5) * 0.01 * this.signal;
      }
    } else {
      const lent = etat === 'chancelle' || etat === 'etourdi' || etat === 'projete';
      if (!this.attaque) {
      const cible = lent ? { P: _w.set(-0.25, 0.85, 0.15), D: _u.set(0.3, -0.6, 0.7).normalize() } : GARDE_E;
      this.P.x = damp(this.P.x, cible.P.x, 10, dt); this.P.y = damp(this.P.y, cible.P.y, 10, dt); this.P.z = damp(this.P.z, cible.P.z, 10, dt);
      this.D.x = damp(this.D.x, cible.D.x, 9, dt); this.D.y = damp(this.D.y, cible.D.y, 9, dt); this.D.z = damp(this.D.z, cible.D.z, 9, dt); this.D.normalize();
      this.T.set(1, 0, 0);
      if (lent) { penche = -0.25 + Math.sin(this.t * 9) * 0.05; flexion = 0.4; }
      if (etat === 'lancer') { this.P.set(-0.3, 1.6 + this.signal * 0.4, -0.2 + this.signal * 0.6); this.D.set(0, -1, 0); }
      }
    }
    // réaction aux coups : ressort amorti
    this.reaction.multiplyScalar(Math.exp(-dt * 9));
    sq.racine.position.set(this.pos.x, this.y, this.pos.z);
    sq.racine.rotation.y = this.cap;
    j.bassin.position.y = (0.98 - flexion * 0.15 + Math.abs(Math.sin(this.phase)) * 0.03 * marche) * sq.s;
    j.bassin.rotation.set(penche * 0.3 + this.reaction.x * 0.3, Math.sin(this.phase) * 0.1 * marche, this.reaction.z * 0.3);
    j.torse.rotation.set(penche * 0.6 + this.reaction.x, torsion + this.reaction.y, this.reaction.z);
    j.tete.rotation.set(-penche * 0.5 - this.reaction.x * 0.5, -torsion * 0.5, Math.sin(this.t * 1.7 + this.id) * 0.05);
    if (etat === 'attaque' || etat === 'armement') sq.jambes(0, 0, flexion, -0.3, 0.3);
    else sq.jambes(this.phase, marche * 0.9, flexion * (1 - marche), 0, 0);
    sq.maj();
    sq.placerArme(this.P, this.D, this.T);
    sq.racine.updateMatrixWorld(true);
    const q = sq.racine.quaternion;
    const grip = _v.copy(this.P).applyMatrix4(sq.racine.matrixWorld);
    const axe = _w.copy(this.D).transformDirection(sq.racine.matrixWorld);
    if (this.assemblage) return;
    sq.ikBras('D', grip, axe, _u.set(-0.7, -0.6, -0.4).applyQuaternion(q));
    if (sq.bouclier) {
      const leve = etat === 'cercle' || etat === 'approche' || etat === 'armement';
      const bp = _v.set(0.18, leve ? 1.2 : 1.0, leve ? 0.42 : 0.3);
      sq.bouclier.position.copy(bp); sq.bouclier.rotation.set(0, leve ? -0.2 : -0.6, 0);
      const bpm = bp.clone().applyMatrix4(sq.racine.matrixWorld);
      sq.ikBras('G', bpm, _w.set(0, 1, 0).applyQuaternion(q), _u.set(0.8, -0.5, -0.3).applyQuaternion(q));
    } else {
      const libre = _v.set(0.32, 0.95 + Math.sin(this.phase) * 0.03, 0.12 - Math.sin(this.phase) * 0.1 * marche).applyMatrix4(sq.racine.matrixWorld);
      sq.ikBras('G', libre, _w.set(0, 0, 1).applyQuaternion(q), _u.set(0.8, -0.5, -0.3).applyQuaternion(q));
    }
    // matériaux : fêlures, flash, signal d'attaque
    const u = sq.metal.userData.u;
    u.uFelure.value = damp(u.uFelure.value, this.felures / 5, 10, dt);
    u.uFlash.value = this.flash; u.uFroid.value = sat(this.froid);
    const sig = this.signal;
    const imp = this.coup && this.coup.imparable;
    sq.interieur.emissiveIntensity = sq.interieur.userData.base * (1 + sig * 5) * (this.etat === 'etourdi' ? 0.3 + Math.random() * 0.3 : 1);
    if (sig > 0.05) sq.interieur.emissive.setRGB(lerp(sq.o.braise.r, imp ? 1 : 0.8, sig), lerp(sq.o.braise.g, imp ? 0.1 : 0.9, sig), lerp(sq.o.braise.b, imp ? 0.05 : 1, sig));
    else sq.interieur.emissive.copy(sq.o.braise);
    sq.lameMonde(this.base, this.pointe, this.type.arme === 'lance' ? 2.1 : 0.9);
  }

  supprimer() { this.jeu.rendu.scene.remove(this.sq.racine); }
}
const _q0 = new THREE.Quaternion();
