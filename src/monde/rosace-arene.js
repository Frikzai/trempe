// La Rosace dans l'arène : chaque pétale serti devient une colonne de lune colorée qui descend de la voûte
// et dérive lentement ; son halo, peint dans le sol, donne le pouvoir de sa couleur au Porte-Braise
// (et un mal propre aux armures qui s'y trouvent).
import * as THREE from 'three';
import { color, float, uniform, uv, normalView, time, smoothstep, mix, abs, dot, positionViewDirection, texture, positionWorld, vec2 } from 'three/tsl';
import { matTransparent, COUCHE_SANS_REFLET } from '../rendu/rendu.js';
import { partage } from '../rendu/materiaux.js';
import { COULEURS } from '../rpg/rosace.js';
import { alea } from '../moteur/outils.js';

const HAUTEUR = 15;
const _v = new THREE.Vector3();

let _matColonne = null;
const NOIR = new THREE.Color(0, 0, 0);
/** Un seul matériau pour toutes les colonnes : couleur et scintillement viennent de l'objet. */
function materiauColonne() {
  if (_matColonne) return _matColonne;
  const uI = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object.userData.teinteColonne || NOIR);
  const m = matTransparent({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const u = uv();
  // épaisseur vue : brillant au cœur, bords fondus (comme les rais de lune de la nef)
  const coeur = abs(dot(normalView, positionViewDirection)).pow(4);
  const vertical = smoothstep(0, 0.1, u.y).mul(float(1).sub(smoothstep(0.55, 1, u.y))).mul(mix(float(1.5), float(0.5), u.y));
  const n = texture(partage.bruit.value, positionWorld.xz.mul(0.25).add(vec2(time.mul(0.03), positionWorld.y.mul(0.08).sub(time.mul(0.05))))).r;
  m.colorNode = uI.mul(coeur.mul(vertical).mul(n.mul(0.7).add(0.45)).mul(0.09));
  _matColonne = m;
  return m;
}

export class LumieresRosace {
  constructor(jeu) {
    this.J = jeu;
    this.groupe = new THREE.Group(); this.groupe.name = 'rosace';
    jeu.rendu.scene.add(this.groupe);
    this.colonnes = [];
    this.tPeinture = 0; this.tTick = 0;
    this.geo = new THREE.CylinderGeometry(1, 1.15, HAUTEUR, 28, 1, true); this.geo.translate(0, HAUTEUR / 2, 0);
    this.mats = {};
    this.peint = false;
    partage.eauRosace = (x, z) => this.eau(x, z);
    materiauColonne();
  }

  /** Une colonne de chaque couleur devant la caméra, le temps de compiler leurs pipelines. */
  prechauffer(p) {
    this.configurer(Object.keys(COULEURS).map((c, i) => ({ petale: i, angle: i, couleur: c, force: 1, pure: false, secondaire: null })));
    this.colonnes.forEach((c, i) => { c.mesh.position.set(p.x + (i - 2.5) * 0.6, 0, p.z); });
    this.groupe.visible = true;
  }

  /** colonnes : sortie de colonnesRosace(etat, niveau). */
  configurer(colonnes) {
    const cle = JSON.stringify(colonnes || []);
    if (cle === this.cle) return;
    this.cle = cle;
    for (const c of this.colonnes) this.groupe.remove(c.mesh);
    this.colonnes = (colonnes || []).map((col, i) => {
      const def = COULEURS[col.couleur]; if (!def) return null;
      const mesh = new THREE.Mesh(this.geo, materiauColonne());
      mesh.userData.teinteColonne = new THREE.Color(def.hex);
      mesh.renderOrder = 16; mesh.layers.set(COUCHE_SANS_REFLET); mesh.frustumCulled = false;
      this.groupe.add(mesh);
      const rayon = 1.25 + col.force * 0.12 + (col.pure ? 0.4 : 0);
      return { ...col, def, mesh, rayon, angle: col.angle, dist: alea(5.5, 9), phase: Math.random() * 6.28, vitesse: alea(0.03, 0.06) * (i % 2 ? 1 : -1), x: 0, z: 0, couleurRGB: new THREE.Color(def.hex) };
    }).filter(Boolean);
    this._placer(0);
    this.visible(true);
  }

  visible(v) { this.groupe.visible = v && this.colonnes.length > 0; }

  _placer(dt) {
    const R = this.J.arene ? this.J.arene.rayon : 14;
    for (const c of this.colonnes) {
      c.angle += c.vitesse * dt; c.phase += dt * 0.4;
      const d = Math.min(R - c.rayon - 0.5, c.dist + Math.sin(c.phase) * 1.6);
      c.x = Math.sin(c.angle) * d; c.z = Math.cos(c.angle) * d;
      c.mesh.position.set(c.x, 0.01, c.z);
      c.mesh.scale.set(c.rayon, 1, c.rayon);
      c.mesh.userData.teinteColonne.copy(c.couleurRGB).multiplyScalar(0.85 + 0.15 * Math.sin(c.phase * 3.1));
    }
  }

  /** Halos peints dans le sol (canal de couleur des marques). */
  _peindre() {
    const M = partage.marques; if (!M || !M.rosace) return;
    const x = M.rosace.x, N = M.rosace.c.width;
    x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000'; x.fillRect(0, 0, N, N);
    x.globalCompositeOperation = 'lighter';
    // halos fixes des foyers (torches, bougies, braseros…)
    for (const h of partage.halosFixes || []) {
      const px = (h.x - M.boite.x) / M.boite.z * N, py = (1 - (h.z - M.boite.y) / M.boite.w) * N, r = h.r / M.boite.z * N;
      const g = x.createRadialGradient(px, py, 0, px, py, r), c = h.couleur;
      const rgb = (a) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
      g.addColorStop(0, rgb(h.force)); g.addColorStop(0.45, rgb(h.force * 0.45)); g.addColorStop(1, rgb(0));
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    this.versionPeinte = partage.halosVersion;
    for (const c of this.colonnes) {
      const px = (c.x - M.boite.x) / M.boite.z * N, py = (1 - (c.z - M.boite.y) / M.boite.w) * N;
      const r = c.rayon * 1.35 / M.boite.z * N;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      const k = 0.55 + 0.1 * Math.sin(c.phase * 3.1);
      const col = c.couleurRGB, rgb = (a) => `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a})`;
      g.addColorStop(0, rgb(k)); g.addColorStop(0.62, rgb(k * 0.75)); g.addColorStop(0.8, rgb(k * 0.25)); g.addColorStop(1, rgb(0));
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    }
    M.texRosace.needsUpdate = true;
  }

  /** Forces des halos où se tient un point (par couleur). */
  forcesEn(x, z) {
    let res = null;
    for (const c of this.colonnes) {
      if (Math.hypot(x - c.x, z - c.z) > c.rayon) continue;
      res = res || {};
      res[c.couleur] = (res[c.couleur] || 0) + c.force;
    }
    return res;
  }

  maj(dt, actif = true, halosSeuls = false) {
    const J = this.J, j = J.joueur;
    this.groupe.visible = actif && this.colonnes.length > 0;
    if (!actif || !this.colonnes.length) {
      if (j) j.lumiereRosace = null;
      const halos = (actif || halosSeuls) && partage.halosFixes && partage.halosFixes.length;
      if (halos) { if (!this.peint || this.versionPeinte !== partage.halosVersion || this.colonnesPeintes) { this.colonnesPeintes = false; const c = this.colonnes; this.colonnes = []; this._peindre(); this.colonnes = c; this.peint = true; } }
      else if (this.peint) { this.peint = false; this.vider(); }
      return;
    }
    this.colonnesPeintes = true;
    this.peint = true;
    this._placer(dt);
    this.tPeinture -= dt;
    if (this.tPeinture <= 0) { this.tPeinture = 0.25; this._peindre(); }
    // poussière lumineuse qui tombe dans les colonnes
    for (const c of this.colonnes) if (Math.random() < dt * 10) {
      const a = Math.random() * 6.28, r = Math.random() * c.rayon * 0.9;
      J.particules.lum.emettre({ x: c.x + Math.cos(a) * r, y: alea(0.4, 6), z: c.z + Math.sin(a) * r, vx: alea(-0.1, 0.1), vy: alea(-0.35, -0.1), vz: alea(-0.1, 0.1), vie: alea(2, 4), taille: 0.01, etire: 0, turb: 0.6, r: c.couleurRGB.r, g: c.couleurRGB.g, b: c.couleurRGB.b, intensite: 3.5 });
    }
    // le Porte-Braise dans un halo
    if (j && !j.mort) {
      const L = this.forcesEn(j.pos.x, j.pos.z);
      const avant = j.lumiereRosace ? Object.keys(j.lumiereRosace).join() : '';
      j.lumiereRosace = L;
      if (L) {
        if (L.rouge) j.graceChaleur = Math.max(j.graceChaleur, 0.12);
        if (L.bleu) j.soigner(j.stats.pvMax * 0.004 * L.bleu * dt);
      }
      const apres = L ? Object.keys(L).join() : '';
      if (apres !== avant) J.hud && J.hud.lumiereRosace && J.hud.lumiereRosace(L);
    }
    // les armures dans un halo
    this.tTick -= dt;
    if (this.tTick <= 0) {
      this.tTick = 0.5;
      for (const e of J.ennemis) {
        if (!e.vivant || e.etat === 'apparition') continue;
        const L = this.forcesEn(e.pos.x, e.pos.z); if (!L) continue;
        if (L.rouge) e.brulure = { dps: 3 * L.rouge, t: 1.2 };
        if (L.bleu) e.froid = Math.min(1, (e.froid || 0) + 0.35);
        if (L.or && Math.random() < 0.08 * L.or) { e.felures = Math.min(5, e.felures + 1); e.flash = 0.4; }
        if (L.violet) e.affaibli = 1;
        if (L.blanc) e.marqueBlanche = 1;
        if (L.vert) for (const c of this.colonnes) if (c.couleur === 'vert') { const dx = e.pos.x - c.x, dz = e.pos.z - c.z, d = Math.hypot(dx, dz) || 1; if (d < c.rayon) { e.vel.x += dx / d * 5; e.vel.z += dz / d * 5; } }
      }
    }
    for (const e of J.ennemis) { if (e.affaibli > 0) e.affaibli -= dt; if (e.marqueBlanche > 0) e.marqueBlanche -= dt; }
  }

  /** L'eau de la colonne d'Ondine : son halo compte comme une flaque profonde. */
  eau(x, z) {
    for (const c of this.colonnes) if (c.couleur === 'bleu' && Math.hypot(x - c.x, z - c.z) < c.rayon) return 0.9;
    return 0;
  }

  vider() {
    const M = partage.marques;
    if (M && M.rosace) { M.rosace.x.globalCompositeOperation = 'source-over'; M.rosace.x.fillStyle = '#000'; M.rosace.x.fillRect(0, 0, M.rosace.c.width, M.rosace.c.width); M.texRosace.needsUpdate = true; }
  }
}
