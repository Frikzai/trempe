/**
 * TREMPE — « Signes de braise »
 * ------------------------------------------------------------
 * Le joueur fige le temps et trace un signe dans l'air avec sa lame
 * brûlante. Au relâchement, le tracé (un seul trait) est reconnu ici
 * et le sort correspondant part.
 *
 * Module pur : aucun DOM, aucune dépendance. Tourne dans le navigateur
 * comme dans Node (voir scripts/test-signes.mjs).
 *
 * Coordonnées attendues : façon écran, x vers la droite, y vers le BAS,
 * dans une unité proche du pixel CSS (cumul de movementX / movementY sous
 * verrouillage du pointeur, ou intégration du stick droit). L'échelle et
 * le décalage sont libres : seuls les minima absolus (tailleMin,
 * longueurMin) dépendent de l'unité.
 *
 * Méthode : reconnaisseur de type $1 / Protractor SENSIBLE À L'ORIENTATION
 *  1. nettoyage (doublons, valeurs non finies) ;
 *  2. débruitage : regroupement des points serrés (zones lentes du tracé)
 *     par moyenne, rééchantillonnage, lissage, rééchantillonnage à 64 pts ;
 *  3. traits quasi droits : décidés géométriquement (droiture + angle) ;
 *  4. sinon : comparaison à plusieurs gabarits par signe (sens, points de
 *     départ, variantes), après mise à l'échelle qui CONSERVE le rapport
 *     d'aspect des tracés quasi 1D et tend vers un carré pour les tracés 2D,
 *     puis centrage sur le barycentre. Rotation optimale en forme close
 *     (Protractor) bornée à ±20° pour les signes orientés, libre pour le
 *     cercle et la spirale (le point de départ y est une simple rotation) ;
 *  5. contrôles géométriques par signe (fermeture, nombre de tours,
 *     évolution du rayon, « descend puis remonte », etc.) pour départager
 *     les classes proches et rejeter les gribouillis.
 */

// ------------------------------------------------------------------
// Catalogue des signes
// ------------------------------------------------------------------

export const SIGNES = Object.freeze({
  cercle: Object.freeze({
    id: 'cercle',
    nom: 'Le Cercle',
    sort: 'Couronne de braise',
    desc: 'Un anneau de piliers de feu jaillit du sol tout autour de toi et embrase les armures qui s’y frottent.',
    cout: 30,
    couleur: '#ff7a2a',
  }),
  triangle: Object.freeze({
    id: 'triangle',
    nom: 'Le Triangle',
    sort: 'Forge céleste',
    desc: 'Trois météores de fonte en fusion crèvent la voûte et s’abattent sur les armures.',
    cout: 45,
    couleur: '#ffb347',
  }),
  v: Object.freeze({
    id: 'v',
    nom: 'La Coupe',
    sort: 'Larmes d’Ondine',
    desc: 'Une pluie de lances d’eau s’abat devant toi, transperce les armures et creuse des flaques où tremper ta lame.',
    cout: 35,
    couleur: '#5ec8ff',
  }),
  eclair: Object.freeze({
    id: 'eclair',
    nom: 'L’Éclair',
    sort: 'Foudre des vitraux',
    desc: 'La foudre traverse les vitraux et saute d’armure en armure, plus forte à chaque rebond.',
    cout: 40,
    couleur: '#c3b4ff',
  }),
  chute: Object.freeze({
    id: 'chute',
    nom: 'La Chute',
    sort: 'Glas',
    desc: 'Une cloche spectrale tombe de la voûte et sonne le glas : tout ce qui l’entend chancelle.',
    cout: 35,
    couleur: '#ecd9a0',
  }),
  trait: Object.freeze({
    id: 'trait',
    nom: 'Le Trait',
    sort: 'Lame de vapeur',
    desc: 'Une lame de vapeur brûlante file droit devant toi et tranche tout ce qu’elle traverse.',
    cout: 20,
    couleur: '#dff3ff',
  }),
  spirale: Object.freeze({
    id: 'spirale',
    nom: 'La Spirale',
    sort: 'Maelström',
    desc: 'Un tourbillon d’eau et de vapeur aspire les armures en son cœur, puis explose.',
    cout: 50,
    couleur: '#3fe0c5',
  }),
});

/** Ordre d'affichage (psautier, menus). */
export const ORDRE_SIGNES = Object.freeze(['trait', 'chute', 'v', 'cercle', 'eclair', 'triangle', 'spirale']);

// ------------------------------------------------------------------
// Réglages
// ------------------------------------------------------------------

/** Nombre de points après rééchantillonnage. */
const N = 64;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** Rotation tolérée pour les signes orientés (gabarits « rotMax »). */
const ROTATION_MAX = 20 * DEG;

/** Valeurs par défaut des options de reconnaitre(). */
export const OPTIONS_PAR_DEFAUT = Object.freeze({
  /**
   * Diagonale minimale de la boîte englobante du tracé brut, en unités
   * d'entrée (≈ px). En dessous : simple tressaillement, pas un signe.
   */
  tailleMin: 14,
  /**
   * Longueur minimale du tracé APRÈS débruitage, en unités d'entrée (≈ px).
   * Mesurée sur le tracé lissé car le bruit point à point gonfle
   * artificiellement la longueur brute.
   */
  longueurMin: 16,
  /** Nombre minimal de points bruts. */
  pointsMin: 5,
  /**
   * Score minimal (0..1) pour accepter un gabarit de forme 2D (les traits
   * droits sont décidés géométriquement). Réglé sur le banc d'essai :
   * 0,72 laisse passer jusqu'à 11 % de polylignes aléatoires ; 0,80 commence
   * à rater des éclairs ; 0,76 tient les deux objectifs sur 5 graines.
   */
  seuil: 0.76,
  /**
   * Seuls les signes dont le score est à moins de `fenetre` du meilleur
   * peuvent être retenus si le meilleur échoue à ses contrôles géométriques.
   */
  fenetre: 0.06,
});

// ------------------------------------------------------------------
// Outils géométriques
// ------------------------------------------------------------------

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const pas = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function nettoyer(points) {
  const sortie = [];
  if (!points || typeof points[Symbol.iterator] !== 'function') return sortie;
  for (const p of points) {
    if (!p) continue;
    const x = +p.x;
    const y = +p.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const dernier = sortie[sortie.length - 1];
    if (dernier && dernier.x === x && dernier.y === y) continue;
    sortie.push({ x, y });
  }
  return sortie;
}

function longueur(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

function boite(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const l = maxX - minX;
  const h = maxY - minY;
  return { minX, minY, maxX, maxY, l, h, diag: Math.hypot(l, h) };
}

function centroide(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}

/**
 * Regroupe les points successifs situés à moins de `eps` du dernier point
 * émis et les remplace par leur moyenne. Dans les zones lentes (points
 * serrés) cela moyenne le bruit ; dans les zones rapides les points restent.
 */
function regrouper(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const sortie = [pts[0]];
  let ancre = pts[0];
  let sx = 0, sy = 0, n = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    sx += p.x; sy += p.y; n++;
    if (dist(ancre, p) >= eps) {
      const m = { x: sx / n, y: sy / n };
      sortie.push(m);
      ancre = m;
      sx = 0; sy = 0; n = 0;
    }
  }
  if (n > 0) sortie.push({ x: sx / n, y: sy / n });
  sortie.push(pts[pts.length - 1]);
  return sortie;
}

/** Rééchantillonnage à `n` points régulièrement espacés le long du tracé. */
function reechantillonner(pts, n) {
  const L = longueur(pts);
  if (pts.length === 0) return [];
  if (L <= 1e-12 || pts.length === 1) return Array.from({ length: n }, () => ({ x: pts[0].x, y: pts[0].y }));
  const I = L / (n - 1);
  const sortie = [{ x: pts[0].x, y: pts[0].y }];
  let D = 0;
  let prec = pts[0];
  for (let i = 1; i < pts.length && sortie.length < n; i++) {
    const cour = pts[i];
    let d = dist(prec, cour);
    while (D + d >= I && sortie.length < n) {
      const t = (I - D) / d;
      const q = { x: prec.x + t * (cour.x - prec.x), y: prec.y + t * (cour.y - prec.y) };
      sortie.push(q);
      prec = q;
      d = dist(prec, cour);
      D = 0;
    }
    D += d;
    prec = cour;
  }
  const fin = pts[pts.length - 1];
  while (sortie.length < n) sortie.push({ x: fin.x, y: fin.y });
  sortie[n - 1] = { x: fin.x, y: fin.y };
  return sortie;
}

/** Lissage [1 2 1] (extrémités : [2 1]). */
function lisser(pts, passes = 1) {
  let a = pts;
  for (let k = 0; k < passes; k++) {
    const b = new Array(a.length);
    const n = a.length;
    for (let i = 0; i < n; i++) {
      if (i === 0) b[i] = { x: (2 * a[0].x + a[1].x) / 3, y: (2 * a[0].y + a[1].y) / 3 };
      else if (i === n - 1) b[i] = { x: (2 * a[n - 1].x + a[n - 2].x) / 3, y: (2 * a[n - 1].y + a[n - 2].y) / 3 };
      else b[i] = { x: (a[i - 1].x + 2 * a[i].x + a[i + 1].x) / 4, y: (a[i - 1].y + 2 * a[i].y + a[i + 1].y) / 4 };
    }
    a = b;
  }
  return a;
}

/** Points d'une polyligne densifiée (pour construire gabarits et formes). */
function polyligne(sommets) {
  return reechantillonner(sommets.map(([x, y]) => ({ x, y })), 160);
}

/**
 * Vecteur normalisé (Protractor) :
 *  - échelle : on ramène le grand côté à 1 ; le petit côté est conservé pour
 *    les tracés quasi 1D (rapport < 0,15) et étiré vers 1 pour les tracés 2D
 *    (rapport > 0,35), avec une transition continue entre les deux ;
 *  - translation au barycentre ;
 *  - norme 1.
 */
function vectoriser(pts) {
  const b = boite(pts);
  const M = Math.max(b.l, b.h) || 1;
  const m = Math.min(b.l, b.h);
  const a = m / M;
  const aCible = a + (1 - a) * pas(0.15, 0.35, a);
  let sx, sy;
  if (b.l >= b.h) {
    sx = 1 / M;
    sy = b.h > 1e-9 * M ? aCible / b.h : 1 / M;
  } else {
    sy = 1 / M;
    sx = b.l > 1e-9 * M ? aCible / b.l : 1 / M;
  }
  const c = centroide(pts);
  const v = new Float64Array(pts.length * 2);
  let s2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const x = (pts[i].x - c.x) * sx;
    const y = (pts[i].y - c.y) * sy;
    v[2 * i] = x;
    v[2 * i + 1] = y;
    s2 += x * x + y * y;
  }
  const k = s2 > 0 ? 1 / Math.sqrt(s2) : 0;
  for (let i = 0; i < v.length; i++) v[i] *= k;
  return v;
}

/**
 * Similarité cosinus après rotation optimale (forme close de Protractor),
 * rotation bornée à ±rotMax.
 */
function similarite(gabarit, cand, rotMax) {
  let a = 0, b = 0;
  for (let i = 0; i < gabarit.length; i += 2) {
    a += gabarit[i] * cand[i] + gabarit[i + 1] * cand[i + 1];
    b += gabarit[i] * cand[i + 1] - gabarit[i + 1] * cand[i];
  }
  let th = Math.atan2(b, a);
  if (rotMax < Math.PI) th = clamp(th, -rotMax, rotMax);
  return a * Math.cos(th) + b * Math.sin(th);
}

/** Similarité cosinus → score 0..1 (1 = identique, 0 = orthogonal). */
const versScore = (s) => Math.max(0, 1 - Math.acos(clamp(s, -1, 1)) / (Math.PI / 2));

/** Angle signé de rotation entre deux segments successifs. */
function virages(pts) {
  const sortie = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const ux = pts[i].x - pts[i - 1].x, uy = pts[i].y - pts[i - 1].y;
    const vx = pts[i + 1].x - pts[i].x, vy = pts[i + 1].y - pts[i].y;
    if ((ux === 0 && uy === 0) || (vx === 0 && vy === 0)) { sortie.push(0); continue; }
    sortie.push(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  }
  return sortie;
}

// ------------------------------------------------------------------
// Caractéristiques géométriques d'un tracé débruité
// ------------------------------------------------------------------

function caracteristiques(P) {
  const n = P.length;
  const b = boite(P);
  const L = longueur(P) || 1e-9;
  const p0 = P[0];
  const pn = P[n - 1];
  const corde = dist(p0, pn);
  const droiture = corde / L;

  // écart maximal à la corde (relatif à la corde) et « étendue » : la corde
  // rapportée à l'étendue des points projetés sur sa direction. Un trait droit
  // vaut ≈ 1 ; un aller-retour ou un tracé qui revient en arrière s'effondre.
  // (Bien plus robuste au bruit résiduel que corde / longueur.)
  let ecartMax = Infinity;
  let etendue = 0;
  if (corde > 1e-9) {
    const ux = (pn.x - p0.x) / corde, uy = (pn.y - p0.y) / corde;
    let e = 0, pMin = Infinity, pMax = -Infinity;
    for (const p of P) {
      const dx = p.x - p0.x, dy = p.y - p0.y;
      const ecart = Math.abs(dx * uy - dy * ux);
      if (ecart > e) e = ecart;
      const proj = dx * ux + dy * uy;
      if (proj < pMin) pMin = proj;
      if (proj > pMax) pMax = proj;
    }
    ecartMax = e / corde;
    etendue = corde / Math.max(pMax - pMin, 1e-9);
  }
  const angle = Math.atan2(pn.y - p0.y, pn.x - p0.x); // y vers le bas : +90° = vers le bas

  // fermeture : la FIN revient-elle sur le premier quart du tracé ?
  // (tolère le dépassement : en repassant le départ, la fin longe le début)
  const q = Math.max(2, Math.round(n * 0.25));
  let fermeture = Infinity;
  for (let i = 0; i < q; i++) fermeture = Math.min(fermeture, dist(P[i], pn));
  fermeture /= L;

  // virages : sur une version plus grossière (moins sensible au bruit résiduel)
  const G = reechantillonner(P, 40);
  const vir = virages(G);
  let net = 0, abs = 0, coeur = 0;
  for (let i = 0; i < vir.length; i++) {
    const v = vir[i];
    net += v; abs += Math.abs(v);
    // cœur du tracé : on ignore ~8 % à chaque bout (crochets de début / fin)
    if (i >= 3 && i < vir.length - 3) coeur += v;
  }
  const tours = net / TAU;
  const toursAbs = abs / TAU;
  const toursCoeur = coeur / TAU;
  // « coude » : plus forte rotation signée sur 3 pas consécutifs (degrés).
  // Cercle régulier ≈ 28° ; carré ≈ 80–90° ; triangle ≈ 110–120°.
  let coude = 0;
  for (let i = 0; i + 2 < vir.length; i++) coude = Math.max(coude, Math.abs(vir[i] + vir[i + 1] + vir[i + 2]));
  coude /= DEG;

  // évolution du rayon (spirale) : distance au barycentre au début et à la fin
  const c = centroide(P);
  const k = Math.max(2, Math.round(n * 0.12));
  let rDeb = 0, rFin = 0;
  for (let i = 0; i < k; i++) { rDeb += dist(P[i], c); rFin += dist(P[n - 1 - i], c); }
  rDeb /= k; rFin /= k;
  const echelle = Math.max(b.l, b.h) || 1;
  const rapportRayon = Math.max(rDeb, rFin) / Math.max(Math.min(rDeb, rFin), 0.02 * echelle);

  // point le plus bas (y max) et position relative
  let iBas = 0;
  for (let i = 1; i < n; i++) if (P[i].y > P[iBas].y) iBas = i;

  return {
    boite: b,
    longueur: L,
    corde,
    droiture,
    ecartMax,
    etendue,
    angle,
    fermeture,
    tours,
    toursAbs,
    toursCoeur,
    coude,
    rapportRayon,
    iBas: iBas / (n - 1),
    // hauteurs relatives (0 = haut de la boîte, 1 = bas)
    yDeb: b.h > 0 ? (p0.y - b.minY) / b.h : 0.5,
    yFin: b.h > 0 ? (pn.y - b.minY) / b.h : 0.5,
    xDeb: b.l > 0 ? (p0.x - b.minX) / b.l : 0.5,
    xFin: b.l > 0 ? (pn.x - b.minX) / b.l : 0.5,
  };
}

// ------------------------------------------------------------------
// Contrôles géométriques par signe (départagent les classes proches)
// ------------------------------------------------------------------

const CONTROLES = {
  // fermé, un tour, rayon constant, sans angle très vif (le carré a son anti-gabarit)
  cercle: (f) => f.fermeture <= 0.16 && Math.abs(f.tours) >= 0.7 && Math.abs(f.tours) <= 1.45 &&
    f.rapportRayon < 1.9 && f.coude < 100,
  // fermé, environ un tour, avec de vrais angles
  triangle: (f) => f.fermeture <= 0.12 && Math.abs(f.tours) >= 0.5 && Math.abs(f.tours) <= 1.4 && f.coude >= 70,
  spirale: (f) => Math.abs(f.tours) >= 1.3 && f.rapportRayon >= 1.9,
  // descend puis remonte : point bas au milieu, départ et arrivée nettement au-dessus
  v: (f) => f.iBas > 0.18 && f.iBas < 0.82 && f.yDeb < 0.55 && f.yFin < 0.55 &&
    Math.abs(f.toursCoeur) >= 0.15 && Math.abs(f.toursCoeur) <= 0.7 && f.fermeture > 0.04,
  // zigzag qui descend, de gauche à droite, deux virages opposés
  eclair: (f) => f.yFin - f.yDeb >= 0.45 && f.xFin - f.xDeb >= 0.2 &&
    Math.abs(f.toursCoeur) <= 0.3 && f.toursAbs >= 0.42,
  trait: () => false, // décidés par la branche « trait droit »
  chute: () => false,
};

// ------------------------------------------------------------------
// Gabarits
// ------------------------------------------------------------------

function cercleGabarit(sens, tours) {
  const pts = [];
  const m = 200;
  for (let i = 0; i <= m; i++) {
    const t = (i / m) * tours * TAU * sens - Math.PI / 2;
    pts.push({ x: Math.cos(t), y: Math.sin(t) });
  }
  return pts;
}

function spiraleGabarit(sens, tours, versExterieur, r0 = 0.1) {
  const pts = [];
  const m = 400;
  for (let i = 0; i <= m; i++) {
    const u = i / m;
    const s = versExterieur ? u : 1 - u;
    const r = r0 + (1 - r0) * s;
    const t = s * tours * TAU * sens - Math.PI / 2;
    pts.push({ x: r * Math.cos(t), y: r * Math.sin(t) });
  }
  return pts;
}

function sequencesTriangle(sommets) {
  const res = [];
  for (let d = 0; d < 3; d++) {
    for (const sens of [1, -1]) {
      const seq = [];
      for (let k = 0; k <= 3; k++) seq.push(sommets[(d + sens * k + 6) % 3]);
      res.push(seq);
    }
  }
  return res;
}

/** Préfixe des anti-gabarits (classes de rejet). */
const REJET = '~';

function construireGabarits() {
  const liste = [];
  const ajouter = (id, pts, rotMax = ROTATION_MAX) => {
    const r = reechantillonner(pts, N);
    liste.push({ id, vecteur: vectoriser(r), rotMax });
  };

  // Cercle : rotation libre (le point de départ n'est qu'une rotation)
  for (const sens of [1, -1]) for (const tours of [1, 1.12]) ajouter('cercle', cercleGabarit(sens, tours), Math.PI);

  // Spirale : rotation libre, vers l'intérieur ou l'extérieur, deux sens, 1,6 à 2,5 tours
  for (const sens of [1, -1]) for (const ext of [true, false]) for (const tours of [1.6, 2, 2.5]) {
    ajouter('spirale', spiraleGabarit(sens, tours, ext), Math.PI);
  }

  // Triangle : pointe en haut (et pointe en bas, toléré), pointe centrée ou
  // décalée, 3 départs × 2 sens
  for (const ax of [0.5, 0.25, 0.75]) {
    const haut = [[ax, 0], [1, 0.87], [0, 0.87]];
    const bas = [[0, 0], [1, 0], [ax, 0.87]];
    for (const s of [haut, bas]) for (const seq of sequencesTriangle(s)) ajouter('triangle', polyligne(seq));
  }

  // V : descend puis remonte, de gauche à droite ou de droite à gauche
  const vs = [
    [[0, 0], [0.5, 1], [1, 0]],
    [[0, 0], [0.35, 1], [1, 0]],
    [[0, 0], [0.65, 1], [1, 0]],
    [[0, 0.15], [0.5, 1], [1, 0]],
    [[0, 0], [0.5, 1], [1, 0.15]],
  ];
  for (const v of vs) {
    ajouter('v', polyligne(v));
    ajouter('v', polyligne(v.map(([x, y]) => [1 - x, y])));
  }

  // Éclair : Z (gauche → droite), et zigzags de plus en plus inclinés qui descendent
  const zs = [
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0.18], [0, 0.82], [1, 1]],
    [[0, 0], [1, 0.32], [0, 0.68], [1, 1]],
    [[0.15, 0], [1, 0.05], [0, 0.95], [0.85, 1]],
    [[0, 0], [0.8, 0.1], [0.1, 0.9], [1, 1]],
    // asymétriques : barre du haut plate et celle du bas inclinée, et l'inverse
    [[0, 0], [1, 0], [0, 0.72], [1, 1]],
    [[0, 0], [1, 0.28], [0, 1], [1, 1]],
  ];
  for (const z of zs) ajouter('eclair', polyligne(z));

  // Traits (servent au score des traits droits)
  ajouter('chute', polyligne([[0, 0], [0, 1]]));
  ajouter('trait', polyligne([[0, 0], [1, 0]]));
  ajouter('trait', polyligne([[1, 0], [0, 0]]));

  // Anti-gabarits : formes proches d'un signe mais qui n'en sont pas.
  // S'ils l'emportent, le signe fait long feu.
  const carre = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (let d = 0; d < 4; d++) for (const sens of [1, -1]) {
    const seq = [];
    for (let k = 0; k <= 4; k++) seq.push(carre[(d + sens * k + 8) % 4]);
    ajouter(REJET + 'carre', polyligne(seq));
  }

  return liste;
}

const GABARITS = construireGabarits();

// ------------------------------------------------------------------
// Prétraitement d'un tracé brut
// ------------------------------------------------------------------

function pretraiter(brut) {
  const b = boite(brut);
  const eps = 0.05 * b.diag;
  const r = regrouper(brut, eps);
  let P = reechantillonner(r, 96);
  P = lisser(P, 2);
  P = reechantillonner(P, N);
  P = lisser(P, 1);
  return P;
}

/** Classement des signes (meilleur score par signe), du meilleur au pire. */
function classer(P) {
  const v = vectoriser(P);
  const meilleurs = {};
  for (const g of GABARITS) {
    const s = versScore(similarite(g.vecteur, v, g.rotMax));
    if (!(g.id in meilleurs) || s > meilleurs[g.id]) meilleurs[g.id] = s;
  }
  return Object.entries(meilleurs)
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score);
}

// ------------------------------------------------------------------
// API
// ------------------------------------------------------------------

/**
 * Analyse complète (pour le débogage, l'accord fin ou un retour joueur
 * du type « trop court », « signe inconnu »).
 * @returns {{ resultat: null | {id:string, score:number, confiance:number},
 *             raison: string, caracteristiques?: object, classement?: Array }}
 */
export function diagnostiquer(points, options = {}) {
  const o = { ...OPTIONS_PAR_DEFAUT, ...options };
  const brut = nettoyer(points);
  if (brut.length < Math.max(2, o.pointsMin)) return { resultat: null, raison: 'trop-peu-de-points' };
  const bb = boite(brut);
  if (bb.diag < o.tailleMin) return { resultat: null, raison: 'trop-petit' };

  const P = pretraiter(brut);
  const f = caracteristiques(P);
  if (f.longueur < o.longueurMin) return { resultat: null, raison: 'trop-court', caracteristiques: f };

  const classement = classer(P);

  // --- Trait quasi droit : décision géométrique (angle de la corde)
  if (f.etendue >= 0.85 && f.ecartMax <= 0.14 && f.droiture >= 0.5) {
    const a = f.angle / DEG; // ]-180, 180], y vers le bas
    const ecartHorizontal = Math.min(Math.abs(a), 180 - Math.abs(a));
    const ecartBas = Math.abs(a - 90);
    let id = null;
    let marge = 0;
    if (ecartHorizontal <= 35) { id = 'trait'; marge = (35 - ecartHorizontal) / 35; }
    else if (ecartBas <= 35) { id = 'chute'; marge = (35 - ecartBas) / 35; }
    if (!id) return { resultat: null, raison: 'trait-mal-oriente', caracteristiques: f, classement };
    const droit = clamp(1 - f.ecartMax / 0.14, 0, 1) * clamp((f.etendue - 0.85) / 0.12, 0, 1);
    const score = clamp(0.75 + 0.25 * Math.sqrt(droit) * (0.5 + 0.5 * marge), 0, 1);
    const confiance = clamp(Math.min(marge * 1.6, 0.4 + 0.6 * droit), 0, 1);
    return { resultat: { id, score: arrondir(score), confiance: arrondir(confiance) }, raison: 'ok', caracteristiques: f, classement };
  }

  // --- Forme 2D : gabarits + contrôles géométriques
  const candidats = classement.filter((c) => c.id !== 'trait' && c.id !== 'chute');
  const meilleur = candidats[0];
  if (!meilleur || meilleur.score < o.seuil) {
    return { resultat: null, raison: 'signe-inconnu', caracteristiques: f, classement };
  }
  for (const c of candidats) {
    if (c.score < o.seuil || c.score < meilleur.score - o.fenetre) break;
    if (c.id.startsWith(REJET)) {
      // l'anti-gabarit ne l'emporte que s'il devance nettement le meilleur vrai signe
      const vrai = candidats.find((x) => !x.id.startsWith(REJET));
      if (!vrai || c.score - vrai.score >= 0.01) {
        return { resultat: null, raison: 'forme-inconnue', caracteristiques: f, classement };
      }
      continue;
    }
    if (!CONTROLES[c.id](f)) continue;
    const autre = classement.find((x) => x.id !== c.id);
    const marge = c.score - (autre ? autre.score : 0);
    const confiance = clamp(0.5 * clamp(marge / 0.12, 0, 1) + 0.5 * clamp((c.score - o.seuil) / (1 - o.seuil), 0, 1), 0, 1);
    return { resultat: { id: c.id, score: arrondir(c.score), confiance: arrondir(confiance) }, raison: 'ok', caracteristiques: f, classement };
  }
  return { resultat: null, raison: 'controle-geometrique', caracteristiques: f, classement };
}

/**
 * Reconnaît un signe tracé d'un seul trait.
 * @param {Array<{x:number,y:number}>} points  tracé brut, y vers le bas (5 à 400 points typiquement)
 * @param {object} [options]  voir OPTIONS_PAR_DEFAUT (tailleMin, longueurMin, pointsMin, seuil, fenetre)
 * @returns {{id:string, score:number, confiance:number} | null}
 *   score : ressemblance au gabarit (0..1) ; confiance : écart avec la
 *   classe concurrente et marge au seuil (0..1). null = le signe fait long feu.
 */
export function reconnaitre(points, options = {}) {
  return diagnostiquer(points, options).resultat;
}

const arrondir = (v) => Math.round(v * 1000) / 1000;

// ------------------------------------------------------------------
// Formes canoniques (affichage, tracé fantôme, tests)
// ------------------------------------------------------------------

function formeCanonique(id) {
  switch (id) {
    case 'cercle': {
      const pts = [];
      for (let i = 0; i <= 96; i++) {
        const t = (i / 96) * TAU;
        pts.push({ x: 0.5 + 0.5 * Math.sin(t), y: 0.5 - 0.5 * Math.cos(t) });
      }
      return { pts, angles: false };
    }
    case 'spirale': {
      const pts = [];
      const m = 160;
      for (let i = 0; i <= m; i++) {
        const u = i / m;
        const r = 0.035 + 0.465 * u;
        const t = u * 2 * TAU;
        pts.push({ x: 0.5 + r * Math.sin(t), y: 0.5 - r * Math.cos(t) });
      }
      return { pts, angles: false };
    }
    case 'triangle':
      return { pts: [[0.5, 0], [1, 0.87], [0, 0.87], [0.5, 0]].map(([x, y]) => ({ x, y })), angles: true };
    case 'v':
      return { pts: [[0.1, 0], [0.5, 1], [0.9, 0]].map(([x, y]) => ({ x, y })), angles: true };
    case 'eclair':
      return { pts: [[0.12, 0], [0.88, 0.12], [0.12, 0.88], [0.88, 1]].map(([x, y]) => ({ x, y })), angles: true };
    case 'chute':
      return { pts: [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }], angles: true };
    case 'trait':
      return { pts: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }], angles: true };
    default:
      throw new Error(`Signe inconnu : ${id}`);
  }
}

/** Ramène des points dans la boîte [0,1]² en conservant l'aspect, centrés. */
function dansBoiteUnite(pts) {
  const b = boite(pts);
  const M = Math.max(b.l, b.h) || 1;
  const ox = (1 - b.l / M) / 2;
  const oy = (1 - b.h / M) / 2;
  return pts.map((p) => ({ x: ox + (p.x - b.minX) / M, y: oy + (p.y - b.minY) / M }));
}

/**
 * Points du signe canonique, rééchantillonnés régulièrement, dans [0,1]²
 * (y vers le bas, aspect conservé, centré). Pratique pour faire « tracer »
 * un signe fantôme à l'écran ou pour les tests.
 */
export function pointsCanoniques(id, n = 64) {
  const { pts } = formeCanonique(id);
  return dansBoiteUnite(reechantillonner(pts, Math.max(2, n | 0)));
}

/**
 * Chemin SVG (un seul trait) du signe canonique, dans un carré
 * 0..taille avec une marge de 12 %. À utiliser avec viewBox="0 0 taille taille".
 */
export function cheminSVG(id, taille = 100) {
  const { pts, angles } = formeCanonique(id);
  const source = angles ? pts : reechantillonner(pts, 97);
  const marge = taille * 0.12;
  const utile = taille - 2 * marge;
  const u = dansBoiteUnite(source);
  const f = (v) => (Math.round(v * 100) / 100).toString();
  return u
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${f(marge + p.x * utile)} ${f(marge + p.y * utile)}`)
    .join(' ');
}
