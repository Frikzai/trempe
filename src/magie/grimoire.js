// Grimoire : les sorts se lancent d'un seul appui, depuis n'importe quel bouton de la barre d'actions. Visée automatique sur l'armure la plus
// pertinente dans la direction de la caméra, courte incantation (on peut bouger), annulable par l'esquive.
import * as THREE from 'three';
import { SORTS, sortsAppris } from './livre.js';
import { contexteBase } from '../rpg/contexte.js';
import { COMPETENCES_ACTIVES } from '../acteurs/competences.js';
import { damp, ease, sat } from '../moteur/outils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Grimoire {
  constructor(j) {
    this.j = j;
    this.appris = sortsAppris([]);
    this.actif = false; // compat : plus de tracé
  }
  get J() { return this.j.jeu; }
  configurer(appris) { this.appris = sortsAppris(appris); }

  /** Coût effectif (chaleur) d'un sort. */
  cout(s) {
    const j = this.j, ctx = contexteBase(j, 'sort-' + s.id);
    return s.ultime ? s.min : s.cout * ctx.cout * (j.stats.coutChaleur || 1) * (j.stats.coutSignes || 1);
  }
  etat(id) {
    const s = SORTS[id]; if (!s || !this.appris.has(id)) return { ok: false };
    const rch = this.j.recharges['sort:' + s.id] || 0;
    const cout = this.cout(s);
    return { s, rch, cout, ok: rch <= 0 && this.j.chaleur >= cout };
  }

  /** Lance un sort appris. */
  lancerSort(id) {
    const j = this.j, J = this.J;
    const { s, rch, cout } = this.etat(id);
    if (!s) return false;
    if (j.lameLancee && s.pose !== 'sol') { J.hud && J.hud.refus('Il te faut ton arme'); return false; }
    if (rch > 0) {
      // presque prêt : on le garde en file, il partira tout seul dans un instant
      if (rch <= 0.4) { this.file = { id, t: performance.now() / 1000 + rch, fin: performance.now() / 1000 + rch + 0.5 }; return false; }
      J.hud && J.hud.refus(`${s.nom} : ${rch.toFixed(1)} s`); return false;
    }
    if (j.chaleur < cout) { J.hud && J.hud.refus(s.ultime ? `${s.nom} : il faut ${s.min} de chaleur` : 'Pas assez de chaleur'); return false; }
    // visée : armure verrouillée, sinon la meilleure dans l'axe de la caméra, sinon droit devant
    const cible = j.cible && j.cible.vivant ? j.cible : J.combat.meilleureCible(j.pos, j.entreeForce > 0.1 ? j.entreeDir : j.dirCamera, j.cap, 20, 0.55);
    j.cap = cible ? j._capVers(cible.pos) : (j.entreeForce > 0.1 ? Math.atan2(j.entreeDir.x, j.entreeDir.z) : j.camYaw ?? j.cap);
    const ctx = contexteBase(j, 'sort-' + s.id);
    if (!s.ultime) j.chaleur -= cout;
    j.recharges['sort:' + s.id] = s.recharge;
    j.coup = null; j.avanceTotal = undefined; j.maintien = false;
    j.depart.P.copy(j.P); j.depart.D.copy(j.D);
    j.etatCompetence = { id: 'incantation', t: 0, sort: s, lance: false, ctx, cible, duree: s.incant + (s.ultime ? 0.35 : 0.14) };
    j.etat = 'competence';
    J.trainee.couper();
    return true;
  }

  /** Sort en file d'attente (pressé juste avant la fin de sa recharge) : on le lance s'il est prêt. */
  tenterFile() {
    const f = this.file; if (!f) return false;
    const t = performance.now() / 1000;
    if (t > f.fin) { this.file = null; return false; }
    if (t < f.t) return false;
    this.file = null;
    return this.lancerSort(f.id);
  }
  annuler() { this.file = null; }
  maj() {}
  lireEntrees() {}
}

/** Courte incantation : la lame se lève ou pointe, le sort part, on garde la mobilité. */
export const incantation = {
  maj(j, dt, E) {
    const s = j.etatCompetence, J = j.jeu;
    s.t += dt;
    // on peut se déplacer pendant l'incantation (plus lentement)
    const dir = j.entreeDir || V(0, 0, 0), vmax = j.stats.vitesse * 0.55 * (j.entreeForce || 0);
    j.vel.x = damp(j.vel.x, dir.x * vmax, 10, dt); j.vel.z = damp(j.vel.z, dir.z * vmax, 10, dt);
    if (!s.lance && s.t >= s.sort.incant) {
      s.lance = true;
      if (s.cible && s.cible.vivant) j.cap = j._capVers(s.cible.pos);
      J.sorts.lancer(s.sort.id, j, s.ctx);
      J.juice.zoom(s.sort.ultime ? -5 : -1.2); J.juice.vibrer(0.25, s.sort.ultime ? 0.8 : 0.3, s.sort.ultime ? 260 : 90);
      if (s.sort.ultime) J.hud && J.hud.annonce(s.sort.nom.toUpperCase(), 'eclat');
    }
    return s.t >= s.duree;
  },
  pose(j) {
    const s = j.etatCompetence, k = ease.outCubic(sat(s.t / Math.max(0.05, s.sort.incant)));
    const P = s.sort.pose === 'ciel' ? V(-0.05, 1.85, 0.2) : s.sort.pose === 'sol' ? V(0, 0.9, 0.55) : V(-0.04, 1.3, 0.62);
    const D = s.sort.pose === 'ciel' ? V(0, 1, 0.15).normalize() : s.sort.pose === 'sol' ? V(0, -1, 0.25).normalize() : V(0, 0.08, 1).normalize();
    j.P.lerpVectors(j.depart.P, P, k); j.D.lerpVectors(j.depart.D, D, k).normalize(); j.T.set(1, 0, 0);
    return { flexion: s.sort.pose === 'sol' ? 0.6 : 0.25, penche: s.sort.pose === 'ciel' ? -0.15 : 0.2 };
  },
};
COMPETENCES_ACTIVES.incantation = incantation;
