// Grimoire : tracer un signe avec la lame. Maintenir R (ou LB) : le temps ralentit, la souris (ou le stick droit)
// guide la pointe incandescente qui grave le signe dans l'air ; au relâchement le signe est lu et le sort part.
import * as THREE from 'three';
import { reconnaitre, SIGNES } from './signes.js';
import { contexteBase } from '../rpg/contexte.js';
import { alea, damp, dampAngle } from '../moteur/outils.js';

const ECHELLE = 0.0042;     // mètres par pixel de souris (au plus)
const DEMI = 0.85;           // le glyphe affiché tient dans ±0,85 m
const DUREE_MAX = 2.8;       // secondes réelles
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Grimoire {
  constructor(j) {
    this.j = j;
    this.actif = false;
    this.appris = new Set();
    this.points = []; this.monde = [];
    this.plume = { x: 0, y: 0 };
    this.centre = new THREE.Vector3(); this.droite = new THREE.Vector3(); this.haut = new THREE.Vector3();
    this.ruban = null; this.fin = null;
    this.couleur = new THREE.Color(1, 0.48, 0.16);
  }

  get J() { return this.j.jeu; }

  debuter() {
    const j = this.j, J = this.J;
    if (this.actif) return false;
    this.fin = null; // un nouveau signe efface le glyphe qui s'éteignait
    if (j.lameLancee) { J.hud && J.hud.refus('Il te faut ton arme pour tracer'); return false; }
    if (!this.appris.size) { J.hud && J.hud.refus('Aucun signe appris — trouve des pages de psautier'); return false; }
    if (j.chaleur < 8) { J.hud && J.hud.refus('Lame trop froide pour tracer un signe'); return false; }
    this.ruban = J.sorts.glyphe;
    this.actif = true; this.t = 0;
    j.etat = 'signe'; j.coup = null; j.avanceTotal = undefined; j.maintien = false;
    j.depart.P.copy(j.P); j.depart.D.copy(j.D);
    j.vel.multiplyScalar(0.2);
    J.trainee.couper();
    // plan du tracé : devant le joueur, face à la caméra
    const cam = J.rendu.camera;
    const yaw = J.cameraRig ? J.cameraRig.yaw : j.cap;
    j.cap = yaw;
    this.droite.set(-Math.cos(yaw), 0, Math.sin(yaw));
    this.haut.set(0, 1, 0);
    this.centre.set(j.pos.x + Math.sin(yaw) * 1.35, 1.5, j.pos.z + Math.cos(yaw) * 1.35);
    this.plume.x = 0; this.plume.y = 0;
    this.points = [{ x: 0, y: 0 }]; this.monde = [this.centre.clone()];
    this.couleur.setRGB(1, 0.48, 0.16);
    this.manette = J.entrees.mode === 'manette';
    J.hud && J.hud.grimoire && J.hud.grimoire(true, this.appris);
    J.juice.aberration(0.4);
    return true;
  }

  /** Lecture des entrées en temps réel (avant la simulation, qui est ralentie). */
  lireEntrees(E, dtR) {
    if (!this.actif) return;
    this.t += dtR;
    const J = this.J;
    J.juice.ralenti(0.12, 0.15);
    J.juice.desat = Math.max(J.juice.desat || 0, 0.35);
    let x = this.plume.x, y = this.plume.y;
    const sd = E.stickDroit;
    // manette : le stick pousse la plume (vitesse), le relâcher ne trace rien
    if (sd && Math.hypot(sd.x, sd.y) > 0.2) { this.manette = true; x += sd.x * 760 * dtR; y += sd.y * 760 * dtR; }
    else if (!this.manette) { const k = 1 / (E.sensibilite || 0.0022); x += E.axeCam.x * k; y += E.axeCam.y * k; }
    E.axeCam.x = E.axeCam.y = 0;
    this.plume.x = x; this.plume.y = y;
    const der = this.points[this.points.length - 1];
    const pas = Math.max(2, this.etendue() * 0.012);
    if (Math.hypot(x - der.x, y - der.y) > pas && this.points.length < 400) {
      this.points.push({ x, y });
      this._cadrer();
      const p = this.monde[this.monde.length - 1];
      J.particules.braises(p, 1, 0.02, 0.3);
      if (Math.random() < 0.5) J.particules.lum.emettre({ x: p.x, y: p.y, z: p.z, vx: alea(-0.3, 0.3), vy: alea(-0.2, 0.5), vz: alea(-0.3, 0.3), vie: alea(0.5, 1.2), taille: 0.012, etire: 0.01, frottement: 1, chaud: 0.85, intensite: 9 });
    }
    this.ruban.dessiner(this.monde, J.rendu.camera, this.couleur, 7, (u) => 0.5 + 0.5 * u);
    const relache = !E.maintenu('signe');
    if (relache || this.t > DUREE_MAX) this.terminer();
  }

  etendue() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of this.points) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    this.boite = { x0, x1, y0, y1 };
    return Math.max(x1 - x0, y1 - y0, 1);
  }
  /** Glyphe affiché : les points bruts (lus tels quels par la reconnaissance) recadrés dans ±0,85 m. */
  _cadrer() {
    const e = this.etendue(), b = this.boite;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const s = Math.min(ECHELLE, (DEMI * 2) / e);
    this.monde = this.points.map((p) => this.centre.clone().addScaledVector(this.droite, (p.x - cx) * s).addScaledVector(this.haut, -(p.y - cy) * s));
  }

  /** Pendant le tracé (temps de jeu) : le Porte-Braise se fige, lame dressée. */
  majJoueur(dt) {
    const j = this.j;
    j.vel.x = damp(j.vel.x, 0, 10, dt); j.vel.z = damp(j.vel.z, 0, 10, dt);
    if (!this.actif) j.etat = 'libre';
  }

  pose() {
    const j = this.j, sq = j.sq;
    // la pointe suit la plume : direction de la lame vers le dernier point, dans l'espace du personnage
    const cible = this.monde[this.monde.length - 1] || this.centre;
    sq.racine.updateMatrixWorld(true);
    _m.copy(sq.racine.matrixWorld).invert();
    const local = _v.copy(cible).applyMatrix4(_m);
    j.P.set(-0.05, 1.32, 0.42);
    j.D.copy(_w.subVectors(local, j.P)).normalize();
    j.T.set(1, 0, 0);
    return { flexion: 0.3, penche: 0.05, torsion: -this.plume.x * 0.0012 };
  }

  terminer() {
    const j = this.j, J = this.J;
    this.actif = false;
    J.hud && J.hud.grimoire && J.hud.grimoire(false);
    const res = this.points.length >= 6 ? reconnaitre(this.points, { tailleMin: 40 }) : null;
    const s = res && SIGNES[res.id];
    let ok = false, raison = 'Le signe s\'éteint';
    if (s && !this.appris.has(s.id)) raison = `${s.nom} : page du psautier manquante`;
    else if (s) {
      const ctx = contexteBase(j, 'signe-' + s.id);
      const cout = s.cout * ctx.cout * (j.stats.coutChaleur || 1) * (j.stats.coutSignes || 1);
      if (j.chaleur < cout) raison = `${s.sort} : il faut ${Math.round(cout)} de chaleur`;
      else {
        ok = true;
        j.chaleur -= cout;
        this.couleur.set(s.couleur);
        J.sorts.lancer(s.id, j, ctx);
        J.hud && J.hud.annonce(s.sort.toUpperCase(), 'eclat');
        J.juice.frameImpact(0.25, 1); J.juice.zoom(-3); J.juice.vibrer(0.4, 0.6, 180);
        j.gravures && j.gravures.surSigne && j.gravures.surSigne(s.id);
      }
    }
    if (!ok) J.hud && J.hud.refus(raison);
    // le glyphe s'embrase (réussi) ou tombe en cendres (raté)
    const pts = this.monde.map((p) => p.clone());
    const couleur = this.couleur.clone();
    this.fin = { t: 0, ok, pts, couleur, centre: this.centre.clone() };
    if (!ok) { for (const p of pts) if (Math.random() < 0.35) J.particules.cendres(p, _w.set(0, -0.3, 0), 1, 0.6); }
    else for (const p of pts) if (Math.random() < 0.3) J.particules.lum.emettre({ x: p.x, y: p.y, z: p.z, vx: alea(-1, 1), vy: alea(0, 2), vz: alea(-1, 1), vie: alea(0.3, 0.7), taille: 0.02, etire: 0.02, frottement: 1, r: couleur.r, g: couleur.g, b: couleur.b, intensite: 12 });
    if (ok) J.lumieres.flash(this.centre, couleur, 45, 0.3, 8);
    j.etat = 'libre';
    j.depart.P.copy(j.P); j.depart.D.copy(j.D);
  }

  /** Disparition du glyphe (temps réel). */
  maj(dtR) {
    const f = this.fin; if (!f) return;
    f.t += dtR;
    const D = f.ok ? 0.55 : 0.4;
    const k = f.t / D;
    if (k >= 1) { this.fin = null; this.ruban.cacher(); return; }
    if (f.ok) {
      // le signe gonfle et se dissout dans sa couleur
      const s = 1 + k * 0.35;
      const pts = f.pts.map((p) => p.clone().sub(f.centre).multiplyScalar(s).add(f.centre));
      this.ruban.dessiner(pts, this.J.rendu.camera, f.couleur, 18 * (1 - k) * (1 - k) + 0.5, () => 1 + k);
    } else {
      const pts = f.pts.map((p, i) => p.clone().setY(p.y - k * k * 0.6 * (0.5 + (i % 5) * 0.12)));
      this.ruban.dessiner(pts, this.J.rendu.camera, new THREE.Color(0.35, 0.3, 0.28), 2 * (1 - k), () => 1 - k * 0.6);
    }
  }

  annuler() {
    if (this.actif) { this.actif = false; this.J.hud && this.J.hud.grimoire && this.J.hud.grimoire(false); }
    this.fin = null; if (this.ruban) this.ruban.cacher();
    if (this.j.etat === 'signe') this.j.etat = 'libre';
  }
}
