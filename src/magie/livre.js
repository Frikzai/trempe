// Livre des sorts : neuf sorts de braise lancés d'un seul appui (touches 1 à 4).
// Coût en chaleur + temps de recharge ; la Pluie de fonte consomme toute la chaleur.
import { cheminSVG } from './signes.js';

export const SORTS = {
  boule: { id: 'boule', nom: 'Boule de feu', glyphe: '✹', couleur: '#ff7a2a', cout: 6, recharge: 0.42, incant: 0.12, pose: 'avant',
    desc: 'Une boule de fonte file sur l’armure visée et explose. Peu chère : enchaîne-les.' },
  foudre: { id: 'foudre', nom: 'Foudre', glyphe: 'ϟ', couleur: '#9fd0ff', cout: 12, recharge: 1.4, incant: 0.1, pose: 'avant', signe: 'eclair',
    desc: 'Un éclair jaillit de la lame et saute d’armure en armure ; elles chancellent.' },
  couronne: { id: 'couronne', nom: 'Couronne de braise', glyphe: '❂', couleur: '#ff5a1a', cout: 18, recharge: 4.5, incant: 0.22, pose: 'sol', signe: 'cercle',
    desc: 'Un anneau de piliers de feu jaillit tout autour de toi et embrase les armures.' },
  pluie: { id: 'pluie', nom: 'Pluie de fonte', glyphe: '☄', couleur: '#ffb050', cout: 0, min: 45, recharge: 12, incant: 0.4, pose: 'ciel', ultime: true,
    desc: 'Consomme toute ta chaleur : une pluie de météores s’abat sur l’arène, d’autant plus dense que la lame était chaude.' },
  vapeur: { id: 'vapeur', nom: 'Lame de vapeur', glyphe: '≈', couleur: '#dfe9ff', cout: 9, recharge: 1.1, incant: 0.1, pose: 'avant', signe: 'trait',
    desc: 'Un croissant de vapeur file droit devant et tranche tout sur son passage.' },
  meteores: { id: 'meteores', nom: 'Forge céleste', glyphe: '▲', couleur: '#ff8a3a', cout: 24, recharge: 7, incant: 0.3, pose: 'ciel', signe: 'triangle',
    desc: 'Trois météores de fonte s’abattent sur les armures les plus proches.' },
  larmes: { id: 'larmes', nom: 'Larmes d’Ondine', glyphe: '♒', couleur: '#5aa8ff', cout: 16, recharge: 6, incant: 0.22, pose: 'ciel', signe: 'v',
    desc: 'Une pluie de lances d’eau devant toi : elle blesse, ralentit, et creuse des flaques pour la Trempe.' },
  glas: { id: 'glas', nom: 'Glas', glyphe: '◉', couleur: '#a8c8ff', cout: 22, recharge: 9, incant: 0.3, pose: 'ciel', signe: 'chute',
    desc: 'Une cloche spectrale tombe et sonne trois fois : tout ce qui l’entend chancelle.' },
  maelstrom: { id: 'maelstrom', nom: 'Maelström', glyphe: '❖', couleur: '#6fd0ff', cout: 26, recharge: 10, incant: 0.26, pose: 'sol', signe: 'spirale',
    desc: 'Un tourbillon d’eau et de vapeur aspire les armures, puis explose.' },
};
export const ORDRE_SORTS = ['boule', 'foudre', 'couronne', 'pluie', 'vapeur', 'meteores', 'larmes', 'glas', 'maelstrom'];
export const SORTS_DEPART = ['boule', 'foudre', 'couronne', 'pluie'];
export const BARRE_DEPART = ['boule', 'foudre', 'couronne', 'pluie'];
/** Anciens signes tracés → sorts (migration des pages déjà trouvées). */
export const DEPUIS_SIGNE = { cercle: 'couronne', triangle: 'meteores', v: 'larmes', eclair: 'foudre', chute: 'glas', trait: 'vapeur', spirale: 'maelstrom' };

/** Sceau décoratif d'un sort (tracé SVG dans un carré de 100). */
export function cheminSort(id, taille = 100) {
  const s = SORTS[id];
  if (s && s.signe) return cheminSVG(s.signe, taille);
  const k = taille / 100;
  const p = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * k).toFixed(1)} ${(y * k).toFixed(1)}`).join(' ');
  if (id === 'boule') {
    // flamme en spirale qui s'ouvre
    const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * Math.PI * 3.2, r = 6 + t * 30; pts.push([50 + Math.cos(a) * r, 54 - Math.sin(a) * r * 0.9 - t * 6]); }
    return p(pts);
  }
  // pluie : trois traits obliques qui tombent
  return `${p([[26, 14], [44, 50]])} ${p([[46, 22], [64, 58]])} ${p([[66, 30], [84, 66]])} ${p([[18, 84], [84, 84]])}`;
}

/** Normalise la liste des sorts appris d'une sauvegarde (anciens ids de signes compris). */
export function sortsAppris(liste) {
  const res = new Set(SORTS_DEPART);
  for (const x of liste || []) { const id = SORTS[x] ? x : DEPUIS_SIGNE[x]; if (id) res.add(id); }
  return res;
}
export function barreValide(barre, appris) {
  const b = Array.isArray(barre) ? barre.slice(0, 4) : [];
  for (let i = 0; i < 4; i++) if (!SORTS[b[i]] || !appris.has(b[i])) b[i] = BARRE_DEPART[i];
  return b;
}

// ------------------------------------------------------------------ barre d'actions personnalisable
/** Boutons de la barre, dans l'ordre d'affichage : clic gauche, clic droit, puis le clavier. */
export const EMPLACEMENTS_BARRE = ['g', 'd', 'q', 'e', 'r', 'f', '1', '2', '3', '4'];
export const BARRE_ACTIONS_DEPART = { g: 'taille', d: 'marteau', q: 'sort:boule', e: 'art', r: 'sort:foudre', f: 'trempe', 1: 'sort:couronne', 2: 'sort:pluie', 3: null, 4: null };
/** Gestes de base (non-sorts) qu'on peut poser sur n'importe quel bouton. */
export const GESTES = {
  taille: { nom: 'Taille', glyphe: '⟋', couleur: '#ffb070', desc: 'Enchaînement de coups légers ; il chauffe la lame.' },
  marteau: { nom: 'Marteau', glyphe: '⤓', couleur: '#ff8a3a', desc: 'Coup lourd ; maintiens pour charger un marteau-pilon. Fait éclater les armures fêlées.' },
  trempe: { nom: 'Trempe', glyphe: '♨', couleur: '#7ab8ff', desc: 'Plante la lame : la chaleur explose en vapeur, énorme dans une flaque, puis l’acier se durcit.' },
  art: { nom: 'Art de l’arme', glyphe: '✦', couleur: '#e8c890', desc: 'La technique propre à l’arme équipée.' },
};
export const ACTIONS_POSSIBLES = (appris) => [...Object.keys(GESTES), ...[...appris].map((id) => 'sort:' + id)];

/** Barre d'une sauvegarde rendue valide : actions connues, sorts appris, pas de doublon. */
export function barreActionsValide(barre, appris) {
  const b = {};
  const vu = new Set();
  const ok = (a) => a && !vu.has(a) && (GESTES[a] || (a.startsWith('sort:') && appris.has(a.slice(5))));
  const source = barre && typeof barre === 'object' ? barre : BARRE_ACTIONS_DEPART;
  for (const k of EMPLACEMENTS_BARRE) { const a = source[k]; if (ok(a)) { b[k] = a; vu.add(a); } else b[k] = null; }
  // les gestes de base ne disparaissent jamais : un geste absent reprend une place libre
  for (const g of Object.keys(GESTES)) if (!vu.has(g)) { const libre = EMPLACEMENTS_BARRE.find((k) => !b[k]); if (libre) { b[libre] = g; vu.add(g); } }
  return b;
}
/** Pose l'action sur le bouton ; si elle était ailleurs, les deux boutons échangent leurs actions. */
export function poserAction(barre, bouton, action) {
  const b = { ...barre };
  const ancien = Object.keys(b).find((k) => b[k] === action);
  if (ancien) b[ancien] = b[bouton] || null;
  b[bouton] = action;
  return b;
}
/** Pose une action sur le premier bouton libre (rien si elle est déjà sur la barre ou si tout est pris). */
export function poserSiLibre(barre, action) {
  const b = { ...(barre || BARRE_ACTIONS_DEPART) };
  if (Object.values(b).includes(action)) return b;
  const libre = EMPLACEMENTS_BARRE.find((k) => !b[k]);
  if (libre) b[libre] = action;
  return b;
}
