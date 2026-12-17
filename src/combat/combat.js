// Résolution du combat : balayage de la lame, dégâts, fêlures, éclatement en chaîne, trempe,
// boucliers, projectiles d'encensoir et nuages froids, jetons d'attaque, combo et rang de style.
import * as THREE from 'three';
import { matTransparent } from '../rendu/rendu.js';
import { Ennemi } from '../acteurs/ennemi.js';
import { alea, sat, clamp, wrap, corpsNoir } from '../moteur/outils.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _p = new THREE.Vector3();
export const RANGS = [
  { min: 0, nom: '', lettre: '' }, { min: 80, nom: 'Taloche', lettre: 'D' }, { min: 220, nom: 'Torgnole', lettre: 'C' },
  { min: 420, nom: 'Mandale', lettre: 'B' }, { min: 700, nom: 'Rouste', lettre: 'A' }, { min: 1050, nom: 'Raclée', lettre: 'S' }, { min: 1500, nom: 'TREMPE', lettre: 'SS' },
];

export class Combat {
  constructor(jeu) {
    this.jeu = jeu;
    this.jetons = new Set(); this.maxJetons = 2;
    this.combo = 0; this.tCombo = 0; this.style = 0; this.derniers = [];
    this.projectiles = []; this.nuages = []; this.alertes = []; this.eclatsJoueur = [];
  }

  // ----------------------------------------------------------------- jetons
  demanderJeton(e) {
    if (this.jetons.has(e)) return true;
    if (this.jetons.size >= this.maxJetons) return false;
    this.jetons.add(e); return true;
  }
  rendreJeton(e) { this.jetons.delete(e); }

  meilleureCible(pos, dir, cap, portee, angleMax) {
    let best = null, score = 1e9;
    const fx = dir ? dir.x : Math.sin(cap), fz = dir ? dir.z : Math.cos(cap);
    for (const e of this.jeu.ennemis) {
      if (!e.vivant || e.etat === 'apparition') continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
      if (d > portee) continue;
      const a = Math.acos(clamp((dx * fx + dz * fz) / (d || 1), -1, 1));
      if (a > angleMax && d > 1.6) continue;
      const s = d + a * 2.2;
      if (s < score) { score = s; best = e; }
    }
    return best;
  }

  // ----------------------------------------------------------------- coups du joueur
  /** Appelé à chaque pas de simulation pendant la phase active d'un coup. */
  balayage(joueur) {
    const c = joueur.coup;
    if (!c || joueur.phaseCoup !== 'actif') return;
    const pts = [];
    if (c.poing) {
      // gantelets : on frappe autour du poing droit
      const p = joueur.sq.j.poignetD.getWorldPosition(new THREE.Vector3());
      pts.push(p, p.clone().add(_v.set(Math.sin(joueur.cap) * 0.3, 0, Math.cos(joueur.cap) * 0.3)));
    } else {
      for (let i = 0; i <= 4; i++) {
        const k = 0.15 + i * 0.85 / 4;
        for (let s = 0; s <= 3; s++) {
          const f = s / 3;
          const b = _v.lerpVectors(joueur.baseAvant, joueur.base, f), p = _w.lerpVectors(joueur.pointeAvant, joueur.pointe, f);
          pts.push(new THREE.Vector3().lerpVectors(b, p, k));
        }
      }
    }
    const marge = c.poing ? 0.45 : 0.32 * (joueur.stats.zone || 1);
    for (const e of this.jeu.ennemis) {
      if (!e.vivant || e.etat === 'apparition' || joueur.touches.has(e.id)) continue;
      const r = e.rayon + marge;
      for (const p of pts) {
        const dx = p.x - e.pos.x, dz = p.z - e.pos.z;
        if (dx * dx + dz * dz < r * r && p.y > e.y - 0.1 && p.y < e.y + e.hauteur + 0.2) {
          joueur.touches.add(e.id);
          this.toucher(e, c, p.clone(), joueur);
          break;
        }
      }
    }
  }

  /** Coup d'arme du combo / marteau : bouclier, puis frappe générique. */
  toucher(e, c, point, joueur) {
    const J = this.jeu;
    const dirCoup = _u.copy(joueur.T).transformDirection(joueur.sq.racine.matrixWorld).setY(0).normalize();
    const versE = _p.set(e.pos.x - joueur.pos.x, 0, e.pos.z - joueur.pos.z).normalize();
    const dir = new THREE.Vector3().copy(versE).multiplyScalar(0.7).addScaledVector(dirCoup, 0.3).normalize();
    const contre = !!(joueur.optsCoup && joueur.optsCoup.contre);
    // bouclier : de face, les coups légers rebondissent
    if (e.type.bouclier && e.gardeBrisee <= 0 && (e.etat === 'cercle' || e.etat === 'approche' || e.etat === 'armement')) {
      const face = Math.cos(wrap(Math.atan2(-versE.x, -versE.z) - e.cap));
      if (face > 0.35) {
        if (!c.lourd && !c.estoc && !contre) return this._parade(e, point, dir, joueur);
        e.gardeBrisee = 2.5;
        J.hud && J.hud.annonce('GARDE BRISÉE', 'petit');
        J.particules.etincelles(point, dir, 70, 11, 1);
        e.interrompre('etourdi', 1.4);
      }
    }
    const charge = c.cle === 'lourdCharge' ? 1 + (joueur.chargeLache || 0) * 0.8 : 1;
    const profond = contre && joueur.regle('contreCoupProfond');
    const poing = c.poing && joueur.regle('poingsForge') ? 2 : 1;
    this.frapper(e, { degats: c.degats * charge * poing * (contre ? 1.6 * (profond ? 1.5 : 1) : 1), felures: c.felures + (contre ? (profond ? 5 : 3) : 0), critForce: contre && joueur.contre.critique, dir, recul: c.recul, poids: c.poids,
      ctx: joueur.ctx, point, cle: c.cle, lourd: c.lourd, contre, projeter: c.projeter, chaleur: c.poing && joueur.regle('poingsForge') ? 7 : c.chaleur, coup: c });
    joueur.surCoupArme && joueur.surCoupArme(e, c, point);
  }

  /**
   * Frappe générique du joueur sur une armure : critique, fêlures, éclatement, vol de vie, brûlure, VFX et réactions.
   * o = { degats, felures, dir, recul, poids, ctx, point, cle, lourd, contre, projeter, chaleur, discret, coup }
   */
  frapper(e, o) {
    const J = this.jeu, joueur = J.joueur;
    if (!e.vivant || e.etat === 'apparition') return;
    const st = joueur.stats, ctx = o.ctx || joueur.ctx || {};
    const h = joueur.h;
    const point = o.point || _v.copy(e.pos).setY(1.2).clone();
    const dir = o.dir || _w.set(e.pos.x - joueur.pos.x, 0, e.pos.z - joueur.pos.z).normalize().clone();
    let degats = o.degats * joueur.multChaleur() * (st.degats || 1) * (ctx.degats || 1) + (o.discret ? 0 : (st.degatsPlats || 0));
    if (joueur.regle('mainDuBourreau')) degats *= 1.4;
    if (joueur.regle('requiemEnChaine') && !o.eclat) degats *= 0.8;
    if (e.boss || e.elite) degats *= st.degatsBoss || 1;
    if (e.etat === 'etourdi') degats *= st.degatsEtourdis || 1;
    if (o.lourd) degats *= st.degatsLourds || 1;
    const critBonus = (joueur.lumiereRosace && joueur.lumiereRosace.blanc ? 2 * joueur.lumiereRosace.blanc : 0) + (e.marqueBlanche > 0 ? 15 : 0);
    const crit = !joueur.regle('mainDuBourreau') && !o.discret && (o.critForce || Math.random() * 100 < (st.crit || 5) + critBonus);
    if (crit) degats *= st.critMulti || 1.5;
    let felures = (o.felures + (st.felureBonus || 0) + (o.lourd ? st.felureLourdBonus || 0 : 0) + (ctx.felures || 0)) * (joueur.trempee > 0 ? 2 : 1);
    const coupCompat = o.coup || { cle: o.cle, lourd: o.lourd, poids: o.poids, sol: false };
    if (joueur.gravures) ({ degats, felures } = joueur.gravures.modifierCoup(e, coupCompat, degats, felures, joueur));
    if (crit && joueur.regle('regardBlanc') && joueur.chaleur >= 90) felures += 1;
    const seuil = Math.min(st.seuilEclat || 3, joueur.gravures ? joueur.gravures.seuilEclat() : 3);
    const eclate = o.lourd && e.felures >= seuil && !(e.boss && e.pv > e.pvMax * 0.12);
    e.felures = Math.min(5, e.felures + felures);
    e.flash = o.discret ? 0.3 : 1;
    if (!ctx.sansChaleur) joueur.chauffer((o.chaleur ?? 6) + (eclate ? 15 : 0));
    else if (eclate) joueur.chauffer(15);
    const vol = (st.volVie || 0) + (ctx.vol || 0);
    if (vol > 0) joueur.soigner(degats * vol);
    const brulure = (ctx.brulure || 0) + (st.brulureDps || 0);
    if (brulure > 0) e.brulure = { dps: brulure * (h >= 0.9 ? 1.5 : 1), t: 3 };
    // VFX d'impact
    const p = o.poids ?? 0.4;
    if (!o.discret) {
      const chaleurVis = 0.35 + h * 0.65;
      J.particules.etincelles(point, dir, Math.round((22 + p * 40) * (crit ? 1.6 : 1)), (7 + p * 7) * (crit ? 1.3 : 1), chaleurVis);
      J.particules.cendres(point, dir, 8 + Math.round(p * 10), 2.5 + p * 2);
      J.particules.braises(point, 6, 0.15, 1.5);
      J.lumieres.flash(point, joueur.couleurChaleur, (18 + p * 35) * (crit ? 1.5 : 1), 0.18 + p * 0.1, 7);
      if (p > 0.6 || crit) J.distorsions.onde(point, 1.4 + p, crit ? 0.9 : 0.6, 0.3, 0.14);
      J.juice.coup(Math.min(1.3, p * (eclate ? 1.3 : 1) * (crit ? 1.25 : 1)), this._ecran(point));
      if (crit) { J.juice.aberration(1); J.hud && J.hud.critique && J.hud.critique(point); }
    }
    // réaction
    if (eclate) return this.eclater(e, dir, coupCompat, joueur, ctx);
    e.pv -= degats;
    this.compter(coupCompat, degats, e);
    const recul = (o.recul || 0) * (ctx.recul || 1) * (e.elite ? 0.5 : 1) * (e.boss ? 0.15 : 1);
    e.vel.addScaledVector(dir, recul);
    e.reaction.x -= 0.35 * p + 0.15; e.reaction.y += (Math.random() - 0.5) * 0.4; e.reaction.z += (Math.random() - 0.5) * 0.3;
    if (e.pv <= 0) {
      if (ctx.chaine && e.felures >= 2) return this.eclater(e, dir, coupCompat, joueur, ctx);
      return this.effondrer(e, dir, coupCompat, joueur);
    }
    e.posture -= degats * (o.lourd ? 2 : 1);
    if (o.projeter && !e.boss) { e.interrompre('projete'); e.vy = o.projeter * (e.elite ? 0.7 : 1); if (!o.discret) J.juice.ralenti(0.5, 0.2); }
    else if ((e.posture <= 0 || o.lourd || o.contre) && !e.boss) { e.interrompre(o.lourd ? 'etourdi' : 'chancelle', o.lourd ? 0.9 : 0.5); e.posture = e.postureMax; }
    else if (e.boss && e.posture <= 0) { e.chanceler && e.chanceler(); e.posture = e.postureMax; }
  }

  /** Frappe toutes les armures dans un rayon (une fois chacune). */
  frapperZone(centre, rayon, o) {
    for (const e of this.jeu.ennemis) {
      if (!e.vivant || e.etat === 'apparition') continue;
      const dx = e.pos.x - centre.x, dz = e.pos.z - centre.z, d = Math.hypot(dx, dz);
      if (d > rayon + e.rayon) continue;
      this.frapper(e, Object.assign({}, o, { dir: new THREE.Vector3(dx / (d || 1), 0, dz / (d || 1)), point: new THREE.Vector3(e.pos.x - dx / (d || 1) * e.rayon, centre.y, e.pos.z - dz / (d || 1) * e.rayon) }));
    }
  }

  /** Éclat projeté par la Pluie d'éclats. */
  projectileEclat(joueur, pos, vel, ctx) {
    const J = this.jeu;
    if (!this.geoEclat) {
      this.geoEclat = new THREE.TetrahedronGeometry(0.06);
      this.matEclat = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 1, roughness: 0.3, emissive: new THREE.Color(1, 0.5, 0.2), emissiveIntensity: 4 });
    }
    this.matEclat.emissive.copy(joueur.couleurChaleur);
    const m = new THREE.Mesh(this.geoEclat, this.matEclat);
    m.scale.set(0.6, 0.4, 2.2);
    m.position.copy(pos); m.lookAt(pos.clone().add(vel));
    J.rendu.scene.add(m);
    this.eclatsJoueur.push({ m, vel, t: 0, ctx, touches: new Set() });
  }

  _parade(e, point, dir, joueur) {
    const J = this.jeu;
    J.particules.etincelles(point, _w.copy(dir).negate(), 55, 10, 0.9);
    J.lumieres.flash(point, new THREE.Color(1, 0.85, 0.6), 35, 0.15, 6);
    J.juice.arret(0.07); J.juice.secouer(0.3); J.juice.aberration(0.6); J.juice.vibrer(0.6, 0.3, 90);
    e.reaction.x -= 0.15; e.flash = 0.5;
    // le joueur rebondit
    joueur.vel.addScaledVector(dir, -4.5);
    joueur.coup && (joueur.tCoup = Math.max(joueur.tCoup, joueur.coup.armement + joueur.coup.actif));
    joueur.chauffer(3);
    J.hud && J.hud.annonce('PARÉ', 'petit');
  }

  /** Mort simple : l'armure s'effondre. */
  effondrer(e, dir, c, joueur) {
    const J = this.jeu;
    this._mourir(e);
    J.eclats.disperser(e, dir, 3 + (c ? c.recul : 2) * 0.6, false);
    J.particules.cendres(_v.copy(e.pos).setY(1.2), _w.set(0, 1, 0), 28, 2);
    J.particules.braises(_v, 25, 0.5, 1.5);
    this._scories(e, 1);
    this._dernier(e);
  }

  /** Éclatement : l'armure vole en éclats, qui deviennent des projectiles. */
  eclater(e, dir, c, joueur) {
    const J = this.jeu;
    this._mourir(e);
    J.eclats.disperser(e, dir, 13 + (c ? c.poids * 6 : 4), true);
    const centre = _v.copy(e.pos).setY(1.2 * e.sq.s).clone();
    J.particules.etincelles(centre, _w.set(0, 1, 0), 120, 14, 1, 1.4);
    J.particules.braises(centre, 60, 0.6, 3);
    J.particules.cendres(centre, _w.set(0, 0.5, 0), 40, 6);
    J.lumieres.flash(centre, new THREE.Color(1, 0.55, 0.2), 90, 0.4, 12);
    J.distorsions.onde(centre, 4.5, 1.2, 0.5, 0.1);
    J.marques.fissure(e.pos, 3.2, 1, 3.5);
    J.juice.frameImpact(1, 1); J.juice.arret(0.12); J.juice.secouer(0.7); J.juice.zoom(-7); J.juice.flouRadial(1, this._ecran(centre)); J.juice.vibrer(1, 1, 320);
    J.hud && J.hud.annonce('ÉCLATEMENT', 'eclat');
    if (joueur && !joueur.regle('ossuaireVivant')) joueur.chauffer(10);
    joueur && joueur.gravures && joueur.gravures.surEclatement(e);
    // Glas de Sainte-Ondine : chaque éclatement étourdit alentour
    if (joueur && joueur.regle('glasEclatement')) for (const o of J.ennemis) if (o.vivant && o !== e && !o.boss && o.pos.distanceTo(e.pos) < 6) o.interrompre('etourdi', 1);
    this.style += 160; this.combo += 1; this.tCombo = 0;
    J.stats && J.stats.eclatements++;
    this._scories(e, 2);
    this._dernier(e);
  }

  /** Éclat projeté qui touche une autre armure. */
  toucheEclat(e, p, v, petit) {
    const J = this.jeu;
    if (!e.vivant) return;
    const j = this.jeu.joueur;
    const g = j && j.gravures;
    const k = (g && g.a('aiguises') ? 2 : 1) * (j ? j.stats.eclatsDegats || 1 : 1);
    e.felures = Math.min(5, e.felures + (petit ? 0.34 : 1) * (g && g.a('aiguises') ? 2 : 1));
    if (j && j.regle('eclatsVitaux')) j.soigner(2);
    // Requiem en chaîne : les éclats font éclater les armures assez fêlées
    if (j && j.regle('requiemEnChaine') && e.vivant && e.felures >= (j.stats.seuilEclat || 3) && !e._requiem) {
      e._requiem = true;
      this.jeu.partie.plus(0.06, () => { if (e.vivant) this.eclater(e, new THREE.Vector3(v.x, 0, v.z).normalize(), null, j); });
      return;
    }
    e.pv -= (petit ? 3 : 9) * k * (e.boss ? 0.5 : 1); e.flash = 0.7;
    if (g && g.syn('braise', 'eclat')) this.jeu.joueur.chauffer(petit ? 1 : 3);
    J.particules.etincelles(p, _w.copy(v).normalize().negate(), 10, 5, 0.6);
    e.reaction.x -= 0.2;
    this.style += 12;
    if (e.pv <= 0) {
      if (e.felures >= 3) this.eclater(e, _w.copy(v).setY(0).normalize(), null, this.jeu.joueur);
      else this.effondrer(e, _w.copy(v).setY(0).normalize(), null, this.jeu.joueur);
    }
  }

  chuteLourde(e, choc) {
    e.pv -= choc * 1.2; e.felures = Math.min(5, e.felures + 1); e.flash = 0.6;
    if (e.pv <= 0) this.effondrer(e, _w.set(0, 0, 0), null, this.jeu.joueur);
  }

  _mourir(e) {
    e.vivant = false; this.rendreJeton(e);
    this.jeu.surMortEnnemi && this.jeu.surMortEnnemi(e);
    if (this.jeu.joueur.cible === e) this.jeu.joueur.cible = null;
    this.jeu.stats && this.jeu.stats.tues++;
  }
  _scories(e, mult) { const n = Math.round(e.type.scories * mult * (e.elite ? 3 : 1)); this.jeu.gagnerScories && this.jeu.gagnerScories(n, e.pos); }
  _dernier(e) {
    const J = this.jeu;
    const restants = J.ennemis.filter((o) => o.vivant).length;
    if (restants === 0 && J.vagueFinale && J.vagueFinale()) { J.juice.ralenti(0.18, 1.4); J.juice.zoom(-6); J.hud && J.hud.annonce('BRASSE NETTOYÉE', 'grand'); }
  }

  // ----------------------------------------------------------------- trempe
  trempe(joueur, p, opts = {}) {
    const J = this.jeu;
    const moitie = joueur.regle('benitierFele') || joueur.regle('demiTrempe');
    const utilisee = opts.chaleurForcee ?? (moitie ? joueur.chaleur * 0.5 : joueur.chaleur);
    const h = Math.min(1.5, utilisee / 100);
    const eau = J.arene.eau(p.x, p.z);
    const dansEau = eau > 0.25 || joueur.regle('larmesDeLaNoyee') || joueur.regle('trempePartout');
    const R = (2.2 + h * 3.4) * (dansEau ? 1.8 : 1) * joueur.stats.trempeRayon;
    const degats = (10 + h * 55) * joueur.stats.degats * (joueur.stats.trempeDegats || 1);
    for (const e of J.ennemis) {
      if (!e.vivant || e.etat === 'apparition') continue;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > R + e.rayon) continue;
      const k = 1 - sat(d / (R + e.rayon)) * 0.5;
      e.felures = Math.min(5, e.felures + 2);
      e.pv -= degats * k; e.flash = 1; e.froid = 1.5;
      e.vel.x += dx / (d || 1) * 7 * k; e.vel.z += dz / (d || 1) * 7 * k;
      if (e.pv <= 0) { this.eclater(e, _w.set(dx / (d || 1), 0.3, dz / (d || 1)), null, joueur); continue; }
      if (!e.boss) e.interrompre('etourdi', dansEau ? 2.0 : 1.2);
      this.compter({ cle: 'trempe', poids: 1 }, degats, e);
    }
    // nuages froids dissipés
    for (const n of this.nuages) if (Math.hypot(n.x - p.x, n.z - p.z) < R + n.r) n.vie = Math.min(n.vie, 0.3);
    J.eclats.souffle(p, R * 1.3, 9);
    // débris figés (empêche la fusion)
    for (const d of J.eclats.debris) if (d.repos && d.obj.position.distanceTo(p) < R) d.fige = true;
    // VFX : explosion de vapeur
    const centre = _v.copy(p).setY(0.3).clone();
    J.particules.vapeur(centre, 30 + Math.round(h * 50), 0.5, 3 + R * 0.9, 0.7 + h * 0.6, 1.3);
    J.particules.vapeur(_v.copy(p).setY(0.1), 25, R * 0.8, 1.2, 0.9, 1.0);
    J.particules.etincelles(centre, _w.set(0, 1, 0), 80 + Math.round(h * 80), 12, Math.max(0.5, h), 1.6);
    J.particules.braises(centre, 40, R * 0.4, 2.5);
    if (dansEau) J.particules.eclabousse(p, 80, 7);
    J.lumieres.flash(_v.copy(p).setY(1), dansEau ? new THREE.Color(0.7, 0.85, 1.0) : joueur.couleurChaleur, 60 + h * 120, 0.45, R * 3);
    J.distorsions.onde(_v.copy(p).setY(0.8), R * 1.5, 1.6, 0.6, 0.09);
    J.distorsions.onde(_v.copy(p).setY(0.8), R * 0.8, 0.8, 0.35, 0.15);
    J.marques.fissure(p, R * 1.1, Math.max(0.4, h), 3 + h * 3);
    J.juice.arret(0.08 + h * 0.06); J.juice.secouer(0.45 + h * 0.4); J.juice.zoom(-4 - h * 4); J.juice.flouRadial(0.8, this._ecran(centre)); J.juice.vibrer(1, 1, 400);
    if (h > 0.55) J.juice.frameImpact(1, dansEau ? 0 : 1);
    J.juice.ralenti(0.35, 0.35);
    J.hud && J.hud.annonce(dansEau ? 'TREMPE !' : 'Trempe', dansEau ? 'eclat' : 'petit');
    // la lame se refroidit d'un coup et se durcit
    if (opts.chaleurForcee === undefined) joueur.chaleur = moitie ? joueur.chaleur * 0.5 : 0;
    joueur.trempee = (joueur.stats.dureeTrempee || 6) * (joueur.regle('benitierFele') ? 0.5 : 1);
    joueur.gravures && joueur.gravures.surTrempe && joueur.gravures.surTrempe(joueur, h, R, dansEau);
    this.style += 40 + h * 120;
    J.stats && J.stats.trempes++;
  }

  // ----------------------------------------------------------------- coups ennemis
  coupEnnemi(e, c) {
    const J = this.jeu, j = J.joueur;
    const dx = j.pos.x - e.pos.x, dz = j.pos.z - e.pos.z, d = Math.hypot(dx, dz);
    const a = Math.abs(wrap(Math.atan2(dx, dz) - e.cap)) * 180 / Math.PI;
    const portee = c.portee * e.sq.s + (c.avance > 2 ? 0.4 : 0);
    if (d < portee + j.rayon && a < c.angle) {
      j.recevoir(c.degats * e.degatsMult, e, { imparable: c.imparable });
    }
    // effet visuel du coup ennemi (sol, souffle)
    if (c.nom === 'fracas') {
      const p = _v.set(e.pos.x + Math.sin(e.cap) * 1.6, 0.05, e.pos.z + Math.cos(e.cap) * 1.6);
      J.particules.poussiere(p, 18, 0.5, 3); J.particules.etincelles(p, _w.set(0, 1, 0), 30, 7, 0.5);
      J.marques.fissure(p, 2, 0.4, 2); J.juice.secouer(0.2);
    }
  }

  ligneAlerte(e, longueur) {
    const J = this.jeu;
    const geo = new THREE.PlaneGeometry(0.5, longueur); geo.rotateX(-Math.PI / 2); geo.translate(0, 0.02, longueur / 2);
    const m = new THREE.Mesh(geo, matTransparent({ color: new THREE.Color(1, 0.25, 0.1).multiplyScalar(3), transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending }));
    J.rendu.scene.add(m);
    this.alertes.push({ m, e, t: 0, duree: e.coup.armement + 0.1 });
  }

  // ----------------------------------------------------------------- encensoir & nuages froids
  projectileEncensoir(e, j) {
    const J = this.jeu;
    const depart = new THREE.Vector3(e.pos.x, 2.0, e.pos.z);
    const t = 1.0;
    const cible = new THREE.Vector3(j.pos.x + j.vel.x * 0.6, 0, j.pos.z + j.vel.z * 0.6);
    const v = new THREE.Vector3((cible.x - depart.x) / t, (0 - depart.y + 0.5 * 19 * t * t) / t, (cible.z - depart.z) / t);
    const boule = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshStandardMaterial({ color: 0x4a3a28, metalness: 1, roughness: 0.4, emissive: new THREE.Color(0.2, 0.4, 0.8), emissiveIntensity: 2 }));
    boule.position.copy(depart); J.rendu.scene.add(boule);
    this.projectiles.push({ m: boule, v, e });
  }
  _nuage(x, z) {
    this.nuages.push({ x, z, r: 2.4, vie: 6, t: 0 });
  }
  /** Refroidissement subi par la lame dans un nuage (par seconde). */
  froidA(p) {
    let f = 0;
    for (const n of this.nuages) if (Math.hypot(p.x - n.x, p.z - n.z) < n.r) f += 22;
    return f;
  }

  // ----------------------------------------------------------------- combo / style
  compter(c, degats, e) {
    this.combo++; this.tCombo = 0;
    const var_ = this.derniers.includes(c.cle) ? 0.5 : 1.2;
    this.derniers.push(c.cle); if (this.derniers.length > 3) this.derniers.shift();
    this.style += (12 + degats * 0.6) * var_;
    const J = this.jeu; J.stats && (J.stats.comboMax = Math.max(J.stats.comboMax, this.combo));
  }
  casserCombo() { this.combo = 0; this.style *= 0.35; }
  get rang() { let r = RANGS[0]; for (const q of RANGS) if (this.style >= q.min) r = q; return r; }

  // ----------------------------------------------------------------- mise à jour
  maj(dt) {
    const J = this.jeu;
    this.tCombo += dt;
    if (this.tCombo > 2.6) this.combo = 0;
    this.style = Math.max(0, this.style - dt * (25 + this.style * 0.08));
    this.style = Math.min(this.style, 1800);
    // éclats lancés par le joueur
    for (let i = this.eclatsJoueur.length - 1; i >= 0; i--) {
      const p = this.eclatsJoueur[i]; p.t += dt;
      p.vel.y -= 3 * dt; p.m.position.addScaledVector(p.vel, dt);
      if (Math.random() < 0.5) J.particules.lum.emettre({ x: p.m.position.x, y: p.m.position.y, z: p.m.position.z, vie: 0.18, taille: 0.03, tailleFin: 0.005, chaud: 0.8, intensite: 8 });
      let fin = p.t > 0.8 || p.m.position.y < 0.05 || (J.arene && Math.hypot(p.m.position.x, p.m.position.z) > J.arene.rayon + 0.5);
      for (const e of J.ennemis) {
        if (fin || !e.vivant || p.touches.has(e.id) || e.etat === 'apparition') continue;
        const dx = p.m.position.x - e.pos.x, dz = p.m.position.z - e.pos.z;
        if (dx * dx + dz * dz < (e.rayon + 0.15) ** 2 && p.m.position.y < e.y + e.hauteur) {
          p.touches.add(e.id);
          this.frapper(e, { degats: 7, felures: 1, dir: p.vel.clone().setY(0).normalize(), recul: 1.2, poids: 0.25, ctx: p.ctx, point: p.m.position.clone(), cle: 'eclats', chaleur: 2 });
          fin = true;
        }
      }
      if (fin) { if (p.m.position.y < 0.1) J.particules.etincelles(p.m.position, _w.set(0, 1, 0), 4, 3, 0.6); J.rendu.scene.remove(p.m); this.eclatsJoueur.splice(i, 1); }
    }
    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.v.y -= 19 * dt; p.m.position.addScaledVector(p.v, dt);
      if (Math.random() < 0.7) J.particules.fum.emettre({ x: p.m.position.x, y: p.m.position.y, z: p.m.position.z, vie: 0.8, taille: 0.12, tailleFin: 0.4, r: 0.5, g: 0.6, b: 0.8, alpha: 0.4 });
      if (p.m.position.y <= 0.1) {
        J.rendu.scene.remove(p.m);
        this.projectiles.splice(i, 1);
        this._nuage(p.m.position.x, p.m.position.z);
        J.particules.etincelles(p.m.position, _w.set(0, 1, 0), 20, 5, 0.3);
        const j = J.joueur;
        if (Math.hypot(j.pos.x - p.m.position.x, j.pos.z - p.m.position.z) < 1.2) j.recevoir(8, p.e);
      }
    }
    // nuages froids
    for (let i = this.nuages.length - 1; i >= 0; i--) {
      const n = this.nuages[i]; n.vie -= dt; n.t += dt;
      if (n.vie <= 0) { this.nuages.splice(i, 1); continue; }
      if (Math.random() < dt * 22) {
        const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * n.r;
        J.particules.fum.emettre({ x: n.x + Math.cos(a) * r, y: 0.1, z: n.z + Math.sin(a) * r, vx: 0, vy: 0.3, vz: 0, vie: 2, taille: 0.6, tailleFin: 1.4, r: 0.65, g: 0.8, b: 1.1, alpha: 0.32 * Math.min(1, n.vie), fadeIn: 0.3 });
      }
    }
    // alertes de ligne (héron)
    for (let i = this.alertes.length - 1; i >= 0; i--) {
      const a = this.alertes[i]; a.t += dt;
      a.m.position.copy(a.e.pos); a.m.rotation.y = a.e.cap;
      const k = a.t / a.duree;
      a.m.material.opacity = Math.min(0.6, k) * (0.6 + 0.4 * Math.sin(a.t * 30));
      if (k >= 1 || !a.e.vivant) { J.rendu.scene.remove(a.m); a.m.geometry.dispose(); a.m.material.dispose(); this.alertes.splice(i, 1); }
    }
  }

  _ecran(p) {
    _w.copy(p).project(this.jeu.rendu.camera);
    return [_w.x * 0.5 + 0.5, _w.y * 0.5 + 0.5];
  }

  vider() {
    for (const p of this.projectiles) this.jeu.rendu.scene.remove(p.m);
    for (const a of this.alertes) this.jeu.rendu.scene.remove(a.m);
    for (const p of this.eclatsJoueur) this.jeu.rendu.scene.remove(p.m);
    this.projectiles = []; this.nuages = []; this.alertes = []; this.eclatsJoueur = []; this.jetons.clear();
  }
}
