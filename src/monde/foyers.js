// Foyers : torches, bougies, lanternes, braseros, creusets…
// Toutes les sources ont une flamme (sprite animé en TSL) et un halo peint dans le sol ; seules les plus proches
// de la caméra reçoivent une vraie lumière, tirée d'un lot FIXE de lumières ponctuelles (changer le nombre de
// lumières recompilerait tous les shaders). Une lumière ne change de source qu'après s'être éteinte en fondu.
import * as THREE from 'three';
import { uniform, uv, vec2, vec3, vec4, float, sin, smoothstep, mix, time, texture } from 'three/tsl';
import { MRT_NEUTRE } from '../rendu/rendu.js';
import { partage } from '../rendu/materiaux.js';
import { alea } from '../moteur/outils.js';

const NOIR = new THREE.Color(0, 0, 0);
let _matFlamme = null;

/** Flamme : un seul matériau pour toutes, couleur / phase / intensité par objet. */
export function materiauFlamme() {
  if (_matFlamme) return _matFlamme;
  const coul = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object.userData.couleurFlamme || NOIR);
  const phase = uniform(0).onObjectUpdate(({ object }) => object.userData.phase || 0);
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const u = uv();
  const t = time.mul(1.6).add(phase);
  const n = texture(partage.bruit.value, vec2(u.x.mul(0.55).add(phase.mul(0.37)), u.y.mul(0.8).sub(t.mul(0.85)))).r;
  const y = u.y;
  const ondule = sin(y.mul(7).sub(t.mul(4.2))).mul(0.07).mul(y);
  const x = u.x.sub(0.5).add(ondule).add(n.sub(0.5).mul(0.3).mul(y));
  const larg = float(1).sub(y).pow(0.62).mul(0.4).mul(n.mul(0.5).add(0.75)).add(0.015);
  const forme = smoothstep(larg, larg.mul(0.3), x.abs()).mul(smoothstep(0, 0.09, y)).mul(smoothstep(1, 0.45, y));
  const coeur = smoothstep(larg.mul(0.75), 0, x.abs()).mul(smoothstep(0.7, 0.05, y));
  const col = mix(coul, coul.add(vec3(0.9, 0.75, 0.5)).mul(1.4), coeur);
  m.colorNode = vec4(col.mul(forme).mul(7), 1);
  m.mrtNode = MRT_NEUTRE();
  _matFlamme = m;
  return m;
}

export function flamme(couleur, largeur = 0.22, hauteur = 0.5) {
  const s = new THREE.Sprite(materiauFlamme());
  s.center.set(0.5, 0.06);
  s.scale.set(largeur, hauteur, 1);
  s.userData.couleurFlamme = new THREE.Color(couleur);
  s.userData.phase = Math.random() * 50;
  s.renderOrder = 36;
  return s;
}

/**
 * Gestionnaire des foyers d'une arène.
 * source = { p: Vector3 (position de la lumière), couleur, base (intensité), portee, halo: { r, force }, braises: bool, vacille }
 */
export class Foyers {
  constructor(rendu) {
    this.rendu = rendu;
    this.lots = rendu.lumieresFoyers.map((l) => ({ l, source: null, k: 0 }));
    this.sources = [];
    this.t = 0;
  }
  vider() { this.sources = []; for (const s of this.lots) { s.source = null; s.k = 0; s.l.intensity = 0; } partage.halosFixes = []; partage.halosVersion = (partage.halosVersion || 0) + 1; }
  ajouter(source) {
    source.couleur = new THREE.Color(source.couleur);
    source.vacille = source.vacille ?? 1;
    source.graine = Math.random() * 100;
    this.sources.push(source);
    if (source.halo) {
      partage.halosFixes = partage.halosFixes || [];
      partage.halosFixes.push({ x: source.p.x, z: source.p.z, r: source.halo.r, force: source.halo.force, couleur: source.couleur });
      partage.halosVersion = (partage.halosVersion || 0) + 1;
    }
    return source;
  }

  maj(dt, particules) {
    this.t += dt;
    const cam = this.rendu.camera.position;
    const n = this.lots.length;
    // les n sources les plus proches de la caméra (pondérées par leur force)
    for (const s of this.sources) s.d = s.p.distanceTo(cam) / Math.sqrt(s.base / 6);
    const proches = this.sources.slice().sort((a, b) => a.d - b.d).slice(0, n);
    const voulues = new Set(proches);
    const libres = proches.filter((s) => !this.lots.some((x) => x.source === s));
    for (const lot of this.lots) {
      if (lot.source && voulues.has(lot.source)) lot.k = Math.min(1, lot.k + dt * 2.5);
      else {
        lot.k = Math.max(0, lot.k - dt * 2.5);
        if (lot.k <= 0.01) { lot.source = libres.shift() || null; lot.k = 0; }
      }
      const s = lot.source;
      if (!s) { lot.l.intensity = 0; continue; }
      const f = 1 - s.vacille * (0.16 * (0.5 + 0.5 * Math.sin(this.t * 13 + s.graine) * Math.sin(this.t * 7.3 + s.graine * 2)) + Math.random() * 0.06);
      lot.l.position.copy(s.p);
      lot.l.color.copy(s.couleur);
      lot.l.distance = s.portee;
      lot.l.intensity = s.base * f * lot.k;
    }
    // escarbilles des foyers proches
    if (particules) for (const s of proches) {
      if (!s.braises || s.d > 14) continue;
      s.acc = (s.acc || 0) + dt * (s.braises === 'fort' ? 10 : 2.5);
      while (s.acc > 1) {
        s.acc -= 1;
        particules.lum.emettre({ x: s.p.x + alea(-0.06, 0.06), y: s.p.y + 0.12, z: s.p.z + alea(-0.06, 0.06), vx: alea(-0.25, 0.25), vy: alea(0.6, 1.6), vz: alea(-0.25, 0.25), vie: alea(0.5, 1.3), taille: alea(0.008, 0.016), etire: 0.01, turb: 6, frottement: 1, chaud: alea(0.5, 0.8), intensite: alea(4, 9) });
      }
    }
  }
}
