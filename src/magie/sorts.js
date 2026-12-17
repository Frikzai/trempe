// Sorts des Signes de braise + projectiles (croissants de fonte, lame de vapeur).
// Règles VFX : lumières constantes (flashs de LumieresImpact), matériaux mis en commun, rien de transparent au sol.
import * as THREE from 'three';
import { color, float, uniform, positionWorld, cameraPosition, normalWorld, attribute, vec3 } from 'three/tsl';
import { matTransparent } from '../rendu/rendu.js';
import { kit } from '../acteurs/kit.js';
import { alea, ease, sat } from '../moteur/outils.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const HAUT = new THREE.Vector3(0, 1, 0);
// sorts du livre → méthodes (les anciennes portent le nom de leur signe)
const METHODES = { boule: 'boule', foudre: 'eclair', couronne: 'cercle', pluie: 'pluie', vapeur: 'trait', meteores: 'triangle', larmes: 'v', glas: 'chute', maelstrom: 'spirale' };

let _matRuban = null;
function matRuban() {
  if (_matRuban) return _matRuban;
  _matRuban = matTransparent({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  _matRuban.colorNode = attribute('color', 'vec3');
  return _matRuban;
}

/** Ruban lumineux (glyphe tracé, éclairs) : polyligne face caméra, couleurs HDR par sommet, additif. */
export class Ruban {
  constructor(scene, max = 400, largeur = 0.035) {
    this.max = max; this.largeur = largeur;
    this.pts = []; this.n = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 2 * 3); this.col = new Float32Array(max * 2 * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, matRuban());
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 35; this.mesh.visible = false;
    scene.add(this.mesh);
  }
  /** points : Vector3[] monde ; couleur : THREE.Color (HDR via intensite) ; profil(t∈0..1) → épaisseur relative. */
  dessiner(points, camera, couleur, intensite = 6, profil = null) {
    const n = Math.min(points.length, this.max); this.n = n;
    if (n < 2) { this.mesh.visible = false; return; }
    const cam = camera.position;
    for (let i = 0; i < n; i++) {
      const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
      const t = _v.subVectors(b, a); if (t.lengthSq() < 1e-10) t.set(1, 0, 0);
      const vue = _w.subVectors(cam, p);
      const cote = _u.crossVectors(t, vue).normalize();
      const k = profil ? profil(i / (n - 1)) : 1;
      const l = this.largeur * k;
      this.pos[i * 6] = p.x + cote.x * l; this.pos[i * 6 + 1] = p.y + cote.y * l; this.pos[i * 6 + 2] = p.z + cote.z * l;
      this.pos[i * 6 + 3] = p.x - cote.x * l; this.pos[i * 6 + 4] = p.y - cote.y * l; this.pos[i * 6 + 5] = p.z - cote.z * l;
      const c = intensite * (profil ? 0.4 + 0.6 * k : 1);
      for (const o of [0, 3]) { this.col[i * 6 + o] = couleur.r * c; this.col[i * 6 + o + 1] = couleur.g * c; this.col[i * 6 + o + 2] = couleur.b * c; }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    g.setDrawRange(0, (n - 1) * 6);
    this.mesh.visible = true;
  }
  cacher() { this.mesh.visible = false; }
}

/** Éclair brisé entre deux points (liste de points monde). */
function eclairEntre(a, b, segments = 10, ecart = 0.35) {
  const pts = [];
  const d = _v.subVectors(b, a); const L = d.length();
  const perp1 = new THREE.Vector3().crossVectors(d, HAUT); if (perp1.lengthSq() < 1e-6) perp1.set(1, 0, 0); perp1.normalize();
  const perp2 = new THREE.Vector3().crossVectors(d, perp1).normalize();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, j = i === 0 || i === segments ? 0 : ecart * L * 0.12 * Math.sin(t * Math.PI);
    pts.push(new THREE.Vector3().lerpVectors(a, b, t).addScaledVector(perp1, alea(-j, j)).addScaledVector(perp2, alea(-j, j)));
  }
  return pts;
}

// ---------------------------------------------------------------------------------- matériaux partagés
let _mats = null;
function materiaux() {
  if (_mats) return _mats;
  const fonte = new THREE.MeshStandardNodeMaterial({ color: 0x1a0d08, roughness: 0.45, metalness: 0.6 });
  fonte.emissiveNode = color(1.0, 0.42, 0.1).mul(9);
  const vapeur = new THREE.MeshStandardNodeMaterial({ color: 0x9aa6b4, roughness: 0.3, metalness: 0.2 });
  vapeur.emissiveNode = color(0.75, 0.88, 1.0).mul(7);
  // cloche spectrale : fresnel additif
  const uSpectre = uniform(1);
  const fres = float(1).sub(normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs()).pow(2.2);
  const spectre = matTransparent({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  spectre.colorNode = vec3(0.6, 0.8, 1.0).mul(fres.mul(6).add(0.45)).mul(uSpectre);
  spectre.userData.uSpectre = uSpectre;
  fonte.userData.vapeur = vapeur;
  _mats = { fonte, vapeur, spectre };
  return _mats;
}

function geoCroissant() {
  if (kit.a('croissant')) return kit.piece('croissant')[0].geometrie;
  const s = new THREE.Shape();
  s.absarc(0, 0, 0.6, Math.PI * 0.08, Math.PI * 0.92, false);
  s.absarc(0, -0.16, 0.5, Math.PI * 0.86, Math.PI * 0.14, true);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 18 });
  g.translate(0, -0.2, -0.0125);
  return g;
}
function geoCloche() {
  if (kit.a('fleau_tete')) { const p = kit.piece('fleau_tete'); return p[0].geometrie; }
  const prof = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; prof.push(new THREE.Vector2(0.04 + Math.pow(t, 1.6) * 0.15 + (t > 0.85 ? (t - 0.85) * 0.5 : 0), -t * 0.32)); }
  return new THREE.LatheGeometry(prof, 28);
}

// ---------------------------------------------------------------------------------- sorts
export class Sorts {
  constructor(jeu) {
    this.J = jeu;
    this.effets = [];
    this.projectiles = [];
    const scene = jeu.rendu.scene;
    const M = materiaux();
    const geoMet = new THREE.IcosahedronGeometry(0.42, 2);
    this.meteores = Array.from({ length: 18 }, () => { const m = new THREE.Mesh(geoMet, M.fonte); m.visible = false; m.castShadow = false; scene.add(m); return m; });
    this.boules = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(geoMet, M.fonte); m.visible = false; m.castShadow = false; m.scale.setScalar(0.62); scene.add(m); return { m, actif: false }; });
    this.croissants = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(geoCroissant(), M.fonte); m.visible = false; scene.add(m); return m; });
    this.cloche = new THREE.Mesh(geoCloche(), M.spectre); this.cloche.visible = false; this.cloche.frustumCulled = false; this.cloche.renderOrder = 34; scene.add(this.cloche);
    this.eclairs = Array.from({ length: 8 }, () => new Ruban(scene, 24, 0.05));
    this.glyphe = new Ruban(scene, 420, 0.03);
  }

  /** Lance un sort par l'id de son signe. */
  lancer(id, j, ctx) {
    const f = this['_' + (METHODES[id] || id)]; if (!f) return false;
    f.call(this, j, ctx || j.ctx);
    this.J.stats && (this.J.stats.sorts = (this.J.stats.sorts || 0) + 1);
    return true;
  }

  _plus(t, maj) { this.effets.push({ t: 0, duree: t, maj }); }
  _devant(j, d) { return new THREE.Vector3(j.pos.x + Math.sin(j.cap) * d, 0, j.pos.z + Math.cos(j.cap) * d); }
  _cibles(j, portee, n, devant = true) {
    const fx = Math.sin(j.cap), fz = Math.cos(j.cap);
    return this.J.ennemis.filter((e) => e.vivant && e.etat !== 'apparition').map((e) => {
      const dx = e.pos.x - j.pos.x, dz = e.pos.z - j.pos.z, d = Math.hypot(dx, dz);
      const face = (dx * fx + dz * fz) / (d || 1);
      return { e, d, score: d - (devant ? face * 4 : 0) };
    }).filter((o) => o.d < portee && (!devant || o.d < 3 || o.score < portee)).sort((a, b) => a.score - b.score).slice(0, n).map((o) => o.e);
  }

  // ----------------------------------------------------------------- Boule de feu
  _boule(j, ctx) {
    const J = this.J;
    const b = this.boules.find((x) => !x.actif); if (!b) return;
    const dir = new THREE.Vector3(Math.sin(j.cap), 0, Math.cos(j.cap));
    const depart = (j.pointe ? j.pointe.clone() : j.pos.clone().setY(1.3)).addScaledVector(dir, 0.3); depart.y = Math.max(1.05, Math.min(1.6, depart.y));
    const cible = this._cibles(j, 22, 1)[0] || null;
    Object.assign(b, { actif: true, t: 0, pos: depart, vel: dir.multiplyScalar(24), cible, ctx });
    b.m.visible = true; b.m.position.copy(depart);
    J.particules.etincelles(depart, dir, 14, 5, 1, 0.5);
    J.lumieres.flash(depart, new THREE.Color(1, 0.55, 0.2), 14, 0.12, 5);
  }
  _exploserBoule(b) {
    const J = this.J, p = b.pos;
    b.actif = false; b.m.visible = false;
    J.combat.frapperZone(_v.copy(p).setY(Math.max(0.8, p.y)), 2.3 * (J.joueur.stats.zone || 1) * (b.ctx.zone || 1), { degats: 15, felures: 1, recul: 4, poids: 0.45, ctx: b.ctx, cle: 'boule' });
    J.particules.etincelles(p, _w.set(0, 1, 0), 55, 9, 1, 1.4);
    J.particules.braises(p, 18, 0.5, 2.5);
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; J.particules.lum.emettre({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * 6, vy: alea(-1, 3), vz: Math.sin(a) * 6, vie: alea(0.18, 0.35), taille: alea(0.12, 0.22), tailleFin: 0.02, frottement: 4, chaud: alea(0.7, 1), intensite: 8 }); }
    J.particules.cendres(p, _w.set(0, 1, 0), 6, 2);
    J.distorsions.onde(_v.copy(p), 2.6, 0.9, 0.32, 0.12);
    J.lumieres.flash(_v.copy(p), new THREE.Color(1, 0.5, 0.15), 45, 0.22, 8);
    if (p.y < 1.2) J.marques.fissure(_v.copy(p).setY(0.02), 1.4, 0.8, 2);
    J.juice.secouer(0.12);
  }
  _majBoules(dt) {
    const J = this.J;
    for (const b of this.boules) {
      if (!b.actif) continue;
      b.t += dt;
      // légère attirance vers la cible : on vise mal, la boule corrige
      if (b.cible && b.cible.vivant) {
        const vers = _v.set(b.cible.pos.x - b.pos.x, (b.cible.y || 0) + 1.1 - b.pos.y, b.cible.pos.z - b.pos.z).normalize().multiplyScalar(24);
        b.vel.lerp(vers, Math.min(1, dt * 7));
      }
      b.pos.addScaledVector(b.vel, dt);
      b.m.position.copy(b.pos); b.m.rotation.x += dt * 9; b.m.rotation.y += dt * 7;
      const dir = _w.copy(b.vel).normalize();
      for (let k = 0; k < 3; k++) J.particules.lum.emettre({ x: b.pos.x + alea(-0.1, 0.1), y: b.pos.y + alea(-0.1, 0.1), z: b.pos.z + alea(-0.1, 0.1), vx: -dir.x * 3 + alea(-0.6, 0.6), vy: alea(-0.3, 0.8), vz: -dir.z * 3 + alea(-0.6, 0.6), vie: alea(0.12, 0.3), taille: alea(0.1, 0.2), tailleFin: 0.02, frottement: 3, turb: 4, chaud: alea(0.75, 1), intensite: 7 });
      if (Math.random() < 0.3) J.particules.cendres(b.pos, _u.set(0, 0.4, 0), 1, 0.6);
      let touche = b.t > 1.1 || b.pos.y < 0.15 || Math.hypot(b.pos.x, b.pos.z) > (J.arene ? J.arene.rayon + 0.5 : 20);
      if (!touche) for (const e of J.ennemis) {
        if (!e.vivant || e.etat === 'apparition') continue;
        const dx = b.pos.x - e.pos.x, dz = b.pos.z - e.pos.z;
        if (dx * dx + dz * dz < (e.rayon + 0.45) ** 2 && b.pos.y < (e.y || 0) + e.hauteur + 0.3) { touche = true; break; }
      }
      if (touche) this._exploserBoule(b);
    }
  }

  // ----------------------------------------------------------------- Pluie de fonte (ultime)
  _pluie(j, ctx) {
    const J = this.J;
    const chaleur = Math.max(45, j.chaleur);
    j.chaleur = 0; j.graceChaleur = 0;
    const n = Math.min(16, 6 + Math.floor(chaleur / 9));
    // la lame se vide d'un coup : vapeur et braises
    J.particules.vapeur(j.pointe || j.pos, 30, 0.6, 3, 0.9);
    J.particules.braises(j.pointe || j.pos, 50, 0.4, 5);
    J.lumieres.flash(_v.copy(j.pos).setY(6), new THREE.Color(1, 0.55, 0.2), 90, 0.6, 18);
    J.juice.zoom(-6); J.juice.secouer(0.25);
    const cibles = this._cibles(j, 16, n, false);
    for (let i = 0; i < n; i++) {
      const m = this.meteores[3 + (i % 15)];
      const e = cibles[i % Math.max(1, cibles.length)];
      const cible = e ? e.pos.clone().add(new THREE.Vector3(alea(-1.2, 1.2), 0, alea(-1.2, 1.2))) : this._devant(j, alea(3, 10)).add(new THREE.Vector3(alea(-6, 6), 0, alea(-6, 6)));
      if (J.arene) J.arene.contraindre(cible, 0.5);
      const depart = cible.clone().add(new THREE.Vector3(alea(-5, 5), 18, alea(-5, 5)));
      const retard = 0.15 + i * (1.6 / n) + alea(0, 0.08), duree = 0.5;
      let impact = false;
      this._plus(retard + duree + 0.05, (t) => {
        if (t < retard) return;
        const k = ease.inQuad(sat((t - retard) / duree));
        m.visible = !impact; m.position.lerpVectors(depart, cible, k);
        const dir = _v.subVectors(cible, depart).normalize(); m.quaternion.setFromUnitVectors(HAUT, dir); m.scale.set(0.8, 1.4 + k, 0.8);
        for (let q = 0; q < 3; q++) J.particules.lum.emettre({ x: m.position.x + alea(-0.2, 0.2), y: m.position.y + alea(-0.2, 0.2), z: m.position.z + alea(-0.2, 0.2), vx: -dir.x * 3 + alea(-1, 1), vy: -dir.y * 3, vz: -dir.z * 3 + alea(-1, 1), vie: alea(0.2, 0.4), taille: alea(0.12, 0.22), tailleFin: 0.02, frottement: 2, chaud: alea(0.7, 1), intensite: 9 });
        if (k >= 1 && !impact) {
          impact = true; m.visible = false;
          const p = cible.clone().setY(0.02);
          J.combat.frapperZone(_v.copy(p).setY(0.8), 2.5 * (j.stats.zone || 1) * ctx.zone, { degats: 26, felures: 2, recul: 6, poids: 0.8, ctx, cle: 'pluie', lourd: true, projeter: 5, discret: true });
          J.marques.fissure(p, 2.6, 1, 5);
          J.particules.etincelles(_v.copy(p).setY(0.2), _w.set(0, 1, 0), 70, 12, 1, 1.2);
          J.particules.poussiere(p, 14, 1, 4);
          J.eclats.souffle(p, 4, 7);
          J.distorsions.onde(_v.copy(p).setY(0.8), 4.5, 1.3, 0.45, 0.14);
          J.lumieres.flash(_v.copy(p).setY(1.2), new THREE.Color(1, 0.5, 0.15), 70, 0.3, 12);
          J.juice.secouer(0.22); J.juice.vibrer(0.6, 0.9, 140);
        }
      });
    }
  }

  // ----------------------------------------------------------------- Couronne de braise (cercle)
  _cercle(j, ctx) {
    const J = this.J, n = 9, R = 3.3 * (j.stats.zone || 1) * ctx.zone;
    const centre = j.pos.clone();
    J.lumieres.flash(_v.copy(centre).setY(1.4), new THREE.Color(1, 0.5, 0.15), 80, 0.6, 12);
    J.juice.zoom(-4); J.juice.aberration(0.6);
    const piliers = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + j.cap;
      const p = new THREE.Vector3(centre.x + Math.sin(a) * R, 0.02, centre.z + Math.cos(a) * R);
      piliers.push(p);
      J.partie.plus(i * 0.035, () => {
        J.marques.fissure(p, 1.3, 1, 4);
        J.particules.etincelles(_v.copy(p).setY(0.1), _w.set(0, 1, 0), 40, 13, 1, 0.25);
        J.particules.braises(p, 14, 0.4, 3);
        J.distorsions.onde(_v.copy(p).setY(0.8), 1.6, 0.8, 0.35, 0.12);
        J.combat.frapperZone(_v.copy(p).setY(0.8), 1.6, { degats: 20, felures: 1, recul: 3, poids: 0.45, ctx, cle: 'couronne', discret: true, projeter: 5.5 });
        for (const e of J.ennemis) if (e.vivant && e.pos.distanceTo(p) < 1.8) e.brulure = { dps: 9 * (j.stats.degats || 1), t: 3 };
        J.juice.secouer(0.05);
      });
    }
    // les piliers brûlent 1,4 s
    this._plus(1.4, (t, dt) => {
      for (const p of piliers) {
        if (Math.random() < dt * 40 * (1 - t / 1.4)) {
          J.particules.lum.emettre({ x: p.x + alea(-0.25, 0.25), y: 0.1, z: p.z + alea(-0.25, 0.25), vx: alea(-0.4, 0.4), vy: alea(5, 10), vz: alea(-0.4, 0.4), vie: alea(0.3, 0.6), taille: alea(0.07, 0.15), tailleFin: 0.02, frottement: 1.5, turb: 4, chaud: alea(0.6, 0.95), intensite: alea(5, 10) });
          J.particules.flammeche(_v.copy(p).setY(alea(0.2, 2.2)), _w.set(0, 0, 0));
        }
      }
    });
  }

  // ----------------------------------------------------------------- Forge céleste (triangle)
  _triangle(j, ctx) {
    const J = this.J;
    const cibles = this._cibles(j, 15, 3);
    const points = [0, 1, 2].map((i) => (cibles[i] ? cibles[i].pos.clone() : this._devant(j, 4 + i * 3).add(new THREE.Vector3(alea(-1.5, 1.5), 0, alea(-1.5, 1.5)))));
    J.juice.zoom(-2); J.lumieres.flash(_v.copy(j.pos).setY(4), new THREE.Color(1, 0.6, 0.3), 40, 0.4, 12);
    points.forEach((cible, i) => {
      const m = this.meteores[i];
      const depart = cible.clone().add(new THREE.Vector3(alea(-4, 4), 17, alea(-4, 4)));
      const retard = i * 0.2, duree = 0.55;
      let impact = false;
      this._plus(retard + duree + 0.05, (t, dt) => {
        if (t < retard) return;
        const k = ease.inQuad(sat((t - retard) / duree));
        m.visible = !impact;
        m.position.lerpVectors(depart, cible, k);
        const dir = _v.subVectors(cible, depart).normalize();
        m.quaternion.setFromUnitVectors(HAUT, dir); m.scale.set(1, 1.6 + k, 1);
        // traînée de fonte et de fumée
        for (let q = 0; q < 4; q++) J.particules.lum.emettre({ x: m.position.x + alea(-0.2, 0.2), y: m.position.y + alea(-0.2, 0.2), z: m.position.z + alea(-0.2, 0.2), vx: alea(-1, 1) - dir.x * 3, vy: alea(-1, 1) - dir.y * 3, vz: alea(-1, 1) - dir.z * 3, vie: alea(0.2, 0.5), taille: alea(0.12, 0.25), tailleFin: 0.02, frottement: 2, chaud: alea(0.7, 1), intensite: 9 });
        if (Math.random() < 0.6) J.particules.cendres(m.position, _w.set(0, 0.3, 0), 2, 1);
        if (k >= 1 && !impact) {
          impact = true; m.visible = false;
          const p = cible.clone().setY(0.02);
          J.combat.frapperZone(_v.copy(p).setY(0.8), 2.8 * (j.stats.zone || 1) * ctx.zone, { degats: 36, felures: 2, recul: 8, poids: 1.1, ctx, cle: 'meteore', lourd: true, projeter: 6 });
          J.marques.fissure(p, 3.4, 1, 6);
          J.particules.etincelles(_v.copy(p).setY(0.2), _w.set(0, 1, 0), 120, 14, 1, 1.2);
          J.particules.braises(p, 40, 1, 4);
          J.particules.poussiere(p, 26, 1.2, 5);
          J.eclats.souffle(p, 5, 9);
          J.distorsions.onde(_v.copy(p).setY(0.8), 6, 1.6, 0.55, 0.14);
          J.lumieres.flash(_v.copy(p).setY(1.2), new THREE.Color(1, 0.5, 0.15), 120, 0.4, 14);
          J.juice.secouer(0.35); J.juice.vibrer(0.7, 1, 220);
          if (J.arene && J.arene.eau(p.x, p.z) > 0.2) J.particules.vapeur(p, 30, 1.4, 3, 1);
        }
      });
    });
  }

  // ----------------------------------------------------------------- Larmes d'Ondine (v)
  _v(j, ctx) {
    const J = this.J;
    const fx = Math.sin(j.cap), fz = Math.cos(j.cap);
    const lances = [];
    for (let i = 0; i < 16; i++) {
      const d = alea(3, 11), a = j.cap + alea(-0.5, 0.5);
      lances.push({ p: new THREE.Vector3(j.pos.x + Math.sin(a) * d, 0, j.pos.z + Math.cos(a) * d), t0: i * 0.045 + alea(0, 0.04), fait: false });
    }
    for (let i = 0; i < 3; i++) { const d = 4 + i * 3.2; J.partie.plus(0.25 + i * 0.12, () => J.arene && J.arene.ajouterFlaque(j.pos.x + fx * d + alea(-1, 1), j.pos.z + fz * d + alea(-1, 1), 2.4, 18)); }
    J.lumieres.flash(_v.copy(j.pos).setY(3), new THREE.Color(0.45, 0.7, 1), 40, 0.5, 12);
    this._plus(1.4, (t) => {
      for (const l of lances) {
        if (t < l.t0) continue;
        const k = sat((t - l.t0) / 0.28);
        const y = 12 * (1 - k * k);
        if (!l.fait) J.particules.lum.emettre({ x: l.p.x, y, z: l.p.z, vx: 0, vy: -30, vz: 0, vie: 0.08, taille: 0.03, etire: 0.18, r: 0.55, g: 0.8, b: 1, intensite: 7 });
        if (k >= 1 && !l.fait) {
          l.fait = true;
          J.particules.eclabousse(l.p, 26, 5);
          for (let q = 0; q < 8; q++) J.particules.lum.emettre({ x: l.p.x, y: 0.1, z: l.p.z, vx: alea(-2, 2), vy: alea(2, 5), vz: alea(-2, 2), vie: alea(0.2, 0.5), taille: 0.015, etire: 0.03, gravite: 12, r: 0.6, g: 0.85, b: 1, intensite: 5 });
          J.distorsions.onde(_v.copy(l.p).setY(0.3), 1.4, 0.6, 0.3, 0.1);
          J.combat.frapperZone(_v.copy(l.p).setY(0.8), 1.3, { degats: 10, felures: 1, recul: 2, poids: 0.3, ctx, cle: 'larme', discret: true });
          for (const e of J.ennemis) if (e.vivant && e.pos.distanceTo(l.p) < 1.6) { e.brulure = null; e.froid = Math.min(1, (e.froid || 0) + 0.4); }
        }
      }
    });
  }

  // ----------------------------------------------------------------- Foudre des vitraux (éclair)
  _eclair(j, ctx) {
    const J = this.J;
    const chaine = [];
    let courant = this._cibles(j, 16, 1)[0];
    const deja = new Set();
    while (courant && chaine.length < 7) {
      chaine.push(courant); deja.add(courant);
      let meilleur = null, md = 7.5;
      for (const e of J.ennemis) { if (!e.vivant || deja.has(e) || e.etat === 'apparition') continue; const d = e.pos.distanceTo(courant.pos); if (d < md) { md = d; meilleur = e; } }
      courant = meilleur;
    }
    const pts = [j.pointe ? j.pointe.clone() : this._devant(j, 1).setY(1.5)];
    for (const e of chaine) pts.push(e.pos.clone().setY(e.y + 1.3));
    if (!chaine.length) pts.push(this._devant(j, 6).setY(0.05));
    J.juice.eclair(0.55); J.juice.aberration(1.2); J.juice.secouer(0.25);
    const bleu = new THREE.Color(0.6, 0.78, 1);
    chaine.forEach((e, i) => J.partie.plus(i * 0.06, () => {
      if (!e.vivant) return;
      const p = _v.copy(e.pos).setY(e.y + 1.2).clone();
      J.combat.frapper(e, { degats: 24 * Math.pow(0.88, i), felures: 1, recul: 1.5, poids: 0.5, ctx, point: p, cle: 'foudre' });
      if (e.vivant && !e.boss) e.interrompre('etourdi', 0.8);
      for (let q = 0; q < 30; q++) J.particules.lum.emettre({ x: p.x, y: p.y, z: p.z, vx: alea(-6, 6), vy: alea(-2, 6), vz: alea(-6, 6), vie: alea(0.1, 0.35), taille: 0.012, etire: 0.05, gravite: 6, r: bleu.r, g: bleu.g, b: bleu.b, intensite: 14 });
      J.lumieres.flash(p, bleu, 60, 0.22, 9);
    }));
    // éclats de foudre : rubans brisés qui clignotent
    this._plus(0.5, (t) => {
      const vis = t < 0.42 && (Math.floor(t * 40) % 3 !== 0);
      for (let i = 0; i < this.eclairs.length; i++) {
        const r = this.eclairs[i];
        if (!vis || i >= pts.length - 1 || t < i * 0.06) { r.cacher(); continue; }
        r.dessiner(eclairEntre(pts[i], pts[i + 1], i === 0 ? 14 : 9, i === 0 ? 0.5 : 0.35), J.rendu.camera, bleu, 14, (u) => 1 - u * 0.4);
      }
      if (t >= 0.48) for (const r of this.eclairs) r.cacher();
    });
    if (!chaine.length) { const p = pts[1]; J.marques.fissure(p, 1.4, 0.6, 3); J.particules.etincelles(p, _w.set(0, 1, 0), 40, 8, 0.4); }
  }

  // ----------------------------------------------------------------- Glas (chute)
  _chute(j, ctx) {
    const J = this.J, M = materiaux();
    const cible = (this._cibles(j, 10, 1)[0] || null);
    const p = cible ? cible.pos.clone().setY(0) : this._devant(j, 4);
    const c = this.cloche; const echelle = kit.a('fleau_tete') ? 9 : 8;
    const depart = 14;
    let impact = false, glas = 0;
    this._plus(2.4, (t, dt) => {
      const k = ease.inQuad(sat(t / 0.42));
      c.visible = true;
      c.position.set(p.x, depart * (1 - k) + 0.02 + echelle * 0.32, p.z);
      const bal = t > 0.42 ? Math.sin((t - 0.42) * 9) * 0.06 * Math.max(0, 1 - (t - 0.42) / 1.6) : 0;
      c.rotation.set(bal, t * 0.4, bal * 0.6);
      c.scale.setScalar(echelle * (1 + (t > 1.6 ? (t - 1.6) * 0.15 : 0)));
      M.spectre.userData.uSpectre.value = t < 0.42 ? 0.6 + k * 0.8 : Math.max(0, 1.4 - Math.max(0, t - 1.5) * 1.6) + (glas > 0 ? 0.6 * Math.max(0, 1 - (t - glas) * 4) : 0);
      if (t >= 0.42 && !impact) { impact = true; this._sonner(j, ctx, p, 1); glas = t; }
      if (impact && glas && t - glas > 0.42 && t < 1.4) { glas = t; this._sonner(j, ctx, p, 0.7); }
      if (t >= 2.38) c.visible = false;
    });
  }
  _sonner(j, ctx, p, force) {
    const J = this.J;
    const R = 7.5 * (j.stats.zone || 1) * ctx.zone;
    J.combat.frapperZone(_v.copy(p).setY(1), R, { degats: 14 * force, felures: 1, recul: 5 * force, poids: 0.5, ctx, cle: 'glas', discret: force < 1 });
    for (const e of J.ennemis) if (e.vivant && !e.boss && e.pos.distanceTo(p) < R + 1.5) e.interrompre('etourdi', 1.5 * force);
    J.distorsions.onde(_v.copy(p).setY(1.2), R * 1.2, 1.6 * force, 0.7, 0.08);
    J.distorsions.onde(_v.copy(p).setY(1.2), R * 0.7, 1.1 * force, 0.5, 0.12);
    J.lumieres.flash(_v.copy(p).setY(2), new THREE.Color(0.6, 0.78, 1), 70 * force, 0.4, 14);
    J.particules.poussiere(p, Math.round(30 * force), 2.4, 6);
    if (force >= 1) { J.marques.fissure(p, 3, 0.4, 3); J.eclats.souffle(p, 6, 8); J.juice.frameImpact(0.25, 0); }
    J.juice.secouer(0.25 * force); J.juice.zoom(-2 * force); J.juice.flouRadial(0.15 * force); J.juice.vibrer(0.6, 0.9, 300);
    for (let q = 0; q < 50; q++) { const a = q / 50 * Math.PI * 2; J.particules.lum.emettre({ x: p.x + Math.cos(a) * 1.2, y: 0.4, z: p.z + Math.sin(a) * 1.2, vx: Math.cos(a) * 12, vy: 0.5, vz: Math.sin(a) * 12, vie: 0.45, taille: 0.02, etire: 0.08, frottement: 2, r: 0.6, g: 0.78, b: 1, intensite: 6 }); }
  }

  // ----------------------------------------------------------------- Lame de vapeur (trait)
  _trait(j, ctx) {
    const J = this.J;
    const dir = new THREE.Vector3(Math.sin(j.cap), 0, Math.cos(j.cap));
    this.croissant(_v.copy(j.pos).setY(1.15).addScaledVector(dir, 0.9), dir, { degats: 26, felures: 1, ctx, vapeur: true, vitesse: 24, portee: 18, echelle: 2.2, inclinaison: Math.PI / 2 });
    J.particules.vapeur(_v.copy(j.pos).setY(1.2).addScaledVector(dir, 1), 16, 0.5, 3, 0.6);
    J.juice.zoom(-2); J.juice.flouRadial(0.35);
  }

  /** Croissant projeté : perce, touche chaque armure une fois. */
  croissant(pos, dir, o = {}) {
    const m = this.croissants.find((x) => !x.visible); if (!m) return;
    const M = materiaux();
    m.material = o.vapeur ? M.vapeur : M.fonte;
    m.visible = true; m.position.copy(pos);
    const s = o.echelle || 1.3; m.scale.setScalar(s);
    // le croissant vole à plat (ou incliné), concavité vers l'arrière
    const x = new THREE.Vector3().crossVectors(HAUT, dir).normalize(), y = dir.clone().normalize(), z = new THREE.Vector3().crossVectors(x, y);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); m.rotateY(o.inclinaison || 0);
    this.projectiles.push({ m, dir: dir.clone(), v: o.vitesse || 18, reste: o.portee || 11, touches: new Set(), o });
  }

  // ----------------------------------------------------------------- Maelström (spirale)
  _spirale(j, ctx) {
    const J = this.J;
    const cible = this._cibles(j, 12, 1)[0];
    const c = cible ? cible.pos.clone().setY(0) : this._devant(j, 6);
    const R = 5.5 * (j.stats.zone || 1) * ctx.zone;
    let tick = 0, fin = false;
    J.arene && J.arene.ajouterFlaque(c.x, c.z, 3.2, 20);
    this._plus(2.3, (t, dt) => {
      // aspiration et tourbillon
      for (const e of J.ennemis) {
        if (!e.vivant || e.etat === 'apparition') continue;
        const dx = c.x - e.pos.x, dz = c.z - e.pos.z, d = Math.hypot(dx, dz);
        if (d > R + 2 || d < 0.3) continue;
        const f = (e.boss ? 0.2 : 1) * (1 - d / (R + 2));
        e.vel.x += (dx / d * 22 + -dz / d * 14) * f * dt; e.vel.z += (dz / d * 22 + dx / d * 14) * f * dt;
      }
      for (let q = 0; q < 6; q++) {
        const a = t * 9 + q * 1.05 + alea(0, 0.4), r = alea(0.6, R * (1 - t / 2.6));
        const px = c.x + Math.cos(a) * r, pz = c.z + Math.sin(a) * r;
        J.particules.lum.emettre({ x: px, y: alea(0.05, 0.6 + t), z: pz, vx: -Math.sin(a) * 9 - Math.cos(a) * 2, vy: alea(0.5, 2.5), vz: Math.cos(a) * 9 - Math.sin(a) * 2, vie: alea(0.25, 0.5), taille: 0.02, etire: 0.06, frottement: 0.5, r: 0.55, g: 0.8, b: 1, intensite: 4 });
      }
      if (Math.random() < dt * 14) J.particules.vapeur(_v.set(c.x + alea(-1, 1), 0.2, c.z + alea(-1, 1)), 2, 0.8, 1.2, 0.6);
      tick -= dt;
      if (tick <= 0 && t < 2.1) { tick = 0.3; J.combat.frapperZone(_v.copy(c).setY(0.8), R * 0.7, { degats: 4, felures: 0, recul: 0, poids: 0.05, ctx, cle: 'maelstrom', discret: true }); J.distorsions.onde(_v.copy(c).setY(0.4), R * 0.8, 0.5, 0.35, 0.1); }
      if (t >= 2.1 && !fin) {
        fin = true;
        J.combat.frapperZone(_v.copy(c).setY(0.9), R * 0.85, { degats: 34, felures: 2, recul: 9, poids: 1, ctx, cle: 'maelstrom', lourd: true, projeter: 7 });
        J.particules.vapeur(c, 50, 2.2, 5, 1.2);
        J.particules.eclabousse(c, 90, 8);
        J.distorsions.onde(_v.copy(c).setY(1), R * 1.4, 1.8, 0.6, 0.12);
        J.lumieres.flash(_v.copy(c).setY(1.5), new THREE.Color(0.55, 0.8, 1), 90, 0.45, 14);
        J.juice.secouer(0.45); J.juice.frameImpact(0.4, 0); J.juice.vibrer(0.8, 1, 300);
      }
    });
  }

  maj(dt) {
    this._majBoules(dt);
    for (let i = this.effets.length - 1; i >= 0; i--) {
      const e = this.effets[i]; e.t += dt;
      e.maj(e.t, dt);
      if (e.t >= e.duree) this.effets.splice(i, 1);
    }
    const J = this.J;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i], m = p.m, o = p.o;
      const pas = p.v * dt; p.reste -= pas;
      m.position.addScaledVector(p.dir, pas);
      if (o.vapeur) { if (Math.random() < 0.8) J.particules.vapeur(m.position, 2, 0.6 * (o.echelle || 1), 0.6, 0.35); }
      else J.particules.lum.emettre({ x: m.position.x + alea(-0.4, 0.4), y: m.position.y, z: m.position.z + alea(-0.4, 0.4), vx: -p.dir.x * 2, vy: alea(-0.5, 0.5), vz: -p.dir.z * 2, vie: 0.25, taille: 0.05, tailleFin: 0.01, chaud: 0.85, intensite: 7 });
      const rayon = 0.75 * (o.echelle || 1.3);
      for (const e of J.ennemis) {
        if (!e.vivant || e.etat === 'apparition' || p.touches.has(e.id)) continue;
        const dx = m.position.x - e.pos.x, dz = m.position.z - e.pos.z;
        if (dx * dx + dz * dz < (e.rayon + rayon) ** 2) {
          p.touches.add(e.id);
          J.combat.frapper(e, { degats: o.degats || 12, felures: o.felures ?? 1, dir: p.dir.clone(), recul: 3, poids: 0.45, ctx: o.ctx, point: m.position.clone(), cle: o.vapeur ? 'vapeur' : 'croissant', chaleur: o.vapeur ? 0 : 3 });
          if (o.vapeur) J.particules.vapeur(m.position, 8, 0.4, 2, 0.5);
        }
      }
      const r = Math.hypot(m.position.x, m.position.z);
      if (p.reste <= 0 || (J.arene && r > J.arene.rayon - 0.5)) {
        m.visible = false; this.projectiles.splice(i, 1);
        if (o.vapeur) J.particules.vapeur(m.position, 14, 0.8, 1.5, 0.7); else J.particules.braises(m.position, 10, 0.4, 1.5);
      }
    }
  }

  vider() {
    this.effets.length = 0;
    this.projectiles.length = 0;
    for (const m of this.croissants) m.visible = false;
    for (const m of this.meteores) m.visible = false;
    for (const b of this.boules) { b.actif = false; b.m.visible = false; }
    this.cloche.visible = false; for (const r of this.eclairs) r.cacher(); this.glyphe.cacher();
  }
}
