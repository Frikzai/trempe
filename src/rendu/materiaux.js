// Matériaux PBR en TSL (WebGPU) : textures scannées Poly Haven (manifest.json) avec repli procédural.
// Armures : un seul matériau partagé, paramètres lus par objet (fêlures, flash, givre, braise intérieure).
// Lame : émission de corps noir selon la chaleur. Sol : humidité, flaques, gouttes de pluie (normales animées), réflexions SSR.
import * as THREE from 'three/webgpu';
import {
  uniform, texture, uv, mrt, vec2, vec3, vec4, float, Fn, Loop, mix, smoothstep, positionLocal, positionWorld, materialColor, normalMap,
  mx_worley_noise_vec2, mx_noise_float, sin, time, floor, fract, dot, length, max, exp, normalize, cameraViewMatrix, select, abs, sub,
} from 'three/tsl';
import { rng, fbm2, textureBruit } from '../moteur/outils.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

let ktx2 = null;
/** Prépare le chargeur KTX2 (Basis Universal) : à appeler une fois le moteur initialisé. */
export function initKTX2(renderer) { try { ktx2 = new KTX2Loader().setTranscoderPath('basis/').detectSupport(renderer); } catch (e) { console.warn('KTX2 indisponible', e); ktx2 = null; } }
/** Charge d'avance les textures compressées du manifest ; elles remplacent les JPG dans le cache. */
export async function prechargerTextures(progression = () => {}) {
  if (!ktx2 || !manifest || !manifest.textures) return;
  const taches = [];
  for (const e of Object.values(manifest.textures)) for (const k of ['diff', 'nor', 'arm', 'rough', 'ao']) {
    const url = e[k + 'Ktx2']; if (!url || !e[k]) continue;
    taches.push(ktx2.loadAsync(url).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (k !== 'diff') t.colorSpace = THREE.NoColorSpace; cacheTex.set(e[k], t); progression(); }).catch((err) => console.warn('KTX2', url, err)));
  }
  await Promise.all(taches);
}

const chargeur = new THREE.TextureLoader();
let manifest = null;
const cacheTex = new Map();
export const partage = { temps: uniform(0), bruit: { value: null }, pluie: uniform(1) };

export async function chargerManifest() {
  try { const r = await fetch('assets/manifest.json', { cache: 'no-cache' }); if (r.ok) manifest = await r.json(); } catch { manifest = null; }
  partage.bruit.value = textureBruit(256, 11, 5, 5);
  return manifest;
}
export const getManifest = () => manifest;

const copiesEnAttente = new Map();
if (typeof window !== 'undefined') window.__tex = { cacheTex, copiesEnAttente };
function tex(url, srgb, anisotropie = 8) {
  if (!url) return null;
  if (cacheTex.has(url)) return cacheTex.get(url);
  const t = chargeur.load(url, () => {
    for (const c of copiesEnAttente.get(t) || []) c.needsUpdate = true;
    copiesEnAttente.delete(t);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropie;
  cacheTex.set(url, t);
  return t;
}
function repeter(t, rx, ry) {
  if (!t) return null;
  const c = t.clone(); c.repeat.set(rx, ry);
  if (t.image && (t.image.width || t.image.data)) c.needsUpdate = true;
  else {
    // Texture.copy() marque la copie à jour : sans image, WebGPU planterait. On attend le chargement.
    c.version = 0;
    if (!copiesEnAttente.has(t)) copiesEnAttente.set(t, []); copiesEnAttente.get(t).push(c);
  }
  return c;
}
export function texturesPretes() { return new Promise((res) => { const v = () => (copiesEnAttente.size ? setTimeout(v, 50) : res()); v(); }); }

/** Jeu de cartes PBR pour une entrée du manifest, ou procédural si absente. */
const CACHE_PBR = new Map();
/** Jeu de textures PBR répétées ; mis en cache par (nom, répétition) : pas de nouvel envoi à la carte graphique à chaque étage. */
export function jeuPBR(nom, repeat = [1, 1]) {
  const cle = nom + ':' + repeat.join('x');
  if (CACHE_PBR.has(cle)) return CACHE_PBR.get(cle);
  const j = jeuPBRNeuf(nom, repeat);
  if (manifest && manifest.textures && manifest.textures[nom]) CACHE_PBR.set(cle, j);
  return j;
}
function jeuPBRNeuf(nom, repeat) {
  const e = manifest && manifest.textures && manifest.textures[nom];
  if (e) {
    const j = { map: repeter(tex(e.diff, true), ...repeat), normalMap: repeter(tex(e.nor, false), ...repeat), roughnessMap: null, aoMap: null, metalnessMap: null, taille: e.taille_m || [2, 2] };
    if (e.arm) { const a = repeter(tex(e.arm, false), ...repeat); j.roughnessMap = a; j.aoMap = a; j.metalnessMap = a; j.arm = true; }
    else { j.roughnessMap = repeter(tex(e.rough, false), ...repeat); j.aoMap = repeter(tex(e.ao, false), ...repeat); }
    return j;
  }
  return proceduralPBR(nom, repeat);
}

// ---------------------------------------------------------------- repli procédural
const cacheProc = new Map();
function proceduralPBR(nom, repeat) {
  if (!cacheProc.has(nom)) cacheProc.set(nom, genererProc(nom));
  const b = cacheProc.get(nom);
  return { map: repeter(b.map, ...repeat), normalMap: repeter(b.normalMap, ...repeat), roughnessMap: repeter(b.roughnessMap, ...repeat), aoMap: null, metalnessMap: null, taille: [2, 2] };
}
function genererProc(nom) {
  const N = 256, r = rng(nom.length * 977 + 13);
  const h = new Float32Array(N * N), alb = new Float32Array(N * N * 3), ru = new Float32Array(N * N);
  const metal = nom.startsWith('metal') || nom === 'bronze';
  const ox = r() * 50, oy = r() * 50;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = y * N + x;
    const hh = fbm2(u * 8 + ox, v * 8 + oy, 4) * 0.5;
    h[i] = hh;
    const k = 0.75 + hh * 0.5;
    const base = metal ? [0.5, 0.5, 0.52] : [0.42, 0.4, 0.37];
    alb[i * 3] = base[0] * k; alb[i * 3 + 1] = base[1] * k; alb[i * 3 + 2] = base[2] * k;
    ru[i] = metal ? 0.4 : 0.75;
  }
  const canvas = (fn) => {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const ctx = c.getContext('2d'), img = ctx.createImageData(N, N);
    for (let i = 0; i < N * N; i++) { const [a, b, d] = fn(i); img.data[i * 4] = a; img.data[i * 4 + 1] = b; img.data[i * 4 + 2] = d; img.data[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  };
  const map = canvas((i) => [Math.pow(alb[i * 3], 1 / 2.2) * 255, Math.pow(alb[i * 3 + 1], 1 / 2.2) * 255, Math.pow(alb[i * 3 + 2], 1 / 2.2) * 255]);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap_ = canvas((i) => {
    const x = i % N, y = (i / N) | 0;
    const hx = h[y * N + ((x + 1) % N)] - h[y * N + ((x - 1 + N) % N)], hy = h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x];
    const nx = -hx * 6, ny = -hy * 6, l = Math.hypot(nx, ny, 1);
    return [(nx / l * 0.5 + 0.5) * 255, (-ny / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  });
  const roughnessMap = canvas((i) => { const v = ru[i] * 255; return [v, v, v]; });
  return { map, normalMap: normalMap_, roughnessMap };
}

// ---------------------------------------------------------------- pierre (murs, piliers) : matériau standard (converti automatiquement)
export function materiauPierre(nom = 'mur', repeat = [1, 1], teinte = 0xffffff) {
  const j = jeuPBR(nom, repeat);
  return new THREE.MeshStandardMaterial({ color: teinte, map: j.map, normalMap: j.normalMap, roughnessMap: j.roughnessMap, aoMap: j.aoMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.2, 1.2) });
}

// ---------------------------------------------------------------- armures (matériaux partagés, paramètres par objet)
const DEFAUT_AR = {
  metal: { userData: { u: { uFelure: { value: 0 }, uFlash: { value: 0 }, uFroid: { value: 0 } } }, color: new THREE.Color(0x9a9690) },
  interieur: { emissive: new THREE.Color(1, 0.3, 0.06), emissiveIntensity: 1.2 }, graine: 0,
};
const ar = (o) => (o && o.userData && o.userData.ar) || DEFAUT_AR;

const objFelure = uniform(0).onObjectUpdate(({ object }) => ar(object).metal.userData.u.uFelure.value);
const objFlash = uniform(0).onObjectUpdate(({ object }) => ar(object).metal.userData.u.uFlash.value);
const objFroid = uniform(0).onObjectUpdate(({ object }) => ar(object).metal.userData.u.uFroid.value);
const objTeinte = uniform(new THREE.Color()).onObjectUpdate(({ object }) => ar(object).metal.color);
const objGraine = uniform(0).onObjectUpdate(({ object }) => ar(object).graine);
const objBraise = uniform(new THREE.Color()).onObjectUpdate(({ object }) => ar(object).interieur.emissive);
const objBraiseI = uniform(1).onObjectUpdate(({ object }) => ar(object).interieur.emissiveIntensity);

/** Fissures de braise : bords de cellules de Worley qui s'ouvrent avec le nombre de fêlures. */
const fissures = Fn(() => {
  const p = positionLocal.mul(7.0).add(objGraine);
  const w = mx_worley_noise_vec2(p);
  const bord = w.y.sub(w.x);
  const largeur = float(0.03).add(objFelure.mul(0.08));
  const c1 = float(1).sub(smoothstep(0.0, largeur, bord));
  const w2 = mx_worley_noise_vec2(p.mul(2.3).add(4.1));
  const c2 = float(1).sub(smoothstep(0.0, largeur.mul(0.7), w2.y.sub(w2.x))).mul(step05(objFelure));
  const masque = mx_noise_float(p.mul(0.5)).mul(0.5).add(0.5);
  const ouvert = smoothstep(objFelure.mul(1.25).sub(0.15), objFelure.mul(1.25), float(1).sub(masque));
  return max(c1, c2).mul(ouvert).mul(select(objFelure.greaterThan(0.001), float(1), float(0)));
});
function step05(x) { return smoothstep(0.44, 0.46, x); }

const matsArmure = new Map();
/** Matériau de métal d'armure partagé (une instance par jeu de textures). */
export function materiauArmurePartage(nomTex = 'metal_armure') {
  if (matsArmure.has(nomTex)) return matsArmure.get(nomTex);
  const j = jeuPBR(nomTex, [2, 2]);
  const m = new THREE.MeshStandardNodeMaterial({ map: j.map, normalMap: j.normalMap, roughnessMap: j.roughnessMap, metalness: 1, roughness: 0.85, normalScale: new THREE.Vector2(0.7, 0.7) });
  m.envMapIntensity = 2.4;
  const fel = fissures();
  const pulse = sin(time.mul(9.0).add(objGraine)).mul(0.25).add(0.75);
  const base = materialColor.rgb.mul(objTeinte).mul(float(1).sub(fel.mul(0.85)));
  m.colorNode = vec4(mix(base, base.mul(vec3(0.55, 0.62, 0.8)), objFroid), 1);
  m.emissiveNode = objBraise.mul(fel).mul(objFelure.mul(5).add(2.5)).mul(pulse).add(vec3(1.0, 0.85, 0.7).mul(objFlash).mul(1.4));
  m.name = 'armure';
  matsArmure.set(nomTex, m);
  return m;
}
let matInterieur = null, matInterieurDos = null;
/** Intérieur creux de l'armure : la cendre rougeoie (couleur et intensité par objet). */
export function materiauInterieurPartage(dos = false) {
  if (!matInterieur) {
    const mk = (side) => {
      const m = new THREE.MeshStandardNodeMaterial({ color: 0x0a0806, roughness: 1, metalness: 0, side });
      m.emissiveNode = objBraise.mul(objBraiseI);
      return m;
    };
    matInterieur = mk(THREE.FrontSide); matInterieurDos = mk(THREE.BackSide);
  }
  return dos ? matInterieurDos : matInterieur;
}

/** État de rendu propre à une armure : ce que les matériaux partagés lisent pour chaque pièce. */
export function etatArmure(couleur = 0x9a9690, braise = new THREE.Color(1, 0.32, 0.07)) {
  return {
    metal: { userData: { u: { uFelure: { value: 0 }, uFlash: { value: 0 }, uFroid: { value: 0 } } }, color: new THREE.Color(couleur) },
    interieur: { emissive: braise.clone(), emissiveIntensity: 1.2, userData: { base: 1.2 } },
    graine: Math.random() * 100,
  };
}

// compat (anciens appels)
export function materiauArmure() { return materiauArmurePartage(); }
export function materiauInterieur() { return materiauInterieurPartage(); }

/** Lame : acier dont l'émission suit la chaleur (corps noir), plus chaude sur le fil. */
export function materiauLame() {
  const j = jeuPBR('metal_armure', [1, 3]);
  const m = new THREE.MeshStandardNodeMaterial({ color: 0xb8b4ae, metalness: 1, roughness: 0.28, normalMap: j.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), roughnessMap: j.roughnessMap });
  const u = { uChaleur: uniform(0), uCouleurChaleur: uniform(new THREE.Color(1, 0.3, 0.05)), uTrempe: uniform(0), uTemps: partage.temps };
  m.userData.u = u;
  const p = positionLocal;
  const fil = smoothstep(0.012, 0.03, abs(p.x));
  const lameY = smoothstep(0.12, 0.22, p.y);
  const ondes = sin(p.y.mul(38).sub(time.mul(6))).mul(sin(p.y.mul(13).add(time.mul(2.3)))).mul(0.3).add(0.7);
  const h = u.uChaleur;
  const intens = h.mul(h).mul(h.mul(26).add(2)).mul(fil.mul(0.45).add(0.55)).mul(ondes).mul(lameY);
  m.emissiveNode = u.uCouleurChaleur.mul(intens);
  m.colorNode = vec4(mix(materialColor.rgb, vec3(0.25, 0.3, 0.55), u.uTrempe.mul(0.6).mul(lameY)), 1);
  return m;
}

// ---------------------------------------------------------------- sol mouillé
const h22 = (p) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453));
/** Gouttes de pluie : anneaux qui s'étendent dans chaque cellule (2 couches). Renvoie une perturbation xz. */
const gouttes = Fn(([p0, t0]) => {
  const n = vec2(0).toVar();
  const p = vec2(p0).toVar(); const t = float(t0).toVar();
  Loop(2, () => {
    const c = floor(p), f = fract(p);
    Loop(3, 3, ({ i, j }) => {
      const o = vec2(float(i).sub(1), float(j).sub(1));
      const h = h22(c.add(o));
      const d = o.add(h).sub(f);
      const ph = fract(t.mul(h.y.mul(0.5).add(0.9)).add(h.x.mul(7.3)));
      const l = length(d);
      const anneau = l.sub(ph.mul(0.9));
      const w = exp(anneau.mul(anneau).mul(-260)).mul(float(1).sub(ph)).mul(float(1).sub(ph));
      n.addAssign(d.div(max(l, 0.001)).mul(w).mul(sin(anneau.mul(60))));
    });
    p.assign(p.mul(1.73).add(4.7)); t.mulAssign(1.13);
  });
  return n;
});

/**
 * Sol de cathédrale : pierre scannée + humidité + flaques (masque partagé avec le gameplay) + gouttes.
 * Les réflexions viennent de la passe SSR (rugosité très basse dans les flaques).
 */
export function materiauSol(rendu, masqueFlaques, repeat = [10, 10], nomTex = 'sol') {
  const j = jeuPBR(nomTex, repeat);
  const u = { uEau: uniform(0), uTeinte: uniform(new THREE.Color(0.56, 0.545, 0.53)) };
  const m = new THREE.MeshStandardNodeMaterial({ map: j.map, normalMap: j.normalMap, roughnessMap: j.roughnessMap, aoMap: j.aoMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.1, 1.1) });
  m.userData.u = u;
  m.envMapIntensity = 0.25; // les vrais reflets viennent du SSR
  const b = masqueFlaques.boite;
  const fuv = positionWorld.xz.sub(vec2(b.x, b.y)).div(vec2(b.z, b.w));
  const fm = texture(masqueFlaques.texture, fuv).r;
  const bn = texture(partage.bruit.value, positionWorld.xz.mul(0.21)).r;
  const flaque = max(smoothstep(0.44, 0.56, fm.add(bn.sub(0.5).mul(0.08))), u.uEau);
  const flaque2 = flaque.mul(flaque);
  const humide = smoothstep(0.25, 0.5, fm).mul(0.45).add(0.55);
  const uvR = uv().mul(vec2(repeat[0], repeat[1]));
  const coul = texture(j.map, uvR).rgb.mul(u.uTeinte).mul(mix(float(1), float(0.42), humide.mul(0.75)));
  if (j.aoMap) m.aoNode = texture(j.aoMap, uvR).r;
  // marques peintes dans le sol (suie persistante, fissures incandescentes)
  const M = partage.marques;
  let coulM = coul;
  if (M) {
    const muv = positionWorld.xz.sub(vec2(M.boite.x, M.boite.y)).div(vec2(M.boite.z, M.boite.w));
    const suie = texture(M.texSuie, muv).r.min(1);
    const lueur = texture(M.texLueur, muv).r;
    coulM = coul.mul(float(1).sub(suie.mul(0.85)));
    const halo = texture(M.texRosace, muv).rgb;
    m.emissiveNode = M.couleur.mul(lueur.mul(lueur).mul(10)).mul(sin(time.mul(11).add(positionWorld.x.mul(7))).mul(0.2).add(0.8)).add(halo.mul(halo).mul(1.6));
  }
  m.colorNode = vec4(mix(coulM, coulM.mul(vec3(0.6, 0.66, 0.72)), flaque.mul(0.6)), 1);
  // rugosité : ARM.g (canal vert) assouplie par l'humidité, quasi miroir dans les flaques
  const rugTex = texture(j.roughnessMap, uvR).g;
  m.roughnessNode = mix(rugTex.mul(mix(float(1), float(0.55), humide)), float(0.09), flaque);
  m.metalnessNode = float(0);
  // normales : carte de normales, aplanie et ridée par la pluie dans les flaques
  const onde = gouttes(positionWorld.xz.mul(2.2), time.mul(1.1)).mul(partage.pluie).mul(0.6);
  const nOndeW = normalize(vec3(onde.x.mul(-0.35), 1.0, onde.y.mul(-0.35)));
  const nOndeV = normalize(cameraViewMatrix.mul(vec4(nOndeW, 0)).xyz);
  const nCarte = normalMap(texture(j.normalMap, uvR), vec2(1.1, 1.1));
  m.normalNode = normalize(mix(nCarte, nOndeV, flaque2));
  // MRT : réflectivité (pour le SSR) = flaques franches + voile d'humidité
  m.mrtNode = mrt({ metalrough: vec2(flaque2.mul(0.95).add(humide.mul(0.1)), m.roughnessNode) });
  return m;
}

/** Masque de flaques partagé : texture pour le shader, lecture CPU pour le gameplay (trempe dans l'eau). */
export function creerMasqueFlaques(taille, graine = 3, couverture = 0.5) {
  const N = 256, data = new Uint8Array(N * N * 4), valeurs = new Float32Array(N * N);
  const r = rng(graine); const ox = r() * 100, oy = r() * 100;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    let f = fbm2(u * 6 + ox, v * 6 + oy, 5);
    f = f + (couverture - 0.5) * 0.35;
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    f -= Math.max(0, d - 0.8) * 0.8;
    const i = y * N + x; valeurs[i] = f;
    const b = Math.max(0, Math.min(255, f * 255));
    data[i * 4] = b; data[i * 4 + 1] = b; data[i * 4 + 2] = b; data[i * 4 + 3] = 255;
  }
  const texture_ = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  texture_.wrapS = texture_.wrapT = THREE.ClampToEdgeWrapping; texture_.magFilter = THREE.LinearFilter; texture_.minFilter = THREE.LinearFilter;
  texture_.needsUpdate = true;
  const boite = new THREE.Vector4(-taille / 2, -taille / 2, taille, taille);
  // flaques vivantes (harpon, Lance-Marée, Larmes d'Ondine) : peintes dans le masque, elles sèchent lentement
  const base = valeurs.slice();
  const dyn = [];
  function recalculer(x0, y0, x1, y1) {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(N - 1, x1); y1 = Math.min(N - 1, y1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * N + x; let f = base[i];
      const wx = boite.x + (x + 0.5) / N * boite.z, wz = boite.y + (y + 0.5) / N * boite.w;
      for (const p of dyn) {
        const d = Math.hypot(wx - p.x, wz - p.z) / p.r + (0.5 - base[i]) * 0.9;
        if (d >= 1) continue;
        const k = d < 0.55 ? 1 : 1 - (d - 0.55) / 0.45;
        f = Math.max(f, 0.45 + 0.12 * k * p.force);
      }
      valeurs[i] = f;
      const o = Math.max(0, Math.min(255, f * 255)); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = o;
    }
    texture_.needsUpdate = true;
  }
  const zone = (p) => { const cx = (p.x - boite.x) / boite.z * N, cz = (p.z - boite.y) / boite.w * N, rr = Math.ceil(p.r / boite.z * N * 1.6) + 1; return [Math.floor(cx - rr), Math.floor(cz - rr), Math.ceil(cx + rr), Math.ceil(cz + rr)]; };
  return {
    texture: texture_, boite, valeurs, N,
    lire(x, z) {
      const u = (x - boite.x) / boite.z, v = (z - boite.y) / boite.w;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) return 0;
      const f = valeurs[Math.floor(v * N) * N + Math.floor(u * N)];
      return Math.max(0, Math.min(1, (f - 0.47) / 0.06));
    },
    ajouter(x, z, r, duree = 12) {
      if (dyn.length >= 10) { const vieille = dyn.shift(); recalculer(...zone(vieille)); }
      const p = { x, z, r, t: duree, force: 1, tick: 0 }; dyn.push(p); recalculer(...zone(p));
    },
    maj(dt) {
      for (let i = dyn.length - 1; i >= 0; i--) {
        const p = dyn[i]; p.t -= dt;
        const force = Math.min(1, Math.max(0, p.t / 3));
        if (p.t <= 0) { dyn.splice(i, 1); recalculer(...zone(p)); continue; }
        if (force < 1) { p.tick -= dt; if (p.tick <= 0) { p.tick = 0.3; p.force = force; recalculer(...zone(p)); } }
      }
    },
    vider() { const z = dyn.map(zone); dyn.length = 0; for (const r of z) recalculer(...r); },
  };
}
