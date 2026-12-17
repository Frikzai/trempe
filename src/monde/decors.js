// Décors propres à chaque strate (nef, cloître noyé, ossuaire, fonderie, cœur-forge) et leurs foyers.
// Tout est procédural sur les jeux de textures PBR du projet ; matériaux et géométries sont partagés et
// gardés d'un étage à l'autre (aucun shader neuf en cours de partie).
import * as THREE from 'three';
import { jeuPBR } from '../rendu/materiaux.js';
import { flamme } from './foyers.js';

let M = null;
function mats() {
  if (M) return M;
  const pbr = (nom, rep, opts = {}) => { const j = jeuPBR(nom, rep); return new THREE.MeshStandardMaterial({ map: j.map, normalMap: j.normalMap, roughnessMap: j.roughnessMap, aoMap: j.aoMap, metalnessMap: opts.metal ? j.metalnessMap : null, roughness: 1, metalness: opts.metal ? 1 : 0, color: opts.teinte ?? 0xffffff }); };
  M = {
    bois: pbr('bois', [1, 1], { teinte: 0x8a7a6a }),
    pierre: pbr('pierre_brute', [1, 1], { teinte: 0x9a948c }),
    mousse: pbr('pierre_mousse', [1, 1], { teinte: 0xa0a09a }),
    rouille: pbr('metal_rouille', [1, 1], { metal: true }),
    fer: pbr('metal_armure', [1, 1], { metal: true, teinte: 0x77736e }),
    cire: new THREE.MeshStandardMaterial({ color: 0xd9cfb4, roughness: 0.55, metalness: 0 }),
    os: new THREE.MeshStandardMaterial({ color: 0xc9bfa6, roughness: 0.8, metalness: 0 }),
    fonte: new THREE.MeshStandardMaterial({ color: 0x110805, emissive: new THREE.Color(1, 0.42, 0.1), emissiveIntensity: 7, roughness: 0.4 }),
    chaine: new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 1, roughness: 0.55 }),
  };
  return M;
}
const G = {};
const geo = (cle, f) => G[cle] || (G[cle] = f());
const ombre = (m, porte = true) => { m.castShadow = porte; m.receiveShadow = true; return m; };

const CHAUD = 0xff8a3a, BOUGIE = 0xffa850, NOYE = 0x58e0c8, FOLLET = 0x7fe8ff;

/** Construit le décor de la strate et déclare ses foyers. a = arène (groupe, obstacles, r(), rayonPiliers, foyers). */
export function construireDecor(a, strate, props) {
  const D = [decorNef, decorCloitre, decorOssuaire, decorFonderie, decorCoeur][strate % 5];
  D(a, props);
}

// ------------------------------------------------------------------ éléments
function torche(a, i, coul = CHAUD) {
  const nb = 16, ang = (i / nb) * Math.PI * 2;
  const R = a.rayonPiliers - 0.72;
  const x = Math.cos(ang) * R, z = Math.sin(ang) * R;
  const m = mats(), g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = -ang + Math.PI / 2;
  const patte = ombre(new THREE.Mesh(geo('patte', () => new THREE.BoxGeometry(0.08, 0.32, 0.26)), m.chaine)); patte.position.set(0, 2.45, 0.05);
  const manche = ombre(new THREE.Mesh(geo('manche', () => new THREE.CylinderGeometry(0.035, 0.028, 0.62, 8)), m.bois)); manche.position.set(0, 2.62, -0.12); manche.rotation.x = -0.35;
  const tete = ombre(new THREE.Mesh(geo('teteTorche', () => new THREE.CylinderGeometry(0.06, 0.045, 0.14, 10)), m.rouille)); tete.position.set(0, 2.9, -0.22); tete.rotation.x = -0.35;
  const f = flamme(coul, 0.3, 0.62); f.position.set(0, 2.94, -0.24);
  g.add(patte, manche, tete, f);
  a.groupe.add(g);
  g.updateMatrixWorld();
  const p = new THREE.Vector3(0, 3.1, -0.3).applyMatrix4(g.matrixWorld);
  a.foyers.ajouter({ p, couleur: coul, base: 5.5, portee: 9, halo: { r: 2.4, force: 0.5 }, braises: true });
}
function bougies(a, x, z, n, socle = 0, coul = BOUGIE) {
  const m = mats(), r = a.r, g = new THREE.Group(); g.position.set(x, socle, z);
  for (let i = 0; i < n; i++) {
    const h = 0.12 + r() * 0.3, ang = r() * 6.28, d = r() * 0.32;
    const c = ombre(new THREE.Mesh(geo('bougie', () => new THREE.CylinderGeometry(0.03, 0.034, 1, 8)), m.cire), false);
    c.scale.set(1 + r() * 0.5, h, 1 + r() * 0.5); c.position.set(Math.cos(ang) * d, h / 2, Math.sin(ang) * d);
    const f = flamme(coul, 0.06, 0.13); f.position.set(c.position.x, h + 0.01, c.position.z);
    g.add(c, f);
  }
  a.groupe.add(g);
  a.foyers.ajouter({ p: new THREE.Vector3(x, socle + 0.5, z), couleur: coul, base: 2.6, portee: 5, halo: { r: 1.3, force: 0.4 }, vacille: 0.6 });
}
function candelabre(a, x, z) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z);
  const pied = ombre(new THREE.Mesh(geo('candPied', () => new THREE.CylinderGeometry(0.03, 0.2, 1.7, 8)), m.chaine)); pied.position.y = 0.85;
  const bras = ombre(new THREE.Mesh(geo('candBras', () => new THREE.BoxGeometry(0.7, 0.03, 0.03)), m.chaine)); bras.position.y = 1.62;
  g.add(pied, bras);
  for (const dx of [-0.34, 0, 0.34]) {
    const c = ombre(new THREE.Mesh(geo('bougie', () => new THREE.CylinderGeometry(0.03, 0.034, 1, 8)), m.cire), false);
    c.scale.set(1.2, 0.22, 1.2); c.position.set(dx, 1.75, 0);
    const f = flamme(BOUGIE, 0.07, 0.15); f.position.set(dx, 1.87, 0);
    g.add(c, f);
  }
  g.rotation.y = a.r() * 6.28;
  a.groupe.add(g);
  a.obstacles.push({ x, z, r: 0.3 });
  a.foyers.ajouter({ p: new THREE.Vector3(x, 1.95, z), couleur: BOUGIE, base: 4, portee: 7, halo: { r: 1.8, force: 0.45 }, vacille: 0.7 });
}
function banc(a, x, z, rot, renverse = false) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot;
  const assise = ombre(new THREE.Mesh(geo('assise', () => new THREE.BoxGeometry(2.2, 0.07, 0.45)), m.bois)); assise.position.y = 0.46;
  const dos = ombre(new THREE.Mesh(geo('dos', () => new THREE.BoxGeometry(2.2, 0.55, 0.06)), m.bois)); dos.position.set(0, 0.78, -0.2);
  g.add(assise, dos);
  for (const dx of [-0.95, 0, 0.95]) { const p = ombre(new THREE.Mesh(geo('piedBanc', () => new THREE.BoxGeometry(0.07, 0.46, 0.4)), m.bois)); p.position.set(dx, 0.23, 0); g.add(p); }
  if (renverse) { g.rotation.z = 1.35 + a.r() * 0.2; g.position.y = 0.3; }
  else if (a.r() < 0.4) { dos.rotation.x = 0.4 + a.r() * 0.5; dos.position.z -= 0.08; }
  a.groupe.add(g);
  return g;
}
function sarcophage(a, x, z, rot, dedans = false) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot;
  const cuve = ombre(new THREE.Mesh(geo('cuve', () => new THREE.BoxGeometry(0.95, 0.75, 2.1)), m.pierre)); cuve.position.y = 0.375;
  const couvercle = ombre(new THREE.Mesh(geo('couv', () => new THREE.BoxGeometry(1.05, 0.14, 2.2)), m.pierre)); couvercle.position.set(0.18, 0.82, 0.2); couvercle.rotation.y = 0.18; couvercle.rotation.z = -0.06;
  g.add(cuve, couvercle);
  a.groupe.add(g);
  if (dedans) { a.obstacles.push({ x, z, r: 1.0 }); }
  return g;
}
function urne(a, x, z, s = 1) {
  const m = mats();
  const u = ombre(new THREE.Mesh(geo('urne', () => { const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(0.12 + Math.sin(t * Math.PI) * 0.16 + (t > 0.85 ? (t - 0.85) * 0.6 : 0), t * 0.62)); } return new THREE.LatheGeometry(pts, 18); }), m.pierre));
  u.position.set(x, 0, z); u.scale.setScalar(s); a.groupe.add(u);
}
function fut(a, x, z, rot, dedans = false) {
  const m = mats();
  const f = ombre(new THREE.Mesh(geo('fut', () => new THREE.CylinderGeometry(0.55, 0.55, 1.5, 18)), m.mousse));
  f.position.set(x, 0.5, z); f.rotation.set(Math.PI / 2, 0, rot); a.groupe.add(f);
  if (dedans) a.obstacles.push({ x, z, r: 0.8 });
}
function lanterneSuspendue(a, x, z, h = 3.4, coul = NOYE) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z);
  const fil = new THREE.Mesh(geo('fil', () => new THREE.CylinderGeometry(0.012, 0.012, 1, 5)), m.chaine); fil.scale.y = 14 - h; fil.position.y = h + (14 - h) / 2 + 0.2;
  const cage = ombre(new THREE.Mesh(geo('cage', () => new THREE.CylinderGeometry(0.12, 0.15, 0.34, 6, 1, true)), m.chaine), false); cage.position.y = h;
  cage.material = m.chaine;
  const f = flamme(coul, 0.12, 0.24); f.position.y = h - 0.1;
  g.add(fil, cage, f); a.groupe.add(g);
  a.foyers.ajouter({ p: new THREE.Vector3(x, h, z), couleur: coul, base: 4.5, portee: 8, halo: { r: 2, force: 0.35 }, vacille: 0.4 });
}
function follet(a, x, z) {
  const f = flamme(FOLLET, 0.13, 0.22); f.position.set(x, 3, z); f.userData.follet = { x, z, t: a.r() * 10 };
  a.groupe.add(f); a.follets.push(f);
  const s = a.foyers.ajouter({ p: f.position.clone(), couleur: FOLLET, base: 3, portee: 7, vacille: 0.25 });
  f.userData.source = s;
}
function enclume(a, x, z, rot, dedans = false) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot;
  const billot = ombre(new THREE.Mesh(geo('billot', () => new THREE.CylinderGeometry(0.34, 0.38, 0.55, 12)), m.bois)); billot.position.y = 0.275;
  const pied = ombre(new THREE.Mesh(geo('enclPied', () => new THREE.BoxGeometry(0.32, 0.22, 0.26)), m.fer)); pied.position.y = 0.66;
  const table = ombre(new THREE.Mesh(geo('enclTable', () => new THREE.BoxGeometry(0.75, 0.16, 0.26)), m.fer)); table.position.y = 0.85;
  const bigorne = ombre(new THREE.Mesh(geo('bigorne', () => { const c = new THREE.ConeGeometry(0.11, 0.36, 10); c.rotateZ(-Math.PI / 2); return c; }), m.fer)); bigorne.position.set(0.55, 0.87, 0);
  g.add(billot, pied, table, bigorne); a.groupe.add(g);
  if (dedans) a.obstacles.push({ x, z, r: 0.55 });
}
function creuset(a, x, z) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z);
  const pot = ombre(new THREE.Mesh(geo('pot', () => { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.35 + Math.sin(t * 2.6) * 0.22, t * 0.75)); } return new THREE.LatheGeometry(pts, 20); }), m.rouille)); pot.material = m.rouille;
  const metal = new THREE.Mesh(geo('metalFondu', () => new THREE.CircleGeometry(0.52, 20).rotateX(-Math.PI / 2)), m.fonte); metal.position.y = 0.68;
  g.add(pot, metal); a.groupe.add(g);
  a.obstacles.push({ x, z, r: 0.7 });
  a.foyers.ajouter({ p: new THREE.Vector3(x, 1.2, z), couleur: 0xff6a1a, base: 6, portee: 8, halo: { r: 2.6, force: 0.7 }, braises: 'fort', vacille: 0.5 });
}
function lingots(a, x, z) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = a.r() * 6;
  const b = geo('lingot', () => new THREE.BoxGeometry(0.42, 0.1, 0.16));
  for (let couche = 0; couche < 4; couche++) for (let k = 0; k < 4 - couche; k++) {
    const l = ombre(new THREE.Mesh(b, m.fer), false); l.position.set((k - (3 - couche) / 2) * 0.18, 0.05 + couche * 0.1, 0); l.rotation.y = couche % 2 ? Math.PI / 2 : 0; g.add(l);
  }
  a.groupe.add(g);
}
function os(a, x, z, n = 14) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, 0, z);
  const tibia = geo('tibia', () => new THREE.CapsuleGeometry(0.03, 0.34, 3, 6));
  const crane = geo('crane', () => new THREE.SphereGeometry(0.1, 10, 8));
  for (let i = 0; i < n; i++) {
    const o = ombre(new THREE.Mesh(i % 4 === 0 ? crane : tibia, m.os), false);
    o.position.set((a.r() - 0.5) * 0.9, 0.05 + a.r() * 0.22, (a.r() - 0.5) * 0.9); o.rotation.set(a.r() * 3, a.r() * 3, a.r() * 3);
    if (i % 4 === 0) o.scale.set(1, 1.12, 1.2);
    g.add(o);
  }
  a.groupe.add(g);
}
function placerProp(a, prop, x, z, rot, s = 1, y = 0) {
  if (!prop) return null;
  const p = prop.clone(); p.position.set(x, y, z); p.rotation.y = rot; p.scale.setScalar(s);
  p.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  a.groupe.add(p); return p;
}

// points de la couronne entre piliers et murs (hors de l'aire de jeu)
const couronne = (a, i, n, d = 17.2, decal = 0.5) => { const ang = ((i + decal) / n) * Math.PI * 2; return [Math.cos(ang) * d, Math.sin(ang) * d, ang]; };
// points à l'intérieur de l'aire, près du bord (obstacles légers)
const bord = (a, d = 11.8) => { const ang = a.r() * Math.PI * 2; return [Math.cos(ang) * d, Math.sin(ang) * d, ang]; };

// ------------------------------------------------------------------ strates
function decorNef(a, props) {
  for (let i = 0; i < 16; i += 2) torche(a, i);
  // bancs de la nef, rangés en éventail derrière les piliers, certains effondrés
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 3) continue;
    const [x, z, ang] = couronne(a, i, 16, 17.4);
    banc(a, x, z, -ang + Math.PI / 2, a.r() < 0.25);
  }
  for (let k = 0; k < 2; k++) { const [x, z, ang] = bord(a, 12.6); banc(a, x, z, -ang + Math.PI / 2, true); a.obstacles.push({ x, z, r: 1.0 }); }
  for (let k = 0; k < 3; k++) { const [x, z] = couronne(a, k * 5 + 1, 16, 14.9, 0); candelabre(a, x, z); }
  for (let k = 0; k < 3; k++) { const [x, z] = couronne(a, k * 5 + 3, 16, 16.4, 0.5); bougies(a, x, z, 6); }
}
function decorCloitre(a, props) {
  for (let i = 0; i < 6; i++) { const [x, z] = couronne(a, i * 2 + 1, 12, 15.6, 0.5); lanterneSuspendue(a, x, z, 3 + a.r() * 1.2); }
  for (let k = 0; k < 3; k++) { const ang = a.r() * 6.28, d = 4 + a.r() * 6; follet(a, Math.cos(ang) * d, Math.sin(ang) * d); }
  for (let k = 0; k < 6; k++) { const [x, z, ang] = couronne(a, k * 2.6, 16, 16.8 + a.r(), 0.3); fut(a, x, z, ang + a.r()); }
  for (let k = 0; k < 2; k++) { const [x, z, ang] = bord(a, 12.2); fut(a, x, z, ang + 1.2, true); }
  if (props.rochers) { const enf = []; props.rochers.traverse((o) => { if (o.isMesh) enf.push(o); }); for (let k = 0; k < 6 && enf.length; k++) { const [x, z] = couronne(a, k * 2.7 + 1, 16, 15 + a.r() * 1.5); const m = ombre(new THREE.Mesh(enf[k % enf.length].geometry, enf[k % enf.length].material)); m.position.set(x, -0.2, z); m.rotation.set(a.r(), a.r() * 6, a.r()); m.scale.setScalar(0.6 + a.r() * 0.5); a.groupe.add(m); } }
}
function decorOssuaire(a, props) {
  for (let i = 1; i < 16; i += 3) torche(a, i, 0xffb070);
  for (let k = 0; k < 5; k++) { const [x, z, ang] = couronne(a, k * 3.2, 16, 17.3); sarcophage(a, x, z, -ang + a.r() * 0.3); bougies(a, x + Math.cos(ang) * -0.2, z + Math.sin(ang) * -0.2, 4, 0.9); }
  { const [x, z, ang] = bord(a, 12.3); sarcophage(a, x, z, -ang + Math.PI / 2, true); }
  for (let k = 0; k < 8; k++) { const [x, z] = couronne(a, k * 2 + 1, 16, 15.2 + a.r(), 0); if (k % 2) bougies(a, x, z, 5 + (a.r() * 4 | 0)); else urne(a, x, z, 0.9 + a.r() * 0.5); }
  for (let k = 0; k < 6; k++) { const [x, z] = couronne(a, k * 2.7 + 0.4, 16, 16.2 + a.r() * 1.5); os(a, x, z, 10 + (a.r() * 8 | 0)); }
}
function decorFonderie(a, props) {
  for (let i = 0; i < 16; i += 3) torche(a, i, 0xff7a2a);
  for (let k = 0; k < 3; k++) { const [x, z] = couronne(a, k * 5.3 + 2, 16, 16.4); creuset(a, x, z); }
  for (let k = 0; k < 4; k++) { const [x, z, ang] = couronne(a, k * 4 + 0.5, 16, 15.4); enclume(a, x, z, ang); }
  { const [x, z, ang] = bord(a, 12.4); enclume(a, x, z, ang, true); }
  for (let k = 0; k < 5; k++) { const [x, z] = couronne(a, k * 3.1 + 1.6, 16, 17.6); lingots(a, x, z); }
  for (let k = 0; k < 4; k++) { const [x, z, ang] = couronne(a, k * 4 + 2.6, 16, 17.8); placerProp(a, props.caisse, x, z, ang + a.r(), 1.1); if (k % 2 === 0) placerProp(a, props.caisse, x, z, ang + a.r(), 1.1, 0.5); }
  for (let k = 0; k < 3; k++) { const [x, z, ang] = couronne(a, k * 5.1 + 4, 16, 15.1, 0.5); const b = placerProp(a, props.bouclier, x, z, -ang - Math.PI / 2, 0.9, 0.62); if (b) b.rotation.x = -0.25; }
}
function decorCoeur(a, props) {
  for (let i = 0; i < 16; i += 2) torche(a, i, 0xff6a20);
  for (let k = 0; k < 4; k++) { const [x, z] = couronne(a, k * 4 + 1, 16, 16.6); creuset(a, x, z); }
  for (let k = 0; k < 2; k++) { const [x, z, ang] = bord(a, 12.5); enclume(a, x, z, ang, true); }
  for (let k = 0; k < 4; k++) { const [x, z] = couronne(a, k * 4 + 3, 16, 17.6); lingots(a, x, z); }
  // rigoles de fonte au pied des murs : halos orangés peints dans le sol
  for (let k = 0; k < 12; k++) { const [x, z] = couronne(a, k, 12, 16.3, 0.25); a.foyers.ajouter({ p: new THREE.Vector3(x, 0.4, z), couleur: 0xff5010, base: 3, portee: 5, halo: { r: 1.7, force: 0.6 }, vacille: 0.3 }); }
}
