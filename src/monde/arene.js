// Une « brasse » : rotonde de la cathédrale engloutie. Sol mouillé à reflets, piliers, murs, vitraux brisés
// d'où tombent des colonnes de clair de lune, braseros, statues, gravats ; éclairage et ambiance par strate.
import * as THREE from 'three';
import { kit } from '../acteurs/kit.js';
import { materiauPierre, materiauSol, creerMasqueFlaques, partage, getManifest } from '../rendu/materiaux.js';
import { COUCHE_SANS_REFLET, MRT_NEUTRE } from '../rendu/rendu.js';
import { uniform, abs, dot, pow, smoothstep, uv, float, texture, positionWorld, vec2, vec4, time, normalView, positionViewDirection } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rng, alea, bruit1 } from '../moteur/outils.js';
import { Foyers } from './foyers.js';
import { construireDecor } from './decors.js';

export const STRATES = [
  { nom: 'La Nef', lune: 0x9fb4ff, luneI: 1.45, brouillard: 0x0b0f18, densite: 0.03, brasero: 0xff8a3a, flaques: 0.52, eau: 0, pluie: 1, expo: 1.0, teinte: 0x8d8b88 },
  { nom: 'Le Cloître des Noyés', lune: 0x86a8d8, luneI: 1.6, brouillard: 0x081217, densite: 0.036, brasero: 0xff9550, flaques: 0.85, sol: 'pierre_mousse', eau: 1, pluie: 1, expo: 1.0, teinte: 0x7d8a8a },
  { nom: "L'Ossuaire", sol: 'pierre_brute', lune: 0x8c94b8, luneI: 1.15, brouillard: 0x0d0b0c, densite: 0.055, brasero: 0xffb070, flaques: 0.4, eau: 0, pluie: 0.4, expo: 1.1, teinte: 0x9a9080 },
  { nom: 'La Fonderie', sol: 'metal_rouille', lune: 0xa08a90, luneI: 0.7, brouillard: 0x140806, densite: 0.035, brasero: 0xff5a18, flaques: 0.3, eau: 0, pluie: 0.25, expo: 1.0, teinte: 0x6a5a52 },
  { nom: 'Le Cœur-Forge', lune: 0x8090ff, luneI: 1.2, brouillard: 0x0a0608, densite: 0.04, brasero: 0xff6a20, flaques: 0.55, eau: 0, pluie: 0.8, expo: 1.05, teinte: 0x6a6060 },
];

/** Colonne de clair de lune factice (qualités sans godrays) : cône additif à bords doux. */
const POOL_RAYONS = [];
const CACHE_PIERRE = new Map();
const MAT_LAMPE = new Map();
let _matsBrasero = null;
/** Fer et braises des braseros : partagés par toutes les arènes (la couleur des braises suit la strate). */
function matsBrasero() {
  if (!_matsBrasero) _matsBrasero = {
    fer: new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 1, roughness: 0.6 }),
    ferDouble: new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 1, roughness: 0.6, side: THREE.DoubleSide }),
    braises: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(0xff8a3a), emissiveIntensity: 6 }),
    geoPied: new THREE.CylinderGeometry(0.06, 0.12, 1.0, 8), geoVasque: new THREE.CylinderGeometry(0.42, 0.22, 0.32, 16, 1, true), geoBraises: new THREE.CircleGeometry(0.38, 16),
  };
  return _matsBrasero;
}
function materiauRayon(couleur, intensite) {
  const u = { uCouleur: uniform(new THREE.Color(couleur)), uIntensite: uniform(intensite) };
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const f = abs(dot(normalView, positionViewDirection));
  const bord = pow(f, 4.0);
  const lg = smoothstep(0.0, 0.12, uv().y).mul(float(1).sub(smoothstep(0.75, 1.0, uv().y)));
  const n = texture(partage.bruit.value, positionWorld.xz.mul(0.12).add(vec2(time.mul(0.02), positionWorld.y.mul(0.05)))).r;
  m.colorNode = vec4(u.uCouleur.mul(bord.mul(lg).mul(n.mul(0.6).add(0.55)).mul(u.uIntensite)), 1);
  m.mrtNode = MRT_NEUTRE();
  m.userData.u = u;
  return m;
}

const _cj = new THREE.Vector3();
let propsCache = null;
async function chargerProps() {
  if (propsCache) return propsCache;
  propsCache = {};
  const m = getManifest(); if (!m || !m.props) return propsCache;
  const loader = new GLTFLoader();
  await Promise.all(Object.entries(m.props).map(async ([nom, p]) => {
    try {
      const g = await loader.loadAsync(p.gltf);
      g.scene.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true; o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((mt) => { if (mt.transmission) { mt.transmission = 0; mt.transparent = true; mt.opacity = 0.35; } });
        }
      });
      propsCache[nom] = g.scene;
    } catch { /* ignoré */ }
  }));
  return propsCache;
}
export { chargerProps };

export class Arene {
  constructor(rendu, strate = 0, graine = 1) {
    this.rendu = rendu; this.scene = rendu.scene;
    this.groupe = new THREE.Group(); this.groupe.name = 'arene';
    this.rayon = 14.2;            // aire de jeu
    this.rayonPiliers = 15.6;
    this.strate = STRATES[strate % STRATES.length];
    this.r = rng(graine * 7919 + strate * 131);
    this.lumieres = [];
    this.braseros = [];
    this.rayons = [];
    this.obstacles = [];          // cercles {x, z, r}
    this.foyers = new Foyers(rendu);
    this.follets = [];
    this.temps = 0;
    this.prochainEclair = alea(6, 14);
    this.eclair = 0;
  }

  async construire() {
    const S = this.strate, sc = this.scene, g = this.groupe, r = this.r;
    sc.add(g);
    // ------------------------------------------------ sol
    this.flaques = creerMasqueFlaques(52, Math.floor(r() * 1000), S.flaques);
    const solMat = materiauSol(this.rendu, this.flaques, [52 / 4, 52 / 4], S.sol || 'sol');
    solMat.color.set(0x8a8784).multiplyScalar(0.78);
    solMat.userData.u.uEau.value = S.eau ? 0.35 : 0;
    const solGeo = new THREE.CircleGeometry(26, 96); solGeo.rotateX(-Math.PI / 2);
    // UV en coordonnées monde (52 m → 0..1)
    const uv = solGeo.attributes.uv, pos = solGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 52 + 0.5, -pos.getZ(i) / 52 + 0.5);
    this.sol = new THREE.Mesh(solGeo, solMat);
    this.sol.receiveShadow = true; this.sol.layers.set(COUCHE_SANS_REFLET);
    g.add(this.sol);
    this.solMat = solMat;

    // ------------------------------------------------ piliers + arcs
    // pierre : un matériau par teinte de strate, gardé d'un étage à l'autre
    if (!CACHE_PIERRE.has(S.teinte)) CACHE_PIERRE.set(S.teinte, materiauPierre('mur', [1, 1], S.teinte));
    const pierre = CACHE_PIERRE.get(S.teinte), pierreArchi = pierre;
    const nbP = 16;
    const piliers = kit.architecture('pilier');
    const arcGeo = kit.architecture('arc');
    for (let i = 0; i < nbP; i++) {
      const a = (i / nbP) * Math.PI * 2;
      const x = Math.cos(a) * this.rayonPiliers, z = Math.sin(a) * this.rayonPiliers;
      const p = piliers ? this._depuisKit(piliers, pierreArchi) : this._pilierProc(pierre);
      p.position.set(x, 0, z); p.rotation.y = -a;
      g.add(p);
      this.obstacles.push({ x, z, r: 0.85 });
      // arc vers le pilier suivant
      const a2 = ((i + 1) / nbP) * Math.PI * 2;
      const x2 = Math.cos(a2) * this.rayonPiliers, z2 = Math.sin(a2) * this.rayonPiliers;
      const corde = Math.hypot(x2 - x, z2 - z);
      if (arcGeo) {
        const arc = this._depuisKit(arcGeo, pierreArchi);
        arc.position.set(x, 9, z);
        arc.rotation.y = -Math.atan2(z2 - z, x2 - x);
        arc.scale.set(corde / 6, 1, 1);
        g.add(arc);
      } else g.add(this._arcProc(pierre, x, z, x2, z2));
    }
    // ------------------------------------------------ mur extérieur, fenêtres
    const rMur = 19.2, nbM = 16;
    const fenetreKit = kit.architecture('fenetre');
    const azLune = r() * Math.PI * 2;
    this.azLune = azLune;
    for (let i = 0; i < nbM; i++) {
      const a0 = (i / nbM) * Math.PI * 2 + Math.PI / nbM;
      const avecFenetre = i % 2 === 0;
      const cx = Math.cos(a0) * rMur, cz = Math.sin(a0) * rMur;
      const larg = 2 * rMur * Math.sin(Math.PI / nbM) + 0.4;
      const rotY = -a0 + Math.PI / 2;
      if (avecFenetre) {
        const lf = 3;
        const cote = (larg - lf) / 2;
        for (const s of [-1, 1]) {
          const m = this._mur(pierre, cote, 14, 1.0);
          m.position.set(cx, 0, cz); m.rotation.y = rotY; m.translateX(s * (lf / 2 + cote / 2));
          g.add(m);
        }
        const fen = fenetreKit ? this._depuisKit(fenetreKit, pierreArchi) : this._fenetreProc(pierre);
        fen.position.set(cx, 1.2, cz); fen.rotation.y = rotY;
        g.add(fen);
        const dessus = this._mur(pierre, lf, 14 - 8.7, 1.0); dessus.position.set(cx, 8.7, cz); dessus.rotation.y = rotY; g.add(dessus);
        const dessous = this._mur(pierre, lf, 1.2, 1.0); dessous.position.set(cx, 0, cz); dessous.rotation.y = rotY; g.add(dessous);
        // colonne de lune si la fenêtre fait face à la lune
        const face = Math.cos(a0 - azLune);
        if (face > 0.35) this._rayonLune(cx, cz, a0, S, face);
      } else {
        const m = this._mur(pierre, larg, 14, 1.0); m.position.set(cx, 0, cz); m.rotation.y = rotY; g.add(m);
      }
    }
    // voûte effondrée : anneau sombre au-dessus (on voit le ciel au centre)
    const voute = new THREE.Mesh(new THREE.RingGeometry(7.5, 21, 48, 2), pierre);
    voute.rotation.x = Math.PI / 2; voute.position.y = 14;
    const vp = voute.geometry.attributes.position;
    for (let i = 0; i < vp.count; i++) { const x = vp.getX(i), y = vp.getY(i); const d = Math.hypot(x, y); vp.setZ(i, -(21 - d) * 0.35 + bruit1(Math.atan2(y, x) * 5) * 0.8); }
    voute.geometry.computeVertexNormals();
    g.add(voute);

    // ------------------------------------------------ lumière
    this.lune = this.rendu.lune; this.lune.color.set(S.lune); this.lune.intensity = S.luneI;
    // lune haute : elle tombe par la voûte effondrée et dessine une flaque de lumière au centre
    const dirL = new THREE.Vector3(-Math.cos(azLune), -2.1, -Math.sin(azLune)).normalize();
    this.lune.position.copy(dirL).multiplyScalar(-30);
    this.lune.target.position.set(0, 0, 0);
    this.lune.target.updateMatrixWorld();
    this.luneBase = S.luneI;
    this.hemi = this.rendu.hemi; this.hemi.intensity = 0.42;
    // contre-jour froid, calé sur la caméra : détache les silhouettes d'acier dans la pénombre
    this.contreJour = this.rendu.contreJour;

    // braseros (4 lumières fixes)
    const props = await chargerProps();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 16 + azLune;
      const x = Math.cos(a) * 13.4, z = Math.sin(a) * 13.4;
      const b = this._brasero(x, z, S, props, i);
      this.braseros.push(b);
      this.obstacles.push({ x, z, r: 0.55 });
    }
    // décor : statues dans les alcôves, gravats, rochers, puis le décor propre à la strate (et ses foyers)
    this._decor(props, pierre, r);
    construireDecor(this, STRATES.indexOf(S), props);

    // ambiance
    sc.fog = new THREE.FogExp2(S.brouillard, S.densite);
    partage.pluie.value = S.pluie;
    this.rendu.renderer.toneMappingExposure = S.expo;
    return this;
  }

  _depuisKit(parts, mat) {
    const g = new THREE.Group();
    for (const p of parts) { const m = new THREE.Mesh(p.geometrie, p.materiau === 'bois' ? mat : mat); m.castShadow = m.receiveShadow = true; g.add(m); }
    return g;
  }
  _mur(mat, larg, haut, ep) {
    const geo = new THREE.BoxGeometry(larg, haut, ep);
    geo.translate(0, haut / 2, 0);
    const uv = geo.attributes.uv, n = geo.attributes.normal, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(n.getX(i)) > 0.5 ? 'z' : 'x';
      const u = ax === 'x' ? pos.getX(i) : pos.getZ(i);
      uv.setXY(i, u / 2.5, pos.getY(i) / 2.5);
    }
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true;
    return m;
  }
  _pilierProc(mat) {
    const g = new THREE.Group();
    const corps = new THREE.CylinderGeometry(0.5, 0.55, 9, 16, 1, false);
    corps.translate(0, 4.5, 0);
    const uv = corps.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.3, uv.getY(i) * 3.6);
    const m = new THREE.Mesh(corps, mat); m.castShadow = m.receiveShadow = true; g.add(m);
    for (let k = 0; k < 4; k++) {
      const f = new THREE.CylinderGeometry(0.16, 0.16, 9, 10); const a = k * Math.PI / 2 + Math.PI / 4; f.translate(Math.cos(a) * 0.52, 4.5, Math.sin(a) * 0.52);
      const fm = new THREE.Mesh(f, mat); fm.castShadow = fm.receiveShadow = true; g.add(fm);
    }
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), mat); base.position.y = 0.25; base.castShadow = base.receiveShadow = true; g.add(base);
    const chap = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.6, 0.6, 12), mat); chap.position.y = 8.9; g.add(chap);
    return g;
  }
  _arcProc(mat, x, z, x2, z2) {
    const g = new THREE.Group();
    const L = Math.hypot(x2 - x, z2 - z);
    const forme = new THREE.Shape();
    forme.moveTo(-L / 2, 0); forme.lineTo(L / 2, 0); forme.lineTo(L / 2, 2.6); forme.lineTo(-L / 2, 2.6); forme.lineTo(-L / 2, 0);
    const trou = new THREE.Path(); trou.moveTo(-L / 2 + 0.3, 0); trou.quadraticCurveTo(-L / 2 + 0.3, 2.1, 0, 2.3); trou.quadraticCurveTo(L / 2 - 0.3, 2.1, L / 2 - 0.3, 0); trou.lineTo(-L / 2 + 0.3, 0);
    forme.holes.push(trou);
    const geo = new THREE.ExtrudeGeometry(forme, { depth: 0.8, bevelEnabled: false }); geo.translate(0, 0, -0.4);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.5, uv.getY(i) / 2.5);
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
    m.position.set((x + x2) / 2, 9, (z + z2) / 2); m.rotation.y = -Math.atan2(z2 - z, x2 - x);
    g.add(m);
    return g;
  }
  _fenetreProc(mat) {
    const g = new THREE.Group();
    for (const s of [-1, 1]) { const m = this._mur(mat, 0.5, 7.5, 1.0); m.position.x = s * 1.25; g.add(m); }
    const meneau = this._mur(mat, 0.14, 6.2, 0.3); g.add(meneau);
    return g;
  }
  _rayonLune(cx, cz, a0, S, face) {
    const dir = new THREE.Vector3(-Math.cos(this.azLune), -0.62, -Math.sin(this.azLune)).normalize();
    const debut = new THREE.Vector3(cx, 5.2, cz).addScaledVector(new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0)), -0.4);
    const longueur = 5.2 / 0.62 + 2;
    const geo = new THREE.CylinderGeometry(1.0, 1.9, longueur, 24, 1, true);
    geo.translate(0, -longueur / 2, 0);
    geo.scale(1, 1, 1.9);
    const mat = POOL_RAYONS.pop() || materiauRayon(S.lune, 1);
    mat.userData.u.uCouleur.value.set(S.lune); mat.userData.u.uIntensite.value = 0.035 * face * S.luneI / 2;
    // le cylindre de base pointe vers -Y : on l'aligne sur la direction de la lune
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(debut);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    m.renderOrder = 15; m.layers.set(COUCHE_SANS_REFLET);
    this.groupe.add(m);
    this.rayons.push(m);
  }
  _brasero(x, z, S, props, i = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const MB = matsBrasero(); MB.braises.emissive.set(S.brasero);
    const pied = new THREE.Mesh(MB.geoPied, MB.fer); pied.position.y = 0.5;
    const vasque = new THREE.Mesh(MB.geoVasque, MB.ferDouble); vasque.position.y = 1.12;
    const braises = new THREE.Mesh(MB.geoBraises, MB.braises);
    braises.rotation.x = -Math.PI / 2; braises.position.y = 1.2;
    for (const m of [pied, vasque]) { m.castShadow = true; m.receiveShadow = true; }
    g.add(pied, vasque, braises);
    this.groupe.add(g);
    this.foyers.ajouter({ p: new THREE.Vector3(x, 1.7, z), couleur: S.brasero, base: 14, portee: 13, halo: { r: 3, force: 0.6 } });
    return { g, base: 14, braises, x, z, flamme: 0 };
  }
  _decor(props, pierre, r) {
    const g = this.groupe;
    // statues dans les entre-colonnes, tournées vers le centre
    if (props.statue_gothique) {
      for (let i = 0; i < 3; i++) {
        const a = this.azLune + Math.PI + (i - 1) * 0.75;
        const s = props.statue_gothique.clone(); s.position.set(Math.cos(a) * 17.6, 0, Math.sin(a) * 17.6); s.rotation.y = -a - Math.PI / 2;
        s.scale.setScalar(1.55); g.add(s);
      }
    }
    if (props.lustre) {
      const l = props.lustre.clone(); l.position.set(0, 9.5, 0); l.scale.setScalar(1.6); g.add(l);
      l.traverse((o) => { if (o.isMesh && o.material && /lamp/i.test(o.material.name)) { if (!MAT_LAMPE.has(o.material)) { const c = o.material.clone(); c.emissive = new THREE.Color(1, 0.6, 0.3); c.emissiveIntensity = 4; MAT_LAMPE.set(o.material, c); } o.material = MAT_LAMPE.get(o.material); } });
      this.foyers.ajouter({ p: new THREE.Vector3(0, 8.6, 0), couleur: 0xffa060, base: 6, portee: 11, vacille: 0.3 });
    }
    if (props.rochers) {
      const enfants = []; props.rochers.traverse((o) => { if (o.isMesh) enfants.push(o); });
      for (let i = 0; i < 7 && enfants.length; i++) {
        const src = enfants[i % enfants.length];
        const m = new THREE.Mesh(src.geometry, src.material); m.castShadow = m.receiveShadow = true;
        const a = r() * Math.PI * 2, d = 16.2 + r() * 2;
        m.position.set(Math.cos(a) * d, -0.15, Math.sin(a) * d); m.rotation.set(r(), r() * 6, r()); m.scale.setScalar(0.5 + r() * 0.5);
        g.add(m);
      }
    }
    const gravats = ['gravats_1', 'gravats_2', 'gravats_3', 'gravats_4'].map((n) => kit.architecture(n)).filter(Boolean);
    for (let i = 0; i < 10; i++) {
      const a = r() * Math.PI * 2, d = 14.5 + r() * 3.5;
      let m;
      if (gravats.length) m = this._depuisKit(gravats[i % gravats.length], pierre);
      else { m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + r() * 0.4, 0), materiauPierre('pierre_brute', [1, 1], 0x777777)); m.castShadow = m.receiveShadow = true; }
      m.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); m.rotation.y = r() * 6.28;
      g.add(m);
    }
    if (props.lanterne) {
      for (let i = 0; i < 5; i++) {
        const a = r() * Math.PI * 2, d = 14.6 + r() * 0.8;
        const l = props.lanterne.clone(); l.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); l.rotation.y = r() * 6; g.add(l);
      }
    }
  }

  /** Profondeur d'eau à (x, z) (0 = sec, 1 = flaque profonde). */
  eau(x, z) { return Math.max(this.strate.eau ? 0.35 : 0, this.flaques.lire(x, z), partage.eauRosace ? partage.eauRosace(x, z) : 0); }
  /** Flaque vivante : peinte dans le sol, elle trempe et refroidit comme les autres, puis sèche. */
  ajouterFlaque(x, z, r = 1.6, duree = 12) { this.flaques.ajouter(x, z, r, duree); }

  /** Contraint une position dans l'arène et hors des obstacles. */
  contraindre(p, rayon = 0.4) {
    const d = Math.hypot(p.x, p.z), max = this.rayon - rayon;
    if (d > max) { p.x *= max / d; p.z *= max / d; }
    for (const o of this.obstacles) {
      const dx = p.x - o.x, dz = p.z - o.z, dd = Math.hypot(dx, dz), m = o.r + rayon;
      if (dd < m && dd > 1e-4) { p.x = o.x + dx / dd * m; p.z = o.z + dz / dd * m; }
    }
  }

  maj(dt, particules, juice) {
    this.temps += dt;
    this.flaques.maj && this.flaques.maj(dt);
    this.foyers.maj(dt, particules);
    for (const f of this.follets) {
      const u = f.userData.follet; u.t += dt;
      f.position.set(u.x + Math.sin(u.t * 0.37) * 1.6, 2.9 + Math.sin(u.t * 1.3) * 0.3, u.z + Math.cos(u.t * 0.29) * 1.6);
      f.userData.source.p.copy(f.position);
    }
    for (const b of this.braseros) {
      b.flamme += dt * 26;
      while (b.flamme > 1) {
        b.flamme -= 1;
        particules.lum.emettre({ x: b.x + alea(-0.2, 0.2), y: 1.25, z: b.z + alea(-0.2, 0.2), vx: alea(-0.2, 0.2), vy: alea(1.2, 2.4), vz: alea(-0.2, 0.2), vie: alea(0.3, 0.6), taille: alea(0.09, 0.16), tailleFin: 0.02, frottement: 1.5, turb: 8, chaud: alea(0.45, 0.7), intensite: alea(3, 6) });
        if (Math.random() < 0.15) particules.braises({ x: b.x, y: 1.4, z: b.z }, 1, 0.15, 0.8);
      }
    }
    // orage : éclairs à travers les vitraux
    this.prochainEclair -= dt;
    if (this.prochainEclair <= 0 && this.strate.pluie > 0.5) {
      this.prochainEclair = alea(9, 22); this.eclair = 1;
      this.eclairDouble = Math.random() < 0.6 ? 0.18 : -1;
    }
    let e = 0;
    if (this.eclair > 0) {
      this.eclair -= dt * 3.2;
      e = Math.max(0, this.eclair) * (0.6 + Math.random() * 0.4);
      if (this.eclairDouble > 0) { this.eclairDouble -= dt; if (this.eclairDouble <= 0) this.eclair = 0.8; }
      if (juice && e > 0.6) juice.eclair(0.03);
    }
    this.lune.intensity = this.luneBase * (1 + e * 5);
    const cam = this.rendu.camera;
    const fwd = _cj.set(0, 0, -1).applyQuaternion(cam.quaternion); fwd.y = 0; fwd.normalize();
    this.contreJour.position.copy(cam.position).addScaledVector(fwd, 9).setY(cam.position.y + 16);
    this.contreJour.target.position.copy(cam.position).addScaledVector(fwd, 2).setY(0.5);
    this.contreJour.intensity = 0.8 * (1 + e * 2);
    const fauxRayons = this.rendu.qualite !== 'haute';
    for (const r of this.rayons) { const uu = r.material.userData.u; if (r.userData.i0 === undefined) r.userData.i0 = uu.uIntensite.value; uu.uIntensite.value = r.userData.i0 * (1 + e * 4); r.visible = fauxRayons; }
    this.scene.backgroundIntensity = 0.045 * (1 + e * 14);
  }

  detruire() {
    this.scene.remove(this.groupe);
    this.foyers.vider();
    // on ne libère pas les matériaux : ils sont partagés et réutilisés d'un étage à l'autre (pas de recompilation)
    for (const r of this.rayons) POOL_RAYONS.push(r.material);
  }
}
