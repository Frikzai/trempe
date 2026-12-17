// Outils mathématiques partagés : amortissements, ressorts, bruit, hasard, courbes, couleur de corps noir.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => sat((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = invLerp(a, b, x); return t * t * (3 - 2 * t); };
/** Amortissement exponentiel indépendant du pas de temps. */
export const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
export const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const dampAngle = (a, b, lambda, dt) => a + wrap(b - a) * (1 - Math.exp(-lambda * dt));

export const ease = {
  lin: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  inBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return c3 * t * t * t - c1 * t * t; },
  outElastic: (t) => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1),
};

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  const f = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.signe = () => (f() < 0.5 ? -1 : 1);
  return f;
}
export const R = rng(Date.now() & 0xffff);
export const alea = (lo = 0, hi = 1) => lo + (hi - lo) * Math.random();

// ---- bruit de valeur 1D / 2D (léger, suffisant pour secousses et masques) ----
function hash1(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
export function bruit1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash1(i), hash1(i + 1), u) * 2 - 1; }
export function bruit2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function fbm2(x, y, oct = 4) {
  let v = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { v += a * bruit2(x * f, y * f); n += a; a *= 0.5; f *= 2.03; }
  return v / n;
}

/** Ressort amorti (pour le FOV, les impulsions, les secousses de pièces). */
export class Ressort {
  constructor(raideur = 180, amorti = 14, x = 0) { this.k = raideur; this.c = amorti; this.x = x; this.v = 0; this.cible = x; }
  impulsion(v) { this.v += v; }
  maj(dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.x - this.cible) - this.c * this.v;
      this.v += a * h; this.x += this.v * h;
    }
    return this.x;
  }
}

/** Couleur d'un corps noir à température T (K), approximation de Tanner Helland, en linéaire. */
const _c = new THREE.Color();
export function corpsNoir(T, cible = new THREE.Color()) {
  const t = T / 100;
  let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); }
  if (t >= 66) b = 255; else if (t <= 19) b = 0; else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  _c.setRGB(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255, THREE.SRGBColorSpace);
  return cible.copy(_c);
}
/** Chaleur de la lame (0..1) → température de couleur. */
export const chaleurVersKelvin = (h) => 900 + h * h * 4800 + h * 600;

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const tmpV = Array.from({ length: 16 }, () => new THREE.Vector3());
export const tmpQ = Array.from({ length: 6 }, () => new THREE.Quaternion());
export const tmpM = Array.from({ length: 4 }, () => new THREE.Matrix4());

/** Distance au carré d'un point à un segment (dans le plan XZ). */
export function dist2SegXZ(px, pz, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az;
  const t = sat(((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz + 1e-9));
  const dx = ax + abx * t - px, dz = az + abz * t - pz;
  return dx * dx + dz * dz;
}

/** Texture de bruit générée en canvas (utilisée par plusieurs shaders). */
export function textureBruit(taille = 256, graine = 7, echelle = 6, oct = 5) {
  const c = document.createElement('canvas'); c.width = c.height = taille;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(taille, taille);
  const r = rng(graine);
  const ox = r() * 100, oy = r() * 100, ox2 = r() * 100, oy2 = r() * 100;
  for (let y = 0; y < taille; y++) for (let x = 0; x < taille; x++) {
    // bruit périodique : on mélange 4 échantillons pour boucler
    const u = x / taille, v = y / taille;
    const f = (a, b, o1, o2) => fbm2(a * echelle + o1, b * echelle + o2, oct);
    const s = (fx, fy, o1, o2) =>
      f(u, v, o1, o2) * (1 - u) * (1 - v) + f(u - 1, v, o1, o2) * u * (1 - v) + f(u, v - 1, o1, o2) * (1 - u) * v + f(u - 1, v - 1, o1, o2) * u * v;
    const i = (y * taille + x) * 4;
    img.data[i] = s(0, 0, ox, oy) * 255;
    img.data[i + 1] = s(0, 0, ox2, oy2) * 255;
    img.data[i + 2] = s(0, 0, oy, ox2) * 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  return t;
}
