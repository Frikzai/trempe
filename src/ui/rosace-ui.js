// Interface de la Rosace (refuge) : le vitrail circulaire où l'on sertit les éclats de vitrail et la relique de
// l'oculus. Superposition plein écran : rosace gothique peinte sur un canevas 2D (pierre sculptée, plombs, verre
// translucide qui scintille au clair de lune), étiquettes des colonnes autour, inventaire à droite.
// Aucune ressource externe. Le jeu garde l'état : les rappels le modifient, puis le jeu appelle maj().

import '../styles/rosace.styl';
import { libelleMod } from '../rpg/catalogue.js';
import {
  COULEURS, ORDRE_COULEURS, NB_PETALES, NB_CASES, petalesOuverts, niveauOuverturePetale, modsRosace,
  colonnesRosace, estPetalePur, libelleColonne, saintParRegle,
} from '../rpg/rosace.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const ECHELLE = 0.94; // rayon de la rosace / demi-côté du canevas (marge pour le halo)
const POLICE_TITRES = '"Cormorant Garamond", Georgia, serif';
const NOMS_FORMES = { losange: 'Losange', lancette: 'Lancette', rosette: 'Rosette' };
const FORME_PAR_TAILLE = { 1: 'losange', 2: 'lancette', 3: 'rosette' };
const NOMS_CASES = ['intérieure', 'médiane', 'haute', 'de la pointe'];

// ───────────────────────────── utilitaires ─────────────────────────────

const borne = (v, a, b) => Math.min(b, Math.max(a, v));
const lisse = (t) => t * t * (3 - 2 * t);
const BLANC = [255, 255, 255];
const NOIR = [0, 0, 0];
const rvb = (hex) => {
  const n = parseInt(String(hex || '#ffffff').slice(1), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const melange = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c, al = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${al})`;
const echapper = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]);

function hacher(texte) {
  let h = 2166136261;
  for (const ch of String(texte)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function alea(graine) {
  let a = graine >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tracerPoly(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}
function rectArrondi(g, x, y, l, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + l, y, x + l, y + h, r);
  g.arcTo(x + l, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + l, y, r);
  g.closePath();
}

// ───────────────────────────── géométrie (unités : rayon de la rosace) ─────────────────────────────
// Repère local d'un pétale : x le long de son axe (vers l'extérieur), y tangentiel. Un pétale est une lancette
// qui s'évase depuis l'oculus puis se ferme en arc brisé. Ses 4 cases sont découpées par des arcs concentriques.

const GEO = (() => {
  const oculus = 0.19;
  const anneau = 0.272;
  const bandes = [0.3, 0.415, 0.525, 0.645];
  const x0 = 0.26;
  const xArc = 0.55;
  const phi0 = 18.5 * DEG;
  const phi1 = 26 * DEG;
  const phi = (x) => {
    const s = borne((x - x0) / (xArc - x0), 0, 1);
    return phi0 + (phi1 - phi0) * (1 - (1 - s) * (1 - s));
  };
  const largeurArc = 2 * xArc * Math.tan(phi1);
  const rho = 0.58 * largeurArc; // 0,5 = plein cintre, 1 = arc équilatéral
  const decal = rho - largeurArc / 2;
  const hArc = Math.sqrt(rho * rho - decal * decal);
  const xPointe = xArc + hArc;
  const demiLargeur = (x) => {
    if (x <= xArc) return x * Math.tan(phi(x));
    const d = x - xArc;
    if (d >= hArc) return 0;
    return Math.max(0, Math.sqrt(rho * rho - d * d) - decal);
  };
  const rayonBord = (x) => Math.hypot(x, demiLargeur(x));
  const xPourRayon = (r) => {
    let a = 0.2;
    let b = xPointe;
    for (let i = 0; i < 48; i++) {
      const m = (a + b) / 2;
      if (rayonBord(m) < r) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  return { oculus, anneau, bandes, xPointe, demiLargeur, xPourRayon, rebord: 0.915 };
})();

function ajouterArc(pts, r, a0, a1, n) {
  for (let j = 1; j < n; j++) {
    const t = a0 + ((a1 - a0) * j) / n;
    pts.push([r * Math.cos(t), r * Math.sin(t)]);
  }
}
/** Contour local entre deux rayons (rB nul : jusqu'à la pointe de l'arc), avec centroïde et rayon équivalent. */
function contourLocal(rA, rB) {
  const xA = GEO.xPourRayon(rA);
  const xB = rB ? GEO.xPourRayon(rB) : GEO.xPointe;
  const n = rB ? 24 : 56;
  const xs = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    xs.push(xA + (xB - xA) * (rB ? s : 1 - (1 - s) * (1 - s)));
  }
  const pts = xs.map((x) => [x, GEO.demiLargeur(x)]);
  if (rB) {
    const pB = Math.atan2(GEO.demiLargeur(xB), xB);
    ajouterArc(pts, rB, pB, -pB, 16);
  }
  for (let i = xs.length - 1; i >= 0; i--) pts.push([xs[i], -GEO.demiLargeur(xs[i])]);
  const pA = Math.atan2(GEO.demiLargeur(xA), xA);
  ajouterArc(pts, rA, -pA, pA, 16);
  let aire = 0;
  let cx = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const k = x1 * y2 - x2 * y1;
    aire += k;
    cx += (x1 + x2) * k;
  }
  aire /= 2;
  return { pts, cx: cx / (6 * aire), rayon: Math.sqrt(Math.abs(aire) / Math.PI) };
}
const CASES_LOCALES = GEO.bandes.map((r, k) => contourLocal(r, GEO.bandes[k + 1] || null));
const PETALE_LOCAL = contourLocal(GEO.bandes[0], null);

/**
 * Touché d'un point (coordonnées normalisées : centre de la rosace, rayon 1, y vers le bas).
 * Le pétale p pointe à p × 60° dans le sens horaire depuis le haut.
 * @returns {{type:'oculus'}|{type:'case', petale:number, case:number}|null}
 */
function toucher(nx, ny) {
  const r = Math.hypot(nx, ny);
  if (r <= GEO.anneau) return { type: 'oculus' };
  if (r > 1) return null;
  const theta = (((Math.atan2(ny, nx) + Math.PI / 2) % TAU) + TAU) % TAU;
  const p = Math.round(theta / (Math.PI / 3)) % NB_PETALES;
  let phi = theta - (p * Math.PI) / 3;
  if (phi > Math.PI) phi -= TAU;
  const x = r * Math.cos(phi);
  const y = r * Math.sin(phi);
  if (r < GEO.bandes[0] || x > GEO.xPointe || Math.abs(y) > GEO.demiLargeur(x)) return null;
  let k = NB_CASES - 1;
  for (let i = 1; i < GEO.bandes.length; i++) {
    if (r < GEO.bandes[i]) {
      k = i - 1;
      break;
    }
  }
  return { type: 'case', petale: p, case: k };
}

// ───────────────────────────── matières ─────────────────────────────

let bruitPierre = null;
/** Texture de grain de pierre (256², raccordable), créée une fois. */
function textureBruit(doc) {
  if (bruitPierre) return bruitPierre;
  const T = 256;
  const c = doc.createElement('canvas');
  c.width = T;
  c.height = T;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, T, T);
  const rng = alea(1337);
  const tache = (x, y, r, v, a) => {
    for (const ox of [-T, 0, T]) {
      for (const oy of [-T, 0, T]) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx + r < 0 || cx - r > T || cy + r < 0 || cy - r > T) continue;
        const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        grd.addColorStop(0, `rgba(${v},${v},${v},${a})`);
        grd.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = grd;
        g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
      }
    }
  };
  for (let i = 0; i < 70; i++) tache(rng() * T, rng() * T, 18 + rng() * 40, rng() < 0.5 ? 0 : 255, 0.1 + rng() * 0.08);
  for (let i = 0; i < 500; i++) tache(rng() * T, rng() * T, 2 + rng() * 7, rng() < 0.55 ? 0 : 255, 0.08 + rng() * 0.12);
  try {
    const img = g.getImageData(0, 0, T, T);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rng() - 0.5) * 46;
      d[i] += n;
      d[i + 1] += n;
      d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
  } catch {
    // grain fin facultatif
  }
  bruitPierre = c;
  return c;
}

/** Stries de verre soufflé (lignes ondulées parallèles). */
function stries(g, rng, x, y, r, u, clair, sombre, n) {
  const a = rng() * Math.PI;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  g.lineWidth = u * 0.8;
  for (let i = 0; i < n; i++) {
    const o = (i / (n - 1) - 0.5) * r * 2.6 + (rng() - 0.5) * r * 0.15;
    const ph = rng() * TAU;
    g.strokeStyle = i % 3 === 0 ? clair : sombre;
    g.beginPath();
    for (let j = 0; j <= 26; j++) {
      const s = -1.3 + (2.6 * j) / 26;
      const w = Math.sin(s * 3.1 + ph) * r * 0.05;
      const px = x + dx * s * r - dy * (o + w);
      const py = y + dy * s * r + dx * (o + w);
      if (j === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
  }
}

/** Motif de grisaille peint au centre d'une case : rappelle la forme de l'éclat. */
function motifGrisaille(g, forme) {
  g.beginPath();
  if (forme === 'losange') {
    g.moveTo(0, -1);
    g.lineTo(0.62, 0);
    g.lineTo(0, 1);
    g.lineTo(-0.62, 0);
    g.closePath();
    g.moveTo(0, -0.55);
    g.lineTo(0, 0.55);
  } else if (forme === 'lancette') {
    g.moveTo(-0.42, 1);
    g.lineTo(-0.42, -0.15);
    g.quadraticCurveTo(-0.42, -0.72, 0, -1);
    g.quadraticCurveTo(0.42, -0.72, 0.42, -0.15);
    g.lineTo(0.42, 1);
    g.closePath();
    g.moveTo(-0.42, 0.35);
    g.lineTo(0.42, 0.35);
  } else {
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      g.moveTo(Math.cos(a) * 0.55 + 0.4, Math.sin(a) * 0.55);
      g.arc(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.4, 0, TAU);
    }
    g.moveTo(0.28, 0);
    g.arc(0, 0, 0.28, 0, TAU);
  }
}

/**
 * Verre teinté translucide : dégradé lumineux, nuances, stries, bulles, motif de grisaille, craquelures.
 * @param tracer (g) => trace le contour ; (x, y, r) centre et rayon caractéristique ; angle : axe « haut » du motif
 * @param u — un pixel CSS dans les unités courantes
 */
function peindreVerre(g, tracer, x, y, r, angle, hex, graine, force, { fele = false, forme = null, u = 1 } = {}) {
  const rng = alea(graine);
  const base = rvb(hex);
  const vif = 0.07 * force + (rng() - 0.5) * 0.08;
  g.save();
  tracer(g);
  g.clip();
  const ox = x + (rng() - 0.5) * r * 0.6;
  const oy = y + (rng() - 0.5) * r * 0.6;
  const grd = g.createRadialGradient(ox, oy, 0, x, y, r * 1.7);
  grd.addColorStop(0, css(melange(base, BLANC, 0.32 + vif)));
  grd.addColorStop(0.38, css(melange(base, BLANC, Math.max(0, vif * 0.6))));
  grd.addColorStop(0.78, css(melange(base, NOIR, 0.4)));
  grd.addColorStop(1, css(melange(base, NOIR, 0.72)));
  g.fillStyle = grd;
  g.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
  // nuances : le verre ancien n'est jamais uniforme
  for (let i = 0; i < 6; i++) {
    const tx = x + (rng() - 0.5) * r * 2.2;
    const ty = y + (rng() - 0.5) * r * 2.2;
    const tr = r * (0.35 + rng() * 0.7);
    const col = rng() < 0.55 ? melange(base, NOIR, 0.55) : melange(base, BLANC, 0.3);
    const t = g.createRadialGradient(tx, ty, 0, tx, ty, tr);
    t.addColorStop(0, css(col, 0.3));
    t.addColorStop(1, css(col, 0));
    g.fillStyle = t;
    g.fillRect(tx - tr, ty - tr, tr * 2, tr * 2);
  }
  stries(g, rng, x, y, r, u, 'rgba(255,255,255,0.10)', 'rgba(0,0,0,0.13)', 13);
  // bulles d'air prises dans le verre
  const nb = 5 + Math.floor(rng() * 11);
  for (let i = 0; i < nb; i++) {
    const bx = x + (rng() - 0.5) * r * 1.8;
    const by = y + (rng() - 0.5) * r * 1.8;
    const br = u * (0.5 + rng() * 1.9);
    g.beginPath();
    g.arc(bx, by, br, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.fill();
    g.lineWidth = u * 0.6;
    g.strokeStyle = 'rgba(255,255,255,0.32)';
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fillRect(bx - br * 0.45, by - br * 0.45, u * 0.7, u * 0.7);
  }
  // grisaille
  if (forme) {
    g.save();
    g.translate(x, y);
    g.rotate(angle + Math.PI / 2);
    const s = r * 0.42;
    g.scale(s, s);
    motifGrisaille(g, forme);
    g.lineJoin = 'round';
    g.lineWidth = (u * 1.5) / s;
    g.strokeStyle = 'rgba(28,14,4,0.42)';
    g.stroke();
    g.lineWidth = (u * 0.6) / s;
    g.strokeStyle = 'rgba(255,240,220,0.12)';
    g.stroke();
    g.restore();
  }
  // craquelures
  const fissures = fele ? 3 : rng() < 0.35 ? 1 : 0;
  for (let f = 0; f < fissures; f++) {
    let cx = x + (rng() - 0.5) * r;
    let cy = y + (rng() - 0.5) * r;
    let a = rng() * TAU;
    const trace = [[cx, cy]];
    for (let i = 0; i < 7; i++) {
      a += (rng() - 0.5) * 1.1;
      cx += Math.cos(a) * r * 0.22;
      cy += Math.sin(a) * r * 0.22;
      trace.push([cx, cy]);
    }
    for (const [larg, coul, d] of [[u * 1.2, 'rgba(0,0,0,0.5)', 0], [u * 0.55, 'rgba(255,255,255,0.35)', u * 0.7]]) {
      g.beginPath();
      trace.forEach(([px, py], i) => (i ? g.lineTo(px + d, py + d) : g.moveTo(px + d, py + d)));
      g.lineWidth = larg;
      g.strokeStyle = coul;
      g.stroke();
    }
  }
  // bord assombri contre le plomb
  tracer(g);
  g.lineJoin = 'round';
  g.lineWidth = r * 0.2;
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.stroke();
  g.restore();
}

/** Verre fumé sombre d'une case ouverte mais vide. */
function verreFume(g, tracer, x, y, r, graine, u) {
  const rng = alea(graine);
  g.save();
  tracer(g);
  g.clip();
  const grd = g.createRadialGradient(x, y - r * 0.35, 0, x, y, r * 1.8);
  grd.addColorStop(0, '#222a3a');
  grd.addColorStop(0.55, '#121722');
  grd.addColorStop(1, '#06080c');
  g.fillStyle = grd;
  g.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
  for (let i = 0; i < 4; i++) {
    const tx = x + (rng() - 0.5) * r * 2;
    const ty = y + (rng() - 0.5) * r * 2;
    const tr = r * (0.4 + rng() * 0.6);
    const t = g.createRadialGradient(tx, ty, 0, tx, ty, tr);
    t.addColorStop(0, 'rgba(120,145,195,0.07)');
    t.addColorStop(1, 'rgba(120,145,195,0)');
    g.fillStyle = t;
    g.fillRect(tx - tr, ty - tr, tr * 2, tr * 2);
  }
  stries(g, rng, x, y, r, u, 'rgba(170,190,235,0.05)', 'rgba(0,0,0,0.18)', 9);
  tracer(g);
  g.lineWidth = r * 0.25;
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.stroke();
  g.restore();
}

/** Trace les contours d'une tuile d'inventaire selon la forme (boîte l × h). */
function tracerForme(g, forme, l, h) {
  const cx = l / 2;
  g.beginPath();
  if (forme === 'losange') {
    g.moveTo(cx, h * 0.08);
    g.lineTo(l * 0.8, h * 0.5);
    g.lineTo(cx, h * 0.92);
    g.lineTo(l * 0.2, h * 0.5);
    g.closePath();
  } else if (forme === 'lancette') {
    const gx = l * 0.27;
    const dx = l * 0.73;
    g.moveTo(gx, h * 0.94);
    g.lineTo(gx, h * 0.42);
    g.quadraticCurveTo(gx, h * 0.14, cx, h * 0.04);
    g.quadraticCurveTo(dx, h * 0.14, dx, h * 0.42);
    g.lineTo(dx, h * 0.94);
    g.closePath();
  } else {
    const cy = h / 2;
    const R = Math.min(l, h) * 0.47;
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 - Math.PI / 2;
      const lx = cx + Math.cos(a) * R * 0.56;
      const ly = cy + Math.sin(a) * R * 0.56;
      g.moveTo(lx + R * 0.44, ly);
      g.arc(lx, ly, R * 0.44, 0, TAU);
    }
    g.moveTo(cx + R * 0.5, cy);
    g.arc(cx, cy, R * 0.5, 0, TAU);
  }
}

/** Peint une tuile d'éclat (canevas d'inventaire ou fantôme de glisser-déposer). */
function peindreTuile(toile, couleur, taille, graine, dpr, l = 40, h = 52) {
  toile.width = Math.round(l * dpr);
  toile.height = Math.round(h * dpr);
  toile.style.width = `${l}px`;
  toile.style.height = `${h}px`;
  const g = toile.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const forme = FORME_PAR_TAILLE[taille] || 'losange';
  const tracer = (c) => tracerForme(c, forme, l, h);
  const hex = (COULEURS[couleur] || COULEURS.blanc).hex;
  // halo derrière le verre
  const halo = g.createRadialGradient(l / 2, h / 2, 0, l / 2, h / 2, l * 0.6);
  halo.addColorStop(0, css(rvb(hex), 0.28));
  halo.addColorStop(1, css(rvb(hex), 0));
  g.fillStyle = halo;
  g.fillRect(0, 0, l, h);
  peindreVerre(g, tracer, l / 2, h / 2, Math.min(l, h) * 0.38, -Math.PI / 2, hex, graine, taille, { u: 1 });
  g.lineJoin = 'round';
  tracer(g);
  g.lineWidth = 2.4;
  g.strokeStyle = '#141519';
  g.stroke();
  g.lineWidth = 0.7;
  g.strokeStyle = 'rgba(150,156,172,0.6)';
  g.stroke();
}

// ───────────────────────────── emblèmes des saints (unités : ±1) ─────────────────────────────

function goutte(g, x, y, s) {
  g.moveTo(x, y - s);
  g.bezierCurveTo(x + s * 0.62, y - s * 0.1, x + s * 0.58, y + s * 0.72, x, y + s * 0.72);
  g.bezierCurveTo(x - s * 0.58, y + s * 0.72, x - s * 0.62, y - s * 0.1, x, y - s);
}
function pied(g, x, y, rot, clair) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = clair;
  g.beginPath();
  g.ellipse(0, 0.12, 0.17, 0.3, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(0, 0.5, 0.13, 0.13, 0, 0, TAU);
  g.fill();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.38;
    g.beginPath();
    g.arc(Math.cos(a) * 0.24, -0.06 + Math.sin(a) * 0.26, 0.055 - Math.abs(i - 2) * 0.008, 0, TAU);
    g.fill();
  }
  g.restore();
}
const EMBLEMES = {
  brasierSansFond(g, clair) {
    g.fillStyle = clair;
    g.beginPath();
    g.moveTo(0, -1);
    g.bezierCurveTo(0.55, -0.45, 0.82, 0.12, 0.52, 0.6);
    g.quadraticCurveTo(0.3, 0.92, 0, 0.92);
    g.quadraticCurveTo(-0.3, 0.92, -0.52, 0.6);
    g.bezierCurveTo(-0.75, 0.25, -0.52, -0.08, -0.25, -0.35);
    g.bezierCurveTo(-0.22, -0.05, -0.08, 0.06, 0.05, 0.1);
    g.bezierCurveTo(0.14, -0.3, 0.06, -0.65, 0, -1);
    g.fill();
    g.fillStyle = '#fffaf0';
    g.beginPath();
    g.moveTo(0.04, 0.08);
    g.bezierCurveTo(0.32, 0.32, 0.34, 0.62, 0.06, 0.78);
    g.quadraticCurveTo(-0.26, 0.74, -0.22, 0.5);
    g.quadraticCurveTo(-0.14, 0.3, 0.04, 0.08);
    g.fill();
  },
  benitierFele(g, clair, sombre) {
    g.fillStyle = clair;
    g.beginPath();
    g.moveTo(-0.85, -0.2);
    g.lineTo(0.85, -0.2);
    g.bezierCurveTo(0.8, 0.35, 0.42, 0.55, 0, 0.55);
    g.bezierCurveTo(-0.42, 0.55, -0.8, 0.35, -0.85, -0.2);
    g.fill();
    g.fillRect(-0.12, 0.5, 0.24, 0.3);
    g.beginPath();
    g.ellipse(0, 0.84, 0.46, 0.1, 0, 0, TAU);
    g.fill();
    g.fillStyle = sombre;
    g.beginPath();
    g.ellipse(0, -0.2, 0.8, 0.12, 0, 0, TAU);
    g.fill();
    g.strokeStyle = sombre;
    g.lineWidth = 0.07;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(0.16, -0.12);
    g.lineTo(0.02, 0.1);
    g.lineTo(0.2, 0.26);
    g.lineTo(0.05, 0.48);
    g.stroke();
    g.fillStyle = clair;
    g.beginPath();
    goutte(g, 0.62, -0.62, 0.2);
    g.fill();
  },
  larmesDeLaNoyee(g, clair, sombre) {
    g.fillStyle = clair;
    g.beginPath();
    goutte(g, -0.44, -0.3, 0.42);
    goutte(g, 0.44, -0.3, 0.42);
    goutte(g, 0, 0.22, 0.58);
    g.fill();
    g.fillStyle = sombre;
    g.beginPath();
    g.ellipse(-0.08, 0.4, 0.07, 0.15, 0.3, 0, TAU);
    g.fill();
  },
  requiemEnChaine(g, clair) {
    g.fillStyle = clair;
    g.beginPath();
    g.moveTo(-0.34, -0.22);
    g.bezierCurveTo(-0.3, -0.5, -0.24, -0.92, 0, -0.92);
    g.bezierCurveTo(0.24, -0.92, 0.3, -0.5, 0.34, -0.22);
    g.lineTo(0.46, -0.12);
    g.lineTo(-0.46, -0.12);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(0, -0.02, 0.1, 0, TAU);
    g.fill();
    g.strokeStyle = clair;
    g.lineWidth = 0.13;
    g.beginPath();
    g.ellipse(-0.56, 0.42, 0.32, 0.18, 0, 0, TAU);
    g.stroke();
    g.beginPath();
    g.ellipse(0.56, 0.42, 0.32, 0.18, 0, 0, TAU);
    g.stroke();
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-0.26, 0.42);
    g.lineTo(0.26, 0.42);
    g.stroke();
  },
  ossuaireVivant(g, clair, sombre) {
    g.fillStyle = clair;
    g.beginPath();
    g.arc(0, -0.18, 0.62, 0, TAU);
    g.fill();
    rectArrondi(g, -0.36, 0.16, 0.72, 0.56, 0.12);
    g.fill();
    g.fillStyle = sombre;
    g.beginPath();
    g.arc(-0.25, -0.12, 0.17, 0, TAU);
    g.arc(0.25, -0.12, 0.17, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(0, 0.1);
    g.lineTo(-0.09, 0.3);
    g.lineTo(0.09, 0.3);
    g.closePath();
    g.fill();
    g.strokeStyle = sombre;
    g.lineWidth = 0.05;
    g.beginPath();
    for (let i = -2; i <= 2; i++) {
      g.moveTo(i * 0.12, 0.44);
      g.lineTo(i * 0.12, 0.7);
    }
    g.stroke();
  },
  mainDuBourreau(g, clair) {
    g.strokeStyle = clair;
    g.lineCap = 'round';
    g.lineWidth = 0.13;
    g.beginPath();
    g.moveTo(-0.55, 0.9);
    g.lineTo(0.3, -0.8);
    g.stroke();
    g.fillStyle = clair;
    g.beginPath();
    g.moveTo(0.12, -0.72);
    g.lineTo(0.6, -0.98);
    g.quadraticCurveTo(1.04, -0.55, 0.72, -0.02);
    g.lineTo(0.3, -0.3);
    g.closePath();
    g.fill();
  },
  pasDuPenitent(g, clair) {
    pied(g, -0.32, 0.12, -0.18, clair);
    pied(g, 0.32, -0.42, 0.14, clair);
  },
  armureDeSuie(g, clair, sombre) {
    g.strokeStyle = clair;
    g.lineWidth = 0.06;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-0.1, -0.68);
    g.bezierCurveTo(-0.35, -0.85, 0.05, -0.95, -0.15, -1.08);
    g.moveTo(0.2, -0.66);
    g.bezierCurveTo(0.42, -0.82, 0.1, -0.92, 0.32, -1.06);
    g.stroke();
    g.fillStyle = clair;
    g.beginPath();
    g.moveTo(-0.55, 0.78);
    g.lineTo(-0.55, -0.15);
    g.bezierCurveTo(-0.55, -0.82, 0.55, -0.82, 0.55, -0.15);
    g.lineTo(0.55, 0.78);
    g.quadraticCurveTo(0, 0.98, -0.55, 0.78);
    g.fill();
    g.fillStyle = sombre;
    g.fillRect(-0.44, -0.12, 0.88, 0.11);
    g.fillRect(-0.05, 0.08, 0.1, 0.5);
    for (let i = 0; i < 3; i++) g.fillRect(-0.32 + i * 0.07, 0.22, 0.035, 0.22);
    for (let i = 0; i < 3; i++) g.fillRect(0.18 + i * 0.07, 0.22, 0.035, 0.22);
  },
};
function dessinerEmbleme(g, regle, clair, sombre) {
  const f = EMBLEMES[regle];
  if (f) {
    f(g, clair, sombre);
    return;
  }
  g.fillStyle = clair;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8 - Math.PI / 2;
    const rr = i % 2 ? 0.35 : 0.9;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

/** Médaillon de saint pour l'inventaire (petit vitrail rond). */
function peindreMedaillon(toile, saint, dpr, taille = 44) {
  toile.width = Math.round(taille * dpr);
  toile.height = Math.round(taille * dpr);
  toile.style.width = `${taille}px`;
  toile.style.height = `${taille}px`;
  const g = toile.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const c = taille / 2;
  const r = taille * 0.44;
  const teinte = saint.teinte || '#e8dcc0';
  const tracer = (x) => {
    x.beginPath();
    x.arc(c, c, r, 0, TAU);
  };
  peindreVerre(g, tracer, c, c, r, -Math.PI / 2, teinte, hacher(saint.regle), 1, { u: 1 });
  g.save();
  tracer(g);
  g.clip();
  const v = g.createRadialGradient(c, c, 0, c, c, r);
  v.addColorStop(0, 'rgba(0,0,0,0.55)');
  v.addColorStop(1, 'rgba(0,0,0,0.05)');
  g.fillStyle = v;
  g.fillRect(0, 0, taille, taille);
  g.translate(c, c);
  g.scale(r * 0.55, r * 0.55);
  g.shadowColor = teinte;
  g.shadowBlur = 6 * dpr;
  dessinerEmbleme(g, saint.regle, css(melange(rvb(teinte), BLANC, 0.6)), 'rgba(14,10,8,0.85)');
  g.restore();
  tracer(g);
  g.lineWidth = 2.4;
  g.strokeStyle = '#141519';
  g.stroke();
  g.lineWidth = 0.8;
  g.strokeStyle = 'rgba(214,176,102,0.7)';
  g.stroke();
}

/** Texte gravé le long d'un arc (en haut : sens horaire ; en bas : lisible de gauche à droite). */
function texteArc(g, texte, cx, cy, r, enHaut, taillePx, couleur) {
  const chars = [...String(texte)];
  let t = taillePx;
  let largeurs;
  let total;
  for (let essai = 0; essai < 6; essai++) {
    g.font = `600 ${Math.round(t)}px ${POLICE_TITRES}`;
    largeurs = chars.map((ch) => g.measureText(ch).width * 1.06);
    total = largeurs.reduce((a, b) => a + b, 0);
    if (total / r <= 2.5) break;
    t *= 0.86;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const centre = enHaut ? -Math.PI / 2 : Math.PI / 2;
  let ang = enHaut ? centre - total / r / 2 : centre + total / r / 2;
  for (let i = 0; i < chars.length; i++) {
    const w = largeurs[i];
    const a = enHaut ? ang + w / (2 * r) : ang - w / (2 * r);
    g.save();
    g.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
    g.rotate(enHaut ? a + Math.PI / 2 : a - Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.fillText(chars[i], 0.8, 1);
    g.fillStyle = couleur;
    g.fillText(chars[i], 0, 0);
    g.restore();
    ang = enHaut ? ang + w / r : ang - w / r;
  }
}

function cadenas(g, x, y, s) {
  g.save();
  g.lineWidth = s * 0.24;
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.beginPath();
  g.arc(x + 1, y - s * 0.3 + 1, s * 0.5, Math.PI, 0);
  g.stroke();
  g.strokeStyle = 'rgba(176,186,208,0.6)';
  g.beginPath();
  g.arc(x, y - s * 0.3, s * 0.5, Math.PI, 0);
  g.stroke();
  rectArrondi(g, x - s * 0.78, y - s * 0.32, s * 1.56, s * 1.2, s * 0.18);
  g.fillStyle = 'rgba(150,160,184,0.62)';
  g.fill();
  g.fillStyle = 'rgba(10,10,14,0.85)';
  g.beginPath();
  g.arc(x, y + s * 0.14, s * 0.17, 0, TAU);
  g.fill();
  g.fillRect(x - s * 0.06, y + s * 0.14, s * 0.12, s * 0.38);
  g.restore();
}

function etoile(g, x, y, s) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8 - Math.PI / 2;
    const rr = i % 2 ? s * 0.28 : s;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

// ───────────────────────────── l'interface ─────────────────────────────

/**
 * Ouvre la Rosace en superposition plein écran.
 * @param {HTMLElement} conteneur — élément hôte (document.body par défaut)
 * @param {{ petales: Array<Array<object|null>>, oculus: object|null }} etat
 * @param {{ eclats: object[], saints: object[] }} inventaire
 * @param {number} niveau
 * @param {{ poser(petale:number, caseIndex:number, eclat:object):void, retirer(petale:number, caseIndex:number):void,
 *           poserSaint(saint:object):void, retirerSaint():void, fermer():void }} rappels
 * @returns {{ maj(etat:object, inventaire:object, niveau:number):void, fermer():void }}
 */
export function ouvrirRosace(conteneur, etat, inventaire, niveau, rappels = {}) {
  const doc = (conteneur && conteneur.ownerDocument) || document;
  const fen = doc.defaultView || window;
  const hote = conteneur || doc.body;
  let ferme = false;
  inventaire = inventaire || { eclats: [], saints: [] };
  niveau = niveau || 1;

  let selection = null; // { type: 'pile', cle } | { type: 'saint', regle }
  let piles = new Map(); // 'couleur:taille' → { couleur, taille, eclats[] }
  let pilesSaints = new Map(); // regle → saints[]
  let survol = null;
  let cleBulle = '';
  let geste = null;
  const flashs = [];
  let raf = 0;
  let tDebut = 0;
  let S = 0; // côté CSS du canevas
  let dpr = 1;
  let W = 0; // côté du canevas en pixels écran
  let R = 0; // rayon de la rosace en pixels écran
  let C = 0; // centre
  let monde = null;
  let aVerre = false;
  let empreinte = empreinteEtat(etat);

  // ── DOM ──
  const racine = doc.createElement('div');
  racine.className = 'rosace';
  racine.setAttribute('role', 'dialog');
  racine.setAttribute('aria-modal', 'true');
  racine.setAttribute('aria-label', 'La Rosace');
  racine.innerHTML = `
    <div class="rosace__voile"></div>
    <header class="rosace__entete">
      <div class="rosace__titres">
        <h1 class="rosace__titre">La Rosace</h1>
        <p class="rosace__chapo">Chaque pétale devient une colonne de lumière dans les arènes : tiens-toi dans son halo pour recevoir le pouvoir de sa couleur. L'oculus accueille une relique qui change une règle.</p>
      </div>
      <button type="button" class="rosace__fermer" aria-label="Fermer la Rosace" title="Fermer (Échap)">✕</button>
    </header>
    <div class="rosace__corps">
      <section class="rosace__scene">
        <div class="rosace__vitrail">
          <div class="rosace__faisceaux"></div>
          <canvas class="rosace__toile"></canvas>
          <div class="rosace__etiquettes"></div>
        </div>
      </section>
      <aside class="rosace__panneau">
        <section class="rosace__bloc">
          <h2 class="rosace__intertitre">Bénédictions</h2>
          <ul class="rosace__benedictions"></ul>
        </section>
        <section class="rosace__bloc">
          <h2 class="rosace__intertitre">Éclats de vitrail</h2>
          <div class="rosace__groupes"></div>
        </section>
        <section class="rosace__bloc">
          <h2 class="rosace__intertitre">Reliques de saints</h2>
          <div class="rosace__saints"></div>
        </section>
      </aside>
    </div>
    <footer class="rosace__aide">
      <span><b>Clic</b> choisir un éclat, puis une case</span>
      <span><b>Glisser</b> sertir ou déplacer</span>
      <span><b>Clic droit</b> reprendre</span>
      <span><b>Échap</b> fermer</span>
    </footer>
    <div class="rosace__infobulle" hidden></div>
    <div class="rosace__fantome" hidden></div>`;
  const q = (s) => racine.querySelector(s);
  const scene = q('.rosace__scene');
  const vitrail = q('.rosace__vitrail');
  const toile = q('.rosace__toile');
  const couchEtiquettes = q('.rosace__etiquettes');
  const couchFaisceaux = q('.rosace__faisceaux');
  const listeBenedictions = q('.rosace__benedictions');
  const groupes = q('.rosace__groupes');
  const listeSaints = q('.rosace__saints');
  const bulle = q('.rosace__infobulle');
  const fantome = q('.rosace__fantome');
  const boutonFermer = q('.rosace__fermer');
  const panneau = q('.rosace__panneau');

  const ctx = toile.getContext('2d');
  const fond = doc.createElement('canvas');
  const masque = doc.createElement('canvas');
  const voile = doc.createElement('canvas');
  const lueur = doc.createElement('canvas');
  const lueur2 = doc.createElement('canvas');

  const etiquettes = [];
  for (let p = 0; p < NB_PETALES; p++) {
    const e = doc.createElement('div');
    e.className = 'rosace__etiquette';
    e.dataset.petale = String(p);
    couchEtiquettes.appendChild(e);
    etiquettes.push(e);
  }

  // ── accès à l'état ──
  const ouverts = () => petalesOuverts(niveau);
  const caseEclat = (p, k) => {
    const e = etat && etat.petales && etat.petales[p] ? etat.petales[p][k] : null;
    return e && COULEURS[e.couleur] ? e : null;
  };
  const saintOculus = () => (etat && etat.oculus && saintParRegle(etat.oculus.regle) ? etat.oculus : null);
  const teinteSaint = (s) => (s && (s.teinte || (saintParRegle(s.regle) || {}).teinte)) || '#e8dcc0';
  const eclatChoisi = () => (selection && selection.type === 'pile' && piles.get(selection.cle) ? piles.get(selection.cle).eclats[0] : null);
  const saintChoisi = () => (selection && selection.type === 'saint' && pilesSaints.get(selection.regle) ? pilesSaints.get(selection.regle)[0] : null);

  function empreinteEtat(e) {
    const ids = [];
    for (let p = 0; p < NB_PETALES; p++) for (let k = 0; k < NB_CASES; k++) ids.push(e && e.petales && e.petales[p] && e.petales[p][k] ? String(e.petales[p][k].id) : '');
    ids.push(e && e.oculus ? String(e.oculus.id) : '');
    return ids;
  }

  function appeler(nom, ...args) {
    if (ferme || !rappels) return;
    const f = rappels[nom];
    if (typeof f === 'function') f(...args);
  }

  // ── mise en page ──
  function redimensionner() {
    if (ferme) return;
    const l = scene.clientWidth;
    const h = scene.clientHeight;
    if (l < 40 || h < 40) return;
    const parHauteur = (h - 84) / 0.95;
    const parLargeur = (l / 2 - 200) / 0.42;
    const s = Math.floor(borne(Math.min(parHauteur, parLargeur), 240, 1000));
    const ratio = Math.min(2, fen.devicePixelRatio || 1);
    if (s === S && ratio === dpr) {
      placerColonnes();
      return;
    }
    S = s;
    dpr = ratio;
    vitrail.style.width = `${S}px`;
    vitrail.style.height = `${S}px`;
    W = Math.round(S * dpr);
    toile.width = W;
    toile.height = W;
    fond.width = W;
    fond.height = W;
    const demi = Math.max(1, Math.round(W / 2));
    masque.width = demi;
    masque.height = demi;
    voile.width = demi;
    voile.height = demi;
    lueur.width = Math.max(1, Math.round(W / 8));
    lueur.height = lueur.width;
    lueur2.width = Math.max(1, Math.round(W / 28));
    lueur2.height = lueur2.width;
    C = W / 2;
    R = (W / 2) * ECHELLE;
    calculerMonde();
    construireFond();
    placerColonnes();
  }

  function calculerMonde() {
    const cases = [];
    const petales = [];
    for (let p = 0; p < NB_PETALES; p++) {
      const a = (p * Math.PI) / 3 - Math.PI / 2;
      const co = Math.cos(a);
      const si = Math.sin(a);
      const vm = ([x, y]) => [C + R * (x * co - y * si), C + R * (x * si + y * co)];
      cases.push(CASES_LOCALES.map((loc) => ({ pts: loc.pts.map(vm), centre: vm([loc.cx, 0]), rayon: loc.rayon * R, angle: a })));
      petales.push({ pts: PETALE_LOCAL.pts.map(vm), centre: vm([PETALE_LOCAL.cx, 0]), rayon: PETALE_LOCAL.rayon * R, angle: a, pointe: vm([GEO.xPointe + 0.03, 0]) });
    }
    const ornements = [];
    for (let p = 0; p < NB_PETALES; p++) {
      const a = ((p + 0.5) * Math.PI) / 3 - Math.PI / 2;
      ornements.push({ type: 'trefle', x: C + Math.cos(a) * R * 0.795, y: C + Math.sin(a) * R * 0.795, a });
      ornements.push({ type: 'oeil', x: C + Math.cos(a) * R * 0.368, y: C + Math.sin(a) * R * 0.368, a });
    }
    monde = { cases, petales, ornements };
  }

  const tracerOrnement = (o) => (g) => {
    g.beginPath();
    if (o.type === 'oeil') {
      g.arc(o.x, o.y, R * 0.03, 0, TAU);
      return;
    }
    for (let i = 0; i < 3; i++) {
      const a = o.a + (i * TAU) / 3;
      const lx = o.x + Math.cos(a) * R * 0.048;
      const ly = o.y + Math.sin(a) * R * 0.048;
      g.moveTo(lx + R * 0.04, ly);
      g.arc(lx, ly, R * 0.04, 0, TAU);
    }
    g.moveTo(o.x + R * 0.034, o.y);
    g.arc(o.x, o.y, R * 0.034, 0, TAU);
  };
  const tracerCercle = (x, y, r) => (g) => {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
  };

  // ── peinture du vitrail (couche statique, refaite à chaque maj ou redimensionnement) ──
  function construireFond() {
    if (!W || !monde) return;
    const g = fond.getContext('2d');
    if (!g) return;
    const u = dpr;
    const nOuverts = ouverts();
    const plomb = Math.max(1.8 * u, R * 0.011);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, W);
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // 1. disque de pierre
    g.save();
    g.beginPath();
    g.arc(C, C, R, 0, TAU);
    g.clip();
    const pierre = g.createRadialGradient(C - R * 0.25, C - R * 0.35, R * 0.1, C, C, R * 1.05);
    pierre.addColorStop(0, '#36353d');
    pierre.addColorStop(0.55, '#25242b');
    pierre.addColorStop(1, '#121116');
    g.fillStyle = pierre;
    g.fillRect(0, 0, W, W);
    const bruit = textureBruit(doc);
    const motif = bruit ? g.createPattern(bruit, 'repeat') : null;
    if (motif) {
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = 0.6;
      g.fillStyle = motif;
      g.fillRect(0, 0, W, W);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    const rngP = alea(99);
    for (let i = 0; i < 16; i++) {
      let x = C + (rngP() * 2 - 1) * R;
      let y = C + (rngP() * 2 - 1) * R;
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 9; j++) {
        x += (rngP() - 0.5) * R * 0.12;
        y += (rngP() - 0.5) * R * 0.12;
        g.lineTo(x, y);
      }
      g.lineWidth = u * (0.5 + rngP());
      g.strokeStyle = 'rgba(0,0,0,0.3)';
      g.stroke();
    }
    const lune = g.createLinearGradient(C - R, C - R, C + R * 0.6, C + R * 0.8);
    lune.addColorStop(0, 'rgba(160,185,235,0.17)');
    lune.addColorStop(0.5, 'rgba(160,185,235,0.02)');
    lune.addColorStop(1, 'rgba(0,0,0,0.32)');
    g.fillStyle = lune;
    g.fillRect(0, 0, W, W);
    g.restore();

    // 2. rebord mouluré : gorges, perles, festons
    const anneau = (r, larg, coul) => {
      g.beginPath();
      g.arc(C, C, r * R, 0, TAU);
      g.lineWidth = larg;
      g.strokeStyle = coul;
      g.stroke();
    };
    anneau(0.996, R * 0.009, 'rgba(0,0,0,0.85)');
    anneau(0.984, u * 1.1, 'rgba(170,182,210,0.18)');
    anneau(0.932, R * 0.01, 'rgba(0,0,0,0.6)');
    anneau(0.94, u, 'rgba(170,182,210,0.15)');
    anneau(GEO.rebord, R * 0.006, 'rgba(0,0,0,0.7)');
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      const x = C + Math.cos(a) * R * 0.959;
      const y = C + Math.sin(a) * R * 0.959;
      const r = R * 0.0088;
      const perle = g.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r);
      perle.addColorStop(0, '#9a9daa');
      perle.addColorStop(0.5, '#3b3b44');
      perle.addColorStop(1, '#141418');
      g.fillStyle = perle;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 48; i++) {
      const a = ((i + 0.5) / 48) * TAU;
      g.beginPath();
      g.arc(C + Math.cos(a) * R * GEO.rebord, C + Math.sin(a) * R * GEO.rebord, R * 0.028, a + Math.PI / 2, a + Math.PI * 1.5);
      g.lineWidth = u * 1.4;
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.stroke();
    }
    // anneau de l'oculus
    anneau(GEO.anneau, R * 0.008, 'rgba(0,0,0,0.6)');
    anneau(GEO.anneau + 0.006, u, 'rgba(170,182,210,0.14)');

    // 3. chanfreins des ouvertures (la pierre se creuse autour du verre)
    const chanfrein = (tracer, larg) => {
      g.save();
      tracer(g);
      g.lineWidth = larg * 1.9;
      g.strokeStyle = 'rgba(0,0,0,0.26)';
      g.stroke();
      g.lineWidth = larg;
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.stroke();
      g.translate(-larg * 0.35, -larg * 0.35);
      tracer(g);
      g.lineWidth = u * 1.2;
      g.strokeStyle = 'rgba(175,190,228,0.15)';
      g.stroke();
      g.restore();
    };
    for (let p = 0; p < NB_PETALES; p++) chanfrein((c) => tracerPoly(c, monde.petales[p].pts), R * 0.028);
    chanfrein(tracerCercle(C, C, GEO.oculus * R), R * 0.026);
    for (const o of monde.ornements) chanfrein(tracerOrnement(o), R * 0.016);

    // 4. verre des pétales
    for (let p = 0; p < NB_PETALES; p++) {
      if (p >= nOuverts) {
        petaleAveugle(g, p, u);
        continue;
      }
      for (let k = 0; k < NB_CASES; k++) {
        const cel = monde.cases[p][k];
        const tracer = (c) => tracerPoly(c, cel.pts);
        const e = caseEclat(p, k);
        if (e) {
          peindreVerre(g, tracer, cel.centre[0], cel.centre[1], cel.rayon, cel.angle, COULEURS[e.couleur].hex, hacher(e.id), e.taille, {
            fele: /fêl/i.test(e.nom || ''), forme: FORME_PAR_TAILLE[e.taille], u,
          });
        } else {
          verreFume(g, tracer, cel.centre[0], cel.centre[1], cel.rayon, p * 7 + k + 11, u);
        }
      }
    }
    // ornements : verre bleu nuit éclairé par la lune
    for (const o of monde.ornements) {
      const tracer = tracerOrnement(o);
      const r = R * (o.type === 'oeil' ? 0.03 : 0.08);
      g.save();
      tracer(g);
      g.clip();
      const v = g.createRadialGradient(o.x - r * 0.3, o.y - r * 0.4, 0, o.x, o.y, r * 1.3);
      v.addColorStop(0, '#5b72a6');
      v.addColorStop(0.5, '#1d2742');
      v.addColorStop(1, '#090c15');
      g.fillStyle = v;
      g.fillRect(o.x - r * 1.5, o.y - r * 1.5, r * 3, r * 3);
      g.restore();
    }

    // 5. plombs
    for (let p = 0; p < nOuverts; p++) {
      for (let k = 0; k < NB_CASES; k++) {
        tracerPoly(g, monde.cases[p][k].pts);
        g.lineWidth = plomb;
        g.strokeStyle = '#121317';
        g.stroke();
        g.lineWidth = plomb * 0.28;
        g.strokeStyle = 'rgba(122,128,146,0.55)';
        g.stroke();
      }
    }
    for (const o of monde.ornements) {
      tracerOrnement(o)(g);
      g.lineWidth = plomb * 0.8;
      g.strokeStyle = '#121317';
      g.stroke();
      g.lineWidth = plomb * 0.22;
      g.strokeStyle = 'rgba(122,128,146,0.5)';
      g.stroke();
    }

    // 6. pétales purs : filet d'or et étoile à la pointe
    for (let p = 0; p < nOuverts; p++) {
      if (!estPetalePur(etat && etat.petales ? etat.petales[p] : null)) continue;
      const pet = monde.petales[p];
      g.save();
      g.shadowColor = 'rgba(255,200,110,0.85)';
      g.shadowBlur = 10 * u;
      tracerPoly(g, pet.pts);
      g.lineWidth = u * 1.6;
      g.strokeStyle = 'rgba(232,192,110,0.9)';
      g.stroke();
      etoile(g, pet.pointe[0], pet.pointe[1], R * 0.024);
      g.fillStyle = '#ffe3a6';
      g.fill();
      g.restore();
    }

    // 7. oculus
    peindreOculus(g, u, plomb);

    // 8. halo : la lumière du verre bave sur la pierre et les plombs
    const gl = lueur.getContext('2d');
    if (gl) {
      gl.setTransform(1, 0, 0, 1, 0, 0);
      gl.clearRect(0, 0, lueur.width, lueur.height);
      const k = lueur.width / W;
      gl.setTransform(k, 0, 0, k, 0, 0);
      let rien = true;
      for (let p = 0; p < nOuverts; p++) {
        for (let c = 0; c < NB_CASES; c++) {
          const e = caseEclat(p, c);
          if (!e) continue;
          rien = false;
          gl.globalAlpha = 0.5 + 0.15 * e.taille;
          gl.fillStyle = COULEURS[e.couleur].hex;
          tracerPoly(gl, monde.cases[p][c].pts);
          gl.fill();
        }
      }
      const s = saintOculus();
      if (s) {
        rien = false;
        gl.globalAlpha = 0.8;
        gl.fillStyle = teinteSaint(s);
        tracerCercle(C, C, GEO.oculus * R)(gl);
        gl.fill();
      }
      gl.globalAlpha = 0.35;
      gl.fillStyle = '#7f9be0';
      for (const o of monde.ornements) {
        tracerOrnement(o)(gl);
        gl.fill();
      }
      gl.globalAlpha = 1;
      const g2 = lueur2.getContext('2d');
      if (g2) {
        g2.clearRect(0, 0, lueur2.width, lueur2.height);
        g2.drawImage(lueur, 0, 0, lueur2.width, lueur2.height);
      }
      g.save();
      g.imageSmoothingEnabled = true;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = rien ? 0.15 : 0.34;
      g.drawImage(lueur, 0, 0, W, W);
      g.globalAlpha = rien ? 0.1 : 0.3;
      g.drawImage(lueur2, 0, 0, W, W);
      g.restore();
    }

    // 9. masque du scintillement (verre teinté éclairci, plombs retirés ; les ornements scintillent toujours un peu)
    const gm = masque.getContext('2d');
    aVerre = !!gm;
    if (gm) {
      gm.setTransform(1, 0, 0, 1, 0, 0);
      gm.globalCompositeOperation = 'source-over';
      gm.clearRect(0, 0, masque.width, masque.height);
      const k = masque.width / W;
      gm.setTransform(k, 0, 0, k, 0, 0);
      const traces = [];
      for (let p = 0; p < nOuverts; p++) {
        for (let c = 0; c < NB_CASES; c++) {
          const e = caseEclat(p, c);
          if (!e) continue;
          gm.fillStyle = css(melange(rvb(COULEURS[e.couleur].hex), BLANC, 0.45));
          tracerPoly(gm, monde.cases[p][c].pts);
          gm.fill();
          traces.push((x) => tracerPoly(x, monde.cases[p][c].pts));
        }
      }
      const s = saintOculus();
      if (s) {
        gm.fillStyle = css(melange(rvb(teinteSaint(s)), BLANC, 0.5));
        tracerCercle(C, C, GEO.oculus * R)(gm);
        gm.fill();
      }
      gm.fillStyle = 'rgba(140,165,225,0.45)';
      for (const o of monde.ornements) {
        tracerOrnement(o)(gm);
        gm.fill();
      }
      gm.globalCompositeOperation = 'destination-out';
      gm.lineWidth = plomb;
      gm.lineJoin = 'round';
      for (const t of traces) {
        t(gm);
        gm.stroke();
      }
      gm.globalCompositeOperation = 'source-over';
    }
  }

  function petaleAveugle(g, p, u) {
    const pet = monde.petales[p];
    const [x, y] = pet.centre;
    g.save();
    tracerPoly(g, pet.pts);
    g.clip();
    const grd = g.createRadialGradient(x, y, 0, x, y, pet.rayon * 1.7);
    grd.addColorStop(0, '#2a2930');
    grd.addColorStop(0.6, '#1a191e');
    grd.addColorStop(1, '#0d0d10');
    g.fillStyle = grd;
    g.fillRect(x - pet.rayon * 2.5, y - pet.rayon * 2.5, pet.rayon * 5, pet.rayon * 5);
    const bruit = textureBruit(doc);
    const motif = bruit ? g.createPattern(bruit, 'repeat') : null;
    if (motif) {
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = 0.5;
      g.fillStyle = motif;
      g.fillRect(x - pet.rayon * 2.5, y - pet.rayon * 2.5, pet.rayon * 5, pet.rayon * 5);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    tracerPoly(g, pet.pts);
    g.lineWidth = R * 0.035;
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.stroke();
    // remplage aveugle : les cases sont gravées dans la pierre
    for (let k = 0; k < NB_CASES; k++) {
      tracerPoly(g, monde.cases[p][k].pts);
      g.lineWidth = u * 1.4;
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      g.stroke();
      g.lineWidth = u * 0.6;
      g.strokeStyle = 'rgba(160,170,196,0.08)';
      g.stroke();
    }
    g.restore();
    cadenas(g, x, y - R * 0.03, R * 0.042);
    g.font = `600 ${Math.max(10 * u, Math.round(R * 0.046))}px ${POLICE_TITRES}`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const texte = `niv. ${niveauOuverturePetale(p)}`;
    g.fillStyle = 'rgba(0,0,0,0.65)';
    g.fillText(texte, x + u, y + R * 0.04 + u);
    g.fillStyle = 'rgba(196,204,224,0.66)';
    g.fillText(texte, x, y + R * 0.04);
  }

  function peindreOculus(g, u, plomb) {
    const r0 = GEO.oculus * R;
    const tracer = tracerCercle(C, C, r0);
    const s = saintOculus();
    if (s) {
      const teinte = teinteSaint(s);
      peindreVerre(g, tracer, C, C, r0, -Math.PI / 2, teinte, hacher(s.id), 2, { u });
      g.save();
      tracer(g);
      g.clip();
      const v = g.createRadialGradient(C, C, 0, C, C, r0);
      v.addColorStop(0, 'rgba(0,0,0,0.5)');
      v.addColorStop(0.7, 'rgba(0,0,0,0.12)');
      v.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = v;
      g.fillRect(C - r0, C - r0, r0 * 2, r0 * 2);
      // auréole : cercle d'or et rayons
      g.beginPath();
      g.arc(C, C, r0 * 0.8, 0, TAU);
      g.lineWidth = u * 1.3;
      g.strokeStyle = 'rgba(255,224,160,0.55)';
      g.stroke();
      g.beginPath();
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * TAU;
        const r1 = r0 * 0.85;
        const r2 = r0 * (i % 2 ? 0.92 : 0.98);
        g.moveTo(C + Math.cos(a) * r1, C + Math.sin(a) * r1);
        g.lineTo(C + Math.cos(a) * r2, C + Math.sin(a) * r2);
      }
      g.lineWidth = u;
      g.strokeStyle = 'rgba(255,232,186,0.4)';
      g.stroke();
      g.translate(C, C - r0 * 0.04);
      g.scale(r0 * 0.5, r0 * 0.5);
      g.shadowColor = teinte;
      g.shadowBlur = R * 0.05;
      dessinerEmbleme(g, s.regle, css(melange(rvb(teinte), BLANC, 0.62)), 'rgba(14,10,8,0.88)');
      g.restore();
    } else {
      verreFume(g, tracer, C, C, r0, 5, u);
      // croissant de lune pâle
      g.save();
      tracer(g);
      g.clip();
      g.beginPath();
      g.arc(C, C, r0 * 0.42, 0, TAU);
      g.arc(C + r0 * 0.18, C - r0 * 0.1, r0 * 0.36, 0, TAU, true);
      g.fillStyle = 'rgba(170,192,235,0.14)';
      g.fill('evenodd');
      g.restore();
    }
    tracer(g);
    g.lineWidth = plomb;
    g.strokeStyle = '#121317';
    g.stroke();
    // festons de pierre qui mordent le bord de l'oculus
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + Math.PI / 12;
      const x = C + Math.cos(a) * (r0 + R * 0.004);
      const y = C + Math.sin(a) * (r0 + R * 0.004);
      const rf = R * 0.019;
      const f = g.createRadialGradient(x - rf * 0.3, y - rf * 0.3, 0, x, y, rf);
      f.addColorStop(0, '#3b3a42');
      f.addColorStop(1, '#1a1a1f');
      g.beginPath();
      g.arc(x, y, rf, 0, TAU);
      g.fillStyle = f;
      g.fill();
      g.lineWidth = u;
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.stroke();
    }
    // inscriptions gravées dans l'anneau
    const rTexte = ((GEO.oculus + GEO.anneau) / 2 + 0.004) * R;
    const taille = R * 0.043;
    if (s) {
      texteArc(g, s.nom, C, C, rTexte, true, taille, 'rgba(232,206,146,0.95)');
      texteArc(g, s.titre || '', C, C, rTexte, false, taille * 0.9, 'rgba(206,196,176,0.8)');
    } else {
      texteArc(g, 'O C U L U S', C, C, rTexte, true, taille * 0.9, 'rgba(186,196,220,0.55)');
      texteArc(g, 'sans relique', C, C, rTexte, false, taille * 0.85, 'rgba(160,170,196,0.45)');
    }
  }

  // ── rendu animé ──
  function bande(gv, c, r, w, angle, phase, intensite) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const pos = ((((phase % 1) + 1) % 1) * 3.4 - 1.7) * r;
    const larg = r * 0.5;
    const lg = gv.createLinearGradient(c + dx * (pos - larg), c + dy * (pos - larg), c + dx * (pos + larg), c + dy * (pos + larg));
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, `rgba(255,255,255,${intensite})`);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    gv.fillStyle = lg;
    gv.fillRect(0, 0, w, w);
  }

  function rendu(ts) {
    if (ferme) return;
    raf = fen.requestAnimationFrame(rendu);
    if (!W || !ctx || !monde) return;
    if (!tDebut) tDebut = ts;
    const t = (ts - tDebut) / 1000;
    const g = ctx;
    const nOuverts = ouverts();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, W);
    g.drawImage(fond, 0, 0);
    const allume = lisse(borne(t / 1.8, 0, 1));

    // clair de lune qui passe derrière le verre
    const gv = voile.getContext('2d');
    if (aVerre && gv) {
      const w2 = voile.width;
      const c2 = w2 / 2;
      const r2 = (R * w2) / W;
      gv.globalCompositeOperation = 'source-over';
      gv.globalAlpha = 1;
      gv.clearRect(0, 0, w2, w2);
      bande(gv, c2, r2, w2, -0.72, t * 0.055, 0.75);
      bande(gv, c2, r2, w2, 2.2, t * 0.034 + 0.45, 0.45);
      const ox = c2 + r2 * 0.45 * Math.cos(t * 0.11);
      const oy = c2 + r2 * 0.35 * Math.sin(t * 0.083);
      const rg = gv.createRadialGradient(ox, oy, 0, ox, oy, r2 * 0.95);
      rg.addColorStop(0, 'rgba(255,255,255,0.4)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      gv.fillStyle = rg;
      gv.fillRect(0, 0, w2, w2);
      gv.globalCompositeOperation = 'source-in';
      gv.drawImage(masque, 0, 0, w2, w2);
      gv.globalCompositeOperation = 'source-over';
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = allume * (0.42 + 0.12 * Math.sin(t * 0.7));
      g.drawImage(voile, 0, 0, W, W);
    }

    // pouls de la relique
    const s = saintOculus();
    if (s) {
      const r0 = GEO.oculus * R;
      const halo = g.createRadialGradient(C, C, r0 * 0.2, C, C, r0 * 1.5);
      const col = rvb(teinteSaint(s));
      halo.addColorStop(0, css(col, 0.2 + 0.1 * Math.sin(t * 1.4)));
      halo.addColorStop(1, css(col, 0));
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = allume;
      g.fillStyle = halo;
      g.fillRect(C - r0 * 1.6, C - r0 * 1.6, r0 * 3.2, r0 * 3.2);
    }

    // la rosace s'allume à l'ouverture
    if (allume < 1) {
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = (1 - allume) * 0.82;
      g.fillStyle = '#000';
      g.beginPath();
      g.arc(C, C, R * 1.02, 0, TAU);
      g.fill();
    }

    // éclairs de sertissage
    for (let i = flashs.length - 1; i >= 0; i--) {
      const f = flashs[i];
      const k = (ts - (f.t0 || (f.t0 = ts))) / 800;
      if (k >= 1) {
        flashs.splice(i, 1);
        continue;
      }
      const col = rvb(f.hex);
      let cx = C;
      let cy = C;
      let rr = GEO.oculus * R;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - k) * (1 - k);
      g.fillStyle = css(melange(col, BLANC, 0.55));
      if (f.oculus) {
        tracerCercle(C, C, rr)(g);
      } else {
        const cel = monde.cases[f.p][f.k];
        [cx, cy] = cel.centre;
        rr = cel.rayon;
        tracerPoly(g, cel.pts);
      }
      g.fill();
      g.globalAlpha = (1 - k) * 0.9;
      g.lineWidth = dpr * (0.6 + 2.4 * (1 - k));
      g.strokeStyle = css(melange(col, BLANC, 0.3));
      g.beginPath();
      g.arc(cx, cy, rr * (0.6 + k * 2.4), 0, TAU);
      g.stroke();
    }

    // cases ciblées pendant un choix ou un glisser
    const glisse = geste && geste.glisse;
    const vEclat = eclatChoisi() || (glisse && (geste.source === 'pile' || geste.source === 'case'));
    const vSaint = saintChoisi() || (glisse && geste.source === 'saint');
    g.globalCompositeOperation = 'source-over';
    g.lineJoin = 'round';
    if (vEclat) {
      g.globalAlpha = 0.3 + 0.22 * Math.sin(t * 5);
      g.strokeStyle = '#ff7a2a';
      g.lineWidth = dpr * 1.4;
      for (let p = 0; p < nOuverts; p++) {
        for (let k = 0; k < NB_CASES; k++) {
          tracerPoly(g, monde.cases[p][k].pts);
          g.stroke();
        }
      }
    }
    if (vSaint) {
      g.globalAlpha = 0.45 + 0.3 * Math.sin(t * 5);
      g.strokeStyle = '#ffd36a';
      g.lineWidth = dpr * 2;
      tracerCercle(C, C, GEO.oculus * R + dpr * 3)(g);
      g.stroke();
    }
    if (survol && survol.type === 'case') {
      const ouvert = survol.petale < nOuverts;
      g.globalAlpha = 0.95;
      g.lineWidth = dpr * 2.2;
      if (ouvert) {
        g.strokeStyle = vEclat ? '#ffc08a' : 'rgba(222,234,255,0.9)';
        g.shadowColor = vEclat ? '#ff7a2a' : 'rgba(170,200,255,0.9)';
        g.shadowBlur = 12 * dpr;
        tracerPoly(g, monde.cases[survol.petale][survol.case].pts);
      } else {
        g.strokeStyle = 'rgba(150,152,166,0.5)';
        tracerPoly(g, monde.petales[survol.petale].pts);
      }
      g.stroke();
      g.shadowBlur = 0;
    } else if (survol && survol.type === 'oculus') {
      g.globalAlpha = 0.9;
      g.lineWidth = dpr * 2;
      g.strokeStyle = vSaint ? '#ffe2a0' : 'rgba(222,234,255,0.8)';
      g.shadowColor = vSaint ? '#ffb347' : 'rgba(170,200,255,0.9)';
      g.shadowBlur = 12 * dpr;
      tracerCercle(C, C, GEO.oculus * R)(g);
      g.stroke();
      g.shadowBlur = 0;
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  // ── colonnes : étiquettes autour du rebord et faisceaux de lumière ──
  function majColonnes() {
    const cols = colonnesRosace(etat, niveau);
    const nOuverts = ouverts();
    for (let p = 0; p < NB_PETALES; p++) {
      const el = etiquettes[p];
      const col = cols.find((c) => c.petale === p);
      el.className = 'rosace__etiquette';
      el.replaceChildren();
      const pastille = doc.createElement('span');
      pastille.className = 'rosace__pastille';
      const texte = doc.createElement('span');
      if (p >= nOuverts) {
        el.classList.add('rosace__etiquette--scellee');
        el.style.setProperty('--teinte', '#6b6f7c');
        texte.textContent = `Scellé · niv. ${niveauOuverturePetale(p)}`;
      } else if (!col) {
        el.classList.add('rosace__etiquette--vide');
        el.style.setProperty('--teinte', '#5d6a86');
        texte.textContent = 'Pétale vide';
      } else {
        el.style.setProperty('--teinte', COULEURS[col.couleur].hex);
        if (col.pure) el.classList.add('rosace__etiquette--pure');
        texte.textContent = libelleColonne(col);
      }
      el.append(pastille, texte);
      if (col && col.secondaire) {
        const seconde = doc.createElement('span');
        seconde.className = 'rosace__pastille rosace__pastille--seconde';
        seconde.style.background = COULEURS[col.secondaire].hex;
        seconde.title = `Reflet ${COULEURS[col.secondaire].genitif}`;
        el.append(seconde);
      }
    }
    couchFaisceaux.replaceChildren();
    for (const col of cols) {
      const hex = COULEURS[col.couleur].hex;
      const f = doc.createElement('div');
      f.className = `rosace__faisceau${col.pure ? ' rosace__faisceau--pur' : ''}`;
      f.dataset.petale = String(col.petale);
      f.dataset.force = String(col.force);
      f.style.setProperty('--teinte', hex);
      f.style.background = `linear-gradient(180deg, rgba(0,0,0,0) 0%, ${hex} 38%, ${hex}55 82%, rgba(0,0,0,0) 100%)`;
      f.style.opacity = String(borne(0.2 + col.force * 0.05, 0.25, 0.85));
      f.style.animationDelay = `${-col.petale * 0.7}s`;
      const flaque = doc.createElement('div');
      flaque.className = 'rosace__flaque';
      flaque.style.background = `radial-gradient(closest-side, ${hex}, ${hex}00)`;
      f.append(flaque);
      couchFaisceaux.append(f);
    }
    placerColonnes();
  }

  function placerColonnes() {
    if (!S) return;
    const rl = (S / 2) * ECHELLE + 10;
    for (let p = 0; p < NB_PETALES; p++) {
      const a = (p * Math.PI) / 3;
      const el = etiquettes[p];
      el.style.left = `${S / 2 + Math.sin(a) * rl}px`;
      el.style.top = `${S / 2 - Math.cos(a) * rl}px`;
      el.style.transform = p === 0 ? 'translate(-50%, -100%)' : p === 3 ? 'translate(-50%, 0)' : p < 3 ? 'translate(0, -50%)' : 'translate(-100%, -50%)';
    }
    const bas = (scene.clientHeight - S) / 2 + S * 0.5 + 6;
    for (const f of couchFaisceaux.children) {
      const p = Number(f.dataset.petale);
      const force = Number(f.dataset.force) || 1;
      const a = (p * Math.PI) / 3;
      const larg = borne(14 + force * 5, 16, 96);
      f.style.left = `${S / 2 + Math.sin(a) * S * 0.3 - larg / 2}px`;
      f.style.top = `${S * 0.5}px`;
      f.style.width = `${larg}px`;
      f.style.height = `${Math.max(40, bas)}px`;
      f.style.transform = `rotate(${(-Math.sin(a) * 7).toFixed(2)}deg)`;
    }
  }

  // ── panneau : bénédictions, éclats, saints ──
  function majPanneau() {
    const nOuverts = ouverts();
    // bénédictions
    const items = [];
    const li = (texte, classe = '') => {
      const e = doc.createElement('li');
      if (classe) e.className = classe;
      e.textContent = texte;
      items.push(e);
      return e;
    };
    const mods = modsRosace(etat, niveau);
    const cols = colonnesRosace(etat, niveau);
    if (!mods.length) li('Aucun éclat serti : la rosace est éteinte.', 'rosace__ligne--vide');
    for (const m of mods) li(libelleMod(m));
    const s = saintOculus();
    if (s) {
      const e = li('', 'rosace__ligne--saint');
      const b = doc.createElement('b');
      b.textContent = `${s.nom}, ${s.titre}`;
      const d = doc.createElement('span');
      d.textContent = s.desc;
      e.append(b, d);
    }
    li(`${cols.length} colonne${cols.length > 1 ? 's' : ''} de lumière · ${nOuverts}/${NB_PETALES} pétales ouverts`, 'rosace__ligne--resume');
    if (nOuverts < NB_PETALES) li(`Prochain pétale au niveau ${niveauOuverturePetale(nOuverts)}`, 'rosace__ligne--resume');
    listeBenedictions.replaceChildren(...items);

    // éclats, en piles par couleur et taille
    piles = new Map();
    for (const e of inventaire.eclats || []) {
      if (!e || !COULEURS[e.couleur] || !FORME_PAR_TAILLE[e.taille]) continue;
      const cle = `${e.couleur}:${e.taille}`;
      if (!piles.has(cle)) piles.set(cle, { cle, couleur: e.couleur, taille: e.taille, eclats: [] });
      piles.get(cle).eclats.push(e);
    }
    const blocs = [];
    for (const id of ORDRE_COULEURS) {
      const pilesCouleur = [3, 2, 1].map((t) => piles.get(`${id}:${t}`)).filter(Boolean);
      if (!pilesCouleur.length) continue;
      const coul = COULEURS[id];
      const bloc = doc.createElement('div');
      bloc.className = 'rosace__groupe';
      bloc.style.setProperty('--teinte', coul.hex);
      const tete = doc.createElement('div');
      tete.className = 'rosace__groupe-tete';
      const nb = pilesCouleur.reduce((a, p) => a + p.eclats.length, 0);
      tete.innerHTML = `<span class="rosace__pastille"></span><span class="rosace__groupe-nom">${echapper(coul.nom)}</span><span class="rosace__groupe-nb">${nb}</span>`;
      const tuiles = doc.createElement('div');
      tuiles.className = 'rosace__tuiles';
      for (const pile of pilesCouleur) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'rosace__tuile';
        b.dataset.pile = pile.cle;
        b.style.setProperty('--teinte', coul.hex);
        b.setAttribute('aria-label', `${NOMS_FORMES[FORME_PAR_TAILLE[pile.taille]]} ${coul.genitif}, ${pile.eclats.length}`);
        const c = doc.createElement('canvas');
        peindreTuile(c, pile.couleur, pile.taille, hacher(pile.eclats[0].id), dpr || 1);
        b.append(c);
        if (pile.eclats.length > 1) {
          const n = doc.createElement('span');
          n.className = 'rosace__compte';
          n.textContent = `×${pile.eclats.length}`;
          b.append(n);
        }
        tuiles.append(b);
      }
      bloc.append(tete, tuiles);
      blocs.push(bloc);
    }
    if (!blocs.length) {
      const v = doc.createElement('p');
      v.className = 'rosace__vide';
      v.textContent = 'Aucun éclat de vitrail. Les gardiens et les reliquaires en lâchent dans la descente.';
      blocs.push(v);
    }
    groupes.replaceChildren(...blocs);

    // saints, regroupés par relique
    pilesSaints = new Map();
    for (const st of inventaire.saints || []) {
      if (!st || !saintParRegle(st.regle)) continue;
      if (!pilesSaints.has(st.regle)) pilesSaints.set(st.regle, []);
      pilesSaints.get(st.regle).push(st);
    }
    const cartes = [];
    for (const [regle, liste] of pilesSaints) {
      const st = liste[0];
      const modele = saintParRegle(regle);
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'rosace__saint';
      b.dataset.saint = regle;
      b.style.setProperty('--teinte', teinteSaint(st));
      const c = doc.createElement('canvas');
      peindreMedaillon(c, { ...modele, ...st }, dpr || 1);
      const txt = doc.createElement('span');
      txt.className = 'rosace__saint-texte';
      txt.innerHTML = `<span class="rosace__saint-nom">${echapper(st.nom || modele.nom)}</span><span class="rosace__saint-titre">${echapper(st.titre || modele.titre)}</span>`;
      b.append(c, txt);
      if (liste.length > 1) {
        const n = doc.createElement('span');
        n.className = 'rosace__compte';
        n.textContent = `×${liste.length}`;
        b.append(n);
      }
      cartes.push(b);
    }
    if (!cartes.length) {
      const v = doc.createElement('p');
      v.className = 'rosace__vide';
      v.textContent = s ? 'Aucune autre relique.' : 'Aucune relique. Les reliquaires des épreuves en cachent parfois une.';
      cartes.push(v);
    }
    listeSaints.replaceChildren(...cartes);

    if (selection && selection.type === 'pile' && !piles.has(selection.cle)) selection = null;
    if (selection && selection.type === 'saint' && !pilesSaints.has(selection.regle)) selection = null;
    majSelection();
  }

  function majSelection() {
    for (const b of groupes.querySelectorAll('[data-pile]')) b.classList.toggle('est-choisie', !!selection && selection.type === 'pile' && selection.cle === b.dataset.pile);
    for (const b of listeSaints.querySelectorAll('[data-saint]')) b.classList.toggle('est-choisie', !!selection && selection.type === 'saint' && selection.regle === b.dataset.saint);
    racine.classList.toggle('a-choix', !!selection);
  }

  function basculerChoix(nouveau) {
    const meme = selection && nouveau && selection.type === nouveau.type && (selection.cle === nouveau.cle && selection.regle === nouveau.regle);
    selection = meme ? null : nouveau;
    majSelection();
  }

  // ── infobulles ──
  function htmlEclat(e, astuce = '') {
    const coul = COULEURS[e.couleur];
    const passif = libelleMod({ stat: coul.passif.stat, valeur: coul.passif.valeur * e.taille });
    return `<div class="rosace__bulle-titre" style="color:${coul.hex}">${echapper(e.nom)}</div>
      <div class="rosace__bulle-sous">${NOMS_FORMES[FORME_PAR_TAILLE[e.taille]]} · taille ${e.taille} · ${echapper(coul.nom)}</div>
      <div class="rosace__bulle-ligne"><b>Dans l'arène</b> ${echapper(coul.pouvoir)}</div>
      <div class="rosace__bulle-ligne rosace__bulle-ennemis">${echapper(coul.ennemis || '')}</div>
      <div class="rosace__bulle-passif">${echapper(passif)}</div>
      ${astuce ? `<div class="rosace__bulle-astuce">${echapper(astuce)}</div>` : ''}`;
  }
  function htmlSaint(st, astuce = '') {
    const modele = saintParRegle(st.regle) || {};
    return `<div class="rosace__bulle-titre" style="color:${teinteSaint(st)}">${echapper(st.nom || modele.nom)}</div>
      <div class="rosace__bulle-sous">${echapper(st.titre || modele.titre || '')} · relique de l'oculus</div>
      <div class="rosace__bulle-ligne">${echapper(st.desc || modele.desc || '')}</div>
      ${astuce ? `<div class="rosace__bulle-astuce">${echapper(astuce)}</div>` : ''}`;
  }
  function htmlColonne(p) {
    const nOuverts = ouverts();
    if (p >= nOuverts) {
      return `<div class="rosace__bulle-titre">Pétale scellé</div>
        <div class="rosace__bulle-ligne">Il s'ouvre au niveau ${niveauOuverturePetale(p)}. Un pétale de plus s'ouvre tous les 5 niveaux.</div>`;
    }
    const col = colonnesRosace(etat, niveau).find((c) => c.petale === p);
    if (!col) {
      return `<div class="rosace__bulle-titre">Pétale vide</div>
        <div class="rosace__bulle-ligne">Sertis des éclats dans ce pétale : sa couleur dominante tombera en colonne de lumière dans chaque arène.</div>`;
    }
    const coul = COULEURS[col.couleur];
    return `<div class="rosace__bulle-titre" style="color:${coul.hex}">${echapper(libelleColonne(col))}</div>
      <div class="rosace__bulle-ligne"><b>Dans son halo</b> ${echapper(coul.pouvoir)}</div>
      <div class="rosace__bulle-ligne rosace__bulle-ennemis">${echapper(coul.ennemis || '')}</div>
      ${col.secondaire ? `<div class="rosace__bulle-ligne">Reflet ${echapper(COULEURS[col.secondaire].genitif)} dans la colonne.</div>` : ''}
      ${col.pure ? '<div class="rosace__bulle-passif">Pétale pur : passifs doublés, force × 1,5.</div>' : '<div class="rosace__bulle-astuce">Quatre éclats de même couleur rendent le pétale pur.</div>'}`;
  }
  function htmlToile(h) {
    if (!h || h.type === 'dehors' || h.type === 'pierre') return '';
    if (h.type === 'oculus') {
      const st = saintOculus();
      if (st) return htmlSaint(st, 'Clic droit : reprendre la relique.');
      return `<div class="rosace__bulle-titre">L'oculus</div>
        <div class="rosace__bulle-ligne">Le cœur de la rosace accueille une relique de saint : elle change une règle du jeu.</div>
        <div class="rosace__bulle-astuce">Choisis une relique, puis clique ici.</div>`;
    }
    const nOuverts = ouverts();
    if (h.petale >= nOuverts) return htmlColonne(h.petale);
    const e = caseEclat(h.petale, h.case);
    if (e) return htmlEclat(e, 'Clic droit : reprendre · glisser : déplacer');
    const col = colonnesRosace(etat, niveau).find((c) => c.petale === h.petale);
    return `<div class="rosace__bulle-titre">Case vide</div>
      <div class="rosace__bulle-sous">Pétale ${h.petale + 1} · case ${NOMS_CASES[h.case]}</div>
      <div class="rosace__bulle-ligne">${col ? `Ce pétale nourrit la ${echapper(libelleColonne(col).replace('Colonne', 'colonne'))}.` : 'Sertis un éclat : sa couleur nourrit la colonne de ce pétale.'}</div>
      <div class="rosace__bulle-astuce">Verre fumé, sans lumière.</div>`;
  }

  function montrerBulle(cle, construire, x, y) {
    if (cle !== cleBulle) {
      const html = construire();
      cleBulle = cle;
      if (!html) {
        bulle.hidden = true;
        return;
      }
      bulle.innerHTML = html;
      bulle.hidden = false;
    }
    if (bulle.hidden) return;
    const l = bulle.offsetWidth;
    const h = bulle.offsetHeight;
    const vw = fen.innerWidth;
    const vh = fen.innerHeight;
    let bx = x + 18;
    let by = y + 18;
    if (bx + l > vw - 8) bx = x - l - 14;
    if (by + h > vh - 8) by = Math.max(8, vh - h - 8);
    bulle.style.left = `${Math.max(8, bx)}px`;
    bulle.style.top = `${by}px`;
  }
  function cacherBulle() {
    cleBulle = '';
    bulle.hidden = true;
  }

  // ── pointeur ──
  function toucherClient(x, y) {
    const r = toile.getBoundingClientRect();
    if (!r.width || x < r.left || x > r.right || y < r.top || y > r.bottom) return { type: 'dehors' };
    const rayon = (r.width / 2) * ECHELLE;
    return toucher((x - r.left - r.width / 2) / rayon, (y - r.top - r.height / 2) / rayon) || { type: 'pierre' };
  }

  function debutGeste(ev, info) {
    geste = { ...info, x0: ev.clientX, y0: ev.clientY, glisse: false };
  }

  function montrerFantome(gst) {
    fantome.replaceChildren();
    const c = doc.createElement('canvas');
    if (gst.saint) peindreMedaillon(c, { ...(saintParRegle(gst.saint.regle) || {}), ...gst.saint }, dpr || 1, 52);
    else if (gst.eclat) peindreTuile(c, gst.eclat.couleur, gst.eclat.taille, hacher(gst.eclat.id), dpr || 1, 46, 60);
    fantome.append(c);
    fantome.hidden = false;
    racine.classList.add('en-glisse');
  }
  function cacherFantome() {
    fantome.hidden = true;
    fantome.replaceChildren();
    racine.classList.remove('en-glisse');
  }

  function cliquer(gst, h) {
    if (gst.source === 'pile') {
      basculerChoix({ type: 'pile', cle: gst.cle });
      return;
    }
    if (gst.source === 'saint') {
      basculerChoix({ type: 'saint', regle: gst.saint.regle });
      return;
    }
    if (!h) return;
    if (h.type === 'case' && h.petale < ouverts()) {
      const e = eclatChoisi();
      if (e) appeler('poser', h.petale, h.case, e);
    } else if (h.type === 'oculus') {
      const st = saintChoisi();
      if (st) {
        selection = null;
        majSelection();
        appeler('poserSaint', st);
      }
    }
  }

  function deposer(gst, h) {
    const nOuverts = ouverts();
    const caseOuverte = h.type === 'case' && h.petale < nOuverts;
    if (gst.source === 'pile' && gst.eclat) {
      if (caseOuverte) appeler('poser', h.petale, h.case, gst.eclat);
    } else if (gst.source === 'saint' && gst.saint) {
      if (h.type === 'oculus') appeler('poserSaint', gst.saint);
    } else if (gst.source === 'case' && gst.eclat) {
      if (caseOuverte) {
        if (h.petale === gst.petale && h.case === gst.case) return;
        appeler('retirer', gst.petale, gst.case);
        appeler('poser', h.petale, h.case, gst.eclat);
      } else if (h.type === 'dehors') {
        appeler('retirer', gst.petale, gst.case);
      }
    } else if (gst.source === 'oculus') {
      if (h.type === 'dehors') appeler('retirerSaint');
    }
  }

  function surToileBas(ev) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const h = toucherClient(ev.clientX, ev.clientY);
    const e = h.type === 'case' ? caseEclat(h.petale, h.case) : null;
    if (e && !selection) debutGeste(ev, { source: 'case', petale: h.petale, case: h.case, eclat: e });
    else if (h.type === 'oculus' && saintOculus() && !selection) debutGeste(ev, { source: 'oculus', saint: saintOculus() });
    else debutGeste(ev, { source: 'toile' });
  }
  function surToileSurvol(ev) {
    if (geste && geste.glisse) return;
    const h = toucherClient(ev.clientX, ev.clientY);
    survol = h.type === 'case' || h.type === 'oculus' ? h : null;
    const cle = survol ? (survol.type === 'oculus' ? `oculus:${saintOculus() ? saintOculus().id : ''}` : `case:${survol.petale}:${survol.case}:${(caseEclat(survol.petale, survol.case) || {}).id || ''}`) : '';
    if (!cle) cacherBulle();
    else montrerBulle(cle, () => htmlToile(survol), ev.clientX, ev.clientY);
    let curseur = 'default';
    if (survol && survol.type === 'case') {
      if (survol.petale >= ouverts()) curseur = 'not-allowed';
      else if (selection) curseur = 'pointer';
      else if (caseEclat(survol.petale, survol.case)) curseur = 'grab';
    } else if (survol && survol.type === 'oculus') {
      curseur = selection && selection.type === 'saint' ? 'pointer' : saintOculus() ? 'grab' : 'default';
    }
    toile.style.cursor = curseur;
  }
  function surToileSortie() {
    if (geste && geste.glisse) return;
    survol = null;
    cacherBulle();
  }
  function surMenuToile(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    const h = toucherClient(ev.clientX, ev.clientY);
    cacherBulle();
    if (h.type === 'case' && caseEclat(h.petale, h.case)) appeler('retirer', h.petale, h.case);
    else if (h.type === 'oculus' && saintOculus()) appeler('retirerSaint');
    else if (selection) {
      selection = null;
      majSelection();
    }
  }
  function surMenuRacine(ev) {
    ev.preventDefault();
    if (selection) {
      selection = null;
      majSelection();
    }
  }

  function surPanneauBas(ev) {
    if (ev.button !== 0) return;
    const tuile = ev.target.closest('[data-pile]');
    const carte = ev.target.closest('[data-saint]');
    if (tuile) {
      const pile = piles.get(tuile.dataset.pile);
      if (!pile) return;
      ev.preventDefault();
      debutGeste(ev, { source: 'pile', cle: pile.cle, eclat: pile.eclats[0] });
    } else if (carte) {
      const liste = pilesSaints.get(carte.dataset.saint);
      if (!liste) return;
      ev.preventDefault();
      debutGeste(ev, { source: 'saint', saint: liste[0] });
    }
  }
  function surPanneauClic(ev) {
    if (ev.detail !== 0) return; // clavier seulement : la souris passe par pointerdown / pointerup
    const tuile = ev.target.closest('[data-pile]');
    const carte = ev.target.closest('[data-saint]');
    if (tuile && piles.has(tuile.dataset.pile)) basculerChoix({ type: 'pile', cle: tuile.dataset.pile });
    else if (carte && pilesSaints.has(carte.dataset.saint)) basculerChoix({ type: 'saint', regle: carte.dataset.saint });
  }
  function surPanneauSurvol(ev) {
    if (geste && geste.glisse) return;
    const tuile = ev.target.closest('[data-pile]');
    const carte = ev.target.closest('[data-saint]');
    if (tuile && piles.has(tuile.dataset.pile)) {
      const pile = piles.get(tuile.dataset.pile);
      const n = pile.eclats.length;
      montrerBulle(`pile:${pile.cle}:${n}`, () => htmlEclat(pile.eclats[0], `${n > 1 ? `${n} éclats semblables · ` : ''}Clic : choisir · glisser vers une case`), ev.clientX, ev.clientY);
    } else if (carte && pilesSaints.has(carte.dataset.saint)) {
      const st = pilesSaints.get(carte.dataset.saint)[0];
      montrerBulle(`saint:${st.regle}`, () => htmlSaint(st, 'Clic : choisir, puis clique l\'oculus · ou glisse-la au centre'), ev.clientX, ev.clientY);
    } else {
      cacherBulle();
    }
  }
  function surEtiquetteSurvol(ev) {
    if (geste && geste.glisse) return;
    const el = ev.target.closest('[data-petale]');
    if (!el) {
      cacherBulle();
      return;
    }
    const p = Number(el.dataset.petale);
    montrerBulle(`colonne:${p}:${el.textContent}`, () => htmlColonne(p), ev.clientX, ev.clientY);
  }

  function surFenetreMouvement(ev) {
    if (!geste) return;
    if (!geste.glisse) {
      const porte = geste.eclat || geste.saint;
      if (!porte || Math.hypot(ev.clientX - geste.x0, ev.clientY - geste.y0) < 6) return;
      geste.glisse = true;
      cacherBulle();
      montrerFantome(geste);
    }
    fantome.style.left = `${ev.clientX}px`;
    fantome.style.top = `${ev.clientY}px`;
    const h = toucherClient(ev.clientX, ev.clientY);
    survol = h.type === 'case' || h.type === 'oculus' ? h : null;
  }
  function surFenetreHaut(ev) {
    if (!geste) return;
    const gst = geste;
    geste = null;
    const h = toucherClient(ev.clientX, ev.clientY);
    if (gst.glisse) {
      cacherFantome();
      survol = null;
      deposer(gst, h);
    } else {
      cliquer(gst, h.type === 'case' || h.type === 'oculus' ? h : null);
    }
  }
  function surFenetreAnnule() {
    geste = null;
    cacherFantome();
  }
  function surTouche(ev) {
    if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
    ev.stopPropagation();
    ev.preventDefault();
    if (geste && geste.glisse) {
      geste = null;
      cacherFantome();
      return;
    }
    if (selection) {
      selection = null;
      majSelection();
      return;
    }
    demanderFermeture();
  }
  function demanderFermeture() {
    if (ferme) return;
    appeler('fermer');
    fermer();
  }

  // ── branchements ──
  toile.addEventListener('pointerdown', surToileBas);
  toile.addEventListener('pointermove', surToileSurvol);
  toile.addEventListener('pointerleave', surToileSortie);
  toile.addEventListener('contextmenu', surMenuToile);
  racine.addEventListener('contextmenu', surMenuRacine);
  panneau.addEventListener('pointerdown', surPanneauBas);
  panneau.addEventListener('pointermove', surPanneauSurvol);
  panneau.addEventListener('pointerleave', cacherBulle);
  panneau.addEventListener('click', surPanneauClic);
  couchEtiquettes.addEventListener('pointermove', surEtiquetteSurvol);
  couchEtiquettes.addEventListener('pointerleave', cacherBulle);
  boutonFermer.addEventListener('click', demanderFermeture);
  fen.addEventListener('pointermove', surFenetreMouvement);
  fen.addEventListener('pointerup', surFenetreHaut);
  fen.addEventListener('pointercancel', surFenetreAnnule);
  fen.addEventListener('keydown', surTouche, true);
  fen.addEventListener('resize', redimensionner);
  const observateur = typeof fen.ResizeObserver === 'function' ? new fen.ResizeObserver(() => redimensionner()) : null;

  hote.appendChild(racine);
  if (observateur) observateur.observe(scene);
  redimensionner();
  majPanneau();
  majColonnes();
  raf = fen.requestAnimationFrame(rendu);
  fen.requestAnimationFrame(() => {
    if (!ferme) racine.classList.add('est-ouverte');
  });
  try {
    boutonFermer.focus({ preventScroll: true });
  } catch {
    // focus facultatif
  }

  function maj(nouvelEtat, nouvelInventaire, nouveauNiveau) {
    if (ferme) return;
    if (nouvelEtat) etat = nouvelEtat;
    if (nouvelInventaire) inventaire = nouvelInventaire;
    if (nouveauNiveau != null) niveau = nouveauNiveau;
    // éclairs sur ce qui vient d'être serti
    const avant = empreinte;
    empreinte = empreinteEtat(etat);
    for (let i = 0; i < empreinte.length; i++) {
      if (!empreinte[i] || empreinte[i] === avant[i]) continue;
      if (i === empreinte.length - 1) {
        const st = saintOculus();
        if (st) flashs.push({ oculus: true, hex: teinteSaint(st), t0: 0 });
      } else {
        const p = Math.floor(i / NB_CASES);
        const k = i % NB_CASES;
        const e = caseEclat(p, k);
        if (e) flashs.push({ p, k, hex: COULEURS[e.couleur].hex, t0: 0 });
      }
    }
    cleBulle = '';
    construireFond();
    majPanneau();
    majColonnes();
  }

  function fermer() {
    if (ferme) return;
    ferme = true;
    if (raf) fen.cancelAnimationFrame(raf);
    raf = 0;
    toile.removeEventListener('pointerdown', surToileBas);
    toile.removeEventListener('pointermove', surToileSurvol);
    toile.removeEventListener('pointerleave', surToileSortie);
    toile.removeEventListener('contextmenu', surMenuToile);
    racine.removeEventListener('contextmenu', surMenuRacine);
    panneau.removeEventListener('pointerdown', surPanneauBas);
    panneau.removeEventListener('pointermove', surPanneauSurvol);
    panneau.removeEventListener('pointerleave', cacherBulle);
    panneau.removeEventListener('click', surPanneauClic);
    couchEtiquettes.removeEventListener('pointermove', surEtiquetteSurvol);
    couchEtiquettes.removeEventListener('pointerleave', cacherBulle);
    boutonFermer.removeEventListener('click', demanderFermeture);
    fen.removeEventListener('pointermove', surFenetreMouvement);
    fen.removeEventListener('pointerup', surFenetreHaut);
    fen.removeEventListener('pointercancel', surFenetreAnnule);
    fen.removeEventListener('keydown', surTouche, true);
    fen.removeEventListener('resize', redimensionner);
    if (observateur) observateur.disconnect();
    geste = null;
    racine.remove();
  }

  return { maj, fermer };
}
