// Éclatement et effondrement des armures avec Rapier : chaque pièce devient un corps rigide qui rebondit,
// roule et s'empile ; les acteurs (joueur, armures) sont des capsules cinématiques qui bousculent les débris.
// En éclatement, les pièces et les petits éclats sont des projectiles qui fêlent les voisins (réactions en chaîne).
// Les débris tièdes restent au sol ; trop nombreux et trop proches, ils fusionnent en Amalgame.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { kit } from '../acteurs/kit.js';
import { alea, sat } from '../moteur/outils.js';

let pret = false;
export async function initPhysique() { if (!pret) { await RAPIER.init(); pret = true; } }

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _b = new THREE.Box3(), _m = new THREE.Matrix4();

export class Eclats {
  constructor(jeu) {
    this.jeu = jeu; this.debris = []; this.max = 240;
    this.monde = new RAPIER.World({ x: 0, y: -19, z: 0 });
    this.monde.timestep = 1 / 60;
    this.sol = this.monde.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0).setFriction(0.8));
    this.murs = [];
    this.acteurs = new Map();
    this.rayonMurs = 0;
    this.consumes = [];
  }

  /** Mur circulaire de l'arène (anneau de boîtes). */
  murs_(rayon) {
    if (Math.abs(rayon - this.rayonMurs) < 0.01) return;
    for (const c of this.murs) this.monde.removeCollider(c, false);
    this.murs = [];
    const n = 36;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, l = 2 * rayon * Math.sin(Math.PI / n) + 0.3;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2);
      this.murs.push(this.monde.createCollider(RAPIER.ColliderDesc.cuboid(l / 2, 3, 0.4).setTranslation(Math.cos(a) * (rayon + 0.4), 3, Math.sin(a) * (rayon + 0.4)).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })));
    }
    this.rayonMurs = rayon;
  }

  /** Disperse les pièces d'une armure. explosif : éclatement (projectiles) ; dir : direction du coup ; force : m/s. */
  disperser(ennemi, dir, force, explosif) {
    const J = this.jeu, scene = J.rendu.scene;
    if (J.arene) this.murs_(J.arene.rayon + 0.6);
    const centre = _w.copy(ennemi.pos).setY(1.1 * ennemi.sq.s).clone();
    ennemi.sq.racine.updateMatrixWorld(true);
    const interieur = ennemi.sq.interieur;
    const pieces = ennemi.sq.pieces.map((p) => p.objet);
    if (ennemi.sq.armeMesh && ennemi.sq.arme.parent === ennemi.sq.racine) pieces.push(ennemi.sq.arme);
    if (ennemi.sq.bouclier) pieces.push(ennemi.sq.bouclier);
    // tout ce qui reste accroché au squelette (cloche du Bourdon, ajouts) part aussi
    const joints = new Set(Object.values(ennemi.sq.j));
    for (const jt of joints) for (const c of [...jt.children]) if (!joints.has(c) && !pieces.includes(c)) pieces.push(c);
    for (const obj of pieces) {
      if (!obj.visible) { obj.parent && obj.parent.remove(obj); continue; }
      scene.attach(obj);
      obj.getWorldPosition(_v);
      const rad = _v.clone().sub(centre); rad.y = Math.max(0, rad.y); rad.normalize();
      const v = new THREE.Vector3();
      if (explosif) { v.copy(dir).multiplyScalar(force * alea(0.4, 1.0)).addScaledVector(rad, force * alea(0.4, 0.9)); v.y += alea(3, 7); }
      else { v.copy(dir).multiplyScalar(force * alea(0.1, 0.3)).addScaledVector(rad, alea(0.3, 1.5)); v.y += alea(0, 1.5); }
      this._ajouter(obj, v, explosif ? alea(6, 18) : alea(1, 5), explosif, ennemi, interieur);
    }
    if (explosif) {
      const mat = ennemi.sq.matMetal;
      for (let i = 0; i < 22; i++) {
        const parts = kit.piece('eclat_' + (1 + (i % 8)));
        const g = new THREE.Group();
        for (const p of parts) { if (p.materiau === 'interieur') continue; const m = new THREE.Mesh(p.geometrie, mat); m.userData.ar = ennemi.sq.ar; m.castShadow = true; g.add(m); }
        g.position.copy(centre).add(_v.set(alea(-0.3, 0.3), alea(-0.4, 0.5), alea(-0.3, 0.3)));
        g.scale.setScalar(ennemi.sq.s * alea(0.8, 1.6));
        g.quaternion.setFromEuler(new THREE.Euler(alea(0, 6), alea(0, 6), alea(0, 6)));
        scene.add(g);
        const v = new THREE.Vector3(alea(-1, 1), alea(0.1, 0.9), alea(-1, 1)).normalize().multiplyScalar(force * alea(0.8, 1.6)).addScaledVector(dir, force * 0.6);
        this._ajouter(g, v, alea(12, 30), true, ennemi, null, true);
      }
    }
    // le squelette vide disparaît : plus rien ne reste debout
    if (ennemi.sq.racine.parent) ennemi.sq.racine.parent.remove(ennemi.sq.racine);
    while (this.debris.length > this.max) this._retirer(0);
  }

  _ajouter(obj, v, w, projectile, source, interieur, petit = false) {
    obj.updateMatrixWorld(true);
    // boîte locale (dans l'espace de l'objet) à partir des maillages enfants
    const boite = new THREE.Box3();
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      _m.copy(obj.matrixWorld).invert().multiply(o.matrixWorld);
      _b.copy(o.geometry.boundingBox).applyMatrix4(_m);
      boite.union(_b);
    });
    const taille = boite.getSize(new THREE.Vector3()), c = boite.getCenter(new THREE.Vector3());
    const s = obj.scale;
    const hx = Math.max(0.015, Math.abs(taille.x * s.x) / 2), hy = Math.max(0.015, Math.abs(taille.y * s.y) / 2), hz = Math.max(0.015, Math.abs(taille.z * s.z) / 2);
    const q = obj.quaternion;
    const corps = this.monde.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(obj.position.x, obj.position.y, obj.position.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinvel(v.x, v.y, v.z).setAngvel({ x: alea(-1, 1) * w, y: alea(-1, 1) * w, z: alea(-1, 1) * w })
      .setLinearDamping(0.15).setAngularDamping(0.6).setCcdEnabled(projectile));
    this.monde.createCollider(RAPIER.ColliderDesc.cuboid(hx * 0.85, hy * 0.85, hz * 0.85).setTranslation(c.x * s.x, c.y * s.y, c.z * s.z)
      .setDensity(petit ? 3 : 1.6).setFriction(0.7).setRestitution(0.22), corps);
    this.debris.push({ obj, corps, projectile: projectile ? 0.55 : 0, source, touches: new Set(), interieur, t: 0, petit, chaleur: 1, impact: 0 });
  }

  _retirer(i) {
    const d = this.debris[i];
    this.jeu.rendu.scene.remove(d.obj);
    if (d.corps) this.monde.removeRigidBody(d.corps);
    this.debris.splice(i, 1);
  }

  /** Capsules cinématiques des acteurs : elles poussent les débris. */
  _acteurs() {
    const J = this.jeu, vus = new Set();
    const liste = J.ennemis.filter((e) => e.vivant && e.etat !== 'apparition');
    if (J.joueur && !J.joueur.mort) liste.push(J.joueur);
    for (const a of liste) {
      vus.add(a);
      let c = this.acteurs.get(a);
      if (!c) {
        const s = a.sq ? a.sq.s : 1;
        c = this.monde.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(a.pos.x, 0.9 * s, a.pos.z));
        this.monde.createCollider(RAPIER.ColliderDesc.capsule(0.55 * s, (a.rayon || 0.4) * 0.9), c);
        this.acteurs.set(a, c);
      }
      c.setNextKinematicTranslation({ x: a.pos.x, y: 0.9 * (a.sq ? a.sq.s : 1) + (a.y || 0), z: a.pos.z });
    }
    for (const [a, c] of this.acteurs) if (!vus.has(a)) { this.monde.removeRigidBody(c); this.acteurs.delete(a); }
  }

  maj(dt) {
    const J = this.jeu;
    if (dt <= 0) return;
    this._acteurs();
    this.monde.timestep = dt;
    this.monde.step();
    this._majConsumes(dt);
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.t += dt;
      if (d.coule) { d.obj.position.y -= dt * 0.2; if (d.obj.position.y < -0.8) this._retirer(i); continue; }
      const t = d.corps.translation(), r = d.corps.rotation();
      const avantY = d.obj.position.y;
      d.obj.position.set(t.x, t.y, t.z); d.obj.quaternion.set(r.x, r.y, r.z, r.w);
      const lv = d.corps.linvel();
      // chocs au sol : étincelles, éclaboussures
      d.impact -= dt;
      if (lv.y > -0.5 && d.vyAvant < -3 && d.impact <= 0) {
        d.impact = 0.15;
        if (!d.petit && Math.random() < 0.6) J.particules.etincelles(d.obj.position, _w.set(0, 1, 0), 4, 3, 0.4 * d.chaleur, 0.8);
        if (J.arene && J.arene.eau(t.x, t.z) > 0.2) J.particules.eclabousse(d.obj.position, 6, 1.5);
      }
      d.vyAvant = lv.y;
      d.repos = d.corps.isSleeping() || (Math.abs(lv.x) + Math.abs(lv.y) + Math.abs(lv.z) < 0.08 && d.t > 1);
      d.tRepos = d.repos ? (d.tRepos || 0) + dt : 0;
      // fin de vie : au bout de quelques secondes au sol, la pièce se consume en cendres
      if (!d.reserve && (d.tRepos > (d.petit ? 3 : 7) || d.t > 16)) { this._consumer(d); this.debris.splice(i, 1); continue; }
      // projectiles : fêlent et blessent les voisins
      if (d.projectile > 0) {
        d.projectile -= dt;
        const p = d.obj.position;
        for (const e of J.ennemis) {
          if (!e.vivant || e === d.source || d.touches.has(e.id) || e.etat === 'apparition') continue;
          const dx = p.x - e.pos.x, dz = p.z - e.pos.z;
          if (dx * dx + dz * dz < (e.rayon + 0.2) ** 2 && p.y < e.y + e.hauteur && p.y > 0.1) {
            d.touches.add(e.id);
            J.combat.toucheEclat(e, p, _v.set(lv.x, lv.y, lv.z), d.petit);
          }
        }
      }
    }
    // Ossuaire vivant : les éclats au sol mordent les armures pendant 8 s
    const j = J.joueur;
    if (j && j.regle('ossuaireVivant')) {
      this.tOssuaire = (this.tOssuaire || 0) + dt;
      if (this.tOssuaire >= 1) {
        this.tOssuaire = 0;
        for (const e of J.ennemis) {
          if (!e.vivant || e.etat === 'apparition') continue;
          if (this.debris.some((d) => d.petit && d.t < 8 && Math.hypot(d.obj.position.x - e.pos.x, d.obj.position.z - e.pos.z) < e.rayon + 0.5)) { e.felures = Math.min(5, e.felures + 1); e.pv -= 2; e.flash = 0.3; if (e.pv <= 0) J.combat.effondrer(e, _w.set(0, 0, 0), null, j); }
        }
      }
    }
    // refroidissement de l'intérieur des pièces tombées
    const vus = new Set();
    for (const d of this.debris) {
      const m = d.interieur; if (!m || vus.has(m)) continue; vus.add(m);
      if (!m.userData.refroidi) m.userData.tMort = (m.userData.tMort || 0) + dt / 40;
      const k = sat(m.userData.tMort || 0);
      m.emissiveIntensity = m.userData.base * 2.2 * Math.max(0, 1 - k * 1.8);
      if (k > 0.6) m.userData.refroidi = true;
      if (m.emissiveIntensity > 0.3 && Math.random() < dt * 2) { d.obj.getWorldPosition(_v); J.particules.braises(_v, 1, 0.05, 0.4); }
    }
  }

  /** La pièce rougeoie, s'effrite en cendres et braises, puis disparaît. */
  _consumer(d) {
    const J = this.jeu;
    if (d.corps) { this.monde.removeRigidBody(d.corps); d.corps = null; }
    const o = d.obj; o.getWorldPosition(_v);
    if (!d.petit) { J.particules.cendres(_v, _w.set(0, 1, 0), 5, 0.8); J.particules.braises(_v, 4, 0.15, 0.6); }
    this.consumes.push({ o, t: 0, s0: o.scale.clone() });
  }
  _majConsumes(dt) {
    for (let i = this.consumes.length - 1; i >= 0; i--) {
      const c = this.consumes[i]; c.t += dt; const k = Math.min(1, c.t / 1.2);
      c.o.scale.copy(c.s0).multiplyScalar(1 - k * 0.7); c.o.position.y -= dt * 0.25;
      if (k >= 1) { this.jeu.rendu.scene.remove(c.o); this.consumes.splice(i, 1); }
    }
  }

  /** Fait disparaître lentement les débris (changement d'étage). */
  enfoncer() { for (const d of this.debris) { d.coule = true; if (d.corps) { this.monde.removeRigidBody(d.corps); d.corps = null; } } }
  vider() { while (this.debris.length) this._retirer(0); for (const c of this.consumes) this.jeu.rendu.scene.remove(c.o); this.consumes = []; for (const [, c] of this.acteurs) this.monde.removeRigidBody(c); this.acteurs.clear(); }

  /** Amas de débris au repos (pour la fusion en Amalgame). */
  amas(rayon = 2.2, min = 8, age = 3) {
    const libres = this.debris.filter((d) => d.repos && !d.coule && !d.petit && (d.tRepos || 0) > age && !d.reserve && !d.fige);
    for (const d of libres) {
      const voisins = libres.filter((o) => o.obj.position.distanceToSquared(d.obj.position) < rayon * rayon);
      if (voisins.length >= min) return voisins;
    }
    return null;
  }
  /** Les pièces d'un amas rampent vers un point (fusion). */
  attirer(liste, c) {
    for (const d of liste) { if (!d.corps) continue; d.corps.wakeUp(); d.corps.setLinvel({ x: (c.x - d.obj.position.x) * 1.5, y: 3, z: (c.z - d.obj.position.z) * 1.5 }, true); }
  }

  // ------------------------------------------------------------- effondrement du plancher (dalles physiques)
  /** Ajoute une dalle de sol en corps dynamique ; renvoie le corps. */
  dalle(mesh, halfs, delai) {
    const q = mesh.quaternion, p = mesh.position;
    const corps = this.monde.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setGravityScale(0).setAngularDamping(0.3));
    this.monde.createCollider(RAPIER.ColliderDesc.cuboid(halfs.x, halfs.y, halfs.z).setDensity(2.4).setFriction(0.6), corps);
    return corps;
  }
  retirerSol() { if (this.sol) { this.monde.removeCollider(this.sol, true); this.sol = null; } }
  remettreSol() { if (!this.sol) this.sol = this.monde.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0).setFriction(0.8)); }
  retirerCorps(c) { this.monde.removeRigidBody(c); }

  /** Souffle radial (trempe, marteau au sol) : soulève les débris proches. */
  souffle(centre, rayon, force) {
    for (const d of this.debris) {
      if (!d.corps) continue;
      const p = d.obj.position; const dx = p.x - centre.x, dz = p.z - centre.z, dist = Math.hypot(dx, dz);
      if (dist > rayon) continue;
      const k = force * (1 - dist / rayon) * (d.petit ? 0.05 : 0.4);
      d.corps.applyImpulse({ x: dx / (dist || 1) * k, y: k * 1.3, z: dz / (dist || 1) * k }, true);
      d.corps.applyTorqueImpulse({ x: alea(-1, 1) * k * 0.05, y: alea(-1, 1) * k * 0.05, z: alea(-1, 1) * k * 0.05 }, true);
    }
  }
}
