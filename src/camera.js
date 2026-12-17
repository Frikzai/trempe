// Caméra à la troisième personne : épaule droite, souris/stick, verrouillage de cible,
// secousses par trauma (bruit), coups de zoom, recul, évitement des murs.
import * as THREE from 'three';
import { clamp, damp, dampAngle, bruit1, wrap } from './moteur/outils.js';

const _v = new THREE.Vector3(), _f = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.cam = camera;
    this.yaw = Math.PI; this.pitch = 0.32;
    this.dist = 4.6; this.distActuelle = 4.6;
    this.focus = new THREE.Vector3(0, 1.5, 0);
    this.fovBase = 62;
    this.t = 0;
    this.inversionY = false;
  }
  placerDerriere(joueur) { this.yaw = joueur.cap; this.focus.copy(joueur.pos).setY(1.5); }

  maj(dt, joueur, E, juice, arene) {
    this.t += dt;
    const sens = this.inversionY ? -1 : 1;
    this.yaw -= E.axeCam.x;
    this.pitch = clamp(this.pitch + E.axeCam.y * sens, -0.35, 1.05);
    // verrouillage : la caméra cadre le joueur et la cible
    const c = joueur.cible;
    if (c && c.vivant) {
      const voulu = Math.atan2(c.pos.x - joueur.pos.x, c.pos.z - joueur.pos.z);
      this.yaw = dampAngle(this.yaw, voulu, 5, dt);
      this.pitch = damp(this.pitch, 0.28, 3, dt);
    }
    const vit = Math.hypot(joueur.vel.x, joueur.vel.z);
    // focus
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const droite = _v.set(-fz, 0, fx);
    const cible = _f.copy(joueur.pos).setY(1.55).addScaledVector(droite, 0.55);
    if (c && c.vivant) cible.lerp(_v.copy(c.pos).setY(1.3), 0.18);
    this.focus.x = damp(this.focus.x, cible.x, 14, dt);
    this.focus.y = damp(this.focus.y, cible.y, 8, dt);
    this.focus.z = damp(this.focus.z, cible.z, 14, dt);
    // distance : recule un peu en course, avance en charge
    const voulue = this.dist + (vit > 4 ? 0.35 : 0) - (joueur.maintien ? 0.8 : 0) + juice.recul.x;
    this.distActuelle = damp(this.distActuelle, voulue, 5, dt);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const pos = new THREE.Vector3(this.focus.x - fx * cp * this.distActuelle, this.focus.y + sp * this.distActuelle, this.focus.z - fz * cp * this.distActuelle);
    // murs : rester dans la rotonde
    if (arene) {
      const r = Math.hypot(pos.x, pos.z), R = arene.rayonPiliers + 0.8;
      if (r > R) { const k = R / r; pos.x *= k; pos.z *= k; }
      pos.y = Math.max(0.35, pos.y);
    }
    // secousse
    const s = juice.trauma * juice.trauma;
    const n = this.t * 28;
    const off = _v.set(bruit1(n) * 0.32 * s + juice.directionSecousse[0] * s * 0.1, bruit1(n + 37) * 0.26 * s + juice.directionSecousse[1] * s * 0.1, bruit1(n + 91) * 0.2 * s);
    this.cam.position.copy(pos);
    this.cam.lookAt(this.focus);
    this.cam.translateX(off.x); this.cam.translateY(off.y); this.cam.translateZ(off.z);
    this.cam.rotateZ(bruit1(n + 151) * 0.05 * s);
    const fov = this.fovBase + juice.fov.x + (vit > 4.5 ? 4 : 0);
    if (Math.abs(this.cam.fov - fov) > 0.01) { this.cam.fov = damp(this.cam.fov, fov, 20, dt); this.cam.updateProjectionMatrix(); }
  }

  /** Yaw de déplacement (direction avant de la caméra au sol). */
  get cap() { return this.yaw; }
}
