// Particules instanciées (CPU → GPU) : étincelles étirées selon la vitesse, braises, cendres, vapeur, poussière,
// gouttes de métal fondu, éclaboussures. Deux systèmes : additif (lumière) et alpha (fumées).
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec4, uv, length, max, select, cos, sin, exp, dot, clamp, floor, mod, texture, uniform, modelViewMatrix, cameraProjectionMatrix, positionGeometry, instancedDynamicBufferAttribute } from 'three/tsl';
import { MRT_NEUTRE } from './rendu.js';
import { corpsNoir, alea, clamp as borner } from '../moteur/outils.js';

// table de couleurs de corps noir (refroidissement des étincelles)
const LUT = []; for (let i = 0; i < 64; i++) { const c = corpsNoir(700 + (i / 63) * 5800); LUT.push([c.r, c.g, c.b]); }
const couleurChaude = (k) => LUT[Math.max(0, Math.min(63, Math.floor(k * 63)))];

function textureFumee() {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N * 2;
  const ctx = c.getContext('2d');
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * N, oy = Math.floor(v / 2) * N;
    const img = ctx.createImageData(N, N);
    const graines = Array.from({ length: 14 }, () => [alea(0.25, 0.75) * N, alea(0.25, 0.75) * N, alea(0.12, 0.3) * N]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let a = 0;
      for (const [gx, gy, r] of graines) { const d = Math.hypot(x - gx, y - gy) / r; a += Math.max(0, 1 - d * d) * 0.35; }
      const bord = Math.max(0, 1 - Math.hypot(x - N / 2, y - N / 2) / (N * 0.5));
      a = Math.min(1, a) * Math.pow(bord, 0.8) * (0.75 + Math.random() * 0.25);
      const i = (y * N + x) * 4; const l = 200 + a * 55;
      img.data[i] = l; img.data[i + 1] = l; img.data[i + 2] = l; img.data[i + 3] = a * 255;
    }
    ctx.putImageData(img, ox, oy);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Matériaux TSL : billboard étiré selon la vitesse (étincelles) ou tourné (fumées), calculé dans le vertex.
function materiau(mode, attrs, tFumee) {
  const iPos = instancedDynamicBufferAttribute(attrs.pos, 'vec3');
  const iVel = instancedDynamicBufferAttribute(attrs.vel, 'vec3');
  const iCol = instancedDynamicBufferAttribute(attrs.col, 'vec4');
  const iTai = instancedDynamicBufferAttribute(attrs.tai, 'vec4');
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: mode !== 'add',
    blending: mode === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending });
  m.vertexNode = Fn(() => {
    const mv = modelViewMatrix.mul(vec4(iPos, 1)).toVar();
    const q = positionGeometry.xy;
    const t = iTai.x;
    const vv = modelViewMatrix.mul(vec4(iVel, 0)).xy;
    const l = length(vv);
    const ax = select(l.greaterThan(0.0001), vv.div(max(l, 0.0001)), vec2(1, 0));
    const ay = vec2(ax.y.negate(), ax.x);
    const longueur = t.add(l.mul(iTai.y));
    const offS = ax.mul(q.x.mul(longueur)).add(ay.mul(q.y.mul(t)));
    const c = cos(iTai.z), sn = sin(iTai.z);
    const offR = vec2(c.mul(q.x).sub(sn.mul(q.y)), sn.mul(q.x).add(c.mul(q.y))).mul(t);
    const off = select(iTai.y.greaterThan(0), offS, offR);
    return cameraProjectionMatrix.mul(vec4(mv.xy.add(off), mv.z, mv.w));
  })();
  if (mode === 'add') {
    const p = uv().mul(2).sub(1);
    const coeur = exp(dot(p, p).mul(-7));
    const a = clamp(coeur.mul(1.3).sub(0.02), 0, 1);
    m.colorNode = vec4(iCol.rgb.mul(a).mul(iCol.a), 1);
  } else {
    const v = floor(iTai.w.mul(4));
    const uvA = uv().mul(0.5).add(vec2(mod(v, 2), floor(v.div(2))).mul(0.5));
    const t = texture(tFumee, uvA);
    m.userData.uLumiere = uniform(new THREE.Color(0.35, 0.38, 0.45));
    m.userData.uAmbiance = uniform(new THREE.Color(0, 0, 0));
    m.colorNode = vec4(iCol.rgb.mul(t.r.mul(0.4).add(0.6)).mul(m.userData.uLumiere).add(m.userData.uAmbiance), t.a.mul(iCol.a));
  }
  m.mrtNode = MRT_NEUTRE();
  return m;
}

class Systeme {
  constructor(max, mode, scene) {
    this.max = max; this.n = 0; this.mode = mode;
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aTai = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iVel', this.aVel); g.setAttribute('iCouleur', this.aCol); g.setAttribute('iTaille', this.aTai);
    g.instanceCount = 0;
    this.geo = g;
    const mat = materiau(mode, { pos: this.aPos, vel: this.aVel, col: this.aCol, tai: this.aTai }, mode === 'add' ? null : textureFumee());
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = mode === 'add' ? 20 : 10;
    scene.add(this.mesh);
    // état CPU
    this.p = []; // particules actives (objets réutilisés)
    this.libres = [];
  }
  emettre(o) {
    if (this.p.length >= this.max) return null;
    const q = this.libres.pop() || {};
    q.x = o.x; q.y = o.y; q.z = o.z;
    q.vx = o.vx || 0; q.vy = o.vy || 0; q.vz = o.vz || 0;
    q.age = 0; q.vie = o.vie || 1;
    q.t0 = o.taille || 0.05; q.t1 = o.tailleFin ?? q.t0;
    q.etire = o.etire || 0; q.rot = o.rot ?? alea(0, 6.28); q.vrot = o.vrot || 0;
    q.g = o.gravite ?? 0; q.frott = o.frottement ?? 0; q.rebond = o.rebond ?? -1;
    q.r = o.r ?? 1; q.gg = o.g ?? 1; q.b = o.b ?? 1; q.i = o.intensite ?? 1;
    q.a0 = o.alpha ?? 1; q.chaud = o.chaud || 0; q.fondu = o.fondu ?? 1;
    q.variante = o.variante ?? Math.random();
    q.monte = o.monte || 0; q.turb = o.turb || 0; q.surSol = o.surSol || null;
    q.fadeIn = o.fadeIn || 0;
    this.p.push(q);
    return q;
  }
  maj(dt, solY) {
    const P = this.p;
    let w = 0;
    for (let k = 0; k < P.length; k++) {
      const q = P[k];
      q.age += dt;
      if (q.age >= q.vie) { this.libres.push(q); continue; }
      q.vy -= q.g * dt;
      if (q.monte) q.vy += q.monte * dt;
      if (q.turb) { q.vx += (Math.random() - 0.5) * q.turb * dt; q.vz += (Math.random() - 0.5) * q.turb * dt; }
      const f = Math.exp(-q.frott * dt); q.vx *= f; q.vy *= f; q.vz *= f;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      q.rot += q.vrot * dt;
      if (q.rebond >= 0 && q.y < solY) {
        q.y = solY; q.vy = -q.vy * q.rebond; q.vx *= 0.6; q.vz *= 0.6;
        if (q.surSol) { const cb = q.surSol; q.surSol = null; cb(q); }
      }
      P[w++] = q;
    }
    P.length = w;
    const pos = this.aPos.array, vel = this.aVel.array, col = this.aCol.array, tai = this.aTai.array;
    for (let k = 0; k < w; k++) {
      const q = P[k], u = q.age / q.vie;
      pos[k * 3] = q.x; pos[k * 3 + 1] = q.y; pos[k * 3 + 2] = q.z;
      vel[k * 3] = q.vx; vel[k * 3 + 1] = q.vy; vel[k * 3 + 2] = q.vz;
      let r = q.r, g = q.gg, b = q.b;
      if (q.chaud) { const c = couleurChaude(q.chaud * (1 - u * 0.85)); r = c[0]; g = c[1]; b = c[2]; }
      let a = q.a0 * (q.fondu ? 1 - Math.pow(u, 1.6) : 1);
      if (q.fadeIn) a *= Math.min(1, q.age / q.fadeIn);
      col[k * 4] = r * q.i; col[k * 4 + 1] = g * q.i; col[k * 4 + 2] = b * q.i; col[k * 4 + 3] = a;
      tai[k * 4] = q.t0 + (q.t1 - q.t0) * u; tai[k * 4 + 1] = q.etire; tai[k * 4 + 2] = q.rot; tai[k * 4 + 3] = q.variante;
    }
    this.geo.instanceCount = w;
    if (w) {
      this.aPos.addUpdateRange(0, w * 3); this.aVel.addUpdateRange(0, w * 3); this.aCol.addUpdateRange(0, w * 4); this.aTai.addUpdateRange(0, w * 4);
      this.aPos.needsUpdate = this.aVel.needsUpdate = this.aCol.needsUpdate = this.aTai.needsUpdate = true;
    }
  }
  vider() { for (const q of this.p) this.libres.push(q); this.p.length = 0; this.geo.instanceCount = 0; }
}

/** Façade : émetteurs « métier » du jeu. */
export class Particules {
  constructor(scene) {
    this.lum = new Systeme(7000, 'add', scene);
    this.fum = new Systeme(2200, 'alpha', scene);
    this.solY = 0;
    this.eauA = null; // (x, z) -> profondeur de flaque, pour les éclaboussures
  }
  maj(dt) { this.lum.maj(dt, this.solY + 0.01); this.fum.maj(dt, this.solY); }
  vider() { this.lum.vider(); this.fum.vider(); }

  /** Gerbe d'étincelles de métal frappé. dir = normale de l'impact. */
  etincelles(p, dir, n = 30, vitesse = 9, chaleur = 1, cone = 0.9) {
    for (let i = 0; i < n; i++) {
      const v = vitesse * alea(0.35, 1.25);
      const dx = dir.x + alea(-cone, cone), dy = dir.y + alea(-cone * 0.6, cone) + 0.35, dz = dir.z + alea(-cone, cone);
      const l = Math.hypot(dx, dy, dz) || 1;
      this.lum.emettre({ x: p.x, y: p.y, z: p.z, vx: dx / l * v, vy: dy / l * v, vz: dz / l * v, vie: alea(0.25, 0.9),
        taille: alea(0.008, 0.02), etire: alea(0.03, 0.055), gravite: 14, frottement: 1.6, rebond: 0.35,
        chaud: borner(chaleur * alea(0.7, 1), 0.2, 1), intensite: alea(6, 18), fondu: 1,
        surSol: Math.random() < 0.15 ? (q) => this._mini(q) : null });
    }
  }
  _mini(q) { for (let i = 0; i < 3; i++) this.lum.emettre({ x: q.x, y: q.y + 0.01, z: q.z, vx: alea(-2, 2), vy: alea(1, 3), vz: alea(-2, 2), vie: alea(0.1, 0.3), taille: 0.008, etire: 0.03, gravite: 12, chaud: 0.6, intensite: 8 }); }

  /** Braises flottantes qui montent en tourbillonnant. */
  braises(p, n = 12, rayon = 0.3, force = 1) {
    for (let i = 0; i < n; i++) {
      this.lum.emettre({ x: p.x + alea(-rayon, rayon), y: p.y + alea(-rayon, rayon), z: p.z + alea(-rayon, rayon),
        vx: alea(-1, 1) * force, vy: alea(0.5, 2.5) * force, vz: alea(-1, 1) * force, vie: alea(0.8, 2.2), taille: alea(0.012, 0.03),
        etire: 0.012, gravite: -0.4, frottement: 1.2, turb: 9, chaud: alea(0.35, 0.75), intensite: alea(4, 12) });
    }
  }
  /** Cendre sombre éjectée des fêlures (le « sang » des armures). */
  cendres(p, dir, n = 14, vitesse = 3) {
    for (let i = 0; i < n; i++) {
      const v = vitesse * alea(0.3, 1);
      this.fum.emettre({ x: p.x, y: p.y, z: p.z, vx: (dir.x + alea(-0.6, 0.6)) * v, vy: (dir.y + alea(0, 0.8)) * v, vz: (dir.z + alea(-0.6, 0.6)) * v,
        vie: alea(0.6, 1.4), taille: alea(0.08, 0.16), tailleFin: alea(0.3, 0.6), gravite: -0.3, frottement: 3, r: 0.05, g: 0.045, b: 0.04, alpha: 0.75, vrot: alea(-1, 1) });
    }
  }
  /** Vapeur : nuage blanc-gris qui gonfle et monte. */
  vapeur(p, n = 10, rayon = 0.4, vitesse = 1.5, taille = 0.5, teinte = 1) {
    for (let i = 0; i < n; i++) {
      const a = alea(0, 6.28), r = alea(0, rayon);
      this.fum.emettre({ x: p.x + Math.cos(a) * r, y: p.y + alea(0, 0.2), z: p.z + Math.sin(a) * r,
        vx: Math.cos(a) * vitesse * alea(0.3, 1), vy: alea(0.4, 1.6) * vitesse * 0.6, vz: Math.sin(a) * vitesse * alea(0.3, 1),
        vie: alea(1.2, 2.6), taille: taille * alea(0.5, 1), tailleFin: taille * alea(2, 3.5), frottement: 2.2, monte: 0.6,
        r: 0.55 * teinte, g: 0.58 * teinte, b: 0.62 * teinte, alpha: alea(0.25, 0.5), vrot: alea(-0.6, 0.6), fadeIn: 0.08 });
    }
  }
  /** Petite fumée de grésillement (pluie sur la lame chaude). */
  gresille(p, n = 1) {
    for (let i = 0; i < n; i++) this.fum.emettre({ x: p.x + alea(-0.03, 0.03), y: p.y, z: p.z + alea(-0.03, 0.03), vx: alea(-0.2, 0.2), vy: alea(0.4, 0.9), vz: alea(-0.2, 0.2),
      vie: alea(0.5, 0.9), taille: 0.04, tailleFin: alea(0.18, 0.3), frottement: 1.5, r: 0.6, g: 0.6, b: 0.62, alpha: 0.22, fadeIn: 0.05 });
  }
  poussiere(p, n = 12, rayon = 0.5, vitesse = 2) {
    for (let i = 0; i < n; i++) {
      const a = alea(0, 6.28);
      this.fum.emettre({ x: p.x + Math.cos(a) * rayon * alea(0, 1), y: p.y + 0.05, z: p.z + Math.sin(a) * rayon * alea(0, 1),
        vx: Math.cos(a) * vitesse * alea(0.5, 1.2), vy: alea(0.3, 1.4), vz: Math.sin(a) * vitesse * alea(0.5, 1.2), vie: alea(0.8, 1.8),
        taille: alea(0.15, 0.3), tailleFin: alea(0.6, 1.1), frottement: 3.2, gravite: 0.2, r: 0.16, g: 0.15, b: 0.14, alpha: 0.45 });
    }
  }
  /** Éclaboussure d'eau (pas dans une flaque, impact, trempe). */
  eclabousse(p, n = 16, force = 3) {
    for (let i = 0; i < n; i++) {
      const a = alea(0, 6.28), v = force * alea(0.3, 1);
      this.fum.emettre({ x: p.x, y: p.y + 0.02, z: p.z, vx: Math.cos(a) * v * 0.5, vy: alea(1, 2.2) * force * 0.6, vz: Math.sin(a) * v * 0.5,
        vie: alea(0.35, 0.7), taille: alea(0.025, 0.05), tailleFin: 0.02, gravite: 12, rebond: 0, r: 0.75, g: 0.8, b: 0.85, alpha: 0.7, variante: 0.1 });
    }
  }
  /** Goutte de métal fondu qui tombe de la lame et grésille au sol. */
  goutteFondue(p) {
    this.lum.emettre({ x: p.x, y: p.y, z: p.z, vx: alea(-0.3, 0.3), vy: alea(-0.5, 0.3), vz: alea(-0.3, 0.3), vie: 1.6, taille: 0.018, etire: 0.02,
      gravite: 9.8, rebond: 0.1, chaud: 0.85, intensite: 14, fondu: 0,
      surSol: (q) => { this.gresille(q, 2); q.vie = q.age + 0.5; q.vx = q.vz = 0; q.fondu = 1; } });
  }
  /** Ruée de flammes de la traînée blanche (palier Blanche). */
  flammeche(p, v) {
    this.lum.emettre({ x: p.x, y: p.y, z: p.z, vx: v.x * 0.2 + alea(-0.4, 0.4), vy: alea(0.5, 1.5), vz: v.z * 0.2 + alea(-0.4, 0.4), vie: alea(0.2, 0.45),
      taille: alea(0.04, 0.09), tailleFin: 0.01, frottement: 2, turb: 6, chaud: alea(0.55, 0.85), intensite: alea(3, 7) });
  }
}
