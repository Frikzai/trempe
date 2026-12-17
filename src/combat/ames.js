// Âmes d'armes : chaque arme vivante change de forme avec la chaleur.
// Sous 60 de chaleur elle est « froide », au-delà elle entre en FUSION : le modèle grandit et rougeoie,
// l'enchaînement de coups change, et un effet propre s'ajoute. La Lance-Marée fait l'inverse : elle aime le froid.
import * as THREE from 'three';
import { COUPS } from './coups.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const base = { annulable: 0.7, avance: 0.6, portee: 4.2, degats: 10, chaleur: 7, felures: 1, recul: 3.5, poids: 0.35, lourd: false };
function arc(o) {
  const n = o.normale.clone().normalize();
  const U = o.ref.clone().addScaledVector(n, -o.ref.dot(n)).normalize();
  const V = new THREE.Vector3().crossVectors(n, U);
  return { ...base, ...o, U, V, n };
}
const definir = (k, c) => { c.cle = k; c.duree = c.armement + c.actif + c.recup; COUPS[k] = c; };

// --------------------------------------------------------------- nouveaux enchaînements
// Espadon de fonte (Lame-Braise en fusion) : larges arcs lents et lourds
definir('espadon1', arc({ nom: 'Fauchée de fonte', centre: v(0, 1.3, 0.05), normale: v(0.15, 1, 0.08), ref: v(0, 0, 1), R: 0.62, a0: -135, a1: 115, inclinaison: v(0, 0.05, 0),
  armement: 0.13, actif: 0.14, recup: 0.3, suite: 'espadon2', annulable: 0.24, avance: 1.0, degats: 17, chaleur: 6, poids: 0.65, recul: 5 }));
definir('espadon2', arc({ nom: 'Revers de fonte', centre: v(0, 1.25, 0.08), normale: v(-0.3, 1, 0.1), ref: v(0, 0, 1), R: 0.62, a0: 135, a1: -110, inclinaison: v(0, 0.1, 0),
  armement: 0.12, actif: 0.14, recup: 0.3, suite: 'espadon3', annulable: 0.24, avance: 0.9, degats: 17, chaleur: 6, poids: 0.65, recul: 5 }));
definir('espadon3', arc({ nom: 'Couperet de fonte', centre: v(0, 1.4, 0.15), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.6, a0: 160, a1: -45, inclinaison: v(0, 0, 0),
  armement: 0.16, actif: 0.1, recup: 0.38, suite: null, annulable: 0.32, avance: 1.2, degats: 26, chaleur: 8, poids: 0.95, recul: 7, lourd: true, sol: true }));
// Fléau-Cloche : balayages larges, la tête suit avec retard
definir('fleau1', arc({ nom: 'Volée', centre: v(0, 1.35, 0.05), normale: v(0.1, 1, 0), ref: v(0, 0, 1), R: 0.5, a0: -150, a1: 130, inclinaison: v(0, 0.25, 0),
  armement: 0.14, actif: 0.18, recup: 0.28, suite: 'fleau2', annulable: 0.26, avance: 0.6, degats: 13, chaleur: 7, poids: 0.55, recul: 6 }));
definir('fleau2', arc({ nom: 'Contre-volée', centre: v(0, 1.35, 0.05), normale: v(-0.1, 1, 0), ref: v(0, 0, 1), R: 0.5, a0: 140, a1: -140, inclinaison: v(0, 0.25, 0),
  armement: 0.12, actif: 0.18, recup: 0.28, suite: 'fleau3', annulable: 0.26, avance: 0.6, degats: 13, chaleur: 7, poids: 0.55, recul: 6 }));
definir('fleau3', arc({ nom: 'Tocsin', centre: v(0, 1.5, 0.1), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.55, a0: 165, a1: -50, inclinaison: v(0, 0, 0),
  armement: 0.2, actif: 0.12, recup: 0.4, suite: null, annulable: 0.36, avance: 0.8, degats: 22, chaleur: 9, poids: 0.9, recul: 6, lourd: true, sol: true }));
// Faux du Fondeur : fauchées en demi-cercle, montante qui soulève
definir('faux1', arc({ nom: 'Fauchée', centre: v(0, 1.15, 0.05), normale: v(0.05, 1, 0), ref: v(0, 0, 1), R: 0.55, a0: -165, a1: 135, inclinaison: v(0, -0.15, 0),
  armement: 0.12, actif: 0.15, recup: 0.26, suite: 'faux2', annulable: 0.22, avance: 0.8, degats: 14, chaleur: 7, poids: 0.55, recul: 3 }));
definir('faux2', arc({ nom: 'Rabat', centre: v(0, 1.15, 0.05), normale: v(-0.05, 1, 0), ref: v(0, 0, 1), R: 0.55, a0: 150, a1: -150, inclinaison: v(0, -0.15, 0),
  armement: 0.11, actif: 0.15, recup: 0.26, suite: 'faux3', annulable: 0.22, avance: 0.8, degats: 14, chaleur: 7, poids: 0.55, recul: 3 }));
definir('faux3', arc({ nom: 'Moisson montante', centre: v(0, 1.0, 0.2), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.6, a0: -80, a1: 130, inclinaison: v(0, 0, 0),
  armement: 0.14, actif: 0.12, recup: 0.34, suite: null, annulable: 0.3, avance: 1.0, degats: 18, chaleur: 9, poids: 0.75, recul: 2, lourd: true, projeter: 6.5 }));
// Lance-Marée : estocs rapides, balayage, grande fente
definir('lance1', { ...base, nom: 'Pique', estoc: true, armement: 0.06, actif: 0.1, recup: 0.18, suite: 'lance2', annulable: 0.14, avance: 1.2, degats: 11, chaleur: 6, recul: 3, poids: 0.4 });
definir('lance2', { ...base, nom: 'Double pique', estoc: true, armement: 0.05, actif: 0.1, recup: 0.18, suite: 'lance3', annulable: 0.14, avance: 1.2, degats: 11, chaleur: 6, recul: 3, poids: 0.4 });
definir('lance3', arc({ nom: 'Ressac', centre: v(0, 1.2, 0.05), normale: v(0, 1, 0), ref: v(0, 0, 1), R: 0.4, a0: -130, a1: 130, inclinaison: v(0, 0, 0),
  armement: 0.12, actif: 0.16, recup: 0.3, suite: null, annulable: 0.26, avance: 0.6, degats: 16, chaleur: 8, poids: 0.6, recul: 7 }));
definir('lanceLourd', { ...base, nom: 'Raz-de-marée', estoc: true, armement: 0.22, actif: 0.14, recup: 0.4, suite: null, annulable: 0.34, avance: 4.2, degats: 28, chaleur: 10, felures: 2, recul: 9, poids: 0.95, lourd: true, perce: true });
// Gantelets de forge : rafales de poings, uppercut
for (let i = 1; i <= 4; i++) {
  definir('poing' + i, arc({ nom: 'Poing', centre: v(0, 1.35, 0.1), normale: v(0, 1, 0), ref: v(0, 0, 1), R: 0.42, a0: i % 2 ? -55 : 55, a1: i % 2 ? 20 : -20, inclinaison: v(0, 0, 0),
    armement: 0.04, actif: 0.06, recup: 0.11, suite: i < 4 ? 'poing' + (i + 1) : null, annulable: 0.09, avance: 0.45, degats: 6, chaleur: 5, felures: 0.5, recul: 2, poids: 0.25, poing: true }));
}
definir('poingLourd', arc({ nom: 'Uppercut de forge', centre: v(0, 1.0, 0.25), normale: v(-1, 0, 0), ref: v(0, 0, 1), R: 0.4, a0: -80, a1: 70, inclinaison: v(0, 0, 0),
  armement: 0.14, actif: 0.08, recup: 0.3, suite: null, annulable: 0.26, avance: 0.9, degats: 18, chaleur: 9, felures: 1, recul: 2, poids: 0.8, poing: true, lourd: true, projeter: 7 }));
// Fendoir-Enclume : coupes lourdes qui fêlent double
definir('fendoir1', arc({ nom: 'Taillade', centre: v(0, 1.35, 0.1), normale: v(-0.6, 1, 0.1), ref: v(0, 0, 1), R: 0.52, a0: -150, a1: 80, inclinaison: v(0, 0.05, 0),
  armement: 0.15, actif: 0.12, recup: 0.32, suite: 'fendoir2', annulable: 0.26, avance: 0.8, degats: 18, chaleur: 6, felures: 2, poids: 0.7, recul: 5 }));
definir('fendoir2', arc({ nom: 'Fente du fendoir', centre: v(0, 1.4, 0.15), normale: v(-1, 0.2, 0), ref: v(0, 1, 0), R: 0.52, a0: 40, a1: -145, inclinaison: v(0, 0, 0),
  armement: 0.16, actif: 0.12, recup: 0.36, suite: null, annulable: 0.3, avance: 0.9, degats: 22, chaleur: 7, felures: 2, poids: 0.8, recul: 6 }));

// --------------------------------------------------------------- les six âmes
/**
 * froide / fusion : { legers: [première attaque de l'enchaînement], lourd, charge, envol?, estoc?, mesh, echelle, segment: [base, pointe] local,
 *   mains: 'deux' | 'lance' | 'faux' | 'une' | 'poings', degats (multiplicateur de forme), vitesse (multiplicateur) }
 * art : compétence de la touche E.
 */
export const AMES = {
  braise: {
    nom: 'Lame-Braise', inverse: false, art: 'ancre',
    desc: 'Équilibrée. En fusion, la lame s\'allonge en Espadon de fonte : arcs immenses, gouttes de métal, coups qui brûlent le sol.',
    froide: { forme: 'Lame-Braise', legers: 'leger1', lourd: 'lourd', charge: 'lourdCharge', envol: 'envol', estoc: 'estoc', mesh: 'lame_braise', segment: [[0, 0.2, 0], [0, 1.12, 0]], mains: 'deux', degats: 1, vitesse: 1 },
    fusion: { forme: 'Espadon de fonte', legers: 'espadon1', lourd: 'lourd', charge: 'lourdCharge', envol: 'envol', estoc: 'estoc', mesh: 'espadon', repli: { mesh: 'lame_braise', echelle: [1.4, 1.5, 1.4] }, segment: [[0, 0.3, 0], [0, 1.65, 0]], mains: 'deux', degats: 1.3, vitesse: 0.9 },
  },
  fleau: {
    nom: 'Fléau-Cloche', inverse: false, art: 'volee',
    desc: 'Une cloche à pointes au bout d\'une chaîne : balayages amples qui touchent tout. En fusion, chaque coup lourd sonne le Glas et lance une onde de choc.',
    froide: { forme: 'Fléau-Cloche', legers: 'fleau1', lourd: 'fleau3', charge: 'lourdCharge', estoc: 'estoc', mesh: 'fleau', segment: [[0, 0.5, 0], [0, 1.45, 0]], mains: 'une', degats: 1, vitesse: 0.95, chaine: 0.85 },
    fusion: { forme: 'Glas', legers: 'fleau1', lourd: 'fleau3', charge: 'lourdCharge', estoc: 'estoc', mesh: 'fleau', echelleTete: 2.1, segment: [[0, 0.5, 0], [0, 1.6, 0]], mains: 'une', degats: 1.25, vitesse: 0.9, chaine: 1.0 },
  },
  faux: {
    nom: 'Faux du Fondeur', inverse: false, art: 'moisson',
    desc: 'Fauchées en demi-cercle et montante qui soulève. En fusion, chaque fauchée projette un croissant de métal en fusion.',
    froide: { forme: 'Faux', legers: 'faux1', lourd: 'faux3', charge: 'lourdCharge', estoc: 'estoc', mesh: 'faux', repli: { mesh: 'lance', echelle: [1, 0.8, 1] }, segment: [[0.05, 1.2, 0], [0.78, 1.05, 0]], mains: 'faux', degats: 1, vitesse: 1 },
    fusion: { forme: 'Faux en fusion', legers: 'faux1', lourd: 'faux3', charge: 'lourdCharge', estoc: 'estoc', mesh: 'faux', echelle: [1.15, 1.1, 1.15], segment: [[0.05, 1.3, 0], [0.92, 1.15, 0]], mains: 'faux', degats: 1.2, vitesse: 1 },
  },
  maree: {
    nom: 'Lance-Marée', inverse: true, art: 'harpon',
    desc: 'Elle aime le froid : plus la lame est froide, plus elle frappe fort, et ses coups lourds creusent des flaques. Chaude, elle devient Vapeur : chaque coup explose en vapeur.',
    froide: { forme: 'Marée', legers: 'lance1', lourd: 'lanceLourd', charge: 'lanceLourd', estoc: 'lanceLourd', mesh: 'lance_maree', repli: { mesh: 'lance', echelle: [1, 1, 1] }, segment: [[0, 1.0, 0], [0, 1.85, 0]], mains: 'lance', degats: 1, vitesse: 1.05 },
    fusion: { forme: 'Vapeur', legers: 'lance1', lourd: 'lanceLourd', charge: 'lanceLourd', estoc: 'lanceLourd', mesh: 'lance_maree', repli: { mesh: 'lance', echelle: [1, 1, 1] }, segment: [[0, 1.0, 0], [0, 1.85, 0]], mains: 'lance', degats: 0.9, vitesse: 1.1 },
  },
  poings: {
    nom: 'Gantelets de forge', inverse: false, art: 'pas',
    desc: 'Rafales de poings très rapides, uppercut qui envoie en l\'air. En fusion, les gantelets doublent de volume et chaque coup explose.',
    froide: { forme: 'Gantelets', legers: 'poing1', lourd: 'poingLourd', charge: 'poingLourd', estoc: 'poing1', mesh: null, segment: [[0, -0.06, 0], [0, 0.32, 0]], mains: 'poings', degats: 1, vitesse: 1, echelleGants: 1.3 },
    fusion: { forme: 'Poings de fonte', legers: 'poing1', lourd: 'poingLourd', charge: 'poingLourd', estoc: 'poing1', mesh: null, segment: [[0, -0.06, 0], [0, 0.32, 0]], mains: 'poings', degats: 1.3, vitesse: 1.05, echelleGants: 1.75 },
  },
  fendoir: {
    nom: 'Fendoir-Enclume', inverse: false, art: 'cri',
    desc: 'Lent et brutal : chaque coup pose deux fêlures. En fusion, il devient une enclume : ses coups lourds font jaillir une ligne d\'éruptions.',
    froide: { forme: 'Fendoir', legers: 'fendoir1', lourd: 'lourd', charge: 'lourdCharge', estoc: 'estoc', mesh: 'fendoir', segment: [[0, 0.3, 0], [0, 1.05, 0]], mains: 'deux', degats: 1, vitesse: 0.9 },
    fusion: { forme: 'Enclume', legers: 'fendoir1', lourd: 'lourd', charge: 'lourdCharge', estoc: 'estoc', mesh: 'enclume', repli: { mesh: 'fendoir', echelle: [1.5, 1.35, 1.5] }, segment: [[0, 0.3, 0], [0, 1.4, 0]], mains: 'deux', degats: 1.3, vitesse: 0.85 },
  },
};

/** Arts (touche E) : coût en chaleur, recharge, canalisation. */
export const ARTS = {
  ancre: { nom: 'Ancre', cout: 10, desc: 'Lance la lame ; relance pour une ruée qui tranche tout sur la ligne.' },
  volee: { nom: 'Volée', cout: 18, canal: true, desc: 'Maintiens pour faire tournoyer la cloche autour de toi.' },
  moisson: { nom: 'Moisson', cout: 22, recharge: 4, desc: 'Fauche à 360° et attire les armures vers toi.' },
  harpon: { nom: 'Harpon', cout: 12, desc: 'Lance la lance : elle se plante, fait jaillir un geyser et creuse une flaque ; relance pour bondir dessus.' },
  pas: { nom: 'Pas de cendre', cout: 12, recharge: 2.5, desc: 'Bond à travers les ennemis, traînée brûlante et coup de poing à l\'arrivée.' },
  cri: { nom: 'Cri de forge', cout: 20, recharge: 8, desc: 'Les armures proches se fêlent deux fois et chancellent.' },
};

export const SEUIL_FUSION = 60, SEUIL_REFROIDI = 50;
const AME_PAR_MESH = { lame_braise: 'braise', epee_creux: 'braise', fendoir: 'fendoir', fleau: 'fleau', lance_maree: 'maree', poings: 'poings', faux: 'faux' };
/** Âme d'un objet arme (les armes d'avant les âmes la retrouvent par leur modèle). */
export const idAme = (objet) => (objet && (objet.ame || AME_PAR_MESH[objet.visuel && objet.visuel.mesh])) || 'braise';
export const ameDe = (objet) => AMES[idAme(objet)] || AMES.braise;
