// Bibliothèque des coups. Un coup = un arc décrit par la main autour d'un centre (espace du personnage :
// +Z devant, +X à gauche, Y en haut), découpé en armement (anticipation), actif (frappe) et récupération.
import * as THREE from 'three';
import { ease, sat, lerp } from '../moteur/outils.js';

const D2R = Math.PI / 180;
const v = (x, y, z) => new THREE.Vector3(x, y, z);

function arc(o) {
  const n = o.normale.clone().normalize();
  const U = o.ref.clone().addScaledVector(n, -o.ref.dot(n)).normalize();
  const V = new THREE.Vector3().crossVectors(n, U);
  return { ...o, U, V, n };
}

// --- poses de repos -------------------------------------------------------------
export const GARDE = { P: v(-0.12, 1.02, 0.34), D: v(0.18, 0.62, 0.76).normalize(), T: v(1, 0, 0) };
export const COURSE = { P: v(-0.26, 0.98, -0.02), D: v(-0.22, -0.78, -0.92).normalize(), T: v(0, 1, 0) };

const base = { annulable: 0.7, avance: 0.6, portee: 4.2, degats: 10, chaleur: 7, felures: 1, recul: 3.5, poids: 0.35, lourd: false, attire: 0 };

/** Coups du joueur, lame à deux mains. Les temps sont en secondes. */
export const COUPS = {
  leger1: arc({ ...base, nom: 'Taille', centre: v(0, 1.25, 0.08), normale: v(0.12, 1, 0.08), ref: v(0, 0, 1), R: 0.52,
    a0: -125, a1: 100, inclinaison: v(0, 0.08, 0), armement: 0.085, actif: 0.1, recup: 0.24, suite: 'leger2', annulable: 0.17, avance: 0.75 }),
  leger2: arc({ ...base, nom: 'Revers', centre: v(0, 1.2, 0.1), normale: v(-0.35, 1, 0.1), ref: v(0, 0, 1), R: 0.54,
    a0: 125, a1: -95, inclinaison: v(0, 0.1, 0), armement: 0.08, actif: 0.1, recup: 0.24, suite: 'leger3', annulable: 0.16, avance: 0.7 }),
  leger3: arc({ ...base, nom: 'Fente', centre: v(0, 1.35, 0.12), normale: v(-1, 0.25, 0.1), ref: v(0, 1, 0), R: 0.5,
    a0: 40, a1: -140, inclinaison: v(0, 0, 0), armement: 0.11, actif: 0.1, recup: 0.26, suite: 'leger4', annulable: 0.19, avance: 0.9, degats: 12, poids: 0.45 }),
  leger4: arc({ ...base, nom: 'Tourbillon', centre: v(0, 1.15, 0.0), normale: v(0, 1, 0), ref: v(0, 0, 1), R: 0.56,
    a0: -100, a1: -100, tour: 1, inclinaison: v(0, -0.05, 0), armement: 0.12, actif: 0.24, recup: 0.32, suite: null, annulable: 0.34,
    avance: 1.2, degats: 14, chaleur: 9, poids: 0.6, recul: 6, multi: true }),
  lourd: arc({ ...base, nom: 'Marteau', centre: v(0, 1.3, 0.15), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.55,
    a0: 155, a1: -42, inclinaison: v(0, 0, 0), armement: 0.2, actif: 0.09, recup: 0.36, suite: null, annulable: 0.32,
    avance: 0.9, degats: 24, chaleur: 12, felures: 1, recul: 7, poids: 0.85, lourd: true, sol: true }),
  lourdCharge: arc({ ...base, nom: 'Marteau-pilon', centre: v(0, 1.35, 0.15), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.58,
    a0: 165, a1: -45, inclinaison: v(0, 0, 0), armement: 0.12, actif: 0.08, recup: 0.42, suite: null, annulable: 0.36,
    avance: 1.6, degats: 40, chaleur: 20, felures: 2, recul: 10, poids: 1.15, lourd: true, sol: true, onde: 4.2 }),
  envol: arc({ ...base, nom: 'Envol', centre: v(0, 1.0, 0.2), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.55,
    a0: -70, a1: 120, inclinaison: v(0, 0, 0), armement: 0.12, actif: 0.1, recup: 0.3, suite: null, annulable: 0.26,
    avance: 0.8, degats: 16, chaleur: 10, recul: 2, poids: 0.7, lourd: true, projeter: 7.5 }),
  estoc: { ...base, nom: 'Estoc', estoc: true, armement: 0.05, actif: 0.12, recup: 0.22, suite: 'leger2', annulable: 0.15,
    avance: 3.4, degats: 14, chaleur: 9, recul: 5, poids: 0.5, perce: true },
  gantelet1: arc({ ...base, nom: 'Gantelet', centre: v(0, 1.3, 0.1), normale: v(0, 1, 0), ref: v(0, 0, 1), R: 0.45,
    a0: -60, a1: 30, inclinaison: v(0, 0, 0), armement: 0.05, actif: 0.07, recup: 0.14, suite: 'gantelet2', annulable: 0.1, avance: 0.5, degats: 5, chaleur: 0, felures: 0, recul: 2, poids: 0.2, poing: true }),
  gantelet2: arc({ ...base, nom: 'Gantelet', centre: v(0, 1.3, 0.1), normale: v(0, 1, 0), ref: v(0, 0, 1), R: 0.45,
    a0: 60, a1: -30, inclinaison: v(0, 0, 0), armement: 0.05, actif: 0.07, recup: 0.14, suite: 'gantelet1', annulable: 0.1, avance: 0.5, degats: 5, chaleur: 0, felures: 0, recul: 2, poids: 0.2, poing: true }),
};
for (const [k, c] of Object.entries(COUPS)) { c.cle = k; c.duree = c.armement + c.actif + c.recup; }

// --- évaluation ---------------------------------------------------------------
const _h = new THREE.Vector3(), _t = new THREE.Vector3();

function surArc(c, deg, P, D, T, sens) {
  const a = deg * D2R;
  const ca = Math.cos(a), sa = Math.sin(a);
  _h.copy(c.U).multiplyScalar(ca).addScaledVector(c.V, sa);           // radial unitaire
  P.copy(c.centre).addScaledVector(_h, c.R);
  D.copy(_h).add(c.inclinaison).normalize();
  _t.copy(c.U).multiplyScalar(-sa).addScaledVector(c.V, ca).multiplyScalar(sens); // tangente
  T.copy(_t);
}

/**
 * Pose de l'arme à l'instant t d'un coup. depart = {P, D} (pose au lancement du coup).
 * Renvoie { phase, k (0..1 dans la phase), rotation (tour du corps, rad) }.
 */
export function evaluerCoup(c, t, depart, P, D, T) {
  const ta = c.armement, tf = c.armement + c.actif;
  const sens = Math.sign(c.a1 - c.a0) || 1;
  if (c.estoc) return evaluerEstoc(c, t, depart, P, D, T);
  const debut = c.a0 - sens * 14; // anticipation : on arme un peu plus loin
  let rotation = 0;
  if (t < ta) {
    const k = ease.outCubic(sat(t / ta));
    surArc(c, debut, P, D, T, sens);
    const p0 = _p0.copy(depart.P), d0 = _d0.copy(depart.D);
    P.lerpVectors(p0, P, k); D.lerpVectors(d0, D, k).normalize();
    return { phase: 'armement', k, rotation };
  }
  if (t < tf) {
    const k = sat((t - ta) / c.actif);
    const e = ease.outQuart(k);
    let ang;
    if (c.tour) { ang = debut; rotation = e * Math.PI * 2 * c.tour; }
    else ang = lerp(debut, c.a1, e);
    surArc(c, ang, P, D, T, sens);
    return { phase: 'actif', k, rotation };
  }
  const k = sat((t - tf) / c.recup);
  const e = ease.inOutQuad(k);
  const fin = c.tour ? debut : c.a1 + sens * 10 * (1 - k); // poursuite du mouvement
  surArc(c, fin, P, D, T, sens);
  if (c.tour) rotation = Math.PI * 2 * c.tour;
  P.lerp(GARDE.P, e); D.lerp(GARDE.D, e).normalize();
  return { phase: 'recup', k, rotation };
}
const _p0 = new THREE.Vector3(), _d0 = new THREE.Vector3();

function evaluerEstoc(c, t, depart, P, D, T) {
  const ta = c.armement, tf = c.armement + c.actif;
  const arriere = { P: v(-0.1, 1.2, -0.15), D: v(0, 0.05, 1).normalize() };
  const avant = { P: v(-0.02, 1.22, 0.62), D: v(0, 0.02, 1).normalize() };
  T.set(1, 0, 0);
  if (t < ta) { const k = ease.outCubic(sat(t / ta)); P.lerpVectors(depart.P, arriere.P, k); D.lerpVectors(depart.D, arriere.D, k).normalize(); return { phase: 'armement', k, rotation: 0 }; }
  if (t < tf) { const k = ease.outExpo(sat((t - ta) / c.actif)); P.lerpVectors(arriere.P, avant.P, k); D.copy(avant.D); return { phase: 'actif', k, rotation: 0 }; }
  const k = ease.inOutQuad(sat((t - tf) / c.recup)); P.lerpVectors(avant.P, GARDE.P, k); D.lerpVectors(avant.D, GARDE.D, k).normalize();
  return { phase: 'recup', k, rotation: 0 };
}

/** Coups des armures ennemies (une main, plus lents, armement long et lisible). */
export const COUPS_ENNEMIS = {
  taille: arc({ nom: 'taille', centre: v(0, 1.3, 0.1), normale: v(-0.5, 1, 0.1), ref: v(0, 0, 1), R: 0.5, a0: -140, a1: 70,
    inclinaison: v(0, 0.15, 0), armement: 0.55, actif: 0.14, recup: 0.5, degats: 12, portee: 2.3, angle: 70, avance: 1.2 }),
  estoc: arc({ nom: 'estoc', centre: v(0, 1.25, 0.1), normale: v(0, 1, 0), ref: v(0, 0, 1), R: 0.55, a0: -20, a1: 5,
    inclinaison: v(0, 0, 0.4), armement: 0.6, actif: 0.12, recup: 0.55, degats: 14, portee: 3.0, angle: 30, avance: 2.4 }),
  fracas: arc({ nom: 'fracas', centre: v(0, 1.4, 0.15), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.55, a0: 160, a1: -35,
    inclinaison: v(0, 0, 0), armement: 0.8, actif: 0.12, recup: 0.7, degats: 22, portee: 2.8, angle: 40, avance: 0.8, imparable: true }),
};
for (const c of Object.values(COUPS_ENNEMIS)) c.duree = c.armement + c.actif + c.recup;
