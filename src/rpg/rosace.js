// La Rosace : le vitrail que le joueur compose au refuge avec les éclats de vitrail trouvés en butin.
// Chaque pétale ouvert devient une colonne de clair de lune colorée qui tombe dans chaque arène ; se tenir
// dans son halo donne le pouvoir de sa couleur. La rosace donne aussi de petits passifs (mods du catalogue),
// et son oculus accueille une relique de saint qui change une règle du jeu.
// Module de données pur : aucun DOM, il tourne aussi bien dans Node que dans le navigateur.

export const NB_PETALES = 6;
export const NB_CASES = 4;

/**
 * Les six couleurs du vitrail.
 * - pouvoir : ce que fait le halo au sol pour le joueur qui s'y tient (le jeu l'implémente) ;
 * - ennemis : ce que subissent les ennemis pris dans le halo ;
 * - parForce : valeurs de référence par point de force de la colonne (mêmes chiffres que le texte) ;
 * - passif : mod du catalogue donné par la rosace, par point de taille d'éclat serti.
 */
export const COULEURS = {
  rouge: {
    id: 'rouge', nom: 'Braise', genitif: 'de Braise', hex: '#ff4a1c',
    pouvoir: 'Dans son halo, la lame ne refroidit plus et frappe à +4 % de dégâts par point de force.',
    ennemis: 'Les ennemis pris dans le halo brûlent.',
    parForce: { degatsPct: 4, sansRefroidissement: true },
    passif: { stat: 'chaleurGainPct', valeur: 3 },
  },
  bleu: {
    id: 'bleu', nom: 'Ondine', genitif: 'd\'Ondine', hex: '#2f7dff',
    pouvoir: 'Son halo vaut une flaque profonde : la trempe y est démesurée, et tu régénères 0,4 % de vie par seconde par point de force.',
    ennemis: 'Les ennemis pris dans le halo sont ralentis.',
    parForce: { flaqueProfonde: true, regenPvPctParSeconde: 0.4 },
    passif: { stat: 'trempeRayonPct', valeur: 3 },
  },
  or: {
    id: 'or', nom: 'Éclat', genitif: 'd\'Éclat', hex: '#ffc23d',
    pouvoir: 'Chaque coup porté dans son halo ajoute une fêlure de plus, et les éclats y infligent +10 % de dégâts par point de force.',
    ennemis: 'Les ennemis pris dans le halo se fêlent peu à peu.',
    parForce: { felureParCoup: 1, eclatsDegatsPct: 10 },
    passif: { stat: 'eclatsDegatsPct', valeur: 4 },
  },
  vert: {
    id: 'vert', nom: 'Vent', genitif: 'du Vent', hex: '#3fd68a',
    pouvoir: 'Dans son halo, +3 % de vitesse par point de force et une fenêtre de contre-esquive plus large.',
    ennemis: 'Les ennemis sont repoussés hors du halo.',
    parForce: { vitessePct: 3, fenetreContreElargie: true },
    passif: { stat: 'vitesseDeplacement', valeur: 1.5 },
  },
  violet: {
    id: 'violet', nom: 'Cendre', genitif: 'de la Cendre', hex: '#9a5cff',
    pouvoir: 'Dans son halo, −3 % de dégâts subis et 0,5 % de vol de vie par point de force.',
    ennemis: 'Les ennemis pris dans le halo sont affaiblis.',
    parForce: { reductionPct: 3, volViePct: 0.5 },
    passif: { stat: 'pvPct', valeur: 1.5 },
  },
  blanc: {
    id: 'blanc', nom: 'Lune', genitif: 'de la Lune', hex: '#dfe9ff',
    pouvoir: 'Dans son halo, les signes coûtent 6 % de chaleur en moins et tu gagnes +2 % de chance de critique par point de force.',
    ennemis: 'Les ennemis pris dans le halo subissent davantage de coups critiques.',
    parForce: { coutSignesPct: -6, critChance: 2 },
    passif: { stat: 'critChance', valeur: 0.5 },
  },
};

/** Ordre canonique d'affichage des couleurs. */
export const ORDRE_COULEURS = Object.keys(COULEURS);

/** taille → forme. */
export const FORMES = { 1: 'losange', 2: 'lancette', 3: 'rosette' };
const NOMS_FORMES = {
  losange: { nom: 'Losange', genre: 'm' },
  lancette: { nom: 'Lancette', genre: 'f' },
  rosette: { nom: 'Rosette', genre: 'f' },
};

/**
 * Les reliques de l'oculus. `regle` est l'identifiant que le jeu lit (regleRosace) ;
 * `teinte` colore le halo de la relique.
 */
export const SAINTS = [
  {
    id: 'brasierSansFond', type: 'saint', regle: 'brasierSansFond', teinte: '#ff6a2a',
    nom: 'Saint Fournel', titre: 'le Brasier sans fond',
    desc: 'Sa forge n\'avait pas de fond. La chaleur monte jusqu\'à 150 et les dégâts grimpent encore au-delà de 100, mais la lame refroidit deux fois plus vite.',
  },
  {
    id: 'benitierFele', type: 'saint', regle: 'benitierFele', teinte: '#9fd4ff',
    nom: 'Sainte Aiguebelle', titre: 'le Bénitier fêlé',
    desc: 'L\'eau bénite fuit par la fêlure : la trempe ne consomme que la moitié de la chaleur, mais l\'acier trempé tient moitié moins longtemps.',
  },
  {
    id: 'larmesDeLaNoyee', type: 'saint', regle: 'larmesDeLaNoyee', teinte: '#4f9bff',
    nom: 'Sainte Ondine des Profondeurs', titre: 'les Larmes de la Noyée',
    desc: 'Elle pleure encore sous la mer. Chaque trempe compte comme dans une flaque profonde, mais la lame refroidit 30 % plus vite.',
  },
  {
    id: 'requiemEnChaine', type: 'saint', regle: 'requiemEnChaine', teinte: '#ffd36a',
    nom: 'Saint Carillon', titre: 'le Requiem en chaîne',
    desc: 'Le glas ne s\'arrête jamais : un éclat qui touche une armure fêlée la fait éclater à son tour. Tes coups directs infligent 20 % de dégâts en moins.',
  },
  {
    id: 'ossuaireVivant', type: 'saint', regle: 'ossuaireVivant', teinte: '#e8dcc0',
    nom: 'Saint Osmond des Charniers', titre: 'l\'Ossuaire vivant',
    desc: 'Les os refusent de s\'unir : plus aucun Amalgame. Les éclats au sol mordent les ennemis pendant 8 s, mais l\'éclatement ne rend plus de chaleur.',
  },
  {
    id: 'mainDuBourreau', type: 'saint', regle: 'mainDuBourreau', teinte: '#d8322a',
    nom: 'Saint Tranchefer', titre: 'la Main du Bourreau',
    desc: 'Le bourreau ne vise pas, il abat. Plus aucun coup critique, mais tous tes dégâts sont multipliés par 1,4.',
  },
  {
    id: 'pasDuPenitent', type: 'saint', regle: 'pasDuPenitent', teinte: '#8fe0b0',
    nom: 'Saint Vadebout', titre: 'le Pas du Pénitent',
    desc: 'Il marchait sur les braises sans baisser les yeux. La fenêtre de contre-coup s\'ouvre à 0,4 s, mais l\'esquive ne rend plus invulnérable.',
  },
  {
    id: 'armureDeSuie', type: 'saint', regle: 'armureDeSuie', teinte: '#b49cff',
    nom: 'Sainte Fumerolle', titre: 'l\'Armure de suie',
    desc: 'Elle s\'est vêtue de la fumée de sa propre forge. Plus la lame est chaude, moins tu subis de dégâts, mais la chaleur ne multiplie plus tes dégâts au-delà de ×1.',
  },
];
const SAINTS_PAR_REGLE = new Map(SAINTS.map((s) => [s.regle, s]));
/** Les identifiants de règle connus. */
export const REGLES = SAINTS.map((s) => s.regle);

// ───────────────────────────── identifiants ─────────────────────────────

let compteur = 0;
/** Identifiant unique (session et sauvegardes) sans dépendre de crypto. */
export function nouvelId(prefixe = 'id') {
  compteur = (compteur + 1) % 1679616;
  return `${prefixe}-${Date.now().toString(36)}-${compteur.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const choisir = (liste, alea) => liste[Math.floor(alea() * liste.length) % liste.length];
const arrondi = (v) => Math.round(v * 100) / 100;

// ───────────────────────────── éclats de vitrail ─────────────────────────────

/** Adjectifs placés après le nom : [masculin, féminin]. */
const ADJECTIFS = [
  ['fêlé', 'fêlée'], ['noyé', 'noyée'], ['pâle', 'pâle'], ['ardent', 'ardente'], ['voilé', 'voilée'],
  ['ancien', 'ancienne'], ['givré', 'givrée'], ['enfumé', 'enfumée'], ['béni', 'bénie'], ['oublié', 'oubliée'],
  ['ruisselant', 'ruisselante'], ['muet', 'muette'], ['veiné', 'veinée'], ['sacré', 'sacrée'], ['nocturne', 'nocturne'],
  ['écaillé', 'écaillée'], ['limpide', 'limpide'], ['sanglant', 'sanglante'],
];
/** Adjectifs placés avant le nom, selon la taille : [masculin, féminin]. */
const PREFIXES = {
  1: [['Petit', 'Petite'], ['Menu', 'Menue'], ['Humble', 'Humble'], ['Vieux', 'Vieille']],
  2: [['Vieux', 'Vieille'], ['Haut', 'Haute'], ['Dernier', 'Dernière'], ['Fier', 'Fière']],
  3: [['Grand', 'Grande'], ['Haut', 'Haute'], ['Dernier', 'Dernière'], ['Sainte', 'Sainte']],
};

/** Nom poétique d'un éclat : « Lancette d'Ondine », « Rosette de la Cendre fêlée », « Vieux losange du Vent »… */
export function nommerEclat(couleur, taille, alea = Math.random) {
  const coul = COULEURS[couleur] || COULEURS.blanc;
  const forme = NOMS_FORMES[FORMES[taille] || 'losange'];
  const g = forme.genre === 'f' ? 1 : 0;
  const tirage = alea();
  if (tirage < 0.38) return `${forme.nom} ${coul.genitif}`;
  if (tirage < 0.82) return `${forme.nom} ${coul.genitif} ${choisir(ADJECTIFS, alea)[g]}`;
  // « Sainte » ne va qu'au féminin : un losange n'est jamais saint.
  const prefixes = PREFIXES[taille] || PREFIXES[1];
  let pre = choisir(prefixes, alea);
  if (pre[0] === 'Sainte' && g === 0) pre = ['Grand', 'Grande'];
  return `${pre[g]} ${forme.nom.toLowerCase()} ${coul.genitif}`;
}

/**
 * Tire un éclat de vitrail.
 * @param {number} ilvl — niveau d'objet 1 à 80 : plus il est haut, plus les grandes formes sont fréquentes
 * @param {{ bonus?: number, couleur?: string, alea?: () => number }} options — bonus : % de rareté en plus
 *   (augmente les chances de lancette et de rosette) ; couleur : force la couleur ; alea : générateur (tests)
 * @returns {{ id: string, type: 'vitrail', couleur: string, taille: 1|2|3, forme: string, nom: string }}
 */
export function tirerEclatVitrail(ilvl, { bonus = 0, couleur = null, alea = Math.random } = {}) {
  const n = Number.isFinite(+ilvl) ? +ilvl : 1;
  const t = Math.min(1, Math.max(0, (n - 1) / 79));
  const b = Math.max(0, Number.isFinite(+bonus) ? +bonus : 0) / 100;
  const w1 = 78 - 38 * t; // 78 → 40
  const w2 = (19 + 21 * t) * (1 + b); // 19 → 40
  const w3 = (3 + 17 * t) * (1 + 1.5 * b); // 3 → 20
  const r = alea() * (w1 + w2 + w3);
  const taille = r < w1 ? 1 : r < w1 + w2 ? 2 : 3;
  const c = COULEURS[couleur] ? couleur : choisir(ORDRE_COULEURS, alea);
  return { id: nouvelId('vitrail'), type: 'vitrail', couleur: c, taille, forme: FORMES[taille], nom: nommerEclat(c, taille, alea) };
}

/** Tire une relique de saint au hasard (nouvel objet, nouvel id). */
export function tirerSaint(alea = Math.random) {
  return { ...choisir(SAINTS, alea), id: nouvelId('saint') };
}

/** Le modèle de saint d'une règle (ou null). */
export const saintParRegle = (regle) => SAINTS_PAR_REGLE.get(regle) || null;

// ───────────────────────────── disposition ─────────────────────────────

/** Rosace vide : 6 pétales × 4 cases (0 = intérieure … 3 = extérieure) + l'oculus. */
export function etatVide() {
  return { petales: Array.from({ length: NB_PETALES }, () => Array(NB_CASES).fill(null)), oculus: null };
}

/** Nombre de pétales ouverts au niveau donné : 2 au niveau 1, puis un de plus tous les 5 niveaux (6 au niveau 21). */
export function petalesOuverts(niveau) {
  const n = Number.isFinite(+niveau) ? Math.max(1, Math.floor(+niveau)) : 1;
  return Math.min(NB_PETALES, 2 + Math.floor((n - 1) / 5));
}

/** Niveau auquel s'ouvre le pétale p (1, 1, 6, 11, 16, 21). */
export const niveauOuverturePetale = (p) => (p < 2 ? 1 : 5 * (p - 1) + 1);

/** Peut-on sertir un éclat dans cette case à ce niveau ? */
export function peutSertir(niveau, petale, caseIndex) {
  return Number.isInteger(petale) && Number.isInteger(caseIndex) && petale >= 0 && caseIndex >= 0
    && caseIndex < NB_CASES && petale < petalesOuverts(niveau);
}

const tailleValide = (t) => {
  const n = Number(t);
  return Number.isInteger(n) && n >= 1 && n <= 3 ? n : 0;
};
const eclatValide = (e) => !!e && typeof e === 'object' && !!COULEURS[e.couleur] && tailleValide(e.taille) > 0;

/** Un pétale est « pur » quand ses 4 cases portent des éclats de la même couleur. */
export function estPetalePur(petale) {
  if (!Array.isArray(petale) || petale.length < NB_CASES) return false;
  const c0 = eclatValide(petale[0]) ? petale[0].couleur : null;
  if (!c0) return false;
  for (let c = 1; c < NB_CASES; c++) if (!eclatValide(petale[c]) || petale[c].couleur !== c0) return false;
  return true;
}

const petaleDe = (etat, p) => {
  const petales = etat && typeof etat === 'object' && Array.isArray(etat.petales) ? etat.petales : null;
  return petales && Array.isArray(petales[p]) ? petales[p] : null;
};

/**
 * Passifs de la rosace : passif de la couleur × taille pour chaque éclat d'un pétale ouvert ;
 * un pétale pur double ses passifs. Les mods de même stat sont fusionnés.
 * @returns {Array<{ stat: string, valeur: number }>}
 */
export function modsRosace(etat, niveau) {
  const ouverts = petalesOuverts(niveau);
  const parCouleur = {};
  for (let p = 0; p < ouverts; p++) {
    const petale = petaleDe(etat, p);
    if (!petale) continue;
    const mult = estPetalePur(petale) ? 2 : 1;
    for (let c = 0; c < NB_CASES; c++) {
      const e = petale[c];
      if (!eclatValide(e)) continue;
      parCouleur[e.couleur] = (parCouleur[e.couleur] || 0) + tailleValide(e.taille) * mult;
    }
  }
  const totaux = new Map();
  for (const id of ORDRE_COULEURS) {
    if (!parCouleur[id]) continue;
    const { stat, valeur } = COULEURS[id].passif;
    totaux.set(stat, (totaux.get(stat) || 0) + valeur * parCouleur[id]);
  }
  return [...totaux].map(([stat, valeur]) => ({ stat, valeur: arrondi(valeur) }));
}

/**
 * Colonnes de lumière : une par pétale ouvert portant au moins un éclat.
 * - couleur : couleur dominante (somme des tailles) ; égalité → celle de l'éclat le plus intérieur ;
 * - force : somme des tailles de la couleur dominante (× 1,5 arrondi si le pétale est pur) ;
 * - secondaire : deuxième couleur présente (même classement) ou null.
 * @returns {Array<{ petale: number, angle: number, couleur: string, force: number, pure: boolean, secondaire: string|null }>}
 */
export function colonnesRosace(etat, niveau) {
  const ouverts = petalesOuverts(niveau);
  const colonnes = [];
  for (let p = 0; p < ouverts; p++) {
    const petale = petaleDe(etat, p);
    if (!petale) continue;
    const groupes = new Map();
    for (let c = 0; c < NB_CASES; c++) {
      const e = petale[c];
      if (!eclatValide(e)) continue;
      const g = groupes.get(e.couleur) || { couleur: e.couleur, total: 0, premier: c };
      g.total += tailleValide(e.taille);
      groupes.set(e.couleur, g);
    }
    if (!groupes.size) continue;
    const tri = [...groupes.values()].sort((a, b) => b.total - a.total || a.premier - b.premier);
    const pure = estPetalePur(petale);
    colonnes.push({
      petale: p,
      angle: (p * Math.PI) / 3,
      couleur: tri[0].couleur,
      force: pure ? Math.round(tri[0].total * 1.5) : tri[0].total,
      pure,
      secondaire: tri[1] ? tri[1].couleur : null,
    });
  }
  return colonnes;
}

/** Libellé d'une colonne : « Colonne d'Ondine · force 4 », « … · pure ✦ ». */
export function libelleColonne(col) {
  const coul = COULEURS[col && col.couleur];
  if (!coul) return 'Colonne éteinte';
  return `Colonne ${coul.genitif} · force ${col.force}${col.pure ? ' · pure ✦' : ''}`;
}

/** Règles actives de la rosace (celle de la relique de l'oculus), sous forme de Set. */
export function regleRosace(etat) {
  const regle = etat && typeof etat === 'object' && etat.oculus && typeof etat.oculus === 'object' ? etat.oculus.regle : null;
  return SAINTS_PAR_REGLE.has(regle) ? new Set([regle]) : new Set();
}

// ───────────────────────────── manipulation ─────────────────────────────

/** Sertit un éclat (sans contrôle de niveau : voir peutSertir). Renvoie l'éclat déplacé (ou null). */
export function poserEclat(etat, petale, caseIndex, eclat) {
  const p = petaleDe(etat, petale);
  if (!p || caseIndex < 0 || caseIndex >= NB_CASES) return null;
  const ancien = p[caseIndex] || null;
  p[caseIndex] = eclat || null;
  return ancien;
}

/** Retire l'éclat d'une case. Renvoie l'éclat retiré (ou null). */
export function retirerEclat(etat, petale, caseIndex) {
  return poserEclat(etat, petale, caseIndex, null);
}

// ───────────────────────────── réparation des sauvegardes ─────────────────────────────

const idValide = (id) => (typeof id === 'string' && id.length > 0 && id.length < 120) || (typeof id === 'number' && Number.isFinite(id));

/** Répare un éclat lu dans une sauvegarde ; null s'il est irrécupérable (couleur inconnue, taille hors 1–3). */
export function nettoyerEclat(e) {
  try {
    if (!e || typeof e !== 'object' || Array.isArray(e) || !COULEURS[e.couleur]) return null;
    const taille = tailleValide(e.taille);
    if (!taille) return null;
    const nom = typeof e.nom === 'string' && e.nom.trim() && e.nom.length <= 80 ? e.nom.trim() : nommerEclat(e.couleur, taille);
    return { id: idValide(e.id) ? String(e.id) : nouvelId('vitrail'), type: 'vitrail', couleur: e.couleur, taille, forme: FORMES[taille], nom };
  } catch {
    return null;
  }
}

/** Répare une relique de saint ; null si sa règle est inconnue. Les textes sont repris du modèle. */
export function nettoyerSaint(s) {
  try {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
    const modele = SAINTS_PAR_REGLE.get(s.regle);
    if (!modele) return null;
    return { ...modele, id: idValide(s.id) ? String(s.id) : nouvelId('saint') };
  } catch {
    return null;
  }
}

/**
 * Répare une rosace chargée (longueurs fausses, couleurs inconnues, doublons, n'importe quoi) sans jamais lever
 * d'exception. Renvoie toujours un NOUVEL état propre : utiliser la valeur de retour.
 */
export function nettoyerRosace(etat) {
  const propre = etatVide();
  try {
    if (!etat || typeof etat !== 'object' || Array.isArray(etat)) return propre;
    const vus = new Set();
    const petales = Array.isArray(etat.petales) ? etat.petales : [];
    for (let p = 0; p < NB_PETALES; p++) {
      const source = Array.isArray(petales[p]) ? petales[p] : [];
      for (let c = 0; c < NB_CASES; c++) {
        const e = nettoyerEclat(source[c]);
        if (e && !vus.has(e.id)) {
          vus.add(e.id);
          propre.petales[p][c] = e;
        }
      }
    }
    propre.oculus = nettoyerSaint(etat.oculus);
  } catch {
    // sauvegarde illisible : on garde ce qui a pu être sauvé
  }
  return propre;
}
