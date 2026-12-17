// Tests de la Rosace (données pures) : node scripts/test-rosace.mjs
import { STATS } from '../src/rpg/catalogue.js';
import {
  COULEURS, ORDRE_COULEURS, FORMES, SAINTS, REGLES, NB_PETALES, NB_CASES,
  tirerEclatVitrail, tirerSaint, etatVide, petalesOuverts, niveauOuverturePetale, peutSertir,
  modsRosace, colonnesRosace, regleRosace, nettoyerRosace, nettoyerEclat, nettoyerSaint,
  estPetalePur, libelleColonne, poserEclat, retirerEclat,
} from '../src/rpg/rosace.js';

let echecs = 0;
let total = 0;
function verifier(cond, msg) {
  total++;
  if (!cond) {
    echecs++;
    console.error('ÉCHEC :', msg);
  }
}
const egal = (a, b, msg) => verifier(Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b), `${msg} — obtenu ${JSON.stringify(a)}, attendu ${JSON.stringify(b)}`);
const proche = (a, b, msg) => verifier(Math.abs(a - b) < 1e-9, `${msg} — obtenu ${a}, attendu ${b}`);

// ── Couleurs ──
egal(ORDRE_COULEURS, ['rouge', 'bleu', 'or', 'vert', 'violet', 'blanc'], 'six couleurs dans l\'ordre');
for (const id of ORDRE_COULEURS) {
  const c = COULEURS[id];
  verifier(c.id === id, `couleur ${id} : id`);
  verifier(typeof c.nom === 'string' && c.nom, `couleur ${id} : nom`);
  verifier(/^#[0-9a-f]{6}$/i.test(c.hex), `couleur ${id} : hex`);
  verifier(typeof c.pouvoir === 'string' && c.pouvoir.length > 20, `couleur ${id} : pouvoir`);
  verifier(!!STATS[c.passif.stat], `couleur ${id} : stat passive ${c.passif.stat} absente de STATS`);
  verifier(c.passif.valeur > 0 && c.passif.valeur <= 4, `couleur ${id} : valeur passive raisonnable`);
}

// ── Saints ──
egal(SAINTS.length, 8, 'huit saints');
egal(new Set(REGLES), new Set(['brasierSansFond', 'benitierFele', 'larmesDeLaNoyee', 'requiemEnChaine', 'ossuaireVivant', 'mainDuBourreau', 'pasDuPenitent', 'armureDeSuie']), 'règles exactes');
egal([...new Set(REGLES)].sort(), ['armureDeSuie', 'benitierFele', 'brasierSansFond', 'larmesDeLaNoyee', 'mainDuBourreau', 'ossuaireVivant', 'pasDuPenitent', 'requiemEnChaine'], 'les 8 règles, sans doublon');
for (const s of SAINTS) {
  verifier(s.type === 'saint' && s.nom && s.titre && s.desc && s.regle && s.id, `saint ${s.regle} : champs`);
}
const idsSaints = new Set();
for (let i = 0; i < 200; i++) {
  const s = tirerSaint();
  verifier(REGLES.includes(s.regle) && s.type === 'saint', 'tirerSaint : règle connue');
  verifier(!idsSaints.has(s.id), 'tirerSaint : id neuf');
  idsSaints.add(s.id);
}
const s1 = tirerSaint();
s1.nom = 'modifié';
verifier(SAINTS.every((s) => s.nom !== 'modifié'), 'tirerSaint renvoie une copie');

// ── Éclats ──
const ids = new Set();
const parIlvl = {};
for (const ilvl of [1, 10, 25, 40, 60, 80]) {
  const tailles = [0, 0, 0, 0];
  for (let i = 0; i < 1000; i++) {
    const e = tirerEclatVitrail(ilvl);
    verifier(e.type === 'vitrail', 'éclat : type');
    verifier(!!COULEURS[e.couleur], `éclat : couleur ${e.couleur}`);
    verifier([1, 2, 3].includes(e.taille), `éclat : taille ${e.taille}`);
    verifier(e.forme === FORMES[e.taille], `éclat : forme ${e.forme} ≠ taille ${e.taille}`);
    verifier(typeof e.nom === 'string' && e.nom.length > 5 && !e.nom.includes('undefined'), `éclat : nom ${e.nom}`);
    verifier(!ids.has(e.id), 'éclat : id unique');
    verifier(!!STATS[COULEURS[e.couleur].passif.stat], 'éclat : stat de passif connue');
    ids.add(e.id);
    tailles[e.taille]++;
  }
  parIlvl[ilvl] = tailles;
}
const moyenne = (t) => (t[1] + 2 * t[2] + 3 * t[3]) / (t[1] + t[2] + t[3]);
verifier(moyenne(parIlvl[80]) > moyenne(parIlvl[1]) + 0.3, `la taille moyenne monte avec le niveau d'objet (${moyenne(parIlvl[1]).toFixed(2)} → ${moyenne(parIlvl[80]).toFixed(2)})`);
verifier(parIlvl[1][3] < parIlvl[80][3], 'plus de rosettes à haut niveau');
{
  const t0 = [0, 0, 0, 0];
  const tb = [0, 0, 0, 0];
  for (let i = 0; i < 4000; i++) {
    t0[tirerEclatVitrail(30).taille]++;
    tb[tirerEclatVitrail(30, { bonus: 200 }).taille]++;
  }
  verifier(moyenne(tb) > moyenne(t0), 'le bonus de rareté grossit les éclats');
}
egal(tirerEclatVitrail(20, { couleur: 'vert' }).couleur, 'vert', 'couleur forcée');
verifier(!!COULEURS[tirerEclatVitrail('n\'importe quoi', { bonus: NaN }).couleur], 'ilvl et bonus invalides tolérés');
// Accord des adjectifs : un losange n'est jamais « fêlée », une rosette jamais « fêlé ».
const FEMININS = ['fêlée', 'noyée', 'ardente', 'voilée', 'ancienne', 'givrée', 'enfumée', 'bénie', 'oubliée', 'ruisselante', 'muette', 'veinée', 'sacrée', 'écaillée', 'sanglante', 'Petite', 'Menue', 'Vieille', 'Haute', 'Dernière', 'Fière', 'Grande', 'Sainte'];
const MASCULINS = ['fêlé', 'noyé', 'ardent', 'voilé', 'ancien', 'givré', 'enfumé', 'béni', 'oublié', 'ruisselant', 'muet', 'veiné', 'sacré', 'écaillé', 'sanglant', 'Petit', 'Menu', 'Vieux', 'Haut', 'Dernier', 'Fier', 'Grand'];
for (let i = 0; i < 3000; i++) {
  const e = tirerEclatVitrail(60);
  const mots = e.nom.split(' ');
  const interdits = e.forme === 'losange' ? FEMININS : MASCULINS;
  verifier(!mots.some((m) => interdits.includes(m)), `accord avec la forme (${e.forme}) : ${e.nom}`);
}
console.log('Exemples de noms :', Array.from({ length: 8 }, () => tirerEclatVitrail(60).nom).join(' | '));

// ── Pétales ouverts ──
egal([1, 5, 6, 10, 11, 15, 16, 20, 21, 50, 70].map(petalesOuverts), [2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 6], 'petalesOuverts');
egal(petalesOuverts(undefined), 2, 'petalesOuverts(niveau invalide)');
egal(petalesOuverts(-3), 2, 'petalesOuverts(niveau négatif)');
for (let p = 0; p < NB_PETALES; p++) {
  const n = niveauOuverturePetale(p);
  verifier(petalesOuverts(n) > p && (n === 1 || petalesOuverts(n - 1) <= p), `niveauOuverturePetale(${p}) = ${n} cohérent`);
}
verifier(peutSertir(1, 1, 3) && !peutSertir(1, 2, 0) && !peutSertir(21, 5, 4) && peutSertir(21, 5, 0), 'peutSertir');

// ── Mods ──
let n = 0;
const E = (couleur, taille) => ({ id: `t${++n}`, type: 'vitrail', couleur, taille, forme: FORMES[taille], nom: 'test' });
{
  const etat = etatVide();
  etat.petales[0][0] = E('rouge', 2);
  etat.petales[0][3] = E('bleu', 1);
  etat.petales[1][1] = E('rouge', 3);
  etat.petales[2][0] = E('violet', 3); // pétale 2 fermé au niveau 1
  const mods = modsRosace(etat, 1);
  const m = Object.fromEntries(mods.map((x) => [x.stat, x.valeur]));
  proche(m.chaleurGainPct, 3 * 5, 'rouge : 3 × (2 + 3)');
  proche(m.trempeRayonPct, 3, 'bleu : 3 × 1');
  verifier(m.pvPct === undefined, 'un pétale fermé ne compte pas');
  const m6 = Object.fromEntries(modsRosace(etat, 6).map((x) => [x.stat, x.valeur]));
  proche(m6.pvPct, 4.5, 'pétale ouvert au niveau 6 : violet 1,5 × 3');
  for (const x of modsRosace(etat, 70)) verifier(!!STATS[x.stat], `mod ${x.stat} dans STATS`);
  egal(new Set(mods.map((x) => x.stat)).size, mods.length, 'mods fusionnés par stat');
}
{
  // pétale pur : passifs doublés
  const etat = etatVide();
  for (let c = 0; c < NB_CASES; c++) etat.petales[0][c] = E('blanc', 1);
  verifier(estPetalePur(etat.petales[0]), 'pétale pur détecté');
  egal(modsRosace(etat, 1), [{ stat: 'critChance', valeur: 4 }], 'pur : 0,5 × 4 × 2');
  etat.petales[0][3] = E('or', 1);
  verifier(!estPetalePur(etat.petales[0]), 'pétale mêlé non pur');
  etat.petales[0][3] = null;
  verifier(!estPetalePur(etat.petales[0]), 'pétale incomplet non pur');
}
egal(modsRosace(etatVide(), 70), [], 'rosace vide : aucun mod');
egal(modsRosace(null, 10), [], 'état nul : aucun mod');

// ── Colonnes ──
{
  const etat = etatVide();
  egal(colonnesRosace(etat, 70), [], 'aucune colonne sans éclat');
  // dominance par taille totale
  etat.petales[0] = [E('bleu', 1), E('rouge', 3), E('bleu', 1), null];
  // égalité 2 / 2 : l'éclat le plus intérieur (case 0 = vert) l'emporte
  etat.petales[1] = [E('vert', 2), null, E('or', 2), null];
  // égalité dont le plus intérieur est en case 1
  etat.petales[2] = [null, E('or', 1), E('violet', 1), null];
  // pur : quatre losanges → force round(4 × 1,5) = 6
  etat.petales[3] = [E('blanc', 1), E('blanc', 1), E('blanc', 1), E('blanc', 1)];
  // pur : quatre rosettes → round(12 × 1,5) = 18
  etat.petales[4] = [E('rouge', 3), E('rouge', 3), E('rouge', 3), E('rouge', 3)];
  // pur : 1+2+2+2 = 7 → round(10,5) = 11
  etat.petales[5] = [E('violet', 1), E('violet', 2), E('violet', 2), E('violet', 2)];
  const cols = colonnesRosace(etat, 70);
  egal(cols.length, 6, 'six colonnes');
  const c0 = cols[0];
  egal([c0.petale, c0.couleur, c0.force, c0.pure, c0.secondaire], [0, 'rouge', 3, false, 'bleu'], 'dominance : rouge 3 > bleu 2');
  proche(c0.angle, 0, 'angle pétale 0');
  egal([cols[1].couleur, cols[1].force, cols[1].secondaire], ['vert', 2, 'or'], 'égalité : le plus intérieur gagne');
  proche(cols[1].angle, Math.PI / 3, 'angle pétale 1');
  egal([cols[2].couleur, cols[2].secondaire], ['or', 'violet'], 'égalité : case 1 avant case 2');
  egal([cols[3].couleur, cols[3].force, cols[3].pure, cols[3].secondaire], ['blanc', 6, true, null], 'pur : 4 losanges');
  egal([cols[4].force, cols[4].pure], [18, true], 'pur : 4 rosettes');
  egal(cols[5].force, 11, 'pur : arrondi de 10,5');
  proche(cols[5].angle, (5 * Math.PI) / 3, 'angle pétale 5');
  // fermeture
  egal(colonnesRosace(etat, 1).map((c) => c.petale), [0, 1], 'niveau 1 : seuls les pétales 0 et 1');
  egal(colonnesRosace(etat, 11).length, 4, 'niveau 11 : quatre colonnes');
  verifier(libelleColonne(cols[0]) === 'Colonne de Braise · force 3', `libellé : ${libelleColonne(cols[0])}`);
  verifier(libelleColonne(cols[3]).endsWith('pure ✦'), 'libellé pur');
  verifier(libelleColonne({ couleur: 'bleu', force: 4 }) === 'Colonne d\'Ondine · force 4', 'libellé Ondine');
  // passifs : pétales purs doublés
  const m = Object.fromEntries(modsRosace(etat, 70).map((x) => [x.stat, x.valeur]));
  proche(m.chaleurGainPct, 3 * 3 + 3 * 12 * 2, 'passif rouge (pétale 0 + pétale pur 4)');
  proche(m.critChance, 0.5 * 4 * 2, 'passif blanc pur');
}

// ── Règles ──
{
  const etat = etatVide();
  egal([...regleRosace(etat)], [], 'pas de saint : aucune règle');
  etat.oculus = tirerSaint();
  const r = regleRosace(etat);
  verifier(r instanceof Set && r.size === 1 && r.has(etat.oculus.regle), 'règle du saint');
  etat.oculus = { regle: 'inconnue' };
  egal(regleRosace(etat).size, 0, 'règle inconnue ignorée');
  egal(regleRosace(null).size, 0, 'regleRosace(null)');
}

// ── Manipulation ──
{
  const etat = etatVide();
  const a = E('or', 2);
  const b = E('vert', 1);
  egal(poserEclat(etat, 0, 1, a), null, 'poser dans une case vide');
  egal(poserEclat(etat, 0, 1, b), a, 'poser renvoie l\'éclat déplacé');
  egal(retirerEclat(etat, 0, 1), b, 'retirer renvoie l\'éclat');
  egal(etat.petales[0][1], null, 'case vidée');
  egal(poserEclat(etat, 9, 0, a), null, 'pétale hors limites ignoré');
}

// ── Réparation ──
{
  const ordures = [
    undefined, null, 0, 42, 'rosace', [], [1, 2, 3], {}, { petales: 'non' }, { petales: [] }, { petales: {} },
    { petales: [[1, 2], null, 'x', [{}, { couleur: 'rose', taille: 2 }]] },
    { petales: Array(12).fill(Array(9).fill({ couleur: 'bleu', taille: 9 })) },
    { oculus: { regle: 'toString' } }, { oculus: 'saint' }, { oculus: [1] },
    { get petales() { throw new Error('piège'); } },
    new Proxy({}, { get() { throw new Error('piège'); } }),
  ];
  for (const o of ordures) {
    let propre;
    try {
      propre = nettoyerRosace(o);
    } catch (err) {
      verifier(false, `nettoyerRosace a levé : ${err.message}`);
      continue;
    }
    verifier(Array.isArray(propre.petales) && propre.petales.length === NB_PETALES, 'réparé : 6 pétales');
    verifier(propre.petales.every((p) => Array.isArray(p) && p.length === NB_CASES), 'réparé : 4 cases');
    verifier(propre.oculus === null || REGLES.includes(propre.oculus.regle), 'réparé : oculus valide ou nul');
    verifier(modsRosace(propre, 70).length >= 0 && colonnesRosace(propre, 70).length >= 0, 'réparé : utilisable');
  }
  const brouillon = {
    petales: [
      [{ id: 'a', couleur: 'bleu', taille: '2', forme: 'rosette', nom: '' }, { id: 'b', couleur: 'cyan', taille: 1 }, { couleur: 'or', taille: 3 }],
      [{ id: 'a', couleur: 'bleu', taille: 2 }, { id: 'z', couleur: 'vert', taille: 4 }, null, null, { id: 'trop', couleur: 'or', taille: 1 }],
      null,
    ],
    oculus: { id: 7, regle: 'mainDuBourreau', nom: 'faux', desc: 42 },
  };
  const propre = nettoyerRosace(brouillon);
  const a = propre.petales[0][0];
  egal([a.id, a.taille, a.forme, a.type], ['a', 2, 'lancette', 'vitrail'], 'taille en texte convertie, forme re-dérivée');
  verifier(typeof a.nom === 'string' && a.nom.length > 3, 'nom manquant régénéré');
  egal(propre.petales[0][1], null, 'couleur inconnue retirée');
  verifier(propre.petales[0][2] && typeof propre.petales[0][2].id === 'string', 'id manquant régénéré');
  egal(propre.petales[1][0], null, 'doublon d\'id retiré');
  egal(propre.petales[1][1], null, 'taille hors 1–3 retirée');
  egal(propre.petales[1].length, 4, 'pétale trop long tronqué');
  egal([propre.oculus.id, propre.oculus.regle, propre.oculus.type], ['7', 'mainDuBourreau', 'saint'], 'saint réparé');
  verifier(propre.oculus.nom !== 'faux' && typeof propre.oculus.desc === 'string', 'textes du saint repris du modèle');
  verifier(propre !== brouillon, 'nouvel objet renvoyé');
  // aller-retour JSON
  const etat = etatVide();
  etat.petales[0][0] = tirerEclatVitrail(40);
  etat.oculus = tirerSaint();
  egal(nettoyerRosace(JSON.parse(JSON.stringify(etat))), etat, 'aller-retour JSON intact');
  egal(nettoyerEclat({ couleur: 'or', taille: 0 }), null, 'nettoyerEclat taille 0');
  egal(nettoyerSaint({ regle: 'brasierSansFond' }).regle, 'brasierSansFond', 'nettoyerSaint');
}

console.log(`${total - echecs} / ${total} vérifications réussies`);
if (echecs) {
  console.error(`${echecs} échec(s)`);
  process.exit(1);
}
