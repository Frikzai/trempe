// Objets : bases, raretés, affixes, uniques, génération, butin et monnaies d'artisanat.
// Données et logique pures (aucun DOM, aucun three.js) : le module tourne aussi sous Node.
// Toute stat produite ici est une clé de STATS (catalogue.js) ; les objets sont du JSON pur (localStorage).

import { STATS, libelleMod } from './catalogue.js';

/* ------------------------------------------------------------------------------------------------
 * Aléa (Math.random par défaut, graine possible pour les tests et les rejeux)
 * ---------------------------------------------------------------------------------------------- */

let alea = Math.random;

/** Fixe une graine (mulberry32) ; sans argument, revient à Math.random. */
export function semerAlea(graine) {
  if (graine == null) { alea = Math.random; return; }
  let a = graine >>> 0;
  alea = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const entier = (a, b) => a + Math.floor(alea() * (b - a + 1));
const choisir = (tab) => tab[Math.floor(alea() * tab.length)];
function choisirPondere(tab, poids) {
  let total = 0;
  for (const p of poids) total += Math.max(0, p);
  let r = alea() * total;
  for (let i = 0; i < tab.length; i++) {
    r -= Math.max(0, poids[i]);
    if (r < 0) return tab[i];
  }
  return tab[tab.length - 1];
}
function tirerValeur(min, max, dec = 0) {
  if (min === max) return min;
  if (!dec) return entier(Math.min(min, max), Math.max(min, max));
  const f = 10 ** dec;
  return Math.round((min + alea() * (max - min)) * f) / f;
}
const borner = (v, a, b) => Math.max(a, Math.min(b, v));

function nouvelId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
}

/* ------------------------------------------------------------------------------------------------
 * Emplacements, types d'objet, raretés
 * ---------------------------------------------------------------------------------------------- */

export const ILVL_MAX = 80;

/** Types d'objet (champ `emplacement` d'un objet). */
export const TYPES_OBJET = {
  arme: { nom: 'Arme' },
  heaume: { nom: 'Heaume' },
  spalieres: { nom: 'Spalières' },
  cuirasse: { nom: 'Cuirasse' },
  gantelets: { nom: 'Gantelets' },
  jambieres: { nom: 'Jambières' },
  anneau: { nom: 'Anneau' },
  amulette: { nom: 'Amulette' },
};

/** Emplacements du personnage (ordre d'affichage), libellé et type d'objet accepté. */
export const EMPLACEMENTS = {
  arme: { nom: 'Arme', accepte: 'arme' },
  arme2: { nom: 'Seconde arme', accepte: 'arme' },
  heaume: { nom: 'Heaume', accepte: 'heaume' },
  spalieres: { nom: 'Spalières', accepte: 'spalieres' },
  cuirasse: { nom: 'Cuirasse', accepte: 'cuirasse' },
  gantelets: { nom: 'Gantelets', accepte: 'gantelets' },
  jambieres: { nom: 'Jambières', accepte: 'jambieres' },
  anneau1: { nom: 'Anneau gauche', accepte: 'anneau' },
  anneau2: { nom: 'Anneau droit', accepte: 'anneau' },
  amulette: { nom: 'Amulette', accepte: 'amulette' },
};

/** Emplacements du personnage qui acceptent un objet (ou un type d'objet). */
export function emplacementsPour(objOuType) {
  const type = typeof objOuType === 'string' ? objOuType : objOuType?.emplacement;
  return Object.keys(EMPLACEMENTS).filter((k) => EMPLACEMENTS[k].accepte === type);
}

/** L'objet peut-il aller dans cet emplacement du personnage ? */
export const peutEquiper = (obj, emplacement) => !!obj && EMPLACEMENTS[emplacement]?.accepte === obj.emplacement;

/**
 * Emplacement où équiper l'objet : le premier emplacement compatible vide, sinon le premier compatible
 * (pour les anneaux : anneau1, ou anneau2 s'il est libre et anneau1 occupé). C'est aussi l'objet comparé.
 */
export function emplacementPour(obj, equipement = {}) {
  const liste = emplacementsPour(obj);
  return liste.find((k) => !equipement[k]) || liste[0] || null;
}

export const RARETES = {
  normal: { nom: 'Normal', couleur: '#c8c8c8' },
  magique: { nom: 'Magique', couleur: '#8888ff' },
  rare: { nom: 'Rare', couleur: '#ffff77' },
  unique: { nom: 'Unique', couleur: '#af6025' },
};

/** Limites d'affixes par rareté. */
export const LIMITES_AFFIXES = {
  normal: { min: 0, max: 0, prefixes: 0, suffixes: 0 },
  magique: { min: 1, max: 2, prefixes: 1, suffixes: 1 },
  rare: { min: 3, max: 6, prefixes: 3, suffixes: 3 },
};

/* ------------------------------------------------------------------------------------------------
 * Accord des noms (genre et nombre de la base)
 * ---------------------------------------------------------------------------------------------- */

/**
 * Accorde un adjectif. `formes` : chaîne invariable en genre, [masculin, féminin] ou [m, f, m pluriel, f pluriel].
 * `genre` : 'm' | 'f' | 'mp' | 'fp'.
 */
export function accorder(formes, genre = 'm') {
  if (typeof formes === 'string') formes = [formes, formes];
  const [m, f] = formes;
  const pluriel = (mot) => (/[sx]$/.test(mot) ? mot : /al$/.test(mot) ? `${mot.slice(0, -2)}aux` : `${mot}s`);
  if (genre === 'm') return m;
  if (genre === 'f') return f;
  if (genre === 'mp') return formes[2] || pluriel(m);
  return formes[3] || (/[sx]$/.test(f) ? f : `${f}s`);
}

/* ------------------------------------------------------------------------------------------------
 * Bases
 * ---------------------------------------------------------------------------------------------- */

const imp = (stat, min, max, dec = 0) => ({ stat, min, max, dec });

function base(id, emplacement, nom, genre, niveauMin, implicites, extra = {}) {
  return { id, emplacement, nom, genre, niveauMin, implicites, ...extra };
}

// Finitions du métal (pièces de corps) : niveau minimal et teinte visible.
const FINITIONS = [
  { cle: 'rouille', niveau: 1, teinte: 0x7a5a48, nom: { m: 'rouillé', f: 'rouillée', mp: 'rouillés', fp: 'rouillées' } },
  { cle: 'acier', niveau: 12, teinte: 0x9a9690, nom: "d'acier" },
  { cle: 'bronze', niveau: 26, teinte: 0x8a6a3a, nom: 'de bronze' },
  { cle: 'fer_noirci', niveau: 42, teinte: 0x4a4744, nom: 'de fer noirci' },
  { cle: 'argent_bleui', niveau: 60, teinte: 0x8a96aa, nom: "d'argent bleui" },
];

const PIECES = {
  spalieres: {
    nom: 'Spalières', genre: 'fp', armure: [10, 24, 42, 66, 95],
    implicites: [[], [imp('armurePct', 5, 8)], [imp('degatsLourdsPct', 8, 12)], [imp('zonePct', 5, 8)], [imp('reductionPct', 2, 3)]],
  },
  cuirasse: {
    nom: 'Cuirasse', genre: 'f', armure: [20, 45, 80, 125, 180],
    implicites: [[], [imp('armurePct', 5, 8)], [imp('pvMax', 15, 25)], [imp('regenPv', 2, 3, 1)], [imp('pvPct', 4, 6)]],
  },
  gantelets: {
    nom: 'Gantelets', genre: 'mp', armure: [8, 18, 32, 50, 72],
    implicites: [[], [imp('armurePct', 5, 8)], [imp('vitesseAttaque', 3, 5)], [imp('critChance', 0.5, 1, 1)], [imp('chaleurGainPct', 5, 8)]],
  },
  jambieres: {
    nom: 'Jambières', genre: 'fp', armure: [10, 22, 40, 62, 90],
    implicites: [[], [imp('armurePct', 5, 8)], [imp('vitesseDeplacement', 3, 5)], [imp('esquiveDistancePct', 6, 10)], [imp('trempeRayonPct', 8, 12)]],
  },
};

function basesDePieces() {
  const res = {};
  for (const [emp, p] of Object.entries(PIECES)) {
    FINITIONS.forEach((f, i) => {
      const id = `${emp}_${f.cle}`;
      const suffixe = typeof f.nom === 'string' ? f.nom : f.nom[p.genre];
      res[id] = base(id, emp, `${p.nom} ${suffixe}`, p.genre, f.niveau, p.implicites[i], { armure: p.armure[i], teinte: f.teinte });
    });
  }
  return res;
}

/**
 * Bases d'objets, par id. `niveauMin` = niveau d'objet minimal pour qu'elle tombe.
 * Armes : `arme` { vitesse, degats, crit } + `mesh`. Heaumes : `heaume` (modèle) + `armure`.
 * Pièces de corps : `armure` + `teinte` (finition visible du métal). Bijoux : implicites seulement.
 */
export const BASES = {
  // armes
  lame_braise: base('lame_braise', 'arme', 'Lame-Braise', 'f', 1, [imp('chaleurGainPct', 8, 12)],
    { arme: { vitesse: 1, degats: 1, crit: 6 }, mesh: 'lame_braise', ame: 'braise' }),
  // armes vivantes : chacune a son âme (forme froide / forme de fusion, art propre)
  fleau_cloche: base('fleau_cloche', 'arme', 'Fléau-Cloche', 'm', 1, [imp('zonePct', 8, 12)],
    { arme: { vitesse: 0.9, degats: 1.15, crit: 5 }, mesh: 'fleau', ame: 'fleau' }),
  lance_maree: base('lance_maree', 'arme', 'Lance-Marée', 'f', 2, [imp('trempeRayonPct', 10, 15)],
    { arme: { vitesse: 1.05, degats: 1.05, crit: 7 }, mesh: 'lance_maree', ame: 'maree' }),
  gantelets_forge: base('gantelets_forge', 'arme', 'Gantelets de forge', 'mp', 3, [imp('vitesseAttaque', 8, 12)],
    { arme: { vitesse: 1.35, degats: 0.8, crit: 8 }, mesh: 'poings', ame: 'poings' }),
  faux_fondeur: base('faux_fondeur', 'arme', 'Faux du Fondeur', 'f', 5, [imp('critMulti', 12, 20)],
    { arme: { vitesse: 0.95, degats: 1.2, crit: 7 }, mesh: 'faux', ame: 'faux' }),
  epee_creux: base('epee_creux', 'arme', 'Épée de Creux', 'f', 1, [imp('fenetreContrePct', 10, 15)],
    { arme: { vitesse: 1.15, degats: 0.85, crit: 7 }, mesh: 'epee_creux', ame: 'braise' }),
  fendoir_rouille: base('fendoir_rouille', 'arme', 'Fendoir rouillé', 'm', 8, [imp('degatsLourdsPct', 15, 20)],
    { arme: { vitesse: 0.8, degats: 1.25, crit: 5 }, mesh: 'fendoir', ame: 'fendoir' }),
  estoc_vepres: base('estoc_vepres', 'arme', 'Estoc des Vêpres', 'm', 28, [imp('critMulti', 15, 25)],
    { arme: { vitesse: 1.3, degats: 0.95, crit: 9 }, mesh: 'epee_creux', ame: 'braise' }),
  lame_coeur_forge: base('lame_coeur_forge', 'arme', 'Lame du Cœur-Forge', 'f', 48, [imp('brulureDps', 8, 12)],
    { arme: { vitesse: 1, degats: 1.5, crit: 6 }, mesh: 'lame_braise', ame: 'braise' }),
  // heaumes
  heaume_creux: base('heaume_creux', 'heaume', 'Heaume de Creux', 'm', 1, [imp('refroidissementPct', 4, 6)],
    { armure: 12, heaume: 'heaume_creux' }),
  heaume_bassinet: base('heaume_bassinet', 'heaume', 'Bassinet des Noyés', 'm', 14, [imp('regenPv', 1, 2, 1)],
    { armure: 30, heaume: 'heaume_bassinet' }),
  heaume_forgeron: base('heaume_forgeron', 'heaume', 'Heaume de forgeron', 'm', 28, [imp('chaleurDepart', 8, 12)],
    { armure: 55, heaume: 'heaume_forgeron' }),
  heaume_couronne: base('heaume_couronne', 'heaume', 'Heaume couronné', 'm', 44, [imp('rareteObjetsPct', 8, 12)],
    { armure: 85, heaume: 'heaume_couronne' }),
  // pièces de corps (spalières, cuirasse, gantelets, jambières × 5 finitions)
  ...basesDePieces(),
  // anneaux
  anneau_fer: base('anneau_fer', 'anneau', 'Anneau de fer', 'm', 1, [imp('pvMax', 8, 12)]),
  anneau_scorie: base('anneau_scorie', 'anneau', 'Anneau de scorie', 'm', 1, [imp('chaleurGainPct', 5, 8)]),
  anneau_cuivre: base('anneau_cuivre', 'anneau', 'Anneau de cuivre noyé', 'm', 15, [imp('refroidissementPct', 5, 8)]),
  anneau_or: base('anneau_or', 'anneau', "Anneau d'or terni", 'm', 30, [imp('rareteObjetsPct', 6, 10)]),
  chevaliere_braise: base('chevaliere_braise', 'anneau', 'Chevalière-Braise', 'f', 45, [imp('degatsPct', 6, 10)]),
  // amulettes
  chapelet_plomb: base('chapelet_plomb', 'amulette', 'Chapelet de plomb', 'm', 1, [imp('regenPv', 1, 2, 1)]),
  medaille_ondine: base('medaille_ondine', 'amulette', "Médaille d'Ondine", 'f', 1, [imp('esquiveDistancePct', 5, 8)]),
  reliquaire_poche: base('reliquaire_poche', 'amulette', 'Reliquaire de poche', 'm', 18, [imp('scoriesPct', 8, 12)]),
  clochette_bourdon: base('clochette_bourdon', 'amulette', 'Clochette du Bourdon', 'f', 32, [imp('fenetreContrePct', 8, 12)]),
  coeur_braise: base('coeur_braise', 'amulette', 'Cœur de braise', 'm', 52, [imp('chaleurDepart', 10, 15)]),
};

export const MESHES_ARME = ['lame_braise', 'fendoir', 'epee_creux', 'fleau', 'lance_maree', 'poings', 'faux'];
export const MODELES_HEAUME = ['heaume_creux', 'heaume_bassinet', 'heaume_couronne', 'heaume_forgeron'];

/* ------------------------------------------------------------------------------------------------
 * Affixes
 * ---------------------------------------------------------------------------------------------- */

const P = 'prefixe';
const S = 'suffixe';
const ARMURES = ['heaume', 'spalieres', 'cuirasse', 'gantelets', 'jambieres'];

function aff(id, type, stat, emplacements, paliers, { poids = 100, dec = 0 } = {}) {
  return { id, type, stat, emplacements, poids, dec, paliers: paliers.map(([ilvl, nom, min, max]) => ({ ilvl, nom, min, max })) };
}

/**
 * Familles d'affixes. Chaque famille : un type (préfixe / suffixe), une stat de STATS, des emplacements
 * autorisés et des paliers triés par niveau d'objet croissant ({ ilvl, nom, min, max }).
 * Les préfixes ont un nom adjectival accordé à la base ([masculin, féminin] ou invariable).
 * Une stat n'apparaît que d'un côté (préfixe ou suffixe) et qu'une fois par emplacement.
 * Sur l'objet, `palier` suit la convention de PoE : 1 = le meilleur palier de la famille.
 */
export const AFFIXES = [
  // --- préfixes : dégâts
  aff('degats_arme', P, 'degatsPct', ['arme'], [
    [1, ['Chauffé', 'Chauffée'], 8, 14], [11, ['Rougi', 'Rougie'], 15, 24], [22, ['Ardent', 'Ardente'], 25, 36],
    [36, ['Incandescent', 'Incandescente'], 37, 50], [50, ['Blanc', 'Blanche'], 51, 66], [66, 'Solaire', 67, 85]]),
  aff('degats_bijou', P, 'degatsPct', ['anneau', 'amulette'], [
    [1, 'Tiède', 3, 6], [20, ['Chaud', 'Chaude'], 7, 11], [40, ['Brûlant', 'Brûlante'], 12, 16], [60, 'Torride', 17, 22]]),
  aff('plats_arme', P, 'degatsPlats', ['arme'], [
    [1, ['Aiguisé', 'Aiguisée'], 2, 4], [12, ['Affûté', 'Affûtée'], 5, 8], [24, ['Tranchant', 'Tranchante'], 9, 13],
    [38, ['Acéré', 'Acérée'], 14, 19], [52, ['Cruel', 'Cruelle'], 20, 27], [68, 'Impitoyable', 28, 36]]),
  aff('plats_main', P, 'degatsPlats', ['gantelets', 'anneau', 'amulette'], [
    [1, ['Rugueux', 'Rugueuse'], 1, 2], [15, ['Pointu', 'Pointue'], 3, 4], [32, ['Barbelé', 'Barbelée'], 5, 7], [55, ['Hérissé', 'Hérissée'], 8, 10]]),
  aff('brulure', P, 'brulureDps', ['arme', 'gantelets', 'amulette'], [
    [1, ['Fumant', 'Fumante'], 2, 4], [12, ['Cendreux', 'Cendreuse'], 5, 8], [26, ['Embrasé', 'Embrasée'], 9, 14],
    [42, ['Calcinant', 'Calcinante'], 15, 21], [60, 'Volcanique', 22, 30]]),
  aff('lourds', P, 'degatsLourdsPct', ['arme', 'spalieres', 'gantelets'], [
    [1, ['Pesant', 'Pesante'], 10, 18], [16, ['Massif', 'Massive'], 19, 30], [34, ['Écrasant', 'Écrasante'], 31, 44], [54, 'Titanesque', 45, 60]]),
  aff('gardiens', P, 'degatsBossPct', ['arme', 'heaume', 'amulette'], [
    [1, ['Défiant', 'Défiante'], 6, 10], [20, 'Régicide', 11, 18], [45, 'Déicide', 19, 30]], { poids: 70 }),
  // --- préfixes : éclats et trempe
  aff('felure_arme', P, 'felureBonus', ['arme'], [[18, ['Fêlant', 'Fêlante'], 1, 1]], { poids: 30 }),
  aff('felure_main', P, 'felureBonus', ['gantelets'], [[45, ['Lézardant', 'Lézardante'], 1, 1]], { poids: 20 }),
  aff('felure_lourde', P, 'felureLourdBonus', ['arme', 'spalieres'], [
    [10, ['Brisant', 'Brisante'], 1, 1], [62, ['Fracassant', 'Fracassante'], 2, 2]], { poids: 40 }),
  aff('eclats', P, 'eclatsDegatsPct', ['arme', 'spalieres', 'amulette'], [
    [1, ['Esquilleux', 'Esquilleuse'], 10, 19], [18, ['Éclatant', 'Éclatante'], 20, 34],
    [36, ['Fragmenté', 'Fragmentée'], 35, 54], [56, ['Pulvérisant', 'Pulvérisante'], 55, 75]]),
  aff('trempe_degats', P, 'trempeDegatsPct', ['arme', 'cuirasse', 'jambieres', 'anneau', 'amulette'], [
    [1, ['Vaporeux', 'Vaporeuse'], 10, 19], [16, ['Bouillonnant', 'Bouillonnante'], 20, 34],
    [32, ['Sifflant', 'Sifflante'], 35, 49], [50, ['Tonnant', 'Tonnante'], 50, 70]]),
  // --- préfixes : vie et armure
  aff('vie_armure', P, 'pvMax', ARMURES, [
    [1, 'Robuste', 10, 19], [11, ['Vigoureux', 'Vigoureuse'], 20, 34], [24, ['Endurci', 'Endurcie'], 35, 49],
    [38, 'Tenace', 50, 64], [52, 'Increvable', 65, 79], [68, ['Immortel', 'Immortelle'], 80, 99]]),
  aff('vie_bijou', P, 'pvMax', ['anneau', 'amulette'], [
    [1, ['Sain', 'Saine'], 5, 12], [18, ['Fort', 'Forte'], 13, 24], [40, 'Solide', 25, 38], [62, 'Indomptable', 39, 50]]),
  aff('vie_pct', P, 'pvPct', ['cuirasse', 'amulette'], [
    [20, 'Vivace', 4, 6], [42, ['Sanguin', 'Sanguine'], 7, 9], [64, 'Inextinguible', 10, 12]], { poids: 60 }),
  aff('armure_plate', P, 'armure', ARMURES, [
    [1, ['Riveté', 'Rivetée'], 6, 12], [12, ['Cerclé', 'Cerclée'], 13, 25], [25, ['Bardé', 'Bardée'], 26, 45],
    [40, ['Cuirassé', 'Cuirassée'], 46, 70], [55, 'Inébranlable', 71, 100], [70, 'Monolithique', 101, 135]]),
  aff('armure_pct', P, 'armurePct', [...ARMURES, 'amulette'], [
    [1, ['Martelé', 'Martelée'], 6, 12], [14, ['Forgé', 'Forgée'], 13, 20], [28, ['Recuit', 'Recuite'], 21, 30],
    [45, ['Damassé', 'Damassée'], 31, 42], [62, ['Adamantin', 'Adamantine'], 43, 55]]),
  // --- préfixes : butin
  aff('quantite', P, 'quantiteObjetsPct', ['anneau', 'amulette'], [
    [15, 'Prodigue', 3, 5], [40, ['Opulent', 'Opulente'], 6, 8], [62, ['Fastueux', 'Fastueuse'], 9, 11]], { poids: 50 }),

  // --- suffixes : attaque
  aff('vitesse_arme', S, 'vitesseAttaque', ['arme'], [
    [1, 'de la Hâte', 5, 8], [15, 'du Tocsin', 9, 12], [30, 'de la Volée', 13, 17], [48, 'de la Furie', 18, 22], [66, "de l'Ouragan", 23, 27]]),
  aff('vitesse_main', S, 'vitesseAttaque', ['gantelets', 'anneau'], [
    [1, "de l'Adresse", 3, 5], [22, 'de la Prestesse', 6, 8], [45, 'du Carillon', 9, 12]]),
  aff('crit_arme', S, 'critChance', ['arme'], [
    [1, 'de la Faille', 1, 2], [18, "de l'Entaille", 2.1, 3], [36, 'de la Brèche', 3.1, 4.5], [56, 'du Coup de Grâce', 4.6, 6]], { dec: 1 }),
  aff('crit_bijou', S, 'critChance', ['heaume', 'anneau', 'amulette'], [
    [1, 'de la Fissure', 0.5, 1], [25, "de l'Augure", 1.1, 1.8], [50, 'du Présage', 1.9, 2.5]], { dec: 1 }),
  aff('multi_arme', S, 'critMulti', ['arme'], [
    [5, 'de la Cruauté', 10, 17], [20, 'de la Saignée', 18, 27], [38, 'du Supplice', 28, 37], [58, "de l'Exécution", 38, 48]]),
  aff('multi_bijou', S, 'critMulti', ['anneau', 'amulette'], [
    [10, 'du Tourment', 6, 11], [35, 'du Martyre', 12, 18], [60, 'du Bourreau', 19, 25]]),
  aff('etourdis', S, 'degatsEtourdisPct', ['arme', 'heaume', 'gantelets'], [
    [8, "de l'Hébétude", 10, 19], [28, 'de la Commotion', 20, 34], [50, 'du Bourdon', 35, 50]], { poids: 70 }),
  aff('zone', S, 'zonePct', ['arme', 'spalieres', 'amulette'], [
    [10, "de l'Ampleur", 5, 9], [30, 'de la Nef', 10, 15], [55, 'de la Cathédrale', 16, 22]], { poids: 70 }),
  aff('vol_vie', S, 'volVie', ['arme', 'anneau', 'amulette'], [
    [8, 'de la Sangsue', 0.4, 0.8], [30, 'du Calice', 0.9, 1.4], [55, 'de la Communion', 1.5, 2.2]], { poids: 50, dec: 1 }),
  aff('seuil_eclat', S, 'seuilEclat', ['arme'], [[72, 'de la Friabilité', 1, 1]], { poids: 10 }),
  // --- suffixes : chaleur
  aff('chaleur_gain', S, 'chaleurGainPct', ['arme', 'gantelets', 'anneau', 'amulette'], [
    [1, 'du Soufflet', 6, 10], [14, 'de la Tuyère', 11, 16], [30, 'du Haut-Fourneau', 17, 23], [48, 'de la Fournaise', 24, 30], [66, 'du Cœur-Forge', 31, 38]]),
  aff('refroidissement', S, 'refroidissementPct', ['arme', 'heaume', 'spalieres', 'cuirasse', 'anneau', 'amulette'], [
    [1, 'de la Veille', 5, 8], [15, 'de la Braise Couvée', 9, 13], [32, 'de la Lampe Sacrée', 14, 18], [52, 'de la Flamme Éternelle', 19, 24]]),
  aff('chaleur_depart', S, 'chaleurDepart', ['heaume', 'anneau', 'amulette'], [
    [5, "de l'Étincelle", 5, 9], [24, 'du Brandon', 10, 15], [46, 'du Tison', 16, 22]], { poids: 60 }),
  aff('chaleur_min', S, 'chaleurMin', ['arme', 'amulette'], [
    [30, 'du Foyer', 5, 8], [58, 'de la Veilleuse', 9, 14]], { poids: 30 }),
  aff('cout_chaleur', S, 'coutChaleurPct', ['heaume', 'gantelets', 'anneau', 'amulette'], [
    [8, 'de la Sobriété', 4, 7], [28, "de l'Ascèse", 8, 11], [50, 'du Jeûne', 12, 16]], { poids: 70 }),
  // --- suffixes : trempe
  aff('trempe_rayon', S, 'trempeRayonPct', ['spalieres', 'cuirasse', 'jambieres', 'amulette'], [
    [1, 'de la Vapeur', 6, 10], [16, 'de la Brume', 11, 16], [34, 'du Geyser', 17, 23], [54, 'du Déluge', 24, 32]]),
  aff('trempe_duree', S, 'dureeTrempeePct', ['arme', 'cuirasse', 'gantelets', 'anneau'], [
    [1, 'du Recuit', 8, 14], [25, 'du Revenu', 15, 24], [48, "de l'Acier Bleui", 25, 35]]),
  // --- suffixes : défense
  aff('regen', S, 'regenPv', ['heaume', 'spalieres', 'cuirasse', 'jambieres', 'anneau', 'amulette'], [
    [1, 'du Pèlerin', 1, 2], [14, 'de la Convalescence', 2.1, 3.5], [30, 'du Rétablissement', 3.6, 5.5],
    [50, 'de la Résurrection', 5.6, 8], [68, 'de Sainte-Ondine', 8.1, 11]], { dec: 1 }),
  aff('reduction', S, 'reductionPct', ['heaume', 'spalieres', 'cuirasse', 'amulette'], [
    [10, 'de la Noyée', 1, 2], [28, 'du Gisant', 3, 4], [48, 'de la Pénitence', 5, 6], [66, 'du Reliquaire', 7, 8]], { poids: 60 }),
  // --- suffixes : mobilité et contre-coup
  aff('deplacement', S, 'vitesseDeplacement', ['jambieres'], [
    [1, 'du Fugitif', 5, 8], [15, 'de la Fuite', 9, 12], [32, 'de la Bourrasque', 13, 17], [52, 'de la Tempête', 18, 22], [70, "de l'Orage", 23, 27]]),
  aff('esquive', S, 'esquiveDistancePct', ['spalieres', 'jambieres', 'amulette'], [
    [1, "de l'Écart", 6, 10], [20, 'du Saut', 11, 16], [42, "de l'Envol", 17, 24]]),
  aff('contre', S, 'fenetreContrePct', ['arme', 'heaume', 'gantelets', 'amulette'], [
    [1, 'de la Riposte', 8, 14], [20, 'du Contretemps', 15, 24], [40, 'de la Parade', 25, 35], [60, "de l'Instant Volé", 36, 48]]),
  // --- suffixes : butin
  aff('xp', S, 'xpPct', ['heaume', 'anneau', 'amulette'], [
    [1, "de l'Érudit", 3, 5], [25, 'du Chroniqueur', 6, 9], [50, "de l'Exégète", 10, 14]], { poids: 60 }),
  aff('scories', S, 'scoriesPct', ['gantelets', 'anneau', 'amulette'], [
    [1, 'du Ferrailleur', 6, 10], [22, 'du Fondeur', 11, 17], [45, 'du Grand Creuset', 18, 25]], { poids: 60 }),
  aff('rarete', S, 'rareteObjetsPct', ['heaume', 'anneau', 'amulette'], [
    [1, 'du Glaneur', 6, 10], [20, 'du Profanateur', 11, 16], [40, 'du Pilleur de Tombes', 17, 23], [60, 'du Fossoyeur', 24, 30]], { poids: 60 }),
];

/* ------------------------------------------------------------------------------------------------
 * Règles spéciales des uniques (implémentées par le code de jeu, identifiants stables)
 * ---------------------------------------------------------------------------------------------- */

export const REGLES = {
  demiTrempe: {
    nom: 'Demi-trempe',
    desc: 'La trempe ne consomme que 50 % de ta chaleur ; l\'explosion de vapeur est calculée sur la chaleur consommée et l\'acier est quand même trempé',
  },
  glasEclatement: {
    nom: 'Glas',
    desc: 'Chaque éclatement étourdit 1 s tous les ennemis à 6 m ou moins de l\'armure éclatée',
  },
  contreCoupProfond: {
    nom: 'Contre-coup profond',
    desc: 'Le coup du contre-coup pose 5 fêlures au lieu de 3 et inflige 50 % de dégâts en plus',
  },
  eauBenie: {
    nom: 'Eau bénite',
    desc: 'Debout dans l\'eau, ta lame ne refroidit pas plus vite qu\'à sec et tu régénères 2 % de tes points de vie maximum par seconde',
  },
  regardBlanc: {
    nom: 'Regard blanc',
    desc: 'À chaleur Blanche (90 ou plus), tes coups critiques posent 1 fêlure supplémentaire',
  },
  ondeLourde: {
    nom: 'Onde du Bourdon',
    desc: 'Un coup lourd chargé au maximum libère une onde de choc de 4 m qui pose 1 fêlure à chaque ennemi touché (sans dégâts)',
  },
  traineeBraise: {
    nom: 'Traînée de braise',
    desc: 'Chaque esquive coûte 8 de chaleur et laisse sur ta trajectoire une traînée de braises de 2 s qui inflige 20 dégâts par seconde aux ennemis qui la touchent (rien si la lame a moins de 8 de chaleur)',
  },
  secondeNoyade: {
    nom: 'Seconde noyade',
    desc: 'Une fois toutes les 60 s, un coup mortel te laisse à 1 point de vie et déclenche gratuitement une trempe de 50 de chaleur (ta chaleur n\'est pas consommée)',
  },
  eclatsVitaux: {
    nom: 'Éclats vitaux',
    desc: 'Chaque éclat de tes éclatements qui touche un ennemi te rend 2 points de vie',
  },
  poingsForge: {
    nom: 'Poings de forge',
    desc: 'Pendant l\'Ancre, tes coups de gantelet infligent 100 % de dégâts en plus et chauffent la lame autant qu\'un coup d\'épée',
  },
  trempePartout: {
    nom: 'Pieds dans l\'eau',
    desc: 'Toutes tes trempes comptent comme faites dans une flaque (rayon × 1,8, étourdissement, nuage de vapeur)',
  },
  sangPourBraise: {
    nom: 'Sang pour braise',
    desc: 'Si une compétence coûte plus de chaleur que la lame n\'en a, le manque est payé en points de vie (2 PV par point de chaleur manquant), sans pouvoir descendre sous 1 PV',
  },
  ralentiProlonge: {
    nom: 'Instant suspendu',
    desc: 'Le ralenti du contre-coup dure 1,6 s au lieu de 0,8 s et le coup du contre-coup est toujours critique',
  },
  amalgameAffame: {
    nom: 'Glas des Amalgames',
    desc: 'Les éclats au sol fusionnent en Amalgames deux fois plus vite, et chaque Amalgame lâche 1 objet rare de plus',
  },
};

/* ------------------------------------------------------------------------------------------------
 * Uniques
 * ---------------------------------------------------------------------------------------------- */

/**
 * Uniques : base, niveau minimal, mods fixes ([stat, min, max, décimales?] tirés à la création),
 * règles spéciales (REGLES), texte d'ambiance, surcharges visuelles et d'arme éventuelles.
 */
export const UNIQUES = [
  // armes
  {
    id: 'souffle_du_fondeur', nom: 'Le Souffle du Fondeur', base: 'lame_braise', niveauMin: 20,
    mods: [['degatsPct', 40, 60], ['trempeDegatsPct', 40, 60], ['dureeTrempeePct', 20, 30]],
    arme: { crit: 7 }, regles: ['demiTrempe'], visuel: { lueur: 0xffb347 },
    saveur: 'Il garda la moitié de son dernier souffle, pour la forge qui viendrait.',
  },
  {
    id: 'glas_de_sainte_ondine', nom: 'Le Glas de Sainte-Ondine', base: 'fendoir_rouille', niveauMin: 12,
    mods: [['degatsPct', 50, 80], ['felureLourdBonus', 1, 1], ['zonePct', 15, 25], ['vitesseAttaque', -10, -10]],
    arme: { degats: 1.4 }, regles: ['glasEclatement'], visuel: { lueur: 0x9fc4ff },
    saveur: 'On le fondit dans la cloche noyée ; il sonne encore pour chaque armure qui tombe.',
  },
  {
    id: 'epine_du_heron', nom: 'L\'Épine du Héron', base: 'epee_creux', niveauMin: 1,
    mods: [['critChance', 2, 3, 1], ['critMulti', 25, 35], ['vitesseAttaque', 10, 15], ['esquiveDistancePct', 15, 20]],
    regles: ['contreCoupProfond'], visuel: { lueur: 0xffe0a0 },
    saveur: 'Le héron attend sans bouger. Puis il n\'attend plus.',
  },
  // heaumes
  {
    id: 'couronne_engloutie', nom: 'La Couronne Engloutie', base: 'heaume_couronne', niveauMin: 40,
    mods: [['pvMax', 40, 60], ['regenPv', 3, 5, 1], ['reductionPct', 4, 6]],
    regles: ['eauBenie'], visuel: { heaume: 'heaume_couronne', teinte: 0x4f6e66, lueur: 0x5fd8c8 },
    saveur: 'La reine noyée règne encore, à six brasses sous les vêpres.',
  },
  {
    id: 'visage_du_forgeron', nom: 'Le Visage du Forgeron', base: 'heaume_forgeron', niveauMin: 28,
    mods: [['critChance', 1.5, 2.5, 1], ['chaleurGainPct', 15, 25], ['armurePct', 20, 30]],
    regles: ['regardBlanc'], visuel: { heaume: 'heaume_forgeron', teinte: 0x3a3532, lueur: 0xff5a1a },
    saveur: 'Il a fixé le métal blanc si longtemps que ses yeux en sont restés.',
  },
  // spalières
  {
    id: 'joug_du_bourdon', nom: 'Le Joug du Bourdon', base: 'spalieres_acier', niveauMin: 15,
    mods: [['degatsLourdsPct', 30, 45], ['zonePct', 12, 18], ['pvMax', 30, 45]],
    regles: ['ondeLourde'], visuel: { teinte: 0x8a6a3a },
    saveur: 'Porter la cloche, c\'est porter tous ceux qu\'elle a pleurés.',
  },
  {
    id: 'ailes_de_cendre', nom: 'Les Ailes de Cendre', base: 'spalieres_rouille', niveauMin: 5,
    mods: [['esquiveDistancePct', 20, 30], ['vitesseDeplacement', 6, 10], ['brulureDps', 6, 10]],
    regles: ['traineeBraise'], visuel: { teinte: 0x3a3634, lueur: 0xff7a2a },
    saveur: 'Un ange de la nef brûla en tombant. Il ne s\'est jamais tout à fait posé.',
  },
  // cuirasses
  {
    id: 'coeur_de_la_noyee', nom: 'Le Cœur de la Noyée', base: 'cuirasse_fer_noirci', niveauMin: 42,
    mods: [['pvMax', 70, 90], ['pvPct', 8, 12], ['refroidissementPct', -15, -15]],
    regles: ['secondeNoyade'], visuel: { teinte: 0x3c4a50, lueur: 0x6fd0ff },
    saveur: 'Elle s\'est noyée une fois. Elle a refusé la seconde.',
  },
  {
    id: 'chasse_de_sainte_ondine', nom: 'La Châsse de Sainte-Ondine', base: 'cuirasse_bronze', niveauMin: 26,
    mods: [['eclatsDegatsPct', 40, 60], ['armurePct', 30, 45], ['regenPv', 2, 4, 1]],
    regles: ['eclatsVitaux'], visuel: { teinte: 0xa8884a },
    saveur: 'Chaque fragment de la sainte guérit celui qui la porte en pièces.',
  },
  // gantelets
  {
    id: 'poigne_du_fondeur', nom: 'La Poigne du Fondeur', base: 'gantelets_acier', niveauMin: 18,
    mods: [['degatsPlats', 5, 8], ['chaleurGainPct', 15, 25], ['armure', 20, 30]],
    regles: ['poingsForge'], visuel: { teinte: 0x5a4a40, lueur: 0xff6a20 },
    saveur: 'Il frappait le fer à mains nues, et le fer cédait le premier.',
  },
  {
    id: 'serres_du_heron', nom: 'Les Serres du Héron', base: 'gantelets_rouille', niveauMin: 1,
    mods: [['vitesseAttaque', 8, 12], ['critChance', 1, 1.5, 1], ['fenetreContrePct', 15, 25], ['pvMax', 15, 25]],
    regles: [], visuel: { teinte: 0x5a5e66 },
    saveur: 'Plume grise, acier gris, et l\'eau qui ne se trouble pas.',
  },
  // jambières
  {
    id: 'marche_sur_les_eaux', nom: 'La Marche sur les Eaux', base: 'jambieres_acier', niveauMin: 30,
    mods: [['vitesseDeplacement', 10, 15], ['trempeRayonPct', 20, 30], ['pvMax', 30, 50]],
    regles: ['trempePartout'], visuel: { teinte: 0x5d7a80, lueur: 0x8fd8ff },
    saveur: 'Là où il pose le pied, la mer monte à sa rencontre.',
  },
  {
    id: 'foulee_du_penitent', nom: 'La Foulée du Pénitent', base: 'jambieres_rouille', niveauMin: 8,
    mods: [['vitesseDeplacement', 15, 20], ['regenPv', 2, 3, 1], ['esquiveDistancePct', 10, 15], ['armurePct', -20, -20]],
    regles: [], visuel: { teinte: 0x2e2b29 },
    saveur: 'Pieds nus sous le fer, il descend sans jamais s\'agenouiller.',
  },
  // anneaux
  {
    id: 'sceau_du_sang_braise', nom: 'Le Sceau du Sang-Braise', base: 'anneau_fer', niveauMin: 20,
    mods: [['degatsPct', 15, 25], ['volVie', 1, 1.5, 1], ['chaleurGainPct', 10, 15]],
    regles: ['sangPourBraise'], visuel: { lueur: 0xc0201a },
    saveur: 'Quand la braise manque, le sang sait brûler aussi.',
  },
  {
    id: 'anneau_de_la_veille', nom: 'L\'Anneau de la Veille', base: 'anneau_cuivre', niveauMin: 15,
    mods: [['chaleurMin', 8, 12], ['chaleurDepart', 15, 25], ['degatsPct', -10, -10]],
    regles: [], visuel: { lueur: 0xffa040 },
    saveur: 'Les moines de la nef gardaient une flamme. L\'un d\'eux la garde encore.',
  },
  // amulettes
  {
    id: 'larme_de_sainte_ondine', nom: 'La Larme de Sainte-Ondine', base: 'medaille_ondine', niveauMin: 25,
    mods: [['fenetreContrePct', 25, 40], ['critMulti', 20, 30], ['xpPct', 5, 8]],
    regles: ['ralentiProlonge'], visuel: { lueur: 0x7fc8e8 },
    saveur: 'Une seule larme, et le temps entier retient son souffle.',
  },
  {
    id: 'clochette_engloutie', nom: 'La Clochette Engloutie', base: 'clochette_bourdon', niveauMin: 35,
    mods: [['rareteObjetsPct', 20, 30], ['quantiteObjetsPct', 6, 10], ['scoriesPct', 15, 25]],
    regles: ['amalgameAffame'], visuel: { lueur: 0xd8b060 },
    saveur: 'Elle sonne l\'heure du repas pour ce qui rampe dans les éclats.',
  },
];

const UNIQUES_PAR_ID = Object.fromEntries(UNIQUES.map((u) => [u.id, u]));

/* ------------------------------------------------------------------------------------------------
 * Monnaies
 * ---------------------------------------------------------------------------------------------- */

export const MONNAIES = {
  scories: {
    nom: 'Scories',
    desc: 'Résidus de la Grande Forge. Se dépensent à la Forge du Clocher pour les améliorations permanentes.',
    couleur: '#9a8f86',
    surObjet: false,
  },
  braise: {
    nom: 'Braise vive',
    desc: 'Éveille un objet normal en objet magique, ou rebat les propriétés d\'un objet magique.',
    couleur: '#ff7a2a',
    surObjet: true,
  },
  ferdor: {
    nom: 'Fer d\'or',
    desc: 'Reforge un objet normal ou magique en objet rare. La base est conservée.',
    couleur: '#e8b84a',
    surObjet: true,
  },
  larme: {
    nom: 'Larme d\'Ondine',
    desc: 'Lave toutes les propriétés d\'un objet rare et en fait naître de nouvelles.',
    couleur: '#7fc8e8',
    surObjet: true,
  },
};

/* ------------------------------------------------------------------------------------------------
 * Noms
 * ---------------------------------------------------------------------------------------------- */

const NOMS_RARES = {
  arme: [['Fléau', 'm'], ['Morsure', 'f'], ['Entaille', 'f'], ['Supplice', 'm'], ['Glaive', 'm'], ['Sentence', 'f'], ['Brandon', 'm'], ['Couperet', 'm'], ['Ronce', 'f'], ['Épine', 'f']],
  heaume: [['Visage', 'm'], ['Masque', 'm'], ['Front', 'm'], ['Couronne', 'f'], ['Regard', 'm'], ['Crâne', 'm'], ['Visière', 'f'], ['Mitre', 'f']],
  spalieres: [['Fardeau', 'm'], ['Joug', 'm'], ['Rempart', 'm'], ['Garde', 'f'], ['Aile', 'f'], ['Croix', 'f'], ['Épaule', 'f']],
  cuirasse: [['Coque', 'f'], ['Carapace', 'f'], ['Garde', 'f'], ['Châsse', 'f'], ['Reliquaire', 'm'], ['Tombeau', 'm'], ['Écrin', 'm'], ['Rempart', 'm']],
  gantelets: [['Poigne', 'f'], ['Serre', 'f'], ['Main', 'f'], ['Étreinte', 'f'], ['Griffe', 'f'], ['Paume', 'f'], ['Prise', 'f']],
  jambieres: [['Marche', 'f'], ['Pas', 'm'], ['Errance', 'f'], ['Fuite', 'f'], ['Foulée', 'f'], ['Pèlerinage', 'm'], ['Route', 'f']],
  anneau: [['Boucle', 'f'], ['Cercle', 'm'], ['Sceau', 'm'], ['Alliance', 'f'], ['Spirale', 'f'], ['Nœud', 'm'], ['Serment', 'm']],
  amulette: [['Talisman', 'm'], ['Relique', 'f'], ['Médaille', 'f'], ['Chapelet', 'm'], ['Pendentif', 'm'], ['Larme', 'f'], ['Ex-voto', 'm']],
};

const QUALIFICATIFS = [
  ['Cendreux', 'Cendreuse'], ['Noyé', 'Noyée'], 'Sombre', 'Funèbre', ['Ardent', 'Ardente'], ['Rouillé', 'Rouillée'],
  ['Brisé', 'Brisée'], ['Muet', 'Muette'], ['Glacé', 'Glacée'], ['Sanglant', 'Sanglante'], ['Damné', 'Damnée'],
  ['Fêlé', 'Fêlée'], ['Maudit', 'Maudite'], 'Profane', ['Englouti', 'Engloutie'], ['Vespéral', 'Vespérale'],
  'Livide', ['Amer', 'Amère'], ['Oublié', 'Oubliée'], ['Veuf', 'Veuve'],
];

const COMPLEMENTS = [
  'des Vêpres', 'de la Noyée', 'du Glas', 'de l\'Abîme', 'des Matines', 'de Sainte-Ondine', 'du Bourdon',
  'des Profondeurs', 'de l\'Ossuaire', 'de Cendre', 'du Déluge', 'des Complies', 'de la Marée', 'du Cœur-Forge',
  'des Pénitents', 'du Dernier Soupir', 'des Laudes', 'de la Crue',
];

/** Nom gothique en deux mots pour un objet rare (« Garde Cendreuse », « Fléau des Vêpres »). */
export function nomRare(emplacement) {
  const noms = NOMS_RARES[emplacement] || NOMS_RARES.arme;
  const [nom, genre] = choisir(noms);
  return alea() < 0.5 ? `${nom} ${accorder(choisir(QUALIFICATIFS), genre)}` : `${nom} ${choisir(COMPLEMENTS)}`;
}

function nomMagique(obj) {
  const b = BASES[obj.base];
  const pre = obj.affixes.find((a) => a.type === 'prefixe');
  const suf = obj.affixes.find((a) => a.type === 'suffixe');
  return [b ? b.nom : obj.nom, pre?.nomAffixe, suf?.nomAffixe].filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------------------------------------
 * Accès
 * ---------------------------------------------------------------------------------------------- */

export const baseDe = (obj) => (obj ? BASES[obj.base] || null : null);
export const nomBase = (obj) => baseDe(obj)?.nom || '';
export const uniqueDe = (obj) => (obj?.unique ? UNIQUES_PAR_ID[obj.unique] || null : null);

/** Mods de l'objet : implicites + affixes + armure de base (stat `armure`), additionnés par stat. */
export function modsObjet(obj) {
  if (!obj) return [];
  const tot = new Map();
  const ajouter = (stat, valeur) => tot.set(stat, Math.round(((tot.get(stat) || 0) + valeur) * 100) / 100);
  if (obj.armure) ajouter('armure', obj.armure);
  for (const m of obj.implicites || []) ajouter(m.stat, m.valeur);
  for (const m of obj.affixes || []) ajouter(m.stat, m.valeur);
  return [...tot].map(([stat, valeur]) => ({ stat, valeur }));
}

/** Base d'arme { vitesse, degats, crit } pour calculerStats(), ou null. */
export const armeDe = (obj) => (obj?.arme ? { vitesse: obj.arme.vitesse, degats: obj.arme.degats, crit: obj.arme.crit } : null);

/**
 * Libellé d'un mod pour l'affichage : gère les valeurs négatives (« en plus » → « en moins », « + » → « − »…)
 * et écrit les décimales à la française (7,1).
 */
export function libelleModSigne(m) {
  const virgule = (t) => t.replace(/(\d)\.(\d)/g, '$1,$2');
  if (!(m.valeur < 0)) return virgule(libelleMod(m));
  const t = virgule(libelleMod({ stat: m.stat, valeur: -m.valeur }));
  if (t.includes('en plus')) return t.replace('en plus', 'en moins');
  if (t.includes('en moins')) return t.replace('en moins', 'en plus');
  if (t.includes('moins vite')) return t.replace('moins vite', 'plus vite');
  if (t.startsWith('+')) return `−${t.slice(1)}`;
  if (t.startsWith('Ajoute ')) return t.replace('Ajoute ', 'Retire ');
  return t.replace(/(\d)/, '−$1');
}

/* ------------------------------------------------------------------------------------------------
 * Génération
 * ---------------------------------------------------------------------------------------------- */

const POIDS_RARETE = { normal: 60, magique: 31, rare: 8, unique: 1 };

/** Tire une rareté ; `rareteBonus` (% de rareté accrue) multiplie les chances de magique, rare et unique. */
export function tirerRarete(rareteBonus = 0) {
  const f = Math.max(0.1, 1 + rareteBonus / 100);
  const r = ['normal', 'magique', 'rare', 'unique'];
  return choisirPondere(r, [POIDS_RARETE.normal, POIDS_RARETE.magique * f, POIDS_RARETE.rare * f, POIDS_RARETE.unique * f]);
}

function famillesPour(emplacement, type, ilvl, exclues) {
  return AFFIXES.filter((f) => f.type === type && f.emplacements.includes(emplacement) && f.paliers[0].ilvl <= ilvl && !exclues.has(f.stat));
}

function tirerAffixe(f, ilvl, genre) {
  const dispo = f.paliers.filter((p) => p.ilvl <= ilvl);
  const candidats = dispo.slice(-3); // les 3 meilleurs paliers accessibles, le plus haut est le plus rare
  const idx = choisirPondere(candidats.map((_, i) => i), candidats.map((_, i) => candidats.length - i)) + (dispo.length - candidats.length);
  const p = f.paliers[idx];
  return {
    stat: f.stat,
    valeur: tirerValeur(p.min, p.max, f.dec),
    type: f.type,
    palier: f.paliers.length - idx,
    nomAffixe: f.type === P ? accorder(p.nom, genre) : p.nom,
  };
}

function tirerAffixesTypes(obj, nPref, nSuff) {
  const b = BASES[obj.base];
  const exclues = new Set(obj.implicites.map((m) => m.stat));
  const res = [];
  for (const [type, n] of [[P, nPref], [S, nSuff]]) {
    for (let i = 0; i < n; i++) {
      const fams = famillesPour(b.emplacement, type, obj.ilvl, exclues);
      if (!fams.length) break;
      const f = choisirPondere(fams, fams.map((x) => x.poids));
      exclues.add(f.stat);
      res.push(tirerAffixe(f, obj.ilvl, b.genre));
    }
  }
  return res;
}

function poolTailles(obj) {
  const b = BASES[obj.base];
  const exclues = new Set(obj.implicites.map((m) => m.stat));
  return [famillesPour(b.emplacement, P, obj.ilvl, exclues).length, famillesPour(b.emplacement, S, obj.ilvl, exclues).length];
}

function tirerAffixesMagique(obj) {
  const [nP, nS] = poolTailles(obj);
  let p = 0;
  let s = 0;
  if (nP && nS && alea() < 0.5) { p = 1; s = 1; } else if (nP && (!nS || alea() < 0.5)) p = 1; else if (nS) s = 1;
  obj.affixes = tirerAffixesTypes(obj, p, s);
}

function tirerAffixesRare(obj) {
  const [nP, nS] = poolTailles(obj);
  const maxP = Math.min(3, nP);
  const maxS = Math.min(3, nS);
  const n = Math.min(choisirPondere([3, 4, 5, 6], [35, 35, 20, 10]), maxP + maxS);
  const p = entier(Math.max(0, n - maxS), Math.min(maxP, n));
  obj.affixes = tirerAffixesTypes(obj, p, n - p);
}

function objetDeBase(b, ilvl, rarete) {
  const obj = {
    id: nouvelId(),
    base: b.id,
    emplacement: b.emplacement,
    rarete,
    nom: b.nom,
    ilvl,
    implicites: b.implicites.map((m) => ({ stat: m.stat, valeur: tirerValeur(m.min, m.max, m.dec) })),
    affixes: [],
    regles: [],
    visuel: {},
  };
  if (b.mesh) obj.visuel.mesh = b.mesh;
  if (b.ame) obj.ame = b.ame;
  if (b.heaume) obj.visuel.heaume = b.heaume;
  if (b.teinte != null) obj.visuel.teinte = b.teinte;
  if (b.arme) obj.arme = { ...b.arme };
  if (b.armure) obj.armure = b.armure;
  return obj;
}

function choisirBase(ilvl, emplacement) {
  const types = Object.keys(TYPES_OBJET);
  const emp = emplacement || choisir(types);
  if (!TYPES_OBJET[emp]) throw new Error(`Emplacement d'objet inconnu : ${emp}`);
  const bases = Object.values(BASES).filter((b) => b.emplacement === emp && b.niveauMin <= ilvl);
  // Les bases récentes tombent un peu plus souvent que les vieilles.
  return choisirPondere(bases, bases.map((b) => 1 + b.niveauMin / 15));
}

/** Crée l'unique `id` (niveau d'objet par défaut : son niveau minimal). */
export function creerUnique(id, ilvl) {
  const u = UNIQUES_PAR_ID[id];
  if (!u) throw new Error(`Unique inconnu : ${id}`);
  const b = BASES[u.base];
  const niv = borner(Math.round(ilvl ?? Math.max(u.niveauMin, b.niveauMin)), 1, ILVL_MAX);
  const obj = objetDeBase(b, niv, 'unique');
  obj.nom = u.nom;
  obj.unique = u.id;
  obj.affixes = u.mods.map(([stat, min, max, dec = 0]) => ({ stat, valeur: tirerValeur(min, max, dec), type: 'unique', palier: 0, nomAffixe: '' }));
  obj.regles = [...u.regles];
  if (u.regles.length) obj.desc = u.regles.map((r) => REGLES[r].desc);
  obj.saveur = u.saveur;
  if (u.arme && obj.arme) obj.arme = { ...obj.arme, ...u.arme };
  if (u.visuel) Object.assign(obj.visuel, u.visuel);
  return obj;
}

/**
 * Choisit un unique valable. Uniques permis si niveauMin ≤ ilvl ; si aucun et que l'unique est imposé,
 * on prend les uniques de niveau minimal le plus bas (l'unique est alors créé au niveau demandé).
 */
function choisirUnique(ilvl, emplacement, impose) {
  const tous = UNIQUES.filter((u) => !emplacement || BASES[u.base].emplacement === emplacement);
  const ok = tous.filter((u) => Math.max(u.niveauMin, BASES[u.base].niveauMin) <= ilvl);
  if (ok.length) return choisir(ok);
  if (!impose || !tous.length) return null;
  const min = Math.min(...tous.map((u) => u.niveauMin));
  return choisir(tous.filter((u) => u.niveauMin === min));
}

/**
 * Génère un objet.
 * @param {{ ilvl?: number, rarete?: 'normal'|'magique'|'rare'|'unique', emplacement?: string, rareteBonus?: number }} o
 * - sans `rarete` : tirée au sort (rareteBonus = % de rareté accrue) ; un unique tiré sans candidat devient rare.
 * - `rarete: 'unique'` imposé : toujours un unique (voir choisirUnique).
 * - `emplacement` : type d'objet (arme, heaume, …, anneau, amulette).
 */
export function genererObjet({ ilvl = 1, rarete, emplacement, rareteBonus = 0 } = {}) {
  const niv = borner(Math.round(ilvl) || 1, 1, ILVL_MAX);
  const impose = !!rarete;
  let r = rarete || tirerRarete(rareteBonus);
  if (!RARETES[r]) throw new Error(`Rareté inconnue : ${r}`);
  if (r === 'unique') {
    const u = choisirUnique(niv, emplacement, impose);
    if (u) return creerUnique(u.id, niv);
    r = 'rare';
  }
  const obj = objetDeBase(choisirBase(niv, emplacement), niv, r);
  if (r === 'magique') {
    tirerAffixesMagique(obj);
    obj.nom = nomMagique(obj);
  } else if (r === 'rare') {
    tirerAffixesRare(obj);
    obj.nom = nomRare(obj.emplacement);
  }
  return obj;
}

/* ------------------------------------------------------------------------------------------------
 * Butin
 * ---------------------------------------------------------------------------------------------- */

function objetAuMoinsMagique(ilvl, rareteBonus) {
  let r = tirerRarete(rareteBonus);
  if (r === 'normal') r = 'magique';
  return genererObjet({ ilvl, rarete: r });
}

/**
 * Butin d'un ennemi. Renvoie des objets et des piles de monnaie { monnaie, n } (une pile par monnaie).
 * quantite / rarete : % de quantité / rareté accrue du joueur. Les scories ne tiennent pas compte de
 * scoriesPct (à appliquer par l'appelant avec joueur.stats.scories).
 * - normal : ~10 % d'objet, quelques scories, monnaies rares.
 * - élite  : 1 à 2 objets au moins magiques.
 * - gardien (boss) : 3 à 5 objets (la quantité pousse vers 5) dont au moins un rare, 20 % d'unique.
 */
export function tirerButin(ilvl, { quantite = 0, rarete = 0, elite = false, boss = false } = {}) {
  const niv = borner(Math.round(ilvl) || 1, 1, ILVL_MAX);
  const q = Math.max(0, 1 + quantite / 100);
  const objets = [];
  const monnaies = {};
  const donner = (m, n) => { if (n > 0) monnaies[m] = (monnaies[m] || 0) + n; };
  const chance = (p) => alea() < p;

  if (boss) {
    let n = entier(3, 5);
    if (n < 5 && chance(Math.min(0.75, q - 1))) n += 1; // la quantité pousse vers 5, jamais au-delà
    objets.push(genererObjet({ ilvl: niv, rarete: 'rare' }));
    if (chance(0.2 * Math.max(0.1, 1 + rarete / 100))) objets.push(genererObjet({ ilvl: niv, rarete: 'unique' }));
    while (objets.length < n) objets.push(objetAuMoinsMagique(niv, rarete + 300));
    donner('scories', entier(20, 40) + Math.floor(niv / 2));
    donner('braise', entier(1, 3));
    if (chance(0.6 * q)) donner('ferdor', 1);
    if (chance(0.25 * q)) donner('larme', 1);
  } else if (elite) {
    const n = chance(0.5 * q) ? 2 : 1;
    for (let i = 0; i < n; i++) objets.push(objetAuMoinsMagique(niv, rarete + 150));
    donner('scories', entier(5, 10) + Math.floor(niv / 5));
    if (chance(0.3 * q)) donner('braise', 1);
    if (chance(0.08 * q)) donner('ferdor', 1);
    if (chance(0.02 * q)) donner('larme', 1);
  } else {
    if (chance(0.1 * q)) objets.push(genererObjet({ ilvl: niv, rareteBonus: rarete }));
    if (chance(0.6)) donner('scories', entier(1, 3) + Math.floor(niv / 20));
    if (chance(0.02 * q)) donner('braise', 1);
    if (chance(0.004 * q)) donner('ferdor', 1);
    if (chance(0.001 * q)) donner('larme', 1);
  }
  return [...objets, ...Object.entries(monnaies).map(([monnaie, n]) => ({ monnaie, n }))];
}

/* ------------------------------------------------------------------------------------------------
 * Monnaies d'artisanat
 * ---------------------------------------------------------------------------------------------- */

/**
 * Applique une monnaie à un objet (le modifie). Ne décompte pas la monnaie : à l'appelant de le faire si ok.
 * - braise : normal → magique, ou rebat les affixes d'un objet magique.
 * - ferdor : normal ou magique → rare (même base, nouveaux affixes, nouveau nom).
 * - larme  : rebat tous les affixes d'un objet rare (le nom est conservé).
 * L'id, la base, les implicites et le niveau d'objet sont toujours conservés.
 */
export function appliquerMonnaie(type, obj) {
  const m = MONNAIES[type];
  if (!m) return { ok: false, msg: 'Monnaie inconnue.' };
  if (!obj || !BASES[obj.base]) return { ok: false, msg: 'Aucun objet à travailler.' };
  if (!m.surObjet) return { ok: false, msg: 'Les scories se dépensent à la Forge du Clocher.' };
  if (obj.rarete === 'unique') return { ok: false, msg: 'Un objet unique ne se laisse pas reforger.' };

  if (type === 'braise') {
    if (obj.rarete === 'normal') {
      obj.rarete = 'magique';
      tirerAffixesMagique(obj);
      obj.nom = nomMagique(obj);
      return { ok: true, msg: `La braise s'éveille : ${obj.nom}.` };
    }
    if (obj.rarete === 'magique') {
      tirerAffixesMagique(obj);
      obj.nom = nomMagique(obj);
      return { ok: true, msg: `Les propriétés changent : ${obj.nom}.` };
    }
    return { ok: false, msg: 'La braise n\'a plus prise sur un objet rare : utilise une Larme d\'Ondine.' };
  }
  if (type === 'ferdor') {
    if (obj.rarete === 'normal' || obj.rarete === 'magique') {
      obj.rarete = 'rare';
      tirerAffixesRare(obj);
      obj.nom = nomRare(obj.emplacement);
      return { ok: true, msg: `Le fer d'or prend : ${obj.nom}.` };
    }
    return { ok: false, msg: 'Le fer d\'or ne travaille que les objets normaux ou magiques.' };
  }
  if (type === 'larme') {
    if (obj.rarete === 'rare') {
      tirerAffixesRare(obj);
      return { ok: true, msg: `${obj.nom} renaît sous la larme.` };
    }
    return { ok: false, msg: 'La larme ne lave que les objets rares.' };
  }
  return { ok: false, msg: 'Rien ne se passe.' };
}

// Garde-fou de développement : toute stat utilisée doit exister dans le catalogue.
for (const f of AFFIXES) if (!STATS[f.stat]) throw new Error(`objets.js : stat inconnue ${f.stat}`);
