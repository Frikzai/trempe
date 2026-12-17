// Effets visuels « lourds » : traînée de lame (lumière + distorsion), brume de chaleur, ondes de choc,
// marques incandescentes au sol, lumières d'impact, fantômes d'esquive, éclairs d'orage.
import * as THREE from 'three/webgpu';
import { matTransparent } from './rendu.js';
import { Fn, uniform, attribute, uv, vec2, vec3, vec4, float, texture, smoothstep, pow, mix, length, exp, max, normalize, abs, dot, sin, time, positionGeometry, modelViewMatrix, cameraProjectionMatrix, normalView, positionViewDirection } from 'three/tsl';
import { MRT_NEUTRE } from './rendu.js';
import { COUCHE_DISTORSION, COUCHE_SANS_REFLET } from './rendu.js';
import { partage } from './materiaux.js';
import { corpsNoir, alea, rng } from '../moteur/outils.js';

// ============================================================ traînée de lame
const TR_MAX = 48, TR_SUB = 5, TR_VERTS = (TR_MAX - 1) * TR_SUB + 1;
function materiauxTrainee(u) {
  const aAge = attribute('aAge', 'float'), aForce = attribute('aForce', 'float');
  const v = uv().y, ag = aAge;
  const n = texture(u.tBruit.value, vec2(ag.mul(1.6).sub(time.mul(0.7)), v.mul(0.8))).r;
  const bord = float(1).sub(smoothstep(0.96, 1.0, v));
  const fil = smoothstep(0.62, 0.97, v);
  const corps = smoothstep(0.15, 0.7, v).mul(0.07);
  const vie = pow(float(1).sub(ag), 2.2);
  const masque = smoothstep(0.2, 0.65, n.add(float(1).sub(ag).mul(0.55)));
  const al = corps.add(fil.mul(fil).mul(0.75)).mul(bord).mul(vie).mul(masque).mul(aForce);
  const coul = u.uCouleur.mul(al).add(vec3(1.0, 0.92, 0.8).mul(pow(fil, 6)).mul(pow(float(1).sub(ag), 4)).mul(al).mul(1.4));
  const lum = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  lum.colorNode = vec4(coul, 1); lum.mrtNode = MRT_NEUTRE();
  const nd = texture(u.tBruit.value, vec2(ag.mul(2).sub(time), v)).g.sub(0.5);
  const ad = float(1).sub(ag).mul(smoothstep(0.1, 0.5, v)).mul(aForce);
  const dist = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  dist.colorNode = vec4(nd.mul(ad).mul(1.2), v.sub(0.5).mul(ad).mul(0.8), 0, 1);
  return { lum, dist };
}

export class Trainee {
  constructor(scene, sceneDist) {
    this.echantillons = []; // {b: Vector3, p: Vector3, t, f}
    this.duree = 0.2;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(TR_VERTS * 2 * 3);
    this.age = new Float32Array(TR_VERTS * 2);
    this.force = new Float32Array(TR_VERTS * 2);
    const uv = new Float32Array(TR_VERTS * 2 * 2);
    const idx = [];
    for (let i = 0; i < TR_VERTS; i++) {
      uv[i * 4] = 0; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = 0; uv[i * 4 + 3] = 1;
      if (i < TR_VERTS - 1) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aAge', new THREE.BufferAttribute(this.age, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aForce', new THREE.BufferAttribute(this.force, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.geo = g;
    this.u = { uCouleur: uniform(new THREE.Color(1, 0.4, 0.1)), tBruit: partage.bruit };
    const mats = materiauxTrainee(this.u);
    this.mesh = new THREE.Mesh(g, mats.lum);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 30;
    scene.add(this.mesh);
    this.dist = new THREE.Mesh(g, mats.dist);
    this.dist.frustumCulled = false; this.dist.layers.set(COUCHE_DISTORSION);
    sceneDist.add(this.dist);
    this.horloge = 0;
  }
  ajouter(base, pointe, force = 1) {
    const e = this.echantillons;
    if (e.length) { const d = e[e.length - 1]; if (d.p.distanceToSquared(pointe) < 1e-5) return; }
    e.push({ b: base.clone(), p: pointe.clone(), t: this.horloge, f: force });
    if (e.length > TR_MAX) e.shift();
  }
  couper() { this.echantillons.length = 0; }
  maj(dt, couleur) {
    this.horloge += dt;
    if (couleur) this.u.uCouleur.value.copy(couleur);
    const e = this.echantillons;
    while (e.length && this.horloge - e[0].t > this.duree) e.shift();
    if (e.length < 2) { this.geo.setDrawRange(0, 0); return; }
    // Catmull-Rom entre échantillons pour un arc lisse
    let n = 0;
    const cr = (a, b, c, d, t, out) => {
      const t2 = t * t, t3 = t2 * t;
      out.set(
        0.5 * (2 * b.x + (-a.x + c.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 + (-a.x + 3 * b.x - 3 * c.x + d.x) * t3),
        0.5 * (2 * b.y + (-a.y + c.y) * t + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t2 + (-a.y + 3 * b.y - 3 * c.y + d.y) * t3),
        0.5 * (2 * b.z + (-a.z + c.z) * t + (2 * a.z - 5 * b.z + 4 * c.z - d.z) * t2 + (-a.z + 3 * b.z - 3 * c.z + d.z) * t3));
    };
    const B = new THREE.Vector3(), Pp = new THREE.Vector3();
    const dernier = e.length - 1;
    for (let i = dernier; i >= 1; i--) {
      const s1 = e[i], s0 = e[i - 1], s2 = e[Math.min(dernier, i + 1)], sm = e[Math.max(0, i - 2)];
      const sub = i === 1 ? TR_SUB + 1 : TR_SUB;
      for (let k = 0; k < sub; k++) {
        if (n >= TR_VERTS) break;
        const t = 1 - k / TR_SUB; // de s1 vers s0
        cr(sm.b, s0.b, s1.b, s2.b, t, B); cr(sm.p, s0.p, s1.p, s2.p, t, Pp);
        const ti = s0.t + (s1.t - s0.t) * t;
        const age = Math.min(1, (this.horloge - ti) / this.duree);
        const f = s0.f + (s1.f - s0.f) * t;
        this.pos.set([B.x, B.y, B.z, Pp.x, Pp.y, Pp.z], n * 6);
        this.age[n * 2] = this.age[n * 2 + 1] = age;
        this.force[n * 2] = this.force[n * 2 + 1] = f;
        n++;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aAge.needsUpdate = true; this.geo.attributes.aForce.needsUpdate = true;
    this.geo.setDrawRange(0, Math.max(0, (n - 1) * 6));
  }
}

// ============================================================ distorsions ponctuelles (ondes, chaleur)
/** Billboard centré sur l'objet, taille en mètres. */
const billboard = (taille) => Fn(() => {
  const mv = modelViewMatrix.mul(vec4(0, 0, 0, 1));
  return cameraProjectionMatrix.mul(vec4(mv.xy.add(positionGeometry.xy.mul(taille)), mv.z, mv.w));
})();
function materiauOnde() {
  const u = { uProg: uniform(0), uForce: uniform(1), uLargeur: uniform(0.12), uTaille: uniform(2) };
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false });
  m.vertexNode = billboard(u.uTaille);
  const c = uv().mul(2).sub(1), r = length(c);
  const x = r.sub(u.uProg).div(u.uLargeur);
  const anneau = exp(x.mul(x).negate()).mul(float(1).sub(smoothstep(0.85, 1.0, r)));
  const dd = c.div(max(r, 0.0001));
  m.colorNode = vec4(dd.mul(anneau).mul(u.uForce).mul(float(1).sub(u.uProg.mul(0.6))), 0, 1);
  m.userData.u = u; return m;
}
function materiauChaleur() {
  const u = { uForce: uniform(0), uTaille: uniform(0.25) };
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false });
  m.vertexNode = billboard(u.uTaille);
  const c = uv().mul(2).sub(1);
  const mk = float(1).sub(smoothstep(0.2, 1.0, length(c)));
  const n = texture(partage.bruit.value, uv().mul(0.7).add(vec2(0, time.mul(-0.9)))).rg.sub(0.5);
  m.colorNode = vec4(n.mul(mk).mul(u.uForce), 0, 1);
  m.userData.u = u; return m;
}

export class Distorsions {
  constructor(sceneDist) {
    this.scene = sceneDist; this.ondes = []; this.pool = [];
    this.geo = new THREE.PlaneGeometry(2, 2);
    // brume de chaleur : quelques sprites qui suivent la lame
    this.chaleur = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(this.geo, materiauChaleur());
      m.layers.set(COUCHE_DISTORSION); m.frustumCulled = false; sceneDist.add(m); this.chaleur.push(m);
    }
  }
  onde(pos, rayon = 2.5, force = 1, duree = 0.45, largeur = 0.12) {
    const mat = this.pool.pop() || materiauOnde();
    mat.userData.u.uProg.value = 0; mat.userData.u.uForce.value = force; mat.userData.u.uLargeur.value = largeur; mat.userData.u.uTaille.value = rayon;
    const m = new THREE.Mesh(this.geo, mat);
    m.position.copy(pos); m.layers.set(COUCHE_DISTORSION); m.frustumCulled = false;
    this.scene.add(m); this.ondes.push({ m, t: 0, duree });
  }
  /** points = positions monde le long de la lame ; force 0..1 */
  brume(points, force) {
    for (let i = 0; i < this.chaleur.length; i++) {
      const m = this.chaleur[i]; const p = points[Math.min(i, points.length - 1)];
      m.position.copy(p); m.position.y += 0.08;
      m.material.userData.u.uForce.value = force * 0.55; m.material.userData.u.uTaille.value = 0.22 + force * 0.18;
      m.visible = force > 0.05;
    }
  }
  maj(dt) {
    for (let i = this.ondes.length - 1; i >= 0; i--) {
      const o = this.ondes[i]; o.t += dt; const k = o.t / o.duree;
      const u = o.m.material.userData.u;
      if (k >= 1) { this.scene.remove(o.m); this.pool.push(o.m.material); this.ondes.splice(i, 1); continue; }
      u.uProg.value = 1 - Math.pow(1 - k, 2.2);
      u.uForce.value *= 0.985;
    }
  }
}

// ============================================================ marques au sol (fissures incandescentes, brûlures)
function canvasFissures(graine) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'); const r = rng(graine);
  ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
  const branche = (x, y, a, l, w, prof) => {
    if (prof > 4 || l < 4) return;
    let px = x, py = y;
    const seg = Math.max(3, Math.floor(l / 10));
    for (let i = 0; i < seg; i++) {
      a += (r() - 0.5) * 0.7;
      const nx = px + Math.cos(a) * l / seg, ny = py + Math.sin(a) * l / seg;
      ctx.lineWidth = Math.max(0.6, w * (1 - i / seg * 0.6));
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
      px = nx; py = ny;
      if (r() < 0.22) branche(px, py, a + (r() - 0.5) * 1.6, l * 0.45, w * 0.6, prof + 1);
    }
  };
  const nb = 7 + Math.floor(r() * 5);
  for (let i = 0; i < nb; i++) branche(N / 2, N / 2, (i / nb) * Math.PI * 2 + r() * 0.5, N * (0.3 + r() * 0.18), 3.2, 0);
  const g = ctx.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N * 0.16);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(N / 2, N / 2, N * 0.16, 0, 7); ctx.fill();
  return c;
}
function canvasBrulure() {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(0.55, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.3})`; const a = Math.random() * 6.28, d = Math.random() * N * 0.45; ctx.fillRect(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, 2, 2); }
  return c;
}

/**
 * Marques au sol peintes directement dans le matériau du sol (deux textures dynamiques) :
 * R de « brulure » = suie persistante, R de « lueur » = fissures incandescentes qui refroidissent.
 * Aucun quad transparent : rien ne perturbe les reflets SSR ni l'occlusion.
 */
export class Marques {
  constructor() {
    this.N = 1024; this.taille = 52;
    const mk = (N) => { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, N, N); return { c, x }; };
    // suie fine (fissures nettes) ; lueur en demi-définition (elle est floue de toute façon) : 4× moins d'octets à envoyer
    this.suie = mk(this.N); this.lueur = mk(this.N / 2);
    this.tLueur = 0; this.tEnvoiSuie = 0; this.suieSale = false;
    // halos colorés de la Rosace (basse définition, couleur linéaire)
    { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256); this.rosace = { c, x }; }
    this.texRosace = new THREE.CanvasTexture(this.rosace.c); this.texRosace.colorSpace = THREE.NoColorSpace; this.texRosace.wrapS = this.texRosace.wrapT = THREE.ClampToEdgeWrapping;
    this.texSuie = new THREE.CanvasTexture(this.suie.c); this.texLueur = new THREE.CanvasTexture(this.lueur.c);
    // textures repeintes en jeu : sans mipmaps (sinon chaque envoi régénère toute la pyramide sur la carte graphique)
    for (const t of [this.texSuie, this.texLueur, this.texRosace]) { t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; }
    this.boite = new THREE.Vector4(-this.taille / 2, -this.taille / 2, this.taille, this.taille);
    this.couleur = uniform(new THREE.Color(1, 0.4, 0.1));
    this.motifs = [canvasFissures(3), canvasFissures(17), canvasFissures(41)];
    this.brulure = canvasBrulure();
    this.actives = []; this.n = 0; this.salie = false;
    partage.marques = this;
  }
  _px(x, z, N = this.N) { return [(x - this.boite.x) / this.boite.z * N, (1 - (z - this.boite.y) / this.boite.w) * N]; }
  _dessiner(ctx, img, x, z, taille, rot, alpha, mode = 'source-over') {
    const N = ctx.canvas.width;
    const [px, py] = this._px(x, z, N); const s = taille / this.taille * N;
    ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = mode; ctx.translate(px, py); ctx.rotate(rot); ctx.drawImage(img, -s / 2, -s / 2, s, s); ctx.restore();
  }
  fissure(pos, taille = 3, chaleur = 1, duree = 4) {
    const motif = this.motifs[this.n++ % 3], rot = Math.random() * 6.28;
    this._dessiner(this.suie.x, this.brulure, pos.x, pos.z, taille * 0.9, Math.random() * 6.28, 0.7, 'lighter');
    this._dessiner(this.suie.x, motif, pos.x, pos.z, taille, rot, 0.35, 'lighter');
    this.suieSale = true; // envoi groupé dans maj()
    this.actives.push({ x: pos.x, z: pos.z, taille, rot, motif, t: 0, duree, chaleur });
    if (this.actives.length > 28) this.actives.shift();
    this.couleur.value.copy(corpsNoir(1200 + chaleur * 2200));
  }
  maj(dt) {
    // la suie s'estompe lentement (≈ 2 minutes)
    this.tSuie = (this.tSuie || 0) + dt;
    if (this.tSuie > 4) { this.tSuie = 0; const x = this.suie.x; x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.065; x.fillStyle = '#000'; x.fillRect(0, 0, this.N, this.N); x.globalAlpha = 1; this.suieSale = true; }
    // la suie part vers la carte graphique au plus 8 fois par seconde (une image = 4 Mo)
    this.tEnvoiSuie += dt;
    if (this.suieSale && this.tEnvoiSuie > 0.12) { this.tEnvoiSuie = 0; this.suieSale = false; this.texSuie.needsUpdate = true; }
    for (const m of this.actives) m.t += dt;
    if (!this.actives.length && !this.salie) return;
    // fissures incandescentes : 15 mises à jour par seconde suffisent
    this.tLueur += dt; if (this.tLueur < 1 / 15) return; this.tLueur = 0;
    const x = this.lueur.x, NL = this.lueur.c.width;
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, NL, NL);
    for (let i = this.actives.length - 1; i >= 0; i--) {
      const m = this.actives[i];
      const k = Math.max(0, 1 - m.t / m.duree) * m.chaleur;
      if (k <= 0) { this.actives.splice(i, 1); continue; }
      this._dessiner(x, m.motif, m.x, m.z, m.taille, m.rot, Math.min(1, k * k), 'lighter');
    }
    this.texLueur.needsUpdate = true;
    this.salie = this.actives.length > 0;
  }
  vider() {
    for (const c of [this.suie, this.lueur]) { c.x.globalCompositeOperation = 'source-over'; c.x.globalAlpha = 1; c.x.fillStyle = '#000'; c.x.fillRect(0, 0, c.c.width, c.c.width); }
    this.texSuie.needsUpdate = this.texLueur.needsUpdate = true; this.actives = []; this.salie = false;
  }
}

// ============================================================ lumières d'impact (nombre fixe : pas de recompilation)
export class LumieresImpact {
  constructor(scene, n = 3) {
    this.l = [];
    for (let i = 0; i < n; i++) { const p = new THREE.PointLight(0xffaa66, 0, 9, 2); scene.add(p); this.l.push({ p, t: 0, duree: 1, i0: 0 }); }
    this.k = 0;
  }
  flash(pos, couleur, intensite = 40, duree = 0.25, portee = 9) {
    const o = this.l[this.k++ % this.l.length];
    o.p.position.copy(pos); o.p.color.copy(couleur); o.p.distance = portee; o.i0 = intensite; o.t = 0; o.duree = duree;
  }
  maj(dt) { for (const o of this.l) { o.t += dt; const k = Math.min(1, o.t / o.duree); o.p.intensity = o.i0 * Math.pow(1 - k, 2); } }
}

// ============================================================ fantômes (rémanences d'esquive / ruée)
const poolFantomes = [];
function matFantome(couleur) {
  const m = poolFantomes.pop() || (() => {
    const u = { uCouleur: uniform(new THREE.Color()), uAlpha: uniform(1) };
    const mm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const f = pow(float(1).sub(abs(dot(normalView, positionViewDirection))), 2.2);
    mm.colorNode = vec4(u.uCouleur.mul(f.mul(1.6).add(0.15)).mul(u.uAlpha), 1);
    mm.mrtNode = MRT_NEUTRE();
    mm.userData.u = u; return mm;
  })();
  m.userData.u.uCouleur.value.copy(couleur); m.userData.u.uAlpha.value = 1;
  return m;
}
export class Fantomes {
  constructor(scene) { this.scene = scene; this.liste = []; }
  /** Copie figée de l'objet (ses maillages) dans sa pose actuelle. */
  capturer(objet, couleur = new THREE.Color(0.4, 0.6, 1.0), duree = 0.35) {
    const g = new THREE.Group(); const mat = matFantome(couleur.clone());
    objet.updateMatrixWorld(true);
    objet.traverse((o) => {
      if (!o.isMesh || !o.visible || o.material.side === THREE.BackSide) return;
      const m = new THREE.Mesh(o.geometry, mat); o.matrixWorld.decompose(m.position, m.quaternion, m.scale); g.add(m);
    });
    this.scene.add(g); this.liste.push({ g, mat, t: 0, duree });
  }
  maj(dt) {
    for (let i = this.liste.length - 1; i >= 0; i--) {
      const o = this.liste[i]; o.t += dt; const k = o.t / o.duree;
      if (k >= 1) { this.scene.remove(o.g); poolFantomes.push(o.mat); this.liste.splice(i, 1); continue; }
      o.mat.userData.u.uAlpha.value = Math.pow(1 - k, 1.5);
    }
  }
}
