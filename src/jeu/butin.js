// Butin au sol : objets (colonne de lumière à la couleur de la rareté + étiquette flottante), éclats de vitrail,
// pages de psautier, reliques de saints, monnaies aimantées.
// Ramassage automatique au passage ; les monnaies volent vers le joueur.
import * as THREE from 'three';
import { matTransparent } from '../rendu/rendu.js';
import { float, uv, vec4, abs, dot, normalView, positionViewDirection, uniform } from 'three/tsl';
import { alea } from '../moteur/outils.js';
import { COULEURS as COULEURS_VITRAIL } from '../rpg/rosace.js';

const COULEURS = { normal: 0xc8c8c8, magique: 0x8888ff, rare: 0xffff77, unique: 0xff8a2a, page: 0xffd27a, saint: 0xf4ecff };
const CSS = { normal: '#c8c8c8', magique: '#8888ff', rare: '#ffff77', unique: '#af6025', page: '#ffd27a', saint: '#f4ecff' };
for (const [k, c] of Object.entries(COULEURS_VITRAIL)) { COULEURS['vitrail-' + k] = new THREE.Color(c.hex).getHex(); CSS['vitrail-' + k] = c.hex; }
const COUL_MONNAIE = { scories: 0xe8d090, braise: 0xff6a20, ferdor: 0xffd060, larme: 0x9ad0ff };
const NOMS_MONNAIE = { scories: 'Scories', braise: 'Braise vive', ferdor: 'Fer d\'or', larme: 'Larme de la Noyée' };
const _v = new THREE.Vector3();
const NOIR = new THREE.Color(0, 0, 0);

export class Butin {
  constructor(jeu) {
    this.jeu = jeu; this.liste = [];
    this.couche = document.createElement('div'); this.couche.id = 'etiquettes-butin';
    document.body.appendChild(this.couche);
    this.geoObjet = new THREE.OctahedronGeometry(0.16, 0); this.geoObjet.scale(0.7, 1.3, 0.7);
    this.geoPiece = new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10); this.geoPiece.rotateX(Math.PI / 2);
    this.geoRayon = new THREE.CylinderGeometry(0.05, 0.22, 1, 10, 1, true); this.geoRayon.translate(0, 0.5, 0);
    this.mats = {}; this.matsRayon = {};
  }
  /**
   * Un seul matériau pour tous les objets au sol et un seul pour toutes les colonnes de lumière :
   * la couleur vient de l'objet (userData.teinteButin), donc aucun shader neuf par rareté ou par couleur.
   */
  _mat(cle, couleur, intens = 3) {
    if (!this.matObjet) {
      this.matObjet = new THREE.MeshStandardNodeMaterial({ color: 0x222222, metalness: 1, roughness: 0.25 });
      this.matObjet.emissiveNode = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object.userData.teinteButin || NOIR);
    }
    if (!this.mats[cle]) this.mats[cle] = new THREE.Color(couleur).multiplyScalar(intens);
    this._teinte = this.mats[cle];
    return this.matObjet;
  }
  _matRayon(cle, couleur) {
    if (!this.matRayon) {
      const m = matTransparent({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const f = float(1).sub(uv().y);
      const teinte = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object.userData.teinteButin || NOIR);
      m.colorNode = vec4(teinte.mul(f.mul(f).mul(1.6)).mul(abs(dot(normalView, positionViewDirection)).pow(1.5)), 1);
      this.matRayon = m;
    }
    if (!this.matsRayon[cle]) this.matsRayon[cle] = new THREE.Color(couleur);
    this._teinte = this.matsRayon[cle];
    return this.matRayon;
  }

  /** Lâche une liste de butin (objets, vitraux, pages, reliques, piles de monnaie) depuis une position. */
  lacher(pos, drops) {
    for (const d of drops) {
      const a = alea(0, Math.PI * 2), r = alea(0.6, 2.2);
      const arrivee = new THREE.Vector3(pos.x + Math.cos(a) * r, 0, pos.z + Math.sin(a) * r);
      if (this.jeu.arene) this.jeu.arene.contraindre(arrivee, 0.3);
      if (d.monnaie) {
        const n = Math.min(12, Math.max(1, Math.ceil(d.n / (d.monnaie === 'scories' ? 8 : 1))));
        for (let i = 0; i < n; i++) this._ajouterMonnaie(pos, d.monnaie, i === 0 ? d.n - Math.floor(d.n / n) * (n - 1) : Math.floor(d.n / n));
        continue;
      }
      const special = d.type === 'vitrail' || d.type === 'page' || d.type === 'saint';
      const rarete = d.type === 'vitrail' ? 'vitrail-' + d.couleur : d.type === 'page' ? 'page' : d.type === 'saint' ? 'saint' : d.rarete || 'normal';
      const g = new THREE.Group();
      const m = new THREE.Mesh(this.geoObjet, this._mat(rarete, COULEURS[rarete], rarete === 'unique' ? 6 : 3)); m.userData.teinteButin = this._teinte;
      m.castShadow = true; g.add(m);
      if (rarete !== 'normal') {
        const rayon = new THREE.Mesh(this.geoRayon, this._matRayon(rarete, COULEURS[rarete])); rayon.userData.teinteButin = this._teinte;
        rayon.scale.set(1, rarete === 'unique' || rarete === 'saint' ? 9 : rarete === 'rare' || rarete === 'page' ? 5 : special ? 4 : 2.5, 1);
        g.add(rayon);
      }
      const l = null; // pas de lumière ponctuelle : l'éclat émissif et la colonne suffisent
      g.position.copy(pos).setY(1);
      this.jeu.rendu.scene.add(g);
      const etiquette = document.createElement('div');
      etiquette.className = 'etiquette-butin r-' + (special ? d.type : rarete);
      if (d.type === 'vitrail') etiquette.style.color = CSS[rarete];
      etiquette.textContent = d.type === 'saint' ? `Relique · ${d.nom}` : d.nom;
      this.couche.appendChild(etiquette);
      this.liste.push({ type: special ? d.type : 'objet', data: d, g, m, l, etiquette, depart: pos.clone().setY(1), arrivee, t: 0, sol: false, rarete });
      if (rarete === 'unique' || rarete === 'rare' || rarete === 'saint' || rarete === 'page') this.jeu.particules.braises(pos.clone().setY(1), 20, 0.3, 2);
    }
  }
  _ajouterMonnaie(pos, type, n) {
    const m = new THREE.Mesh(this.geoPiece, this._mat('m-' + type, COUL_MONNAIE[type], type === 'scories' ? 2 : 5)); m.userData.teinteButin = this._teinte;
    m.position.copy(pos).setY(1);
    this.jeu.rendu.scene.add(m);
    const a = alea(0, 6.28), v = alea(2, 4);
    this.liste.push({ type: 'monnaie', monnaie: type, n, m, vel: new THREE.Vector3(Math.cos(a) * v, alea(3, 6), Math.sin(a) * v), t: 0 });
  }

  maj(dt) {
    const J = this.jeu, j = J.joueur, cam = J.rendu.camera;
    const L = this.liste;
    const placees = [];
    for (let i = L.length - 1; i >= 0; i--) {
      const b = L[i]; b.t += dt;
      if (b.type === 'monnaie') {
        if (b.t < 0.7 || !j) {
          b.vel.y -= 18 * dt; b.m.position.addScaledVector(b.vel, dt);
          if (b.m.position.y < 0.04) { b.m.position.y = 0.04; b.vel.y *= -0.35; b.vel.x *= 0.6; b.vel.z *= 0.6; }
          b.m.rotation.y += dt * 8;
        } else {
          // aimant
          const cible = _v.copy(j.pos).setY(1.1);
          const d = cible.sub(b.m.position); const dist = d.length();
          b.m.position.addScaledVector(d.normalize(), Math.min(dist, (6 + b.t * 14) * dt));
          if (Math.random() < 0.4) J.particules.lum.emettre({ x: b.m.position.x, y: b.m.position.y, z: b.m.position.z, vie: 0.2, taille: 0.03, tailleFin: 0.005, r: 1, g: 0.8, b: 0.4, intensite: 5 });
          if (dist < 0.4) {
            J.rendu.scene.remove(b.m); L.splice(i, 1);
            J.gagnerMonnaie && J.gagnerMonnaie(b.monnaie, b.n);
          }
        }
        continue;
      }
      // objets, vitraux, pages, reliques : arc de chute puis flottement
      if (!b.sol) {
        const k = Math.min(1, b.t / 0.45);
        b.g.position.lerpVectors(b.depart, b.arrivee, k);
        b.g.position.y = 1 + (0.25 - 1) * k + Math.sin(k * Math.PI) * 1.4;
        if (k >= 1) { b.sol = true; J.particules.poussiere(b.arrivee, 4, 0.15, 1); }
      } else {
        b.m.position.y = 0.05 + Math.sin(b.t * 2.4) * 0.05;
        b.m.rotation.y += dt * 1.5;
      }
      // étiquette
      _v.copy(b.g.position).setY(b.g.position.y + 0.55).project(cam);
      const visible = _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1 && b.g.position.distanceTo(cam.position) < 28;
      b.etiquette.style.display = visible ? 'block' : 'none';
      if (visible) placees.push({ b, x: (_v.x * 0.5 + 0.5) * innerWidth, y: (-_v.y * 0.5 + 0.5) * innerHeight });
      // ramassage
      if (b.sol && j && !j.mort && b.g.position.distanceTo(_v.set(j.pos.x, b.g.position.y, j.pos.z)) < 1.3) {
        const ok = J.ramasser ? J.ramasser(b) : true;
        if (ok) {
          J.particules.braises(b.g.position, 12, 0.2, 1.5);
          J.rendu.scene.remove(b.g); b.etiquette.remove(); L.splice(i, 1);
        }
      }
    }
    // étiquettes : on les empile à l'écran pour qu'elles ne se chevauchent jamais
    placees.sort((a, b) => b.y - a.y);
    const posees = [];
    for (const e of placees) {
      if (!e.b.largeur) e.b.largeur = e.b.etiquette.offsetWidth || 120;
      const w = e.b.largeur, h = 24;
      let y = e.y;
      for (let essai = 0; essai < 12; essai++) {
        const gene = posees.find((o) => Math.abs(o.x - e.x) < (o.w + w) / 2 + 4 && Math.abs(o.y - y) < h);
        if (!gene) break;
        y = gene.y - h;
      }
      posees.push({ x: e.x, y, w });
      e.b.etiquette.style.transform = `translate(-50%, -100%) translate(${e.x}px, ${y}px)`;
    }
  }
  vider() {
    for (const b of this.liste) { if (b.g) this.jeu.rendu.scene.remove(b.g); if (b.m && !b.g) this.jeu.rendu.scene.remove(b.m); if (b.etiquette) b.etiquette.remove(); }
    this.liste = [];
  }
  /** Tout ce qui reste au sol rejoint le joueur (fin d'étage). */
  toutAttirer() { for (const b of this.liste) if (b.type !== 'monnaie' && b.sol) b.g.position.lerp(this.jeu.joueur.pos, 0.95); }
}
export { NOMS_MONNAIE, CSS as COULEURS_RARETE };
