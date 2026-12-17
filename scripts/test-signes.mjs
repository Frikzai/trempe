/**
 * TREMPE — banc d'essai des « Signes de braise ».
 *
 *   node scripts/test-signes.mjs [graine] [échantillons-par-signe]
 *
 * Génère des tracés synthétiques INDÉPENDANTS des gabarits du reconnaisseur
 * (proportions, sommets, nombre de tours, arrondis variables), puis :
 * échelle aléatoire 20–600 px, décalage, rotation ±15°, bruit point à point
 * de 2 à 5 % de la taille, vitesse irrégulière (espacement des points),
 * dépassement aux extrémités, sens autorisés. Mesure la matrice de
 * confusion, le taux d'acceptation des gribouillis et des tressaillements,
 * et des formes « presque » (informatif).
 */
import {
  SIGNES, ORDRE_SIGNES, reconnaitre, diagnostiquer, pointsCanoniques, cheminSVG,
} from '../src/magie/signes.js';

const GRAINE = Number(process.argv[2] ?? 20261217) >>> 0;
const PAR_SIGNE = Number(process.argv[3] ?? 500);
const OBJECTIF_SIGNE = 0.95;
const OBJECTIF_REJET = 0.10;
// options passées au reconnaisseur (SEUIL_SIGNES=0.78 pour essayer un autre seuil)
const OPTS = process.env.SEUIL_SIGNES ? { seuil: Number(process.env.SEUIL_SIGNES) } : {};

// ------------------------------------------------------------------
// Hasard reproductible (mulberry32)
// ------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const alea = mulberry32(GRAINE);
const U = (a, b) => a + (b - a) * alea();
const pile = () => alea() < 0.5;
const choix = (t) => t[Math.floor(alea() * t.length)];
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// ------------------------------------------------------------------
// Outils de génération
// ------------------------------------------------------------------
const P = (x, y) => ({ x, y });
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
function longueur(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]); return L; }

/** Densifie une polyligne (pas fixe). */
function densifier(pts, pasD = 0.004) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.max(1, Math.ceil(dist(a, b) / pasD));
    for (let k = 1; k <= n; k++) out.push(P(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n));
  }
  return out;
}

/** Polyligne aux angles arrondis (Bézier quadratique de rayon r). */
function arrondie(sommets, r) {
  if (r <= 0 || sommets.length < 3) return densifier(sommets);
  const out = [sommets[0]];
  for (let i = 1; i < sommets.length - 1; i++) {
    const a = sommets[i - 1], s = sommets[i], b = sommets[i + 1];
    const la = dist(a, s), lb = dist(s, b);
    const ra = Math.min(r, la * 0.4), rb = Math.min(r, lb * 0.4);
    const p1 = P(s.x + (a.x - s.x) * ra / la, s.y + (a.y - s.y) * ra / la);
    const p2 = P(s.x + (b.x - s.x) * rb / lb, s.y + (b.y - s.y) * rb / lb);
    out.push(p1);
    for (let k = 1; k <= 12; k++) {
      const t = k / 12;
      out.push(P((1 - t) ** 2 * p1.x + 2 * (1 - t) * t * s.x + t * t * p2.x, (1 - t) ** 2 * p1.y + 2 * (1 - t) * t * s.y + t * t * p2.y));
    }
  }
  out.push(sommets[sommets.length - 1]);
  return densifier(out);
}

/** Prolonge la fin du tracé le long de sa tangente (dépassement), longueur l (unités de forme). */
function prolongerFin(pts, l, crochet = 0) {
  if (l <= 0 && crochet <= 0) return pts;
  const n = pts.length;
  const a = pts[Math.max(0, n - 6)], b = pts[n - 1];
  const d = dist(a, b) || 1;
  const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
  const out = pts.slice();
  const fin = P(b.x + ux * l, b.y + uy * l);
  out.push(...densifier([b, fin]).slice(1));
  if (crochet > 0) {
    const ang = U(100, 170) * DEG * (pile() ? 1 : -1);
    const cx = ux * Math.cos(ang) - uy * Math.sin(ang), cy = ux * Math.sin(ang) + uy * Math.cos(ang);
    out.push(...densifier([fin, P(fin.x + cx * crochet, fin.y + cy * crochet)]).slice(1));
  }
  return out;
}
function prolongerDebut(pts, l, crochet = 0) {
  return prolongerFin(pts.slice().reverse(), l, crochet).reverse();
}

// ------------------------------------------------------------------
// Formes vraies (une par signe, avec variations)
// ------------------------------------------------------------------
const FORMES = {
  cercle() {
    const ry = U(0.78, 1.25), a0 = U(0, TAU), sens = pile() ? 1 : -1;
    const tours = U(0.93, 1.15), ph = U(0, TAU), w = U(0, 0.05);
    const pts = [];
    const m = 400;
    for (let i = 0; i <= m; i++) {
      const t = a0 + sens * tours * TAU * i / m;
      const r = 1 + w * Math.sin(2 * t + ph);
      pts.push(P(r * Math.cos(t), r * ry * Math.sin(t)));
    }
    return prolongerDebut(pts, U(0, 0.05));
  },
  triangle() {
    let s = [P(U(0.3, 0.7), U(-0.05, 0.05)), P(U(0.9, 1.08), U(0.72, 1.05)), P(U(-0.08, 0.1), U(0.72, 1.05))];
    if (alea() < 0.25) s = s.map((p) => P(p.x, 1 - p.y)); // pointe en bas (tolérée)
    const d = Math.floor(alea() * 3), sens = pile() ? 1 : -1;
    const seq = [0, 1, 2, 3].map((k) => s[(d + sens * k + 6) % 3]);
    // dépassement le long du premier côté, ou arrêt un peu court
    const fin = seq[3], suiv = seq[1];
    const k = U(-0.06, 0.18);
    seq[3] = P(fin.x + (suiv.x - fin.x) * k, fin.y + (suiv.y - fin.y) * k);
    return prolongerDebut(arrondie(seq, U(0, 0.07)), U(0, 0.04));
  },
  v() {
    const w = U(0.45, 1.5);
    const s = [P(0, U(-0.1, 0.1)), P(w * U(0.35, 0.65), 1), P(w, U(-0.18, 0.12))];
    const pts = arrondie(s, U(0, 0.15));
    const out = prolongerFin(prolongerDebut(pts, U(0, 0.05)), U(0, 0.1), alea() < 0.3 ? U(0, 0.05) : 0);
    return pile() ? out : out.map((p) => P(w - p.x, p.y));
  },
  eclair() {
    const w = U(0.6, 1.4);
    const y1 = U(0, 0.3), y2 = U(0.7, 1);
    const s = [P(w * U(0, 0.15), 0), P(w * U(0.85, 1.05), y1), P(w * U(-0.05, 0.12), y2), P(w * U(0.85, 1.1), U(Math.max(y2, 0.9), 1.05))];
    return prolongerFin(prolongerDebut(arrondie(s, U(0, 0.06)), U(0, 0.04)), U(0, 0.08), alea() < 0.3 ? U(0, 0.05) : 0);
  },
  chute() {
    const b = U(-0.05, 0.05);
    const pts = [];
    for (let i = 0; i <= 200; i++) { const t = i / 200; pts.push(P(b * Math.sin(Math.PI * t), t)); }
    return prolongerFin(prolongerDebut(pts, U(0, 0.05)), U(0, 0.1), alea() < 0.4 ? U(0, 0.06) : 0);
  },
  trait() {
    const b = U(-0.05, 0.05);
    const pts = [];
    for (let i = 0; i <= 200; i++) { const t = i / 200; pts.push(P(t, b * Math.sin(Math.PI * t))); }
    const out = prolongerFin(prolongerDebut(pts, U(0, 0.05)), U(0, 0.1), alea() < 0.4 ? U(0, 0.06) : 0);
    return pile() ? out : out.reverse();
  },
  spirale() {
    const tours = U(1.7, 2.4), r0 = U(0.03, 0.2), ry = U(0.8, 1.2), a0 = U(0, TAU);
    const sens = pile() ? 1 : -1, ext = pile(), g = U(0.8, 1.3);
    const pts = [];
    const m = 600;
    for (let i = 0; i <= m; i++) {
      const u = i / m;
      const s = ext ? u : 1 - u;
      const r = r0 + (1 - r0) * Math.pow(s, g);
      const t = a0 + sens * tours * TAU * s;
      pts.push(P(r * Math.cos(t), r * ry * Math.sin(t)));
    }
    return prolongerFin(pts, U(0, 0.08));
  },
};

// ------------------------------------------------------------------
// Négatifs
// ------------------------------------------------------------------
function catmullRom(ctrl, m = 40) {
  const out = [];
  const c = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]];
  for (let i = 1; i < c.length - 2; i++) {
    const [p0, p1, p2, p3] = [c[i - 1], c[i], c[i + 1], c[i + 2]];
    for (let k = 0; k < m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t;
      out.push(P(
        0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      ));
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

const GRIBOUILLIS = {
  'courbe aléatoire': () => catmullRom(Array.from({ length: 4 + Math.floor(alea() * 5) }, () => P(U(0, 1), U(0, 1)))),
  'polyligne aléatoire': () => densifier(Array.from({ length: 3 + Math.floor(alea() * 5) }, () => P(U(0, 1), U(0, 1)))),
  'marche aléatoire': () => {
    const pts = [P(0, 0)];
    let a = U(0, TAU), v = 0;
    for (let i = 0; i < 300; i++) {
      v += U(-0.25, 0.25); v *= 0.9; a += v;
      const p = pts[pts.length - 1];
      pts.push(P(p.x + Math.cos(a) * 0.01, p.y + Math.sin(a) * 0.01));
    }
    return pts;
  },
};

/** Formes « presque » : orientées faux ou proches d'un signe (informatif). */
const PRESQUE = {
  'trait vers le haut': () => densifier([P(0, 1), P(U(-0.1, 0.1), 0)]),
  'diagonale 45°': () => { const a = choix([45, 135, -45, -135]) * DEG + U(-6, 6) * DEG; return densifier([P(0, 0), P(Math.cos(a), Math.sin(a))]); },
  'Λ (V renversé)': () => densifier([P(0, 1), P(0.5, 0), P(1, 1)]),
  'Z miroir': () => densifier([P(1, 0), P(0, 0), P(1, 1), P(0, 1)]),
  'carré': () => densifier([P(0, 0), P(1, 0), P(1, 1), P(0, 1), P(0, 0)]),
  'aller-retour': () => densifier([P(0, 0), P(1, 0), P(0.1, 0.05)]),
  'demi-cercle': () => { const pts = []; for (let i = 0; i <= 100; i++) { const t = Math.PI * i / 100; pts.push(P(-Math.cos(t), -Math.sin(t))); } return pts; },
};

// ------------------------------------------------------------------
// Du dessin idéal au tracé « joueur »
// ------------------------------------------------------------------
/** Échantillonne un tracé dense en n points à vitesse irrégulière. */
function echantillonner(dense, n) {
  // abscisses curvilignes
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + dist(dense[i - 1], dense[i]));
  const L = cum[cum.length - 1] || 1;
  // déformation monotone du temps : ralentit/accélère par endroits, freine aux extrémités
  const a = [U(-0.3, 0.3), U(-0.25, 0.25), U(-0.2, 0.2)];
  const ph = [U(0, TAU), U(0, TAU), U(0, TAU)];
  const freinage = U(0, 0.7);
  const warp = (u) => {
    let v = u;
    for (let k = 0; k < 3; k++) v += a[k] * (Math.sin(TAU * (k + 1) * u + ph[k]) - Math.sin(ph[k])) / (TAU * (k + 1));
    v = Math.min(1, Math.max(0, v));
    return v + freinage * (v * v * (3 - 2 * v) - v);
  };
  const out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = warp(i / (n - 1)) * L;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const t = (s - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
    out.push(P(dense[j].x + (dense[j + 1].x - dense[j].x) * t, dense[j].y + (dense[j + 1].y - dense[j].y) * t));
  }
  return out;
}

function tracer(dense, { tailleMin = 20, tailleMax = 600, rotation = 15, pointsMin = 16, pointsMax = 400, bruit = [0.02, 0.05] } = {}) {
  // normalise : plus grand côté = 1
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of dense) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  const M = Math.max(maxX - minX, maxY - minY) || 1;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const rot = U(-rotation, rotation) * DEG;
  const S = Math.exp(U(Math.log(tailleMin), Math.log(tailleMax)));
  const ox = U(-800, 800), oy = U(-800, 800);
  const c = Math.cos(rot), s = Math.sin(rot);
  const transforme = dense.map((p) => {
    const x = (p.x - cx) / M, y = (p.y - cy) / M;
    return P(ox + S * (x * c - y * s), oy + S * (x * s + y * c));
  });
  const n = Math.floor(U(pointsMin, pointsMax + 1));
  const pts = echantillonner(transforme, n);
  const j = U(bruit[0], bruit[1]) * S;
  return pts.map((p) => {
    const r = j * Math.sqrt(alea()), a = U(0, TAU);
    return P(p.x + r * Math.cos(a), p.y + r * Math.sin(a));
  });
}

// ------------------------------------------------------------------
// Banc d'essai
// ------------------------------------------------------------------
const pct = (v) => `${(v * 100).toFixed(1).padStart(5)} %`;
const quantiles = (arr, qs = [0.05, 0.25, 0.5, 0.75, 0.95]) => {
  const t = arr.slice().sort((a, b) => a - b);
  return qs.map((q) => (t.length ? t[Math.min(t.length - 1, Math.floor(q * t.length))] : NaN).toFixed(3)).join('  ');
};

let echec = false;
const colonnes = [...ORDRE_SIGNES, 'null'];
console.log(`\nSignes de braise — graine ${GRAINE}, ${PAR_SIGNE} tracés par signe\n`);

// 0. Cohérence : chaque signe canonique est reconnu, cheminSVG est valide
for (const id of ORDRE_SIGNES) {
  const pts = pointsCanoniques(id, 64).map((p) => P(100 + p.x * 240, 50 + p.y * 240));
  const r = reconnaitre(pts, OPTS);
  const chemin = cheminSVG(id, 100);
  const ok = r && r.id === id && /^M[\d.]+ [\d.]+( L[\d.]+ [\d.]+)+$/.test(chemin);
  if (!ok) { echec = true; console.log(`  ✗ canonique ${id} → ${r ? r.id : 'null'}  chemin=${chemin.slice(0, 40)}…`); }
}
console.log('Canoniques : ' + (echec ? 'ÉCHEC' : 'les 7 signes canoniques sont reconnus, chemins SVG valides'));

// 1. Matrice de confusion
const matrice = {};
const raisons = {};
const scoresBons = [];
const scoresMauvais = [];
const scoresParSigne = Object.fromEntries(ORDRE_SIGNES.map((id) => [id, []]));
const DEBUG = process.env.DEBUG_SIGNES;
const resumer = (f) => f && Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'boite').map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v]));
for (const vrai of ORDRE_SIGNES) {
  matrice[vrai] = Object.fromEntries(colonnes.map((c) => [c, 0]));
  for (let k = 0; k < PAR_SIGNE; k++) {
    const pts = tracer(FORMES[vrai]());
    const d = diagnostiquer(pts, OPTS);
    const pred = d.resultat ? d.resultat.id : 'null';
    matrice[vrai][pred]++;
    if (d.resultat) (pred === vrai ? scoresBons : scoresMauvais).push(d.resultat.score);
    if (d.resultat && pred === vrai) scoresParSigne[vrai].push(d.resultat.score);
    if (pred !== vrai) {
      const cle = `${vrai} → ${pred} (${d.raison})`;
      raisons[cle] = (raisons[cle] || 0) + 1;
      if (DEBUG && (DEBUG === '1' || DEBUG === vrai) && raisons[cle] <= 3) {
        console.log(cle, JSON.stringify(resumer(d.caracteristiques)), JSON.stringify((d.classement || []).slice(0, 3).map((c) => `${c.id}:${c.score.toFixed(3)}`)));
      }
    }
  }
}
const largeur = 9;
console.log('\nMatrice de confusion (lignes = signe tracé, colonnes = signe reconnu)');
console.log(''.padEnd(10) + colonnes.map((c) => c.padStart(largeur)).join('') + '   exactitude');
for (const vrai of ORDRE_SIGNES) {
  const ligne = matrice[vrai];
  const acc = ligne[vrai] / PAR_SIGNE;
  if (acc < OBJECTIF_SIGNE) echec = true;
  console.log(vrai.padEnd(10) + colonnes.map((c) => String(ligne[c]).padStart(largeur)).join('') + '   ' + pct(acc) + (acc < OBJECTIF_SIGNE ? '  ✗' : '  ✓'));
}
const total = ORDRE_SIGNES.reduce((s, v) => s + matrice[v][v], 0) / (PAR_SIGNE * ORDRE_SIGNES.length);
console.log(`Exactitude globale : ${pct(total)}   (objectif ≥ ${OBJECTIF_SIGNE * 100} % par signe)`);
const erreurs = Object.entries(raisons).sort((a, b) => b[1] - a[1]);
if (erreurs.length) console.log('Erreurs par cause : ' + erreurs.map(([k, v]) => `${k} ×${v}`).join(' ; '));

// 2. Gribouillis (toutes échelles) et tressaillements
console.log('\nRejet du bruit (objectif : ≤ 10 % acceptés)');
const scoresGrib = [];
let gribAcceptes = 0, gribTotal = 0;
for (const [nom, gen] of Object.entries(GRIBOUILLIS)) {
  const n = 400;
  let acc = 0;
  const parSigne = {};
  for (let k = 0; k < n; k++) {
    const r = reconnaitre(tracer(gen(), { rotation: 180 }), OPTS);
    if (r) { acc++; parSigne[r.id] = (parSigne[r.id] || 0) + 1; scoresGrib.push(r.score); }
  }
  gribAcceptes += acc; gribTotal += n;
  const trop = acc / n > OBJECTIF_REJET;
  if (trop) echec = true;
  console.log(`  ${nom.padEnd(22)} ${pct(acc / n)} acceptés  ${JSON.stringify(parSigne)}${trop ? "  ✗" : ""}`);
}
const tauxGrib = gribAcceptes / gribTotal;
if (tauxGrib > OBJECTIF_REJET) echec = true;
console.log(`  ${'gribouillis (total)'.padEnd(22)} ${pct(tauxGrib)} ${tauxGrib > OBJECTIF_REJET ? '✗' : '✓'}`);

let tressAcc = 0;
const nTress = 1000;
const tressParSigne = {};
for (let k = 0; k < nTress; k++) {
  // tressaillement : main qui bouge à peine pendant qu'on tient la touche
  const n = 5 + Math.floor(alea() * 20);
  const pts = [P(U(-500, 500), U(-500, 500))];
  let a = U(0, TAU);
  const pasMax = U(0.5, 3);
  for (let i = 1; i < n; i++) {
    a += U(-1.2, 1.2);
    const p = pts[i - 1];
    pts.push(P(p.x + Math.cos(a) * U(0, pasMax), p.y + Math.sin(a) * U(0, pasMax)));
  }
  const r = reconnaitre(pts, OPTS);
  if (r) { tressAcc++; tressParSigne[r.id] = (tressParSigne[r.id] || 0) + 1; }
}
const tauxTress = tressAcc / nTress;
if (tauxTress > OBJECTIF_REJET) echec = true;
console.log(`  ${'tressaillements'.padEnd(22)} ${pct(tauxTress)} acceptés  ${JSON.stringify(tressParSigne)} ${tauxTress > OBJECTIF_REJET ? '✗' : '✓'}`);

// 3. Formes « presque » (informatif, non bloquant)
console.log('\nFormes « presque » (informatif) :');
for (const [nom, gen] of Object.entries(PRESQUE)) {
  const n = 300;
  const parSigne = {};
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const r = reconnaitre(tracer(gen()), OPTS);
    if (r) { acc++; parSigne[r.id] = (parSigne[r.id] || 0) + 1; }
  }
  console.log(`  ${nom.padEnd(22)} ${pct(acc / n)} acceptés  ${JSON.stringify(parSigne)}`);
}

// 3 bis. Statistiques de caractéristiques (STATS_SIGNES=1), pour régler les contrôles
if (process.env.STATS_SIGNES) {
  const champs = ['etendue', 'ecartMax', 'droiture', 'fermeture', 'tours', 'toursAbs', 'coude', 'rapportRayon'];
  const familles = { ...Object.fromEntries(ORDRE_SIGNES.map((id) => [id, () => tracer(FORMES[id]())])), carré: () => tracer(PRESQUE['carré']()), gribouillis: () => tracer(GRIBOUILLIS['polyligne aléatoire'](), { rotation: 180 }) };
  console.log('\nCaractéristiques (q05 / q50 / q95)');
  console.log(''.padEnd(12) + champs.map((c) => c.padStart(20)).join(''));
  for (const [nom, gen] of Object.entries(familles)) {
    const val = Object.fromEntries(champs.map((c) => [c, []]));
    for (let k = 0; k < 300; k++) {
      const d = diagnostiquer(gen());
      if (!d.caracteristiques) continue;
      for (const c of champs) val[c].push(c === 'tours' ? Math.abs(d.caracteristiques[c]) : d.caracteristiques[c]);
    }
    console.log(nom.padEnd(12) + champs.map((c) => {
      const t = val[c].slice().sort((a, b) => a - b);
      const q = (x) => t[Math.min(t.length - 1, Math.floor(x * t.length))];
      return `${q(0.05).toFixed(2)}/${q(0.5).toFixed(2)}/${q(0.95).toFixed(2)}`.padStart(20);
    }).join(''));
  }
}

// 4. Distribution des scores
console.log('\nScores (q05 q25 q50 q75 q95)');
console.log(`  signes justes       ${quantiles(scoresBons)}  (n=${scoresBons.length})`);
for (const id of ORDRE_SIGNES) if (scoresParSigne[id].length) console.log(`    ${id.padEnd(17)} ${quantiles(scoresParSigne[id])}`);
console.log(`  signes confondus    ${quantiles(scoresMauvais)}  (n=${scoresMauvais.length})`);
console.log(`  gribouillis admis   ${quantiles(scoresGrib)}  (n=${scoresGrib.length})`);

// 5. Petits tracés : 20–40 px, peu de points
let petitsOk = 0;
const nPetits = 700;
for (let k = 0; k < nPetits; k++) {
  const id = ORDRE_SIGNES[k % 7];
  const r = reconnaitre(tracer(FORMES[id](), { tailleMin: 20, tailleMax: 40, pointsMin: 8, pointsMax: 40 }), OPTS);
  if (r && r.id === id) petitsOk++;
}
console.log(`\nPetits tracés (20–40 px, 8–40 points) : ${pct(petitsOk / nPetits)} reconnus (informatif)`);

// 6. Conditions dures (informatif) : rotation ±25°, bruit 4–8 %, 6–30 points
{
  const ligne = [];
  for (const id of ORDRE_SIGNES) {
    let ok = 0;
    const n = 300;
    const causes = {};
    for (let k = 0; k < n; k++) {
      const d = diagnostiquer(tracer(FORMES[id](), { rotation: 25, bruit: [0.04, 0.08], pointsMin: 6, pointsMax: 30 }), OPTS);
      if (d.resultat && d.resultat.id === id) ok++;
      else {
        const cle = d.resultat ? d.resultat.id : d.raison;
        causes[cle] = (causes[cle] || 0) + 1;
        if (DEBUG === 'dur-' + id && causes[cle] <= 4) console.log(`  dur ${id} → ${cle}`, JSON.stringify(resumer(d.caracteristiques)), JSON.stringify((d.classement || []).slice(0, 3).map((c) => `${c.id}:${c.score.toFixed(3)}`)));
      }
    }
    ligne.push(`${id} ${pct(ok / n).trim()}` + (DEBUG ? ` ${JSON.stringify(causes)}` : ''));
  }
  console.log(`Conditions dures (±25°, bruit 4–8 %, 6–30 pts, informatif) : ${ligne.join(' · ')}`);
}

// Signes du catalogue
for (const id of ORDRE_SIGNES) {
  const s = SIGNES[id];
  if (!s || s.id !== id || typeof s.cout !== 'number' || !/^#[0-9a-f]{6}$/i.test(s.couleur)) { echec = true; console.log(`  ✗ catalogue : ${id}`); }
}

console.log(`\nRésultat : ${echec ? 'ÉCHEC' : 'RÉUSSI'}\n`);
process.exitCode = echec ? 1 : 0;
