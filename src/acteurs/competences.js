// Compétences actives du Porte-Braise (au-delà du combo, du marteau et de la trempe) :
// Ancre (lancer + ruée), Tourbillon de braise (canalisation), Onde de fonte, Cri de forge, Pluie d'éclats, Pas de cendre.
// Chaque compétence : debut(j, ctx) → état, maj(j, dt, E) → vrai quand terminée, pose(j) → arme et corps.
import * as THREE from 'three';
import { GARDE } from '../combat/coups.js';
import { ease, sat, damp, dampAngle, alea, corpsNoir } from '../moteur/outils.js';
import { kit } from './kit.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function avant(j) { return V(Math.sin(j.cap), 0, Math.cos(j.cap)); }

// ==================================================================== ANCRE
export const ancre = {
  /** Premier appui : lancer. Second appui (lame plantée) : ruée. */
  debut(j, ctx) {
    const J = j.jeu;
    if (j.lameLancee && j.lameLancee.plantee) return ruee.debut(j, ctx);
    if (j.lameLancee) return false;
    const cible = J.combat.meilleureCible(j.pos, j.entreeForce > 0.1 ? j.entreeDir : j.dirCamera, j.cap, 14, 0.45);
    if (cible) j.cap = j._capVers(cible.pos);
    j.etatCompetence = { id: 'ancre', t: 0, lance: false, ctx };
    j.vel.multiplyScalar(0.3);
    return true;
  },
  maj(j, dt) {
    const s = j.etatCompetence; s.t += dt * j.ctxVitesse();
    if (!s.lance && s.t > 0.14) {
      s.lance = true;
      const J = j.jeu, sq = j.sq;
      sq.racine.updateMatrixWorld(true);
      const dir = avant(j); dir.y = 0.02;
      J.rendu.scene.attach(sq.arme);
      j.lameLancee = { pos: sq.arme.position.clone(), vel: dir.multiplyScalar(26), t: 0, plantee: false, cible: null, offset: null, touches: new Set(), ctx: s.ctx, retour: false, harpon: s.ctx.art === 'harpon' };
      if (j.lameLancee.harpon) j.lameLancee.vel.multiplyScalar(1.15);
      J.juice.secouer(0.1); J.juice.zoom(-1.5);
      J.trainee.couper();
    }
    return s.t > 0.32;
  },
  pose(j) {
    const s = j.etatCompetence, k = ease.outCubic(sat(s.t / 0.14));
    j.P.lerpVectors(j.depart.P, V(-0.25, 1.65, -0.1), k);
    j.D.lerpVectors(j.depart.D, V(0, 0.3, -1).normalize(), k).normalize();
    if (s.lance) { j.P.set(-0.1, 1.3, 0.6); }
    j.T.set(1, 0, 0);
    return { flexion: 0.3, penche: s.lance ? 0.35 : -0.15, torsion: s.lance ? 0.3 : -0.5 };
  },
};

/** Vol de la lame lancée (appelé chaque pas par le joueur). */
export function majLameLancee(j, dt) {
  const L = j.lameLancee; if (!L) return;
  const J = j.jeu, arme = j.sq.arme;
  L.t += dt;
  if (L.retour) {
    // la lame revient seule vers la main
    const main = _v.copy(j.pos).setY(1.1);
    const d = _w.subVectors(main, L.pos); const dist = d.length();
    L.pos.addScaledVector(d.normalize(), Math.min(dist, 30 * dt));
    arme.position.copy(L.pos); arme.rotateX(dt * 22);
    if (dist < 0.6) rendreLame(j);
    return;
  }
  if (L.plantee) {
    if (L.cible) {
      if (!L.cible.vivant) { L.cible = null; L.pos.y = 0.05; arme.quaternion.setFromUnitVectors(V(0, 1, 0), V(0.2, -1, 0.1).normalize()); }
      else { L.pos.copy(L.cible.pos).add(L.offset); arme.position.copy(L.pos); }
    }
    if (L.harpon && !L.geyser) geyserHarpon(j, L);
    if (L.t > 7) L.retour = true;
    // braise qui fume sur la lame plantée
    if (Math.random() < dt * 12) J.particules.braises(arme.getWorldPosition(_v), 1, 0.05, 0.4);
    return;
  }
  const avantPos = L.pos.clone();
  L.vel.y -= 4 * dt;
  L.pos.addScaledVector(L.vel, dt);
  arme.position.copy(L.pos);
  // la lame tournoie pointe en avant
  arme.quaternion.setFromUnitVectors(V(0, 1, 0), _w.copy(L.vel).normalize());
  arme.rotateY(L.t * 30);
  J.trainee.ajouter(_u.copy(L.pos).addScaledVector(_w.copy(L.vel).normalize(), -0.3), L.pos, 0.6);
  // impact ennemi
  for (const e of J.ennemis) {
    if (!e.vivant || e.etat === 'apparition' || L.touches.has(e.id)) continue;
    const dx = L.pos.x - e.pos.x, dz = L.pos.z - e.pos.z;
    if (dx * dx + dz * dz < (e.rayon + 0.3) ** 2 && L.pos.y < e.y + e.hauteur) {
      L.touches.add(e.id);
      J.combat.frapper(e, { degats: 16, felures: 1, dir: _w.copy(L.vel).setY(0).normalize().clone(), recul: 2, poids: 0.55, ctx: L.ctx, point: L.pos.clone(), cle: 'ancre' });
      if (e.vivant) { L.plantee = true; L.cible = e; L.offset = L.pos.clone().sub(e.pos); L.t = 0; J.juice.arret(0.06); return; }
    }
  }
  // sol / portée / murs
  const r = Math.hypot(L.pos.x, L.pos.z);
  if (L.pos.y < 0.25 || L.t > 0.6 || (J.arene && r > J.arene.rayon)) {
    L.plantee = true; L.t = 0;
    L.pos.y = Math.max(0.35, L.pos.y);
    if (J.arene && r > J.arene.rayon) { L.pos.x *= J.arene.rayon / r; L.pos.z *= J.arene.rayon / r; }
    arme.position.copy(L.pos);
    arme.quaternion.setFromUnitVectors(V(0, 1, 0), _w.set(L.vel.x, -Math.abs(L.vel.length()) * 0.8, L.vel.z).normalize().negate());
    J.particules.etincelles(_v.copy(L.pos).setY(0.05), _w.set(0, 1, 0), 30, 6, j.h);
    J.particules.poussiere(_v.copy(L.pos).setY(0), 8, 0.2, 2);
    J.marques.fissure(L.pos, 1.2, Math.max(0.3, j.h), 2);
  }
}

/** Le harpon planté fait jaillir un geyser et creuse une flaque autour de lui. */
function geyserHarpon(j, L) {
  const J = j.jeu; L.geyser = true;
  const p = L.pos.clone().setY(0.05);
  if (J.arene && J.arene.ajouterFlaque) J.arene.ajouterFlaque(p.x, p.z, 2.4, 14);
  J.particules.eclabousse(p, 70, 7);
  J.particules.vapeur(p.clone().setY(0.3), 14, 0.6, 3, 0.8, 0.9);
  for (let i = 0; i < 26; i++) J.particules.lum.emettre({ x: p.x + (Math.random() - 0.5) * 0.4, y: 0.2, z: p.z + (Math.random() - 0.5) * 0.4, vx: (Math.random() - 0.5) * 2, vy: 7 + Math.random() * 6, vz: (Math.random() - 0.5) * 2, vie: 0.9, taille: 0.04, tailleFin: 0.015, etire: 0.06, chaud: 0, intensite: 3 });
  J.distorsions.onde(p.clone().setY(0.6), 3.2, 1.2, 0.45, 0.12);
  J.lumieres.flash(p.clone().setY(1), new THREE.Color(0.5, 0.75, 1), 35, 0.3, 8);
  J.combat.frapperZone(p.clone().setY(0.7), 2.4 * (j.stats.zone || 1), { degats: 12, felures: 1, recul: 3, poids: 0.4, ctx: L.ctx, cle: 'harpon', discret: true, projeter: 5 });
  J.juice.secouer(0.2);
}

export function rendreLame(j) {
  const sq = j.sq;
  sq.racine.attach(sq.arme);
  j.lameLancee = null;
  j.jeu.particules.braises(j.pointe, 6, 0.2, 1);
}

// ==================================================================== RUÉE (second appui de l'Ancre)
const ruee = {
  debut(j, ctx) {
    const L = j.lameLancee; const J = j.jeu;
    const cible = L.pos.clone().setY(0);
    const d = cible.clone().sub(j.pos); const dist = d.length();
    j.cap = Math.atan2(d.x, d.z);
    j.etatCompetence = { id: 'ruee', t: 0, depart: j.pos.clone(), arrivee: cible.addScaledVector(d.normalize(), -0.7), duree: Math.max(0.12, dist / 34), touches: new Set(), ctx, fantome: 0 };
    J.juice.flouRadial(0.6); J.juice.zoom(-5); J.juice.aberration(0.8);
    j.invincible = Math.max(j.invincible, 0.35);
    return true;
  },
};
export const rueeMaj = (j, dt) => {
  const s = j.etatCompetence, J = j.jeu;
  s.t += dt;
  const k = ease.inOutQuad(sat(s.t / s.duree));
  const avantPos = j.pos.clone();
  j.pos.lerpVectors(s.depart, s.arrivee, k);
  j.vel.set(0, 0, 0);
  s.fantome -= dt;
  if (s.fantome <= 0) { s.fantome = 0.025; J.fantomes.capturer(j.sq.racine, new THREE.Color(1, 0.55, 0.2), 0.3); }
  // tranche tout sur la ligne
  for (const e of J.ennemis) {
    if (!e.vivant || s.touches.has(e.id) || e.etat === 'apparition') continue;
    const dx = e.pos.x - j.pos.x, dz = e.pos.z - j.pos.z;
    if (dx * dx + dz * dz < (e.rayon + 0.9) ** 2) {
      s.touches.add(e.id);
      J.combat.frapper(e, { degats: 22, felures: 1, dir: avant(j), recul: 4, poids: 0.7, ctx: s.ctx, point: _v.copy(e.pos).setY(1.2).clone(), cle: 'ruee' });
    }
  }
  if (s.t >= s.duree) {
    rendreLame(j);
    J.particules.etincelles(_v.copy(j.pos).setY(0.8), avant(j), 50, 9, j.h);
    J.distorsions.onde(_v.copy(j.pos).setY(1), 2.5, 0.8, 0.3);
    J.juice.secouer(0.3);
    return true;
  }
  return false;
};

// ==================================================================== TOURBILLON (canalisation)
export const tourbillon = {
  debut(j, ctx, slot) {
    if (j.chaleur < 5) { j.jeu.hud && j.jeu.hud.refus('Pas assez de chaleur'); return false; }
    j.etatCompetence = { id: 'tourbillon', t: 0, angle: 0, tick: 0, ctx, slot };
    return true;
  },
  maj(j, dt, E) {
    const s = j.etatCompetence, J = j.jeu;
    s.t += dt;
    const cout = 18 * s.ctx.cout * j.stats.coutChaleur;
    j.chaleur = Math.max(0, j.chaleur - cout * dt);
    j.graceChaleur = 0;
    const vitesseRot = 15 * (1 + (s.ctx.vitesse - 1));
    s.angle += dt * vitesseRot;
    // déplacement ralenti pendant la rotation
    const dir = j.entreeDir || V(0, 0, 0);
    const vmax = j.stats.vitesse * 0.6 * (j.entreeForce || 0);
    j.vel.x = damp(j.vel.x, dir.x * vmax, 8, dt); j.vel.z = damp(j.vel.z, dir.z * vmax, 8, dt);
    // coups réguliers
    s.tick -= dt;
    const R = 2.3 * s.ctx.zone * j.stats.zone;
    if (s.tick <= 0) {
      s.tick = 0.22;
      J.combat.frapperZone(_v.copy(j.pos).setY(1.1), R, { degats: 9, felures: 0.5, recul: 2.5, poids: 0.35, ctx: s.ctx, cle: 'tourbillon', source: j });
      J.distorsions.onde(_v.copy(j.pos).setY(1.1), R * 1.1, 0.35, 0.22, 0.2);
    }
    if (Math.random() < dt * 30) J.particules.braises(j.pointe, 1, 0.05, 0.8);
    J.trainee.ajouter(j.base, j.pointe, 0.4 + j.h * 0.8);
    const tient = E.maintenu('art') || E.maintenu('tourbillon');
    return !tient || j.chaleur <= 0.5;
  },
  pose(j) {
    const s = j.etatCompetence;
    j.P.set(0.0, 1.15, 0.5); j.D.set(0, 0.05, 1).normalize(); j.T.set(1, 0, 0);
    j.rotationCoup = s.angle;
    return { flexion: 0.45, penche: 0.15, torsion: 0, tourne: s.angle };
  },
};

// ==================================================================== ONDE DE FONTE
export const onde = {
  debut(j, ctx) {
    const J = j.jeu;
    const c = J.combat.meilleureCible(j.pos, j.entreeForce > 0.1 ? j.entreeDir : j.dirCamera, j.cap, 9, 0.6);
    if (c) j.cap = j._capVers(c.pos); else if (j.entreeForce < 0.1) j.cap = j.camYaw;
    j.etatCompetence = { id: 'onde', t: 0, frappe: false, eruptions: [], ctx };
    j.vel.multiplyScalar(0.2);
    return true;
  },
  maj(j, dt) {
    const s = j.etatCompetence, J = j.jeu;
    s.t += dt * j.ctxVitesse();
    if (!s.frappe && s.t > 0.28) {
      s.frappe = true;
      const f = avant(j);
      const n = Math.round(9 * s.ctx.zone);
      for (let i = 0; i < n; i++) s.eruptions.push({ p: j.pos.clone().addScaledVector(f, 1.3 + i * 1.05), t: i * 0.055, fait: false });
      J.juice.coup(0.9, null); J.juice.zoom(-5);
      J.particules.etincelles(_v.copy(j.pos).addScaledVector(f, 0.9).setY(0.1), V(0, 1, 0), 60, 10, Math.max(0.6, j.h));
      J.marques.fissure(_v.copy(j.pos).addScaledVector(f, 0.9), 2.5, 1, 4);
    }
    for (const e of s.eruptions) {
      if (e.fait) continue;
      e.t -= dt;
      if (e.t <= 0) {
        e.fait = true;
        const R = 1.5 * Math.sqrt(s.ctx.zone) * j.stats.zone;
        J.combat.frapperZone(_v.copy(e.p).setY(0.6), R, { degats: 18, felures: 1, recul: 1, projeter: 4.5, poids: 0.5, ctx: s.ctx, cle: 'onde', source: j });
        // éruption : métal en fusion, flammes, vapeur
        J.particules.etincelles(_v.copy(e.p).setY(0.05), V(0, 1, 0), 26, 9, 1, 0.5);
        for (let i = 0; i < 10; i++) J.particules.flammeche(_v.copy(e.p).add(V(alea(-0.4, 0.4), alea(0, 0.6), alea(-0.4, 0.4))), V(0, 2, 0));
        J.particules.vapeur(_v.copy(e.p).setY(0.1), 3, 0.4, 1.5, 0.4, 1.1);
        J.marques.fissure(e.p, 1.6, 1, 3);
        J.distorsions.onde(_v.copy(e.p).setY(0.5), 2.2, 0.7, 0.3, 0.12);
        J.lumieres.flash(_v.copy(e.p).setY(0.8), new THREE.Color(1, 0.4, 0.1), 25, 0.25, 6);
        J.juice.secouer(0.08);
        if (s.ctx.geyser) j.gravures && j.gravures.geysers.push({ p: e.p.clone(), t: 3, r: 1.4 });
      }
    }
    return s.t > 0.75 && s.eruptions.every((e) => e.fait);
  },
  pose(j) {
    const s = j.etatCompetence;
    const haut = { P: V(0, 1.75, 0.15), D: V(0, 0.2, -1).normalize() }, bas = { P: V(0, 0.65, 0.75), D: V(0, -0.85, 0.5).normalize() };
    if (s.t < 0.22) { const k = ease.outCubic(s.t / 0.22); j.P.lerpVectors(j.depart.P, haut.P, k); j.D.lerpVectors(j.depart.D, haut.D, k).normalize(); return { flexion: 0.2, penche: -0.2 }; }
    if (s.t < 0.3) { const k = ease.inExpo((s.t - 0.22) / 0.08); j.P.lerpVectors(haut.P, bas.P, k); j.D.lerpVectors(haut.D, bas.D, k).normalize(); j.T.set(0, -1, 0); return { flexion: 0.3 + k * 0.6, penche: k * 0.5 }; }
    const k = ease.inOutQuad(sat((s.t - 0.45) / 0.3)); j.P.lerpVectors(bas.P, GARDE.P, k); j.D.lerpVectors(bas.D, GARDE.D, k).normalize();
    return { flexion: 0.9 - k * 0.6, penche: 0.5 - k * 0.4 };
  },
};

// ==================================================================== CRI DE FORGE
export const cri = {
  debut(j, ctx) {
    j.etatCompetence = { id: 'cri', t: 0, fait: false, ctx };
    j.vel.multiplyScalar(0.3);
    return true;
  },
  maj(j, dt) {
    const s = j.etatCompetence, J = j.jeu;
    s.t += dt * j.ctxVitesse();
    if (!s.fait && s.t > 0.22) {
      s.fait = true;
      const R = 7 * s.ctx.zone * j.stats.zone;
      for (const e of J.ennemis) {
        if (!e.vivant || e.etat === 'apparition') continue;
        if (e.pos.distanceTo(j.pos) > R) continue;
        e.felures = Math.min(5, e.felures + 2 + s.ctx.felures); e.flash = 0.8;
        if (!e.boss) e.interrompre('chancelle', 0.6);
      }
      j.buffCri = 6;
      const c = _v.copy(j.pos).setY(1.5);
      J.distorsions.onde(c, R, 1.4, 0.55, 0.06); J.distorsions.onde(c, R * 0.6, 0.8, 0.4, 0.1);
      J.particules.braises(c, 70, 0.5, 4);
      J.particules.etincelles(c, V(0, 1, 0), 60, 9, 0.8, 2);
      J.lumieres.flash(c, new THREE.Color(1, 0.7, 0.35), 60, 0.5, R * 1.5);
      J.juice.secouer(0.5); J.juice.zoom(-6); J.juice.aberration(1); J.juice.vibrer(0.8, 0.8, 300);
      J.hud && J.hud.annonce('CRI DE FORGE', 'petit');
    }
    return s.t > 0.6;
  },
  pose(j) {
    const s = j.etatCompetence; const k = ease.outBack(sat(s.t / 0.22));
    j.P.lerpVectors(j.depart.P, V(-0.1, 2.05, 0.05), k); j.D.lerpVectors(j.depart.D, V(0, 1, 0.15).normalize(), k).normalize(); j.T.set(1, 0, 0);
    return { flexion: 0.35, penche: -0.35 * k, torsion: 0 };
  },
};

// ==================================================================== PLUIE D'ÉCLATS
export const eclats = {
  debut(j, ctx) {
    const J = j.jeu;
    const c = J.combat.meilleureCible(j.pos, j.entreeForce > 0.1 ? j.entreeDir : j.dirCamera, j.cap, 12, 0.7);
    if (c) j.cap = j._capVers(c.pos); else if (j.entreeForce < 0.1) j.cap = j.camYaw;
    j.etatCompetence = { id: 'eclats', t: 0, fait: false, ctx };
    return true;
  },
  maj(j, dt) {
    const s = j.etatCompetence, J = j.jeu;
    s.t += dt * j.ctxVitesse();
    if (!s.fait && s.t > 0.12) {
      s.fait = true;
      const n = Math.round(9 * Math.sqrt(s.ctx.zone));
      const f = avant(j);
      for (let i = 0; i < n; i++) {
        const a = j.cap + (i / (n - 1) - 0.5) * 0.95 + alea(-0.05, 0.05);
        J.combat.projectileEclat(j, _v.copy(j.pos).setY(1.25).addScaledVector(f, 0.6).clone(), V(Math.sin(a), alea(-0.02, 0.05), Math.cos(a)).multiplyScalar(alea(19, 24)), s.ctx);
      }
      J.particules.etincelles(_v.copy(j.pos).setY(1.25).addScaledVector(f, 0.7), f, 40, 10, 1, 0.6);
      J.juice.secouer(0.15); J.juice.zoom(-2);
    }
    return s.t > 0.38;
  },
  pose(j) {
    const s = j.etatCompetence; const k = s.t < 0.12 ? ease.outCubic(s.t / 0.12) : 1;
    if (s.t < 0.12) { j.P.lerpVectors(j.depart.P, V(-0.35, 1.2, -0.2), k); j.D.lerpVectors(j.depart.D, V(-0.9, 0.1, 0.4).normalize(), k).normalize(); }
    else { const k2 = ease.outExpo(sat((s.t - 0.12) / 0.1)); j.P.lerpVectors(V(-0.35, 1.2, -0.2), V(0.35, 1.25, 0.45), k2); j.D.lerpVectors(V(-0.9, 0.1, 0.4).normalize(), V(0.9, 0.1, 0.4).normalize(), k2).normalize(); }
    j.T.set(0, 0, 1);
    return { flexion: 0.35, penche: 0.2, torsion: s.t < 0.12 ? 0.5 : -0.4 };
  },
};

// ==================================================================== PAS DE CENDRE
export const pas = {
  debut(j, ctx) {
    const J = j.jeu;
    const dir = j.entreeForce > 0.1 ? j.entreeDir.clone() : j.dirCamera.clone();
    const dist = 5.5 * j.stats.esquiveDist / 4.6;
    const depart = j.pos.clone(), arrivee = j.pos.clone().addScaledVector(dir, dist);
    if (J.arene) J.arene.contraindre(arrivee, j.rayon);
    J.fantomes.capturer(j.sq.racine, new THREE.Color(0.5, 1, 0.8), 0.5);
    j.pos.copy(arrivee); j.cap = Math.atan2(dir.x, dir.z); j.invincible = Math.max(j.invincible, 0.25);
    // traînée de cendre brûlante
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const p = depart.clone().lerp(arrivee, i / n);
      J.particules.cendres(_v.copy(p).setY(0.4), V(0, 1, 0), 4, 1.5);
      J.particules.braises(_v.copy(p).setY(0.3), 3, 0.3, 0.8);
      J.marques.fissure(p, 0.9, 0.6, 2.5);
      (j.zonesBrulantes = j.zonesBrulantes || []).push({ p, r: 1.1 * ctx.zone, t: 1.6, ctx });
    }
    J.distorsions.onde(_v.copy(arrivee).setY(1), 2, 0.9, 0.3);
    J.juice.flouRadial(0.5); J.juice.zoom(-3);
    j.etatCompetence = { id: 'pas', t: 0, ctx };
    return true;
  },
  maj(j, dt) { j.etatCompetence.t += dt; return j.etatCompetence.t > 0.12; },
  pose() { return { flexion: 0.5, penche: 0.4 }; },
};

// ==================================================================== MOISSON (art de la Faux)
export const moisson = {
  debut(j, ctx) {
    j.etatCompetence = { id: 'moisson', t: 0, angle: 0, frappe: false, ctx };
    j.vel.multiplyScalar(0.2);
    return true;
  },
  maj(j, dt) {
    const s = j.etatCompetence, J = j.jeu;
    s.t += dt;
    const R = 4.4 * (j.stats.zone || 1) * s.ctx.zone;
    // attraction : les armures glissent vers la faux pendant l'armement
    if (s.t < 0.32) for (const e of J.ennemis) {
      if (!e.vivant || e.boss || e.etat === 'apparition') continue;
      const dx = j.pos.x - e.pos.x, dz = j.pos.z - e.pos.z, d = Math.hypot(dx, dz);
      if (d < R + 2.5 && d > 1.4) { e.vel.x += dx / d * 26 * dt; e.vel.z += dz / d * 26 * dt; }
    }
    if (s.t < 0.3 && Math.random() < dt * 40) {
      const a = Math.random() * Math.PI * 2;
      J.particules.cendres(_v.set(j.pos.x + Math.cos(a) * R, 0.3, j.pos.z + Math.sin(a) * R), _w.set(-Math.cos(a), 0.2, -Math.sin(a)), 2, 5);
    }
    if (s.t >= 0.3) s.angle = ease.outQuart(sat((s.t - 0.3) / 0.22)) * Math.PI * 2;
    if (!s.frappe && s.t >= 0.36) {
      s.frappe = true;
      J.combat.frapperZone(_v.copy(j.pos).setY(1.0), R, { degats: 24, felures: 1, recul: -2, poids: 0.75, ctx: s.ctx, cle: 'moisson', lourd: true, source: j });
      J.distorsions.onde(_v.copy(j.pos).setY(1), R * 1.15, 1.2, 0.4, 0.14);
      J.lumieres.flash(_v.copy(j.pos).setY(1.2), j.couleurChaleur, 50, 0.3, 10);
      for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; J.particules.etincelles(_v.set(j.pos.x + Math.cos(a) * R * 0.85, 1.0, j.pos.z + Math.sin(a) * R * 0.85), _w.set(-Math.sin(a), 0.1, Math.cos(a)), 2, 7, Math.max(0.5, j.h), 0.3); }
      J.juice.secouer(0.25); J.juice.zoom(-3);
    }
    if (s.t >= 0.36 && s.t < 0.55) J.trainee.ajouter(j.base, j.pointe, 0.6 + j.h);
    return s.t > 0.85;
  },
  pose(j) {
    const s = j.etatCompetence;
    const k = ease.outCubic(sat(s.t / 0.3));
    j.P.lerpVectors(j.depart.P, V(0.3, 1.05, -0.25), k); j.D.lerpVectors(j.depart.D, V(0.6, 0.1, -1).normalize(), k).normalize();
    if (s.t >= 0.3) { j.P.set(0.0, 1.05, 0.45); j.D.set(0, -0.05, 1).normalize(); }
    j.T.set(1, 0, 0);
    j.rotationCoup = s.angle;
    return { flexion: 0.55, penche: 0.25, torsion: s.t < 0.3 ? -0.6 * k : 0, tourne: s.angle };
  },
};

export const COMPETENCES_ACTIVES = { ancre, tourbillon, onde, cri, eclats, pas, moisson };
