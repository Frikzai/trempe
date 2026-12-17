// Le Porte-Braise : dernière armure animée par le feu vivant de la Forge.
// Contrôleur nerveux : tampon d'entrées, annulations, aide à la visée, esquive à invincibilité, contre-coup,
// combo léger (4 coups), lourd maintenu = chargé, trempe dans les flaques, chaleur = lumière = puissance.
import * as THREE from 'three';
import { Squelette } from './squelette.js';
import { COUPS, GARDE, COURSE, evaluerCoup } from '../combat/coups.js';
import { clamp, sat, damp, dampAngle, wrap, ease, corpsNoir, chaleurVersKelvin, alea, lerp } from '../moteur/outils.js';
import { INFOS_COMPETENCES as COMPETENCES, ART_VERS_COMPETENCE, contexteBase } from '../rpg/contexte.js';
import { ArmeVivante } from './arme-vivante.js';
import { Grimoire } from '../magie/grimoire.js';
import { reductionArmure } from '../rpg/catalogue.js';
import { COMPETENCES_ACTIVES, majLameLancee, rueeMaj, rendreLame } from './competences.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _g = new THREE.Vector3(), _ag = new THREE.Vector3();
const PALIERS = [
  { min: 0, nom: 'FROIDE', mult: 0.6 }, { min: 25, nom: 'ROUGE', mult: 1.0 }, { min: 60, nom: 'ORANGE', mult: 1.4 }, { min: 90, nom: 'BLANCHE', mult: 1.8 },
];

export class Joueur {
  constructor(jeu) {
    this.jeu = jeu;
    this.sq = new Squelette({ heaume: 'heaume_forgeron', arme: 'lame_braise', armeChaude: true, couleur: 0x7a7672, roughness: 0.7, braise: new THREE.Color(1.0, 0.45, 0.12) });
    jeu.rendu.scene.add(this.sq.racine);
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.cap = 0;                 // orientation (rad), 0 = +Z
    this.rayon = 0.42;
    this.stats = { pvMax: 100, vitesse: 6.4, decroissance: 5.5, degats: 1, chaleurGain: 1, trempeRayon: 1, esquiveDist: 4.6 };
    this.pv = 100;
    this.chaleur = 35;
    this.graceChaleur = 0;
    this.trempee = 0;
    this.etat = 'libre';
    this.t = 0;
    this.coup = null; this.tCoup = 0; this.touches = new Set(); this.charge = 0; this.maintien = false;
    this.depart = { P: GARDE.P.clone(), D: GARDE.D.clone() };
    this.P = GARDE.P.clone(); this.D = GARDE.D.clone(); this.T = new THREE.Vector3(1, 0, 0);
    this.rotationCoup = 0;
    this.avanceRestante = 0; this.avanceDir = new THREE.Vector3();
    this.esq = { t: 0, dir: new THREE.Vector3(), fantome: 0 };
    this.invincible = 0;
    this.phase = 0; this.vitesseAnim = 0;
    this.contre = { reste: 0, cible: null };
    this.cible = null;            // verrouillage
    this.prochainLeger = null; this.memoireCombo = 0;
    this.base = new THREE.Vector3(); this.pointe = new THREE.Vector3();
    this.baseAvant = new THREE.Vector3(); this.pointeAvant = new THREE.Vector3();
    this.couleurChaleur = new THREE.Color();
    // lumière de la lame : partagée et permanente (changer le nombre de lumières recompile tous les matériaux)
    this.lumiere = jeu.lumiereLame;
    this.mort = false;
    this.gravures = null;
    this.compteurs = { gresille: 0, goutte: 0, raclement: 0, braise: 0 };
    this.secousseTorse = 0;
    this.recharges = {};
    this.ctx = contexteBase(null);
    // armes vivantes : deux âmes portées, une en main (Q pour permuter)
    this.armes = [new ArmeVivante(this, { ame: 'braise' }), null];
    this.iArme = 0;
    this.armes[0].activer();
    this.grimoire = new Grimoire(this);
    this.lumiereRosace = null;
    this.buffCri = 0;
    this.zonesBrulantes = [];
    this.lameLancee = null;
    this.etatCompetence = null;
    this.sq.maj();
    this.sq.lameMonde(this.base, this.pointe);
  }

  get palier() { let p = PALIERS[0]; for (const q of PALIERS) if (this.chaleur >= q.min) p = q; return p; }
  get h() { return Math.min(1, this.chaleur / 100); }
  regle(id) { return !!(this.regles && this.regles.has(id)); }
  get chaleurMax() { return this.regle('brasierSansFond') ? 150 : 100; }
  /** Multiplicateur de dégâts lié à la chaleur (paliers + clés de voûte). */
  get armeV() { return this.armes[this.iArme]; }
  get forme() { return this.armeV.def; }
  multChaleur() {
    const av = this.armeV;
    let m = av && av.ame.inverse ? 0.8 + (1 - this.h) * 0.5 : this.palier.mult;
    if (this.regle('brasierSansFond')) m *= 1 + Math.max(0, this.chaleur - 100) / 100;
    if (this.regle('armureDeSuie')) m = Math.min(1, m);
    return m * (av ? av.def.degats : 1);
  }

  placer(x, z, cap = 0) { this.pos.set(x, 0, z); this.vel.set(0, 0, 0); this.cap = cap; }

  // ================================================================= mise à jour
  maj(dt, E, camYaw) {
    const J = this.jeu;
    this.t += dt;
    if (this.mort) { this._animMort(dt); return; }
    this.invincible = Math.max(0, this.invincible - dt);
    this.trempee = Math.max(0, this.trempee - dt);
    this.contre.reste = Math.max(0, this.contre.reste - dt / Math.max(0.3, J.juice.echelle));
    this.memoireCombo = Math.max(0, this.memoireCombo - dt);
    // chaleur
    const eau = J.arene ? J.arene.eau(this.pos.x, this.pos.z) : 0;
    this.dansEau = eau;
    const froidEau = (this.gravures && this.gravures.a('h_noye')) || this.regle('eauBenie') ? 0 : eau * 6;
    if (this.regle('eauBenie') && eau > 0.25) this.soigner(this.stats.pvMax * 0.02 * dt);
    const kDec = (this.regle('brasierSansFond') ? 2 : 1) * (this.regle('larmesDeLaNoyee') ? 1.3 : 1);
    if (this.graceChaleur > 0) this.graceChaleur -= dt;
    else {
      // hors combat la braise couve : elle ne retombe vraiment que face aux armures
      const combat = J.ennemis && J.ennemis.some((e) => e.vivant);
      this.chaleur = Math.max(0, this.chaleur - (combat ? this.stats.decroissance * kDec + froidEau : 1) * dt);
    }
    if (J.zoneFroide) this.chaleur = Math.max(0, this.chaleur - J.zoneFroide(this.pos) * dt);
    if (this.gravures) this.gravures.maj(dt);
    for (const k in this.recharges) this.recharges[k] = Math.max(0, this.recharges[k] - dt);
    this.buffCri = Math.max(0, this.buffCri - dt);
    if (this.stats.regenPv) this.soigner(this.stats.regenPv * dt);
    if (this.stats.chaleurMin) this.chaleur = Math.max(this.chaleur, this.stats.chaleurMin);
    majLameLancee(this, dt);
    this._zonesBrulantes(dt);
    this._majForme(dt);

    // déplacement voulu (relatif à la caméra)
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    this.camYaw = camYaw;
    this.dirCamera = (this.dirCamera || new THREE.Vector3()).set(fx, 0, fz);
    const mx = E.axeMouv.x, my = E.axeMouv.y;
    // avant caméra = (sin, cos) ; droite caméra = (-cos, sin)
    const dir = _v.set(fx * my - fz * mx, 0, fz * my + fx * mx);
    const intensite = Math.min(1, dir.length());
    if (intensite > 0.01) dir.normalize();
    this.entreeDir = dir.clone(); this.entreeForce = intensite;

    switch (this.etat) {
      case 'libre': this._libre(dt, E, dir, intensite); break;
      case 'attaque': this._attaque(dt, E, dir, intensite); break;
      case 'esquive': this._esquive(dt, E, dir, intensite); break;
      case 'trempe': this._trempe(dt, E); break;
      case 'touche': this._touche(dt); break;
      case 'competence': this._competence(dt, E); break;
      case 'signe': this.grimoire.majJoueur(dt, E, dir, intensite); break;
    }
    // intégration
    this.pos.addScaledVector(this.vel, dt);
    if (J.arene) J.arene.contraindre(this.pos, this.rayon);
    this._poser(dt);
    this._effetsLame(dt);
  }

  // ----------------------------------------------------------------- états
  _libre(dt, E, dir, k) {
    const vMax = this.stats.vitesse * (this.palier.nom === 'BLANCHE' ? 1.08 : 1) * (this.lumiereRosace && this.lumiereRosace.vert ? 1 + 0.03 * this.lumiereRosace.vert : 1);
    const cible = _w.copy(dir).multiplyScalar(vMax * k);
    const acc = k > 0.05 ? 16 : 20;
    this.vel.x = damp(this.vel.x, cible.x, acc, dt); this.vel.z = damp(this.vel.z, cible.z, acc, dt);
    if (k > 0.05) this.cap = dampAngle(this.cap, Math.atan2(dir.x, dir.z), 16, dt);
    if (this.cible && this.cible.vivant && k < 0.05) this.cap = dampAngle(this.cap, this._capVers(this.cible.pos), 8, dt);
    this._entreesAction(E, true);
  }

  ctxVitesse() { return this.ctx ? this.ctx.vitesse : 1; }

  _entreesAction(E, libre) {
    if (E.consommer('esquive')) return this.debuterEsquive();
    if (E.consommer('signe')) { if (this.grimoire.debuter()) return true; }
    if (E.consommer('permuter')) this.permuter();
    if (E.consommer('trempe')) { if (this.utiliser('trempe')) return true; }
    if (E.consommer('art')) { if (this.utiliserArt()) return true; }
    const F = this.forme;
    if (E.consommer('taille')) {
      this.ctx = contexteBase(this, 'taille');
      if (this.lameLancee) return this.debuterCoup(this.memoireCombo > 0 && this.prochainLeger === 'gantelet2' ? 'gantelet2' : 'gantelet1');
      if (this.contre.reste > 0 && this.contre.cible && this.contre.cible.vivant) return this.debuterCoup(F.estoc, { contre: true });
      const suite = this.memoireCombo > 0 && this.prochainLeger && COUPS[this.prochainLeger] ? this.prochainLeger : F.legers;
      return this.debuterCoup(suite);
    }
    if (E.consommer('marteau')) {
      this.ctx = contexteBase(this, 'marteau');
      if (this.lameLancee) return this.debuterCoup('gantelet1');
      if (this.contre.reste > 0 && this.contre.cible && this.contre.cible.vivant) return this.debuterCoup(F.lourd, { contre: true });
      return this.debuterCoup(this.memoireCombo > 0 && F.envol && this.prochainLeger === 'leger3' ? F.envol : F.lourd);
    }
    return false;
  }

  /** Art de l'arme en main (touche E). */
  utiliserArt() {
    const art = this.armeV.ame.art;
    const id = ART_VERS_COMPETENCE[art] || 'cri';
    if (this.lameLancee && id === 'ancre' && this.lameLancee.harpon !== (art === 'harpon')) { this.jeu.hud && this.jeu.hud.refus('Il te faut ton arme'); return false; }
    return this.utiliser(id, false, art);
  }

  /** Permute les deux armes portées (Q). */
  permuter(silencieux = false) {
    const J = this.jeu;
    const autre = this.armes[1 - this.iArme];
    if (!autre) { if (!silencieux) J.hud && J.hud.refus('Pas de seconde arme — équipe-la dans l\'inventaire'); return false; }
    if (this.lameLancee) { if (!silencieux) J.hud && J.hud.refus('Il te faut ton arme'); return false; }
    if (this.etat === 'competence' || this.etat === 'signe') return false;
    this.armeV.desactiver();
    this.iArme = 1 - this.iArme;
    this.armeV.forme = 'froide'; this.armeV.k = 0; this.armeV.majForme(this.chaleur); this.armeV.k = this.armeV.kCible;
    this.armeV.activer(); this.armeV.maj(0);
    this.prochainLeger = null; this.memoireCombo = 0;
    if (!silencieux) {
      J.fantomes.capturer(this.sq.racine, new THREE.Color(1, 0.55, 0.2), 0.3);
      J.particules.braises(_w.copy(this.pos).setY(1.1), 24, 0.5, 2);
      J.particules.etincelles(_w.copy(this.pos).setY(1.2), _u.set(0, 1, 0), 30, 5, Math.max(0.4, this.h), 1.4);
      J.trainee.couper();
      J.hud && J.hud.majArmes && J.hud.majArmes(this, true);
    }
    return true;
  }

  /** Forme de l'arme (froide ↔ fusion) : la transformation se voit, se sent et change les coups. */
  _majForme(dt) {
    const av = this.armeV; if (!av) return;
    const ch = av.majForme(this.chaleur);
    av.maj(dt);
    for (const a of this.armes) if (a && a !== av && a.tete) a.H = null;
    if (!ch) return;
    const J = this.jeu;
    this.prochainLeger = null;
    const p = _w.lerpVectors(this.base, this.pointe, 0.6);
    const vers = ch === 'fusion' ? !av.ame.inverse : av.ame.inverse;
    if (vers) {
      // l'acier fond et prend sa forme de fusion
      J.particules.etincelles(p, _u.set(0, 1, 0), 70, 8, 1, 1.6);
      J.particules.braises(p, 30, 0.4, 2.5);
      for (let i = 0; i < 6; i++) J.particules.goutteFondue(_w.lerpVectors(this.base, this.pointe, Math.random()));
      J.lumieres.flash(p, new THREE.Color(1, 0.6, 0.25), 55, 0.35, 9);
      J.distorsions.onde(p, 2.6, 1, 0.4, 0.14);
      J.juice.zoom(-2.5); J.juice.aberration(0.5); J.juice.vibrer(0.3, 0.5, 160);
    } else {
      // l'acier se fige : nuage de vapeur
      J.particules.vapeur(p, 16, 0.5, 1.6, 0.6);
      J.particules.cendres(p, _u.set(0, 1, 0), 10, 2);
    }
    J.fantomes.capturer(this.sq.racine, vers ? new THREE.Color(1, 0.5, 0.15) : new THREE.Color(0.5, 0.7, 1), 0.25);
    J.hud && J.hud.majArmes && J.hud.majArmes(this, true);
  }

  /** Lance une compétence de la barre (coût en chaleur, recharge, soutiens). */
  utiliser(id, echo = false, art = null) {
    const J = this.jeu;
    const slot = id === 'trempe' ? 'trempe' : 'art';
    const ctx = contexteBase(this, id); ctx.art = art;
    if (echo) ctx.degats *= 0.6;
    const info = COMPETENCES[id];
    if (id === 'trempe') {
      if (this.lameLancee) { J.hud && J.hud.refus('Il te faut ta lame'); return false; }
      if (this.chaleur < (this.stats.trempeMin ?? 12)) { J.hud && J.hud.refus('Lame trop froide pour tremper'); return false; }
      this.ctx = ctx; return this.debuterTrempe();
    }
    if (this.recharges[id] > 0) { J.hud && J.hud.refus('Recharge'); return false; }
    const cout = info.canal ? 0 : (info.cout || 0) * ctx.cout * (this.stats.coutChaleur || 1);
    if (!echo && cout > this.chaleur) {
      // Sceau du Sang-Braise : le manque se paie en vie
      if (this.regle('sangPourBraise') && this.pv > 1) { this.pv = Math.max(1, this.pv - (cout - this.chaleur) * 2); this.chaleur = cout; J.juice.sang = Math.max(J.juice.sang, 0.5); }
      else { J.hud && J.hud.refus('Pas assez de chaleur'); return false; }
    }
    if (this.lameLancee && id !== 'ancre' && id !== 'cri' && id !== 'pas') { J.hud && J.hud.refus('Il te faut ton arme'); return false; }
    const comp = COMPETENCES_ACTIVES[id]; if (!comp) return false;
    this.ctx = ctx;
    this.depart.P.copy(this.P); this.depart.D.copy(this.D);
    this.coup = null; this.avanceTotal = undefined; this.maintien = false;
    if (!comp.debut(this, ctx, slot)) return false;
    if (!echo) this.chaleur -= cout;
    if (info.recharge) this.recharges[id] = info.recharge;
    this.etat = 'competence'; this.echoEnAttente = ctx.echo && !echo ? id : null;
    J.stats && (J.stats.competences = (J.stats.competences || 0) + 1);
    return true;
  }

  _competence(dt, E) {
    const s = this.etatCompetence; if (!s) { this.etat = 'libre'; return; }
    this.vel.x = damp(this.vel.x, 0, s.id === 'tourbillon' ? 0 : 10, dt); this.vel.z = damp(this.vel.z, 0, s.id === 'tourbillon' ? 0 : 10, dt);
    const fini = s.id === 'ruee' ? rueeMaj(this, dt) : COMPETENCES_ACTIVES[s.id].maj(this, dt, E);
    // annulation par l'esquive (sauf pendant la ruée)
    if (s.id !== 'ruee' && E.enAttente('esquive') && (fini || s.t > 0.1)) { E.consommer('esquive'); this.etatCompetence = null; this.rotationCoup = 0; return this.debuterEsquive(); }
    if (fini) {
      this.etatCompetence = null; this.etat = 'libre'; this.rotationCoup = 0;
      if (this.echoEnAttente) { const id = this.echoEnAttente; this.echoEnAttente = null; this.utiliser(id, true); }
    }
  }

  _zonesBrulantes(dt) {
    const J = this.jeu, z = this.zonesBrulantes;
    for (let i = z.length - 1; i >= 0; i--) {
      const b = z[i]; b.t -= dt;
      if (b.t <= 0) { z.splice(i, 1); continue; }
      if (Math.random() < dt * 6) J.particules.flammeche(_v.copy(b.p).setY(0.15), _w.set(0, 1, 0));
      b.tick = (b.tick || 0) - dt;
      if (b.tick <= 0) { b.tick = 0.25; J.combat.frapperZone(_v.copy(b.p).setY(0.5), b.r, { degats: b.degats || 4, felures: 0, recul: 0, poids: 0.05, ctx: b.ctx, cle: 'cendre', source: this, discret: true }); }
    }
  }

  debuterCoup(cle, opts = {}) {
    const J = this.jeu;
    const c = COUPS[cle];
    this.coup = c; this.tCoup = 0; this.touches.clear(); this.etat = 'attaque'; this.maintien = false; this.charge = 0;
    this.optsCoup = opts;
    this.depart.P.copy(this.P); this.depart.D.copy(this.D);
    this.jeu.trainee.couper();
    // aide à la visée : on se tourne vers l'ennemi le plus pertinent et on règle la fente
    let cible = null;
    if (opts.contre) cible = this.contre.cible;
    else cible = this.cible && this.cible.vivant ? this.cible : J.combat.meilleureCible(this.pos, this.entreeForce > 0.1 ? this.entreeDir : this.dirCamera, this.cap, 5.5, 1.4);
    let avance = c.avance;
    if (cible) {
      this.cap = this._capVers(cible.pos);
      const d = Math.hypot(cible.pos.x - this.pos.x, cible.pos.z - this.pos.z);
      avance = clamp(d - (cible.rayon + 0.95), 0, c.estoc ? 5.5 : Math.max(c.avance * 2.2, 2.4));
      if (opts.contre) {
        // téléportation fulgurante sur l'attaquant
        const dx = this.pos.x - cible.pos.x, dz = this.pos.z - cible.pos.z, l = Math.hypot(dx, dz) || 1;
        this.jeu.fantomes.capturer(this.sq.racine, new THREE.Color(1, 0.5, 0.2), 0.4);
        this.pos.set(cible.pos.x + dx / l * 1.4, 0, cible.pos.z + dz / l * 1.4);
        this.cap = this._capVers(cible.pos); avance = 0.3;
        this.contre.reste = 0;
        J.juice.flouRadial(0.6); J.juice.zoom(-5);
      }
    } else this.cap = this.entreeForce > 0.1 ? Math.atan2(this.entreeDir.x, this.entreeDir.z) : this.camYaw;
    this.avanceRestante = avance;
    this.avanceDir.set(Math.sin(this.cap), 0, Math.cos(this.cap));
    this.vel.multiplyScalar(0.3);
    let suite = c.suite || null;
    if (c.cle === 'estoc' && this.forme.legers !== 'leger1') suite = COUPS[this.forme.legers].suite;
    this.prochainLeger = suite;
    this.actifSignale = false;
    return true;
  }

  _attaque(dt, E, dir, k) {
    const c = this.coup;
    const echelle = (this.palier.nom === 'BLANCHE' && !this.armeV.ame.inverse ? 1.15 : 1) * (this.stats.vitesseCoups || 1) * (this.forme.vitesse || 1) * (this.lumiereRosace && this.lumiereRosace.vert ? 1 + 0.03 * this.lumiereRosace.vert : 1);
    // lourd maintenu : on fige à la fin de l'armement et on charge
    if (c.cle === 'lourd' && !this.maintien && this.tCoup + dt * echelle >= c.armement - 0.01 && E.maintenu('marteau') && !this.optsCoup.contre) {
      this.maintien = true;
    }
    if (this.maintien) {
      this.tCoup = c.armement - 0.011;
      this.charge = Math.min(1, this.charge + dt / 0.8);
      this.vel.x = damp(this.vel.x, 0, 12, dt); this.vel.z = damp(this.vel.z, 0, 12, dt);
      this.cap = dampAngle(this.cap, k > 0.05 ? Math.atan2(dir.x, dir.z) : this.cap, 6, dt);
      const J = this.jeu;
      if (Math.random() < 0.6) J.particules.braises(this.pointe, 1, 0.1, 0.6);
      J.juice.secouer(0.012 * this.charge);
      this.chaleur = Math.min(100, this.chaleur + dt * 10);
      if (!E.maintenu('marteau') || this.charge >= 1) {
        this.maintien = false;
        const ch = this.charge;
        this.debuterCoup('lourdCharge', { charge: ch });
        this.tCoup = COUPS.lourdCharge.armement * 0.6;
        this.chargeLache = ch;
      }
      return;
    }
    const avant = this.tCoup;
    this.tCoup += dt * echelle;
    const t = this.tCoup;
    // fente : on avance pendant la fin de l'armement et l'actif
    const debutFente = c.armement * 0.6, finFente = c.armement + c.actif;
    if (t > debutFente && avant < finFente && this.avanceRestante > 0) {
      const portion = (Math.min(t, finFente) - Math.max(avant, debutFente)) / (finFente - debutFente);
      const pas = Math.min(this.avanceRestante, (this.avanceTotal ?? (this.avanceTotal = this.avanceRestante)) * portion * 1.0);
      this.pos.addScaledVector(this.avanceDir, pas);
      this.avanceRestante -= pas;
    }
    this.vel.x = damp(this.vel.x, 0, 14, dt); this.vel.z = damp(this.vel.z, 0, 14, dt);
    // annulations
    const actifFini = t > c.armement + c.actif;
    // coup lourd qui percute le sol : fissure incandescente, poussière, débris soulevés
    if (c.sol && actifFini && avant <= c.armement + c.actif) this._impactSol(c);
    const enActif = t >= c.armement && !actifFini;
    if (enActif && !this.actifSignale) { this.actifSignale = true; this._surActif(c); }
    if (!enActif && E.enAttente('esquive')) { E.consommer('esquive'); this.avanceTotal = undefined; return this.debuterEsquive(); }
    if (t >= c.annulable) {
      const F = this.forme;
      if (E.enAttente('taille') && this.prochainLeger) { E.consommer('taille'); this.avanceTotal = undefined; return this.debuterCoup(this.contre.reste > 0 ? F.estoc : this.prochainLeger, { contre: this.contre.reste > 0 }); }
      if (E.enAttente('marteau') && !c.lourd) { E.consommer('marteau'); this.avanceTotal = undefined; return this.debuterCoup((c.cle === 'leger2' || c.cle === 'leger3') && F.envol ? F.envol : F.lourd, { contre: this.contre.reste > 0 }); }
      // permutation foudroyante : changer d'arme en plein enchaînement déclenche son coup lourd
      if (E.enAttente('permuter') && !this.lameLancee) { E.consommer('permuter'); if (this.permuter()) { this.avanceTotal = undefined; this.jeu.juice.flouRadial(0.5); return this.debuterCoup(this.forme.lourd, { relais: true }); } }
      if (E.enAttente('art')) { E.consommer('art'); this.avanceTotal = undefined; if (this.utiliserArt()) return; }
      if (E.enAttente('signe')) { E.consommer('signe'); this.avanceTotal = undefined; if (this.grimoire.debuter()) return; }
      if (E.enAttente('trempe') && this.chaleur >= (this.stats.trempeMin ?? 12)) { E.consommer('trempe'); this.avanceTotal = undefined; return this.debuterTrempe(); }
    }
    if (t >= c.duree) {
      this.etat = 'libre'; this.coup = null; this.avanceTotal = undefined;
      this.memoireCombo = 0.3;
      return;
    }
  }

  _impactSol(c) {
    const J = this.jeu;
    const p = _v.copy(this.pointe).setY(0.02).clone();
    const k = c.cle === 'lourdCharge' ? 1 + (this.chargeLache || 0) : 0.6;
    // Joug du Bourdon : marteau-pilon chargé à fond = onde qui fêle
    if (this.regle('ondeLourde') && c.cle === 'lourdCharge' && (this.chargeLache || 0) > 0.95) {
      for (const e of J.ennemis) if (e.vivant && e.etat !== 'apparition' && e.pos.distanceTo(p) < 4) { e.felures = Math.min(5, e.felures + 1); e.flash = 0.6; }
      J.distorsions.onde(_w.copy(p).setY(0.5), 4.5, 1.2, 0.45, 0.08);
    }
    J.marques.fissure(p, 1.6 + k * 1.6, Math.max(0.35, this.h), 2.5 + k * 2);
    J.particules.poussiere(p, Math.round(10 + k * 16), 0.4, 2 + k * 2);
    J.particules.etincelles(_w.copy(p).setY(0.1), _u.set(0, 1, 0), Math.round(30 + k * 50), 7 + k * 5, Math.max(0.5, this.h), 1.2);
    J.distorsions.onde(_w.copy(p).setY(0.4), 1.8 + k * 2, 0.7 + k * 0.5, 0.35, 0.12);
    J.eclats.souffle(p, 2.5 + k * 2, 3 + k * 5);
    if (this.dansEau > 0.2 || J.arene.eau(p.x, p.z) > 0.2) J.particules.eclabousse(p, 30 + Math.round(k * 30), 3 + k * 2);
    if (c.onde || c.cle === 'lourdCharge') J.combat.frapperZone(_w.copy(p).setY(0.6), (c.onde || 3) * (this.stats.zone || 1) * (0.6 + (this.chargeLache || 0) * 0.5), { degats: 14, felures: 1, recul: 4, poids: 0.4, ctx: this.ctx, cle: 'onde-marteau', discret: true });
    J.juice.secouer(0.15 + k * 0.25);
  }

  debuterEsquive() {
    const J = this.jeu;
    this.etat = 'esquive'; this.esq.t = 0; this.esq.fantome = 0;
    const d = this.entreeForce > 0.1 ? this.entreeDir : _u.set(-Math.sin(this.cap), 0, -Math.cos(this.cap));
    this.esq.dir.copy(d).normalize();
    this.esq.distance = this.stats.esquiveDist;
    this.invincible = this.regle('pasDuPenitent') ? 0 : 0.27;
    this.coup = null; this.avanceTotal = undefined;
    // Ailes de Cendre : l'esquive laisse une traînée de braise
    if (this.regle('traineeBraise') && this.chaleur >= 8) {
      this.chaleur -= 8;
      const d0 = this.pos.clone(), d1 = this.pos.clone().addScaledVector(this.entreeForce > 0.1 ? this.entreeDir : _u.set(-Math.sin(this.cap), 0, -Math.cos(this.cap)), this.stats.esquiveDist);
      for (let i = 0; i <= 5; i++) { const p = d0.clone().lerp(d1, i / 5); this.zonesBrulantes.push({ p, r: 0.9, t: 2, ctx: this.ctx, degats: 5 }); this.jeu.particules.braises(_w.copy(p).setY(0.2), 4, 0.3, 0.8); }
    }
    this.vel.set(0, 0, 0);
    J.trainee.couper();
    this.gravures && this.gravures.surEsquive();
    J.particules.poussiere(this.pos, 6, 0.3, 1.5);
    if (this.dansEau > 0.2) J.particules.eclabousse(this.pos, 18, 3);
    if (this.entreeForce > 0.1) this.cap = Math.atan2(this.esq.dir.x, this.esq.dir.z);
    this.depart.P.copy(this.P); this.depart.D.copy(this.D);
    return true;
  }

  _esquive(dt, E) {
    const J = this.jeu;
    const D = 0.34; const avant = this.esq.t;
    this.esq.t += dt;
    const k0 = ease.outCubic(Math.min(1, avant / D)), k1 = ease.outCubic(Math.min(1, this.esq.t / D));
    this.pos.addScaledVector(this.esq.dir, (k1 - k0) * this.esq.distance);
    this.esq.fantome -= dt;
    if (this.esq.fantome <= 0 && this.esq.t < 0.24) { this.esq.fantome = 0.055; J.fantomes.capturer(this.sq.racine, this.contre.reste > 0 ? new THREE.Color(1, 0.45, 0.15) : new THREE.Color(0.35, 0.55, 1.0), 0.32); }
    if (this.esq.t > 0.2) {
      if (E.enAttente('taille')) { E.consommer('taille'); return this.debuterCoup(this.forme.estoc, { contre: this.contre.reste > 0 }); }
      if (E.enAttente('marteau')) { E.consommer('marteau'); return this.debuterCoup(this.forme.lourd, { contre: this.contre.reste > 0 }); }
    }
    if (this.esq.t > 0.26 && E.enAttente('esquive')) { E.consommer('esquive'); return this.debuterEsquive(); }
    if (this.esq.t >= D) { this.etat = 'libre'; this.vel.copy(this.esq.dir).multiplyScalar(this.stats.vitesse * 0.6); }
  }

  /** Appelé par le combat quand un coup ennemi aurait touché pendant l'esquive. */
  esquiveParfaite(attaquant) {
    if (this.etat !== 'esquive' || this.esq.t > this.fenetreContre()) return false;
    const J = this.jeu;
    this.contre.reste = 1.1; this.contre.cible = attaquant;
    this.gravures && this.gravures.surContre();
    const long = this.regle('ralentiProlonge') ? 1.6 : 0.9;
    this.contre.critique = this.regle('ralentiProlonge');
    J.juice.ralenti(0.28, long); J.juice.contre = long; J.juice.zoom(-4); J.juice.aberration(1); J.juice.vibrer(0.2, 0.6, 120);
    this.chaleur = Math.min(100, this.chaleur + 15);
    J.hud && J.hud.annonce('CONTRE-COUP', 'contre');
    J.stats && J.stats.contres++;
    return true;
  }

  fenetreContre() { const base = (this.stats.fenetreContre || 0.18) + (this.lumiereRosace && this.lumiereRosace.vert ? 0.04 : 0); return this.regle('pasDuPenitent') ? base * (0.4 / 0.18) : base; }

  debuterTrempe() {
    this.etat = 'trempe'; this.tTrempe = 0; this.trempeFaite = false;
    this.depart.P.copy(this.P); this.depart.D.copy(this.D);
    this.coup = null; this.avanceTotal = undefined;
    this.vel.multiplyScalar(0.2);
    const c = this.jeu.combat.meilleureCible(this.pos, this.entreeForce > 0.1 ? this.entreeDir : this.dirCamera, this.cap, 4, 1.4);
    if (c) this.cap = this._capVers(c.pos); else if (this.entreeForce < 0.1 && this.camYaw !== undefined) this.cap = this.camYaw;
    this.jeu.trainee.couper();
    return true;
  }

  _trempe(dt) {
    const J = this.jeu;
    this.tTrempe += dt;
    const t = this.tTrempe;
    this.vel.x = damp(this.vel.x, 0, 12, dt); this.vel.z = damp(this.vel.z, 0, 12, dt);
    if (t >= 0.24 && !this.trempeFaite) {
      this.trempeFaite = true;
      const p = _w.set(Math.sin(this.cap) * 0.75, 0, Math.cos(this.cap) * 0.75).add(this.pos);
      J.combat.trempe(this, p.clone());
    }
    if (t >= 0.72) { this.etat = 'libre'; }
  }

  recevoir(degats, source, opts = {}) {
    const J = this.jeu;
    if (this.mort) return false;
    if (this.etat === 'esquive') {
      if (this.esq.t <= this.fenetreContre() && this.esquiveParfaite(source)) return false;
      if (this.invincible > 0 && !opts.imparable) return false;
    }
    if (this.invincible > 0 && this.etat !== 'esquive') return false;
    if (this.grimoire.actif) this.grimoire.annuler();
    const reduc = Math.min(0.85, (this.stats.reduction || 0) + reductionArmure(this.stats.armure || 0, degats));
    let mult = 1 - reduc;
    if (this.regle('armureDeSuie')) mult *= 1 - Math.min(this.chaleur, 150) / 400;
    if (this.lumiereRosace && this.lumiereRosace.violet) mult *= Math.max(0.5, 1 - 0.03 * this.lumiereRosace.violet);
    if (source && source.affaibli > 0) mult *= 0.75;
    this.pv -= degats * mult;
    J.stats && (J.stats.degatsRecus += degats);
    this.invincible = 0.6;
    this.etat = 'touche'; this.tTouche = 0; this.coup = null; this.avanceTotal = undefined; this.maintien = false;
    const dx = this.pos.x - source.pos.x, dz = this.pos.z - source.pos.z, l = Math.hypot(dx, dz) || 1;
    this.vel.set(dx / l * 7, 0, dz / l * 7);
    this.cap = Math.atan2(-dx, -dz);
    J.juice.arret(0.09); J.juice.secouer(0.55); J.juice.sang = Math.max(J.juice.sang, 0.8); J.juice.aberration(1.2); J.juice.zoom(3); J.juice.vibrer(0.8, 1, 260);
    J.particules.etincelles(_w.copy(this.pos).setY(1.3), _u.set(dx / l, 0.2, dz / l), 40, 7, 0.5);
    J.particules.cendres(_w.copy(this.pos).setY(1.3), _u.set(dx / l, 0.3, dz / l), 10, 3);
    J.lumieres.flash(_w.copy(this.pos).setY(1.5), new THREE.Color(1, 0.3, 0.1), 30, 0.2);
    J.hud && J.hud.degats();
    if (J.combat) J.combat.casserCombo();
    if (this.pv <= 0 && this.regle('secondeNoyade') && this.t - (this.derniereNoyade ?? -999) > 60) {
      // Cœur de la Noyée : on reste debout à 1 PV et une trempe gratuite éclate
      this.derniereNoyade = this.t; this.pv = 1; this.invincible = 1.2;
      J.hud && J.hud.annonce('SECONDE NOYADE', 'eclat');
      J.combat.trempe(this, this.pos.clone(), { chaleurForcee: 50 });
    }
    if (this.pv <= 0) { this.pv = 0; this.mourir(); }
    return true;
  }

  soigner(n) { this.pv = Math.min(this.stats.pvMax, this.pv + n); }

  _touche(dt) {
    this.tTouche += dt;
    this.vel.x = damp(this.vel.x, 0, 7, dt); this.vel.z = damp(this.vel.z, 0, 7, dt);
    if (this.tTouche > 0.32) this.etat = 'libre';
  }

  mourir() {
    this.mort = true; this.etat = 'mort'; this.tMort = 0;
    if (this.grimoire.actif) this.grimoire.annuler();
    this.armeV.lacherChaine();
    this.jeu.surMortJoueur && this.jeu.surMortJoueur();
  }
  _animMort(dt) { this.tMort += dt; this.lumiere.intensity = damp(this.lumiere.intensity, 0, 2, dt); }

  _capVers(p) { return Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }

  /** Chauffe la lame (coups portés). */
  chauffer(n) {
    this.chaleur = Math.min(this.chaleurMax, this.chaleur + n * this.stats.chaleurGain * (this.buffCri > 0 ? 1.3 : 1));
    this.graceChaleur = 0.9;
  }

  // ================================================================= pose procédurale
  _poser(dt) {
    const sq = this.sq, j = sq.j;
    const vit = Math.hypot(this.vel.x, this.vel.z);
    this.vitesseAnim = damp(this.vitesseAnim, vit, 10, dt);
    this.phase += dt * (2.2 + this.vitesseAnim * 1.35);
    const course = sat(this.vitesseAnim / this.stats.vitesse);
    let flexion = 0.12, ecart = 0, penche = course * 0.22, torsion = 0, tangage = 0;
    let rot = 0;

    // pose de l'arme
    if (this.etat === 'attaque' && this.coup) {
      const r = evaluerCoup(this.coup, this.tCoup, this.depart, this.P, this.D, this.T);
      this.phaseCoup = r.phase; rot = r.rotation;
      const az = Math.atan2(this.P.x, this.P.z);
      torsion = clamp(-az * 0.45, -0.8, 0.8);
      flexion = 0.35; ecart = 0.25; penche = 0.18 + (r.phase === 'actif' ? 0.12 : 0);
      if (this.coup.lourd && r.phase !== 'armement') { flexion = 0.6; penche = 0.35; }
      if (this.maintien) { flexion = 0.45; penche = -0.05; tangage = -0.1; }
    } else if (this.etat === 'esquive') {
      const k = this.esq.t / 0.34;
      this.P.lerp(COURSE.P, 0.4); this.D.lerp(COURSE.D, 0.4).normalize(); this.T.set(0, 1, 0);
      flexion = 0.5 + Math.sin(k * Math.PI) * 0.35; penche = 0.45 * Math.sin(k * Math.PI);
      this.phaseCoup = null;
    } else if (this.etat === 'trempe') {
      const t = this.tTrempe;
      const haut = { P: new THREE.Vector3(0, 1.75, 0.3), D: new THREE.Vector3(0, -1, 0.15).normalize() };
      const bas = { P: new THREE.Vector3(0, 0.95, 0.62), D: new THREE.Vector3(0, -1, 0.05).normalize() };
      if (t < 0.2) { const k = ease.outCubic(t / 0.2); this.P.lerpVectors(this.depart.P, haut.P, k); this.D.lerpVectors(this.depart.D, haut.D, k).normalize(); flexion = 0.1; penche = -0.1; }
      else if (t < 0.26) { const k = ease.inExpo((t - 0.2) / 0.06); this.P.lerpVectors(haut.P, bas.P, k); this.D.copy(bas.D); flexion = 0.2 + k * 0.7; penche = k * 0.5; }
      else if (t < 0.5) { this.P.copy(bas.P); this.D.copy(bas.D); flexion = 0.9; penche = 0.5; }
      else { const k = ease.inOutQuad((t - 0.5) / 0.22); this.P.lerpVectors(bas.P, GARDE.P, k); this.D.lerpVectors(bas.D, GARDE.D, k).normalize(); flexion = 0.9 - k * 0.7; penche = 0.5 - k * 0.4; }
      this.T.set(1, 0, 0);
      this.phaseCoup = null;
    } else if (this.etat === 'competence' && this.etatCompetence) {
      const id = this.etatCompetence.id;
      let r;
      if (id === 'ruee') { this.P.set(-0.02, 1.22, 0.62); this.D.set(0, 0.02, 1); this.T.set(1, 0, 0); r = { flexion: 0.55, penche: 0.45 }; }
      else r = COMPETENCES_ACTIVES[id].pose(this) || {};
      flexion = r.flexion ?? flexion; penche = r.penche ?? penche; torsion = r.torsion ?? 0; rot = r.tourne ?? 0;
      this.phaseCoup = id === 'tourbillon' ? 'actif' : null;
    } else if (this.etat === 'signe') {
      const r = this.grimoire.pose();
      flexion = r.flexion; penche = r.penche; torsion = r.torsion || 0; this.phaseCoup = null;
    } else if (this.etat === 'touche') {
      this.P.lerp(GARDE.P, 0.2); this.D.lerp(GARDE.D, 0.2).normalize(); penche = -0.35; flexion = 0.3; this.phaseCoup = null;
    } else {
      // garde ↔ course
      const kc = ease.inOutQuad(course);
      const respiration = Math.sin(this.t * 2.1) * 0.012;
      _v.lerpVectors(GARDE.P, COURSE.P, kc); _v.y += respiration;
      this.P.x = damp(this.P.x, _v.x, 14, dt); this.P.y = damp(this.P.y, _v.y, 14, dt); this.P.z = damp(this.P.z, _v.z, 14, dt);
      _w.lerpVectors(GARDE.D, COURSE.D, kc).normalize();
      this.D.x = damp(this.D.x, _w.x, 12, dt); this.D.y = damp(this.D.y, _w.y, 12, dt); this.D.z = damp(this.D.z, _w.z, 12, dt); this.D.normalize();
      this.T.set(lerp(1, 0, kc), lerp(0, 1, kc), 0);
      this.phaseCoup = null;
    }
    this.rotationCoup = rot;

    // corps
    sq.racine.position.copy(this.pos);
    sq.racine.rotation.y = this.cap + rot;
    const rebond = Math.abs(Math.sin(this.phase)) * 0.05 * course;
    j.bassin.position.y = (0.98 - flexion * 0.16 - 0.02 * course + rebond) * sq.s;
    j.bassin.rotation.set(penche * 0.4, -torsion * 0.4 + Math.sin(this.phase) * 0.12 * course, 0);
    this.secousseTorse = damp(this.secousseTorse, 0, 10, dt);
    j.torse.rotation.set(penche * 0.6 + tangage + this.secousseTorse, torsion, Math.sin(this.phase) * 0.04 * course);
    j.tete.rotation.set(-penche * 0.7, -torsion * 0.6, 0);
    if (this.etat === 'attaque' || this.etat === 'trempe') sq.jambes(0, 0, flexion, -0.25 - ecart * 0.4, 0.35 + ecart * 0.3);
    else sq.jambes(this.phase, course, flexion * (1 - course), 0, 0);
    sq.maj();
    // arme + bras
    const mains = this.forme.mains;
    // poings : les coups pairs partent de la main gauche
    const mainGauche = mains === 'poings' && this.etat === 'attaque' && this.coup && /[24]$/.test(this.coup.cle);
    if (mainGauche) { this.P.x = -this.P.x; this.D.x = -this.D.x; this.T.x = -this.T.x; }
    if (!this.lameLancee) sq.placerArme(this.P, this.D, this.T);
    sq.racine.updateMatrixWorld(true);
    const M = sq.racine.matrixWorld;
    const grip = _v.copy(this.P).applyMatrix4(M);
    const axe = _w.copy(this.D).transformDirection(M);
    let gauche;
    if (this.lameLancee) gauche = _g.set(0.12, 1.25, 0.32).applyMatrix4(M);
    else if (mains === 'lance' || mains === 'faux') gauche = _g.copy(grip).addScaledVector(axe, (mains === 'faux' ? 0.55 : 0.5) * sq.s);
    else if (mains === 'une') gauche = _g.set(0.3, 1.02 + Math.sin(this.t * 2.1) * 0.01, 0.16).applyMatrix4(M);
    else if (mains === 'poings') gauche = _g.set(mainGauche ? -0.17 : 0.17, 1.32, 0.3).applyMatrix4(M);
    else gauche = _g.copy(grip).addScaledVector(axe, -0.12 * sq.s);
    const axeGarde = _ag.set(0, 0.3, 1).transformDirection(M);
    const q = sq.racine.quaternion;
    const coudeD = new THREE.Vector3(-0.7, -0.6, -0.4).applyQuaternion(q), coudeG = new THREE.Vector3(0.7, -0.6, -0.4).applyQuaternion(q);
    if (mainGauche) { sq.ikBras('G', grip, axe, coudeG); sq.ikBras('D', gauche, axeGarde, coudeD); }
    else if (mains === 'poings' && !this.lameLancee) { sq.ikBras('D', grip, axe, coudeD); sq.ikBras('G', gauche, axeGarde, coudeG); }
    else { sq.ikBras('D', grip, axe, coudeD); sq.ikBras('G', gauche, axe, coudeG); }
    if (mainGauche) { this.P.x = -this.P.x; this.D.x = -this.D.x; this.T.x = -this.T.x; }
    // tranchant (monde)
    this.baseAvant.copy(this.base); this.pointeAvant.copy(this.pointe);
    this.armeV.segmentMonde(this.base, this.pointe);
    if (this.longueurLame && this.longueurLame !== 1) this.pointe.sub(this.base).multiplyScalar(this.longueurLame).add(this.base);
  }

  /** Remplace la lame tenue (Fendoir, Aiguille…) en gardant le matériau chauffé. */
  changerLame(nom) { this.equiperArmes([{ ame: nom === 'fendoir' ? 'fendoir' : 'braise' }, this.armes[1] && this.armes[1].objet]); }

  /** Équipe les deux armes vivantes (objets d'inventaire ou {ame}). */
  equiperArmes(objets) {
    const cle = (o) => (o ? (o.id || '') + ':' + (o.ame || (o.visuel && o.visuel.mesh) || 'braise') : '');
    const avant = this.armes.map((a) => (a ? cle(a.objet) : ''));
    const apres = objets.map(cle);
    if (avant[0] === apres[0] && avant[1] === apres[1]) return;
    if (this.lameLancee) rendreLame(this);
    this.armeV.desactiver();
    for (let i = 0; i < 2; i++) {
      if (avant[i] === apres[i] && this.armes[i]) continue;
      this.armes[i] = objets[i] ? new ArmeVivante(this, objets[i]) : null;
    }
    if (!this.armes[0]) { this.armes[0] = this.armes[1] || new ArmeVivante(this, { ame: 'braise' }); this.armes[1] = this.armes[0] === this.armes[1] ? null : this.armes[1]; }
    if (!this.armes[this.iArme]) this.iArme = 0;
    this.armeV.forme = 'froide'; this.armeV.majForme(this.chaleur); this.armeV.k = this.armeV.kCible;
    this.armeV.activer(); this.armeV.maj(0);
    this.prochainLeger = null;
  }

  /** Effets propres à la forme au début de la phase active d'un coup (croissants de la faux…). */
  _surActif(c) {
    const J = this.jeu, av = this.armeV;
    if (av.id === 'faux' && av.forme === 'fusion' && !c.poing) {
      const dir = _u.set(Math.sin(this.cap), 0, Math.cos(this.cap));
      J.sorts && J.sorts.croissant(_w.copy(this.pos).setY(1.1).addScaledVector(dir, 0.8), dir.clone(), { degats: c.degats * 0.7, ctx: this.ctx, inclinaison: c.lourd ? Math.PI / 2 : (c.a1 > c.a0 ? 0.25 : -0.25) });
    }
  }

  /** Effets propres à la forme quand un coup d'arme touche (appelé par le combat). */
  surCoupArme(e, c, point) {
    const J = this.jeu, av = this.armeV, fusion = av.forme === 'fusion';
    if (c.poing && this.lameLancee) return;
    switch (av.id) {
      case 'braise':
        if (fusion) { e.brulure = { dps: 7 * (this.stats.degats || 1), t: 2.5 }; for (let i = 0; i < 3; i++) J.particules.goutteFondue(point); }
        break;
      case 'fleau':
        if (fusion && c.lourd && !this._glasCoup) {
          this._glasCoup = true; J.partie.plus(0.05, () => { this._glasCoup = false; });
          J.combat.frapperZone(_w.copy(point).setY(0.8), 3.4 * (this.stats.zone || 1), { degats: 9, felures: 1, recul: 6, poids: 0.3, ctx: this.ctx, cle: 'glas', discret: true });
          J.distorsions.onde(_w.copy(point).setY(1), 4.5, 1.3, 0.5, 0.1); J.distorsions.onde(_w.copy(point).setY(1), 3, 0.8, 0.35, 0.08);
          J.lumieres.flash(point, new THREE.Color(1, 0.75, 0.4), 45, 0.3, 10); J.juice.zoom(-2);
        }
        break;
      case 'maree':
        if (!fusion && c.lourd && J.arene && J.arene.ajouterFlaque) { J.arene.ajouterFlaque(point.x, point.z, 1.6, 12); J.particules.eclabousse(_w.copy(point).setY(0.1), 40, 4); }
        if (fusion && !this._vapeurCoup) {
          this._vapeurCoup = true; J.partie.plus(0.04, () => { this._vapeurCoup = false; });
          J.particules.vapeur(point, 14, 0.5, 2.5, 0.7);
          J.combat.frapperZone(point, 1.7, { degats: 5, felures: 0, recul: 3, poids: 0.1, ctx: this.ctx, cle: 'vapeur', discret: true });
          J.distorsions.onde(point, 2, 0.7, 0.3, 0.12);
        }
        break;
      case 'poings':
        if (fusion) {
          J.particules.etincelles(point, _u.set(0, 1, 0), 26, 8, 1, 1.5); J.particules.braises(point, 10, 0.2, 2);
          J.lumieres.flash(point, new THREE.Color(1, 0.55, 0.2), 30, 0.15, 6);
          if (!this._poingCoup) { this._poingCoup = true; J.partie.plus(0.03, () => { this._poingCoup = false; }); J.combat.frapperZone(point, 1.3, { degats: 3.5, felures: 0.5, recul: 2, poids: 0.1, ctx: this.ctx, cle: 'poing-fonte', discret: true }); }
        }
        break;
      case 'fendoir':
        if (fusion && c.lourd && !this._enclumeCoup) {
          this._enclumeCoup = true; J.partie.plus(0.6, () => { this._enclumeCoup = false; });
          const dir = new THREE.Vector3(Math.sin(this.cap), 0, Math.cos(this.cap)), o = this.pos.clone();
          for (let i = 1; i <= 5; i++) J.partie.plus(i * 0.07, () => {
            const p = o.clone().addScaledVector(dir, 1.2 + i * 1.5).setY(0.02);
            J.marques.fissure(p, 1.6, 1, 3); J.particules.etincelles(_w.copy(p).setY(0.1), _u.set(0, 1, 0), 40, 9, 1, 0.6); J.particules.braises(p, 14, 0.5, 3);
            J.distorsions.onde(_w.copy(p).setY(0.5), 1.8, 0.7, 0.3, 0.12); J.lumieres.flash(_w.copy(p).setY(0.6), new THREE.Color(1, 0.45, 0.12), 30, 0.2, 6);
            J.combat.frapperZone(_w.copy(p).setY(0.6), 1.5, { degats: 11, felures: 1, recul: 1, poids: 0.3, ctx: this.ctx, cle: 'enclume', discret: true, projeter: 4 });
            J.juice.secouer(0.06);
          });
        }
        break;
    }
  }

  // ================================================================= la lame : lumière, chaleur, VFX
  _effetsLame(dt) {
    const J = this.jeu, h = this.h;
    const K = chaleurVersKelvin(h);
    corpsNoir(K, this.couleurChaleur);
    const u = this.sq.lameMat.userData.u;
    u.uChaleur.value = h; u.uCouleurChaleur.value.copy(this.couleurChaleur); u.uTrempe.value = sat(this.trempee / 1.5);
    // lumière portée par la lame
    _v.lerpVectors(this.base, this.pointe, 0.55);
    this.lumiere.position.copy(_v);
    this.lumiere.color.copy(this.couleurChaleur);
    this.lumiere.intensity = this.mort ? this.lumiere.intensity : 0.4 + h * h * 13 + (this.etat === 'attaque' && this.phaseCoup === 'actif' ? 3 * h : 0);
    this.lumiere.distance = 5 + h * 9;
    // braise intérieure de l'armure du joueur
    this.sq.interieur.emissiveIntensity = 0.35 + h * 1.2 + (this.armeV.id === 'poings' ? this.armeV.k * 2.2 + h * 0.8 : 0);
    // traînée
    if (this.etat === 'attaque' && (this.phaseCoup === 'actif' || (this.phaseCoup === 'recup' && this.tCoup - this.coup.armement - this.coup.actif < 0.03))) {
      J.trainee.ajouter(this.base, this.pointe, 0.5 + h * 0.9);
      if (h > 0.85) for (let i = 0; i < 2; i++) J.particules.flammeche(_w.lerpVectors(this.base, this.pointe, Math.random()), this.vel);
    }
    J.trainee.duree = 0.14 + h * 0.14;
    // brume de chaleur le long de la lame
    J.distorsions.brume([_w.lerpVectors(this.base, this.pointe, 0.25).clone(), _w.lerpVectors(this.base, this.pointe, 0.5).clone(), _w.lerpVectors(this.base, this.pointe, 0.75).clone(), this.pointe], h > 0.2 ? (h - 0.2) * 1.25 : 0);
    // la pluie grésille sur la lame
    const c = this.compteurs;
    c.gresille += dt * (h > 0.25 ? 14 * h * (J.arene ? J.arene.strate.pluie : 1) : 0);
    while (c.gresille > 1) { c.gresille -= 1; J.particules.gresille(_w.lerpVectors(this.base, this.pointe, Math.random())); }
    // gouttes de métal fondu (blanche)
    c.goutte += dt * (h > 0.9 ? 5 : 0);
    while (c.goutte > 1) { c.goutte -= 1; J.particules.goutteFondue(_w.lerpVectors(this.base, this.pointe, 0.6 + Math.random() * 0.4)); }
    // braises qui s'échappent
    c.braise += dt * h * 6;
    while (c.braise > 1) { c.braise -= 1; J.particules.braises(_w.lerpVectors(this.base, this.pointe, Math.random()), 1, 0.03, 0.4); }
    // raclement : la pointe frotte le sol en courant
    const vit = Math.hypot(this.vel.x, this.vel.z);
    if (this.etat === 'libre' && !this.lameLancee && this.armeV.id !== 'poings' && this.pointe.y < 0.35 && vit > 3) {
      c.raclement += dt * 30 * (0.3 + h);
      while (c.raclement > 1) { c.raclement -= 1; J.particules.etincelles(_w.copy(this.pointe).setY(0.03), _u.set(-this.vel.x / vit, 0.5, -this.vel.z / vit), 2, 4, 0.4 + h * 0.6, 0.4); }
    }
  }
}
