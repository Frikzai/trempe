// Gardiens de strate. Chacun : une silhouette (armure géante + pièce signature), 3 à 4 attaques télégraphiées
// bâties sur des « dangers » au sol (anneaux de choc, lignes d'éruption, flaques de fonte, vagues), deux phases.
import * as THREE from 'three';
import { matTransparent } from '../rendu/rendu.js';
import { Ennemi } from './ennemi.js';
import { kit } from './kit.js';
import { alea, sat, damp, dampAngle, wrap, ease } from '../moteur/outils.js';
import { MRT_NEUTRE } from '../rendu/rendu.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ================================================================ dangers au sol (partagés)
export class Dangers {
  constructor(jeu) {
    this.jeu = jeu; this.liste = [];
    this.geoAnneau = new THREE.RingGeometry(0.92, 1, 96, 1); this.geoAnneau.rotateX(-Math.PI / 2);
    this.geoDisque = new THREE.CircleGeometry(1, 48); this.geoDisque.rotateX(-Math.PI / 2);
  }
  _mat(couleur, opacite = 0.8) {
    const m = matTransparent({ color: new THREE.Color(couleur).multiplyScalar(3), transparent: true, opacity: opacite, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    return m;
  }
  /** Anneau de choc qui s'étend : il faut l'esquiver (invincibilité) ou être hors de sa portée. */
  anneau(centre, { vitesse = 9, rMax = 16, degats = 20, largeur = 0.6, couleur = 0xff7a2a, source = null } = {}) {
    const m = new THREE.Mesh(this.geoAnneau, this._mat(couleur));
    m.position.set(centre.x, 0.05, centre.z); m.renderOrder = 6;
    this.jeu.rendu.scene.add(m);
    this.liste.push({ type: 'anneau', m, c: centre.clone(), r: 0.5, vitesse, rMax, degats, largeur, touche: false, source });
  }
  /** Zone qui va exploser après un délai (cercle qui se remplit). */
  explosion(centre, { rayon = 2.2, delai = 0.9, degats = 25, couleur = 0xff3a10, source = null, apres = null } = {}) {
    const bord = new THREE.Mesh(this.geoAnneau, this._mat(couleur, 0.9)); bord.position.set(centre.x, 0.05, centre.z); bord.scale.setScalar(rayon);
    const fond = new THREE.Mesh(this.geoDisque, this._mat(couleur, 0.25)); fond.position.set(centre.x, 0.04, centre.z); fond.scale.setScalar(0.01);
    this.jeu.rendu.scene.add(bord, fond);
    this.liste.push({ type: 'explosion', bord, fond, c: centre.clone(), rayon, delai, t: 0, degats, source, apres });
  }
  /** Flaque de métal en fusion : blesse tant qu'on s'y tient, mais chauffe la lame. */
  flaque(centre, { rayon = 1.8, duree = 8, dps = 18, source = null } = {}) {
    const m = new THREE.Mesh(this.geoDisque, this._mat(0xff5a10, 0.55)); m.position.set(centre.x, 0.03, centre.z); m.scale.setScalar(0.01);
    this.jeu.rendu.scene.add(m);
    this.liste.push({ type: 'flaque', m, c: centre.clone(), rayon, duree, t: 0, dps, source });
  }
  maj(dt) {
    const J = this.jeu, j = J.joueur;
    for (let i = this.liste.length - 1; i >= 0; i--) {
      const d = this.liste[i];
      const dj = j ? Math.hypot(j.pos.x - d.c.x, j.pos.z - d.c.z) : 99;
      if (d.type === 'anneau') {
        d.r += d.vitesse * dt;
        d.m.scale.setScalar(d.r); d.m.material.opacity = 0.85 * (1 - d.r / d.rMax);
        if (Math.random() < dt * 40) { const a = Math.random() * 6.28; J.particules.poussiere(_v.set(d.c.x + Math.cos(a) * d.r, 0, d.c.z + Math.sin(a) * d.r), 1, 0.1, 1.2); }
        if (!d.touche && j && !j.mort && Math.abs(dj - d.r) < d.largeur && j.pos.y < 0.3) { d.touche = true; j.recevoir(d.degats, d.source || { pos: d.c }, {}); }
        if (d.r >= d.rMax) { J.rendu.scene.remove(d.m); this.liste.splice(i, 1); }
      } else if (d.type === 'explosion') {
        d.t += dt; const k = sat(d.t / d.delai);
        d.fond.scale.setScalar(Math.max(0.01, d.rayon * k)); d.bord.material.opacity = 0.5 + 0.5 * Math.sin(d.t * 30);
        if (k >= 1) {
          J.rendu.scene.remove(d.bord, d.fond); this.liste.splice(i, 1);
          const p = _v.copy(d.c).setY(0.5);
          J.particules.etincelles(p, _w.set(0, 1, 0), 50, 10, 1, 0.6);
          for (let n = 0; n < 12; n++) J.particules.flammeche(_v.set(d.c.x + alea(-d.rayon, d.rayon) * 0.6, 0.2, d.c.z + alea(-d.rayon, d.rayon) * 0.6), _w.set(0, 2, 0));
          J.particules.vapeur(_v.copy(d.c).setY(0.2), 6, d.rayon * 0.5, 2, 0.5, 1);
          J.distorsions.onde(_v.copy(d.c).setY(0.6), d.rayon * 1.4, 1, 0.35, 0.1);
          J.marques.fissure(d.c, d.rayon * 1.2, 1, 3);
          J.lumieres.flash(_v.copy(d.c).setY(1), new THREE.Color(1, 0.35, 0.1), 40, 0.3, d.rayon * 3);
          J.juice.secouer(0.12);
          if (j && !j.mort && dj < d.rayon + j.rayon) j.recevoir(d.degats, d.source || { pos: d.c }, {});
          if (d.apres) d.apres(d.c);
        }
      } else if (d.type === 'flaque') {
        d.t += dt; const k = Math.min(1, d.t / 0.4) * (d.t > d.duree - 1 ? Math.max(0, d.duree - d.t) : 1);
        d.m.scale.setScalar(Math.max(0.01, d.rayon * k)); d.m.material.opacity = 0.55 * k;
        if (Math.random() < dt * 8) J.particules.flammeche(_v.set(d.c.x + alea(-1, 1) * d.rayon * 0.6, 0.05, d.c.z + alea(-1, 1) * d.rayon * 0.6), _w.set(0, 1.5, 0));
        if (j && !j.mort && dj < d.rayon * k) {
          d.tick = (d.tick || 0) - dt;
          j.chauffer(14 * dt);
          if (d.tick <= 0) { d.tick = 0.5; j.pv -= d.dps * 0.5; J.juice.sang = Math.max(J.juice.sang, 0.4); if (j.pv <= 0) { j.pv = 0; j.mourir(); } }
        }
        if (d.t >= d.duree) { J.rendu.scene.remove(d.m); this.liste.splice(i, 1); }
      }
    }
  }
  vider() { for (const d of this.liste) { for (const k of ['m', 'bord', 'fond']) if (d[k]) this.jeu.rendu.scene.remove(d[k]); } this.liste = []; }
}

// ================================================================ gardien générique
const INFOS = [
  { nom: 'Le Bourdon', titre: 'la cloche qui sonne le glas', type: 'rempart', echelle: 2.1, pv: 14, coul: 0x8a7050, braise: new THREE.Color(1, 0.55, 0.15) },
  { nom: "L'Écluse", titre: 'gardienne des eaux montantes', type: 'rempart', echelle: 2.0, pv: 18, coul: 0x5a6a6a, braise: new THREE.Color(0.35, 0.7, 1.0) },
  { nom: 'Le Chapitre', titre: 'trois voix, un seul souffle', type: 'creux', echelle: 1.45, pv: 7, coul: 0x9a8a70, braise: new THREE.Color(0.85, 0.35, 1.0) },
  { nom: 'Le Fondeur', titre: 'armure de métal liquide', type: 'creux', echelle: 2.2, pv: 26, coul: 0x5a4038, braise: new THREE.Color(1, 0.32, 0.05) },
  { nom: 'La Forge Éteinte', titre: 'le cœur froid de Sainte-Ondine', type: 'rempart', echelle: 2.5, pv: 36, coul: 0x3a3634, braise: new THREE.Color(0.6, 0.75, 1.0) },
];

class Gardien extends Ennemi {
  constructor(jeu, strate, x, z, opts = {}) {
    const I = INFOS[strate % INFOS.length];
    super(jeu, I.type, x, z, { echelle: opts.echelle || I.echelle, pvMult: (opts.pvMult || I.pv) * (1 + (opts.niveau || 0) * 0.2), degatsMult: 1.4 + strate * 0.25, elite: false,
      surcharge: { nom: I.nom, vitesse: 2.6, scories: 80, couleur: I.coul, coups: ['taille', 'fracas'] } });
    this.boss = true; this.nom = I.nom; this.titre = I.titre; this.strate = strate;
    this.sq.interieur.emissive.copy(I.braise); this.sq.o.braise = I.braise.clone();
    this.phase2 = false; this.attaque = null; this.tAttaque = 0; this.repit = 2.2;
    this.posture = this.postureMax = 260 + strate * 60;
    this.chanceler = () => { this.interrompre('etourdi', 2.2); this.jeu.hud.annonce('GARDIEN ÉBRANLÉ', 'petit'); this.jeu.juice.ralenti(0.6, 0.3); };
  }
  maj(dt) {
    if (this.etat === 'apparition' || !this.vivant) return super.maj(dt);
    const J = this.jeu, j = J.joueur;
    this._dt = dt;
    if (!this.phase2 && this.pv < this.pvMax * 0.5) { this.phase2 = true; this.entrerPhase2(); }
    if (this.attaque) {
      this.tAttaque += dt;
      this.vel.x = damp(this.vel.x, 0, 6, dt); this.vel.z = damp(this.vel.z, 0, 6, dt);
      const fini = this.attaque.maj(this, this.tAttaque, dt);
      this.pos.addScaledVector(this.vel, dt); J.arene.contraindre(this.pos, this.rayon);
      this._poser(dt);
      if (fini) { this.attaque = null; this.repit = alea(1.0, 2.0) * (this.phase2 ? 0.6 : 1); this.changer('cercle'); }
      return;
    }
    if (this.etat === 'etourdi' || this.etat === 'chancelle') return super.maj(dt);
    this.repit -= dt;
    if (this.repit <= 0) {
      const d = Math.hypot(j.pos.x - this.pos.x, j.pos.z - this.pos.z);
      const choix = this.attaques().filter((a) => !a.portee || d < a.portee);
      if (choix.length) {
        const tot = choix.reduce((s, a) => s + a.poids, 0); let r = Math.random() * tot;
        this.attaque = choix.find((a) => (r -= a.poids) <= 0) || choix[0];
        this.tAttaque = 0; this.changer('attaque-boss'); this.signal = 1;
        return;
      }
    }
    this.cooldown = 99; // pas d'attaques « normales »
    super.maj(dt);
  }
  entrerPhase2() {
    const J = this.jeu;
    J.hud.annonce(this.nom.toUpperCase(), 'boss'); J.hud.sousAnnonce('…se courrouce');
    J.juice.frameImpact(1, 1); J.juice.secouer(0.6);
    J.distorsions.onde(_v.copy(this.pos).setY(2), 8, 1.5, 0.6);
    this.sq.interieur.userData.base *= 1.8;
  }
  /** Pose générique pendant une attaque : arme levée selon la progression. */
  poseAttaque(k, haut = true) {
    this.P.set(-0.1, haut ? 1.4 + k * 0.6 : 1.0, haut ? 0.2 : 0.6);
    this.D.set(0, haut ? 1 : 0.2, haut ? 0.1 : 1).normalize();
  }
  _poser(dt) {
    if (this.attaque && this.attaque.pose) this.attaque.pose(this, this.tAttaque);
    super._poser(dt);
  }
}

// ---------------------------------------------------------------- attaques communes
const frappeAnneaux = (n, intervalle, vitesse, degats) => ({
  nom: 'glas', poids: 3,
  maj(b, t) {
    const J = b.jeu;
    if (t < 0.9) { b.signal = t / 0.9; return false; }
    for (let i = 0; i < n; i++) {
      const ti = 0.9 + i * intervalle;
      if (t - b._dt < ti && t >= ti) {
        J.dangers.anneau(b.pos, { vitesse, degats: degats * b.degatsMult, source: b, rMax: 18 });
        J.particules.poussiere(b.pos, 30, 1.5, 4); J.particules.etincelles(_v.copy(b.pos).setY(0.2), _w.set(0, 1, 0), 60, 10, 0.8, 1.5);
        J.juice.secouer(0.4); J.distorsions.onde(_v.copy(b.pos).setY(0.5), 6, 1.2, 0.5, 0.08);
        J.marques.fissure(b.pos, 4, 0.8, 4); J.eclats.souffle(b.pos, 6, 8);
        b.reaction.x += 0.4;
      }
    }
    return t > 0.9 + n * intervalle + 0.8;
  },
  pose(b, t) { b.poseAttaque(Math.min(1, t / 0.9)); },
});
const lignesEruption = (nb, degats) => ({
  nom: 'eruptions', poids: 2,
  maj(b, t) {
    const J = b.jeu, j = J.joueur;
    if (!b._lignes && t > 0.6) {
      b._lignes = true;
      const base = Math.atan2(j.pos.x - b.pos.x, j.pos.z - b.pos.z);
      for (let l = 0; l < nb; l++) {
        const a = base + (l - (nb - 1) / 2) * 0.45;
        for (let i = 0; i < 9; i++) {
          const p = V(b.pos.x + Math.sin(a) * (2 + i * 1.6), 0, b.pos.z + Math.cos(a) * (2 + i * 1.6));
          if (Math.hypot(p.x, p.z) > J.arene.rayon - 0.5) break;
          J.dangers.explosion(p, { rayon: 1.3, delai: 0.55 + i * 0.09, degats: degats * b.degatsMult, source: b });
        }
      }
    }
    if (t > 2.2) { b._lignes = false; return true; }
    b.signal = Math.min(1, t / 0.6);
    return false;
  },
  pose(b, t) { b.poseAttaque(Math.min(1, t / 0.6), t < 0.6); },
});
const ruee = (degats) => ({
  nom: 'ruee', poids: 2, portee: 16,
  maj(b, t, dt) {
    const J = b.jeu, j = J.joueur;
    if (t < 0.7) { b.cap = dampAngle(b.cap, Math.atan2(j.pos.x - b.pos.x, j.pos.z - b.pos.z), 6, dt); b.signal = t / 0.7; if (!b._ligne) { b._ligne = true; } return false; }
    if (t < 1.25) {
      b.pos.x += Math.sin(b.cap) * 17 * dt; b.pos.z += Math.cos(b.cap) * 17 * dt;
      if (Math.random() < 0.5) J.particules.poussiere(b.pos, 2, 0.5, 2);
      const d = Math.hypot(j.pos.x - b.pos.x, j.pos.z - b.pos.z);
      if (d < b.rayon + 1 && !b._toucheRuee) { b._toucheRuee = true; j.recevoir(degats * b.degatsMult, b, {}); }
      return false;
    }
    b._ligne = false; b._toucheRuee = false;
    return t > 1.9;
  },
  pose(b, t) { b.P.set(0.3, 1.2, 0.8); b.D.set(0, 0.1, 1).normalize(); },
});
const invocation = (type, n) => ({
  nom: 'invocation', poids: 1.2,
  maj(b, t) {
    const J = b.jeu;
    if (!b._invoque && t > 0.8) {
      b._invoque = true;
      const vivants = J.ennemis.filter((e) => e.vivant && !e.boss).length;
      for (let i = 0; i < Math.max(0, n - vivants); i++) {
        const a = alea(0, 6.28), d = alea(4, 9);
        J.partie.plus(i * 0.2, () => J.ennemis.push(new Ennemi(J, type, Math.cos(a) * d, Math.sin(a) * d, { pvMult: 1 + J.partie.brasse * 0.06 })));
      }
      J.distorsions.onde(_v.copy(b.pos).setY(2), 7, 1, 0.5);
    }
    b.signal = Math.min(1, t / 0.8);
    if (t > 1.6) { b._invoque = false; return true; }
    return false;
  },
  pose(b, t) { b.poseAttaque(Math.min(1, t / 0.8)); },
});
const pluieFonte = (n, degats) => ({
  nom: 'fonte', poids: 2,
  maj(b, t) {
    const J = b.jeu, j = J.joueur;
    if (!b._fonte && t > 0.5) {
      b._fonte = true;
      for (let i = 0; i < n; i++) {
        const p = i === 0 ? V(j.pos.x + j.vel.x * 0.6, 0, j.pos.z + j.vel.z * 0.6) : V(j.pos.x + alea(-6, 6), 0, j.pos.z + alea(-6, 6));
        J.arene.contraindre(p, 1);
        J.dangers.explosion(p, { rayon: 1.7, delai: 0.9 + i * 0.12, degats: degats * b.degatsMult, source: b, apres: (c) => J.dangers.flaque(c, { rayon: 1.6, duree: 7, dps: 14 * b.degatsMult, source: b }) });
      }
    }
    b.signal = Math.min(1, t / 0.5);
    if (t > 1.8) { b._fonte = false; return true; }
    return false;
  },
  pose(b, t) { b.poseAttaque(Math.min(1, t / 0.5)); },
});
const corpsACorps = {
  nom: 'taille', poids: 3, portee: 4.5,
  maj(b, t, dt) {
    const J = b.jeu, j = J.joueur;
    if (t < 0.65) { b.cap = dampAngle(b.cap, Math.atan2(j.pos.x - b.pos.x, j.pos.z - b.pos.z), 5, dt); b.signal = t / 0.65; return false; }
    if (!b._frappe) {
      b._frappe = true;
      const p = V(b.pos.x + Math.sin(b.cap) * 2.6, 0, b.pos.z + Math.cos(b.cap) * 2.6);
      const d = Math.hypot(j.pos.x - p.x, j.pos.z - p.z);
      if (d < 2.6) j.recevoir(26 * b.degatsMult, b, { imparable: false });
      J.particules.poussiere(p, 20, 1, 3); J.particules.etincelles(_v.copy(p).setY(0.1), _w.set(0, 1, 0), 40, 8, 0.6);
      J.marques.fissure(p, 2.6, 0.7, 3); J.juice.secouer(0.35); J.eclats.souffle(p, 4, 6);
    }
    if (t > 1.4) { b._frappe = false; return true; }
    return false;
  },
  pose(b, t) { if (t < 0.65) b.poseAttaque(t / 0.65); else { b.P.set(0, 0.7, 1.0); b.D.set(0, -0.7, 0.7).normalize(); } },
};

// ---------------------------------------------------------------- les cinq gardiens
class Bourdon extends Gardien {
  constructor(J, x, z) {
    super(J, 0, x, z);
    // la cuirasse devient une cloche de bronze
    const cloche = this.sq.construire('cloche');
    cloche.scale.setScalar(0.3 * this.sq.s); cloche.position.y = 0.6 * this.sq.s;
    this.sq.j.torse.add(cloche);
    const torse = this.sq.pieces.find((p) => p.nom === 'torse'); if (torse) torse.objet.visible = false;
    this.cloche = cloche;
    cloche.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.ar = this.sq.ar; } });
  }
  attaques() { return this.phase2 ? [frappeAnneaux(3, 0.55, 10, 22), corpsACorps, ruee(24), lignesEruption(3, 20)] : [frappeAnneaux(1, 0.6, 8, 20), corpsACorps, ruee(20)]; }
}
class Ecluse extends Gardien {
  constructor(J, x, z) { super(J, 1, x, z); }
  entrerPhase2() { super.entrerPhase2(); this.jeu.arene.solMat.userData.u.uEau.value = 0.85; this.jeu.hud.sousAnnonce('Les eaux montent : la lame refroidit vite, mais chaque trempe est immense'); }
  attaques() { return [corpsACorps, ruee(22), invocation('noye', this.phase2 ? 6 : 4), lignesEruption(this.phase2 ? 3 : 2, 20)]; }
}
class Chapitre extends Gardien {
  constructor(J, x, z, rang = 0, pv = null) {
    super(J, 2, x, z, { pvMult: 7 });
    this.rang = rang;
    if (!pv) { this.pvCommun = { pv: this.pvMax * 3, max: this.pvMax * 3 }; } else this.pvCommun = pv;
    if (rang === 0) this.nom = 'Le Chapitre';
  }
  get pv() { return this.pvCommun ? this.pvCommun.pv : this._pv; }
  set pv(v) { if (this.pvCommun) this.pvCommun.pv = v; else this._pv = v; }
  get pvMax() { return this.pvCommun ? this.pvCommun.max : this._pvMax; }
  set pvMax(v) { if (this.pvCommun) this.pvCommun.max = v; else this._pvMax = v; }
  attaques() { return this.rang === 0 ? [corpsACorps, frappeAnneaux(this.phase2 ? 2 : 1, 0.5, 9, 18)] : this.rang === 1 ? [ruee(18), corpsACorps] : [lignesEruption(this.phase2 ? 2 : 1, 18), pluieFonte(3, 16)]; }
}
class Fondeur extends Gardien {
  constructor(J, x, z) { super(J, 3, x, z); }
  maj(dt) {
    super.maj(dt);
    // il laisse des flaques de fonte sur son passage
    this._trace = (this._trace || 0) - dt;
    if (this.vivant && this.etat !== 'apparition' && this._trace <= 0 && Math.hypot(this.vel.x, this.vel.z) > 0.6) { this._trace = 1.4; this.jeu.dangers.flaque(this.pos, { rayon: 1.3, duree: 6, dps: 10 * this.degatsMult, source: this }); }
  }
  attaques() { return [corpsACorps, pluieFonte(this.phase2 ? 7 : 4, 22), lignesEruption(this.phase2 ? 3 : 1, 22), ruee(24)]; }
}
class ForgeEteinte extends Gardien {
  constructor(J, x, z) { super(J, 4, x, z); }
  attaques() {
    return this.phase2
      ? [frappeAnneaux(3, 0.45, 11, 26), pluieFonte(6, 24), lignesEruption(3, 24), invocation('rempart', 3), corpsACorps]
      : [frappeAnneaux(2, 0.6, 9, 22), lignesEruption(2, 22), corpsACorps, ruee(24)];
  }
}

export function creerBoss(jeu, strate) {
  const x = 0, z = 8;
  let b;
  switch (strate % 5) {
    case 0: b = new Bourdon(jeu, x, z); break;
    case 1: b = new Ecluse(jeu, x, z); break;
    case 2: {
      b = new Chapitre(jeu, 0, 8, 0);
      const pv = b.pvCommun;
      jeu.partie.plus(0.4, () => { const c1 = new Chapitre(jeu, -4, 6, 1, pv); c1.nom = 'Le Chapitre'; jeu.ennemis.push(c1); });
      jeu.partie.plus(0.8, () => { const c2 = new Chapitre(jeu, 4, 6, 2, pv); c2.nom = 'Le Chapitre'; jeu.ennemis.push(c2); });
      break;
    }
    case 3: b = new Fondeur(jeu, x, z); break;
    default: b = new ForgeEteinte(jeu, x, z);
  }
  return b;
}
