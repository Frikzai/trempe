// Gravures (améliorations de la descente) et Dépouilles (pièces d'armure prises aux élites et aux gardiens).
// Chaque gravure change une règle ; deux familles croisées débloquent une synergie.
import * as THREE from 'three';
import { alea } from '../moteur/outils.js';

export const FAMILLES = {
  braise: { nom: 'Braise', couleur: '#ff7a2a' },
  trempe: { nom: 'Trempe', couleur: '#7ab8ff' },
  eclat: { nom: 'Éclat', couleur: '#e8d2a0' },
  vent: { nom: 'Vent', couleur: '#a8f0d8' },
  cendre: { nom: 'Cendre', couleur: '#c07070' },
};

export const GRAVURES = [
  // Braise
  { id: 'soufflet', famille: 'braise', nom: 'Soufflet', desc: 'La lame refroidit 35 % moins vite.', appliquer: (j) => { j.stats.decroissance *= 0.65; } },
  { id: 'ferrouge', famille: 'braise', nom: 'Fer rouge', desc: 'Chaque coup chauffe 40 % de plus.', appliquer: (j) => { j.stats.chaleurGain *= 1.4; } },
  { id: 'incandescence', famille: 'braise', nom: 'Incandescence', desc: 'À chaleur Blanche, tes coups embrasent les armures (dégâts continus).' },
  { id: 'forgevive', famille: 'braise', nom: 'Forge vive', desc: '+25 % de dégâts au-dessus de la chaleur Orange.' },
  { id: 'retour', famille: 'braise', nom: 'Retour de flamme', desc: 'Un contre-coup porte la lame à chaleur Blanche.' },
  // Trempe
  { id: 'geyser', famille: 'trempe', nom: 'Geyser', desc: 'La trempe laisse un geyser de vapeur brûlante pendant 3 s.' },
  { id: 'bain', famille: 'trempe', nom: "Bain d'acier", desc: "L'acier trempé dure 4 s de plus.", appliquer: (j) => { j.stats.dureeTrempee = (j.stats.dureeTrempee || 6) + 4; } },
  { id: 'doubletrempe', famille: 'trempe', nom: 'Grande cuve', desc: 'Trempe possible dès 5 de chaleur ; rayon +25 %.', appliquer: (j) => { j.stats.trempeRayon *= 1.25; j.stats.trempeMin = 5; } },
  { id: 'aveuglante', famille: 'trempe', nom: 'Vapeur aveuglante', desc: 'Les armures étourdies subissent +50 % de dégâts.' },
  { id: 'source', famille: 'trempe', nom: 'Source', desc: 'Chaque trempe rend 6 PV (12 dans une flaque).' },
  // Éclat
  { id: 'profonde', famille: 'eclat', nom: 'Fêlure profonde', desc: 'Les 3e et 4e coups du combo posent une fêlure de plus.' },
  { id: 'aiguises', famille: 'eclat', nom: 'Éclats aiguisés', desc: 'Les éclats projetés font le double de dégâts et fêlent davantage.' },
  { id: 'chaine', famille: 'eclat', nom: 'Réaction en chaîne', desc: 'Un éclatement provoque une déflagration qui pose 2 fêlures autour.' },
  { id: 'cassant', famille: 'eclat', nom: 'Acier cassant', desc: "L'éclatement est possible dès 2 fêlures." },
  { id: 'moisson', famille: 'eclat', nom: 'Moisson', desc: 'Chaque éclatement rend 4 PV.' },
  // Vent
  { id: 'ombre', famille: 'vent', nom: "Pas de l'ombre", desc: "L'esquive porte 30 % plus loin.", appliquer: (j) => { j.stats.esquiveDist *= 1.3; } },
  { id: 'contretemps', famille: 'vent', nom: 'Contre-temps', desc: 'La fenêtre du contre-coup est 50 % plus large.', appliquer: (j) => { j.stats.fenetreContre = 0.27; } },
  { id: 'sillage', famille: 'vent', nom: 'Sillage', desc: 'Esquiver à travers une armure la fêle.' },
  { id: 'riposte', famille: 'vent', nom: 'Riposte', desc: 'Le premier coup après une esquive fait +50 % de dégâts.' },
  { id: 'rafale', famille: 'vent', nom: 'Rafale', desc: "L'estoc après esquive pose 2 fêlures et file 50 % plus loin." },
  // Cendre
  { id: 'cuirasse', famille: 'cendre', nom: 'Cuirasse', desc: '+25 PV max, soigne 25.', appliquer: (j) => { j.stats.pvMax += 25; j.soigner(25); } },
  { id: 'cendrevive', famille: 'cendre', nom: 'Cendre vive', desc: 'Régénère 1,5 PV/s tant que la lame est Orange ou plus.' },
  { id: 'colere', famille: 'cendre', nom: 'Colère', desc: '+30 % de dégâts sous 40 % de PV.' },
  { id: 'lamelongue', famille: 'cendre', nom: 'Lame longue', desc: 'La lame s\'allonge de 20 % : plus de portée.', appliquer: (j) => { j.longueurLame = 1.2; j.echelleArme = 1.2; } },
];

export const SYNERGIES = [
  { ids: ['braise', 'trempe'], nom: 'Choc thermique', desc: 'Trempe à chaleur Blanche : la déflagration fait éclater directement les armures à 3 fêlures.' },
  { ids: ['eclat', 'vent'], nom: 'Lames au vent', desc: 'Tes esquives laissent des éclats tranchants derrière toi.' },
  { ids: ['braise', 'eclat'], nom: 'Shrapnel ardent', desc: 'Les éclats projetés chauffent ta lame.' },
  { ids: ['trempe', 'cendre'], nom: 'Eau bénite', desc: 'Debout dans une flaque, tu régénères 2 PV/s.' },
  { ids: ['vent', 'cendre'], nom: 'Danse de cendre', desc: 'Chaque contre-coup rend 10 PV.' },
];

export const DEPOUILLES = [
  { id: 'h_veilleur', emplacement: 'heaume', nom: 'Heaume du Veilleur', desc: 'La cible verrouillée subit +20 % de dégâts.', heaume: 'heaume_couronne' },
  { id: 'h_noye', emplacement: 'heaume', nom: 'Heaume du Noyé', desc: "L'eau ne refroidit plus ta lame. Trempe en flaque +30 % de rayon.", heaume: 'heaume_bassinet' },
  { id: 's_rempart', emplacement: 'spalieres', nom: 'Spalières du Rempart', desc: 'Dégâts subis −25 %.', appliquer: (j) => { j.stats.reduction = (j.stats.reduction || 0) + 0.25; } },
  { id: 's_heron', emplacement: 'spalieres', nom: 'Spalières du Héron', desc: "L'estoc porte deux fois plus loin et perce." },
  { id: 'c_amalgame', emplacement: 'cuirasse', nom: "Cuirasse de l'Amalgame", desc: '+45 PV max, vitesse −8 %.', appliquer: (j) => { j.stats.pvMax += 45; j.soigner(45); j.stats.vitesse *= 0.92; } },
  { id: 'c_fondeur', emplacement: 'cuirasse', nom: 'Cuirasse du Fondeur', desc: 'La chaleur ne descend jamais sous 30.' },
  { id: 'g_thurifere', emplacement: 'gantelets', nom: 'Gantelets du Thurifère', desc: 'Les coups lourds givrent les armures (lentes, +1 fêlure).' },
  { id: 'g_forge', emplacement: 'gantelets', nom: 'Gantelets de forge', desc: '+20 % de chaleur par coup, coups légers +12 % de dégâts.', appliquer: (j) => { j.stats.chaleurGain *= 1.2; } },
  { id: 'j_noye', emplacement: 'jambieres', nom: 'Jambières du Noyé', desc: 'Vitesse +12 %.', appliquer: (j) => { j.stats.vitesse *= 1.12; } },
  { id: 'j_bourdon', emplacement: 'jambieres', nom: 'Jambières du Bourdon', desc: 'Tes coups lourds frappant le sol émettent une onde qui fait chanceler.' },
];

export const RECOMPENSES = {
  gravure: { nom: 'Gravure', glyphe: '✦', couleur: 0xff8a3a, desc: 'Grave une nouvelle règle sur ta lame' },
  depouille: { nom: 'Dépouille', glyphe: '⛨', couleur: 0xb0a0ff, desc: "Prends une pièce d'armure" },
  forge: { nom: 'Forge', glyphe: '⚒', couleur: 0xffc070, desc: 'Soin et amélioration' },
  reliquaire: { nom: 'Reliquaire', glyphe: '◈', couleur: 0xe8d090, desc: 'Scories en abondance' },
  epreuve: { nom: 'Épreuve', glyphe: '☩', couleur: 0xff4030, desc: 'Élites, récompense double' },
  boss: { nom: 'Le Gardien', glyphe: '♜', couleur: 0xff2a10, desc: 'Le gardien de la strate' },
};

export class Gravures {
  constructor(jeu, joueur) {
    this.jeu = jeu; this.j = joueur;
    this.ids = new Set(); this.liste = []; this.depouilles = {}; this.synergies = new Set();
    this.riposte = 0; this.geysers = []; this.brulures = new Map();
  }
  a(id) { return this.ids.has(id) || Object.values(this.depouilles).some((d) => d && d.id === id) || this.synergies.has(id) || !!(this.j.regles && this.j.regles.has(id)); }

  tirer(n = 3) {
    const pool = GRAVURES.filter((g) => !this.ids.has(g.id));
    const res = [];
    while (res.length < n && pool.length) res.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return res;
  }
  tirerDepouilles(n = 2) {
    const pool = DEPOUILLES.filter((d) => !Object.values(this.depouilles).some((x) => x && x.id === d.id));
    const res = [];
    while (res.length < n && pool.length) res.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return res;
  }

  ajouter(g) {
    this.ids.add(g.id); this.liste.push(g);
    if (g.appliquer) g.appliquer(this.j);
    this.jeu.meta && this.jeu.meta.decouvrir('gravure', g.id);
    // synergies
    const fam = new Set(this.liste.map((x) => x.famille));
    for (const s of SYNERGIES) {
      const id = s.ids.join('+');
      if (!this.synergies.has(id) && s.ids.every((f) => fam.has(f))) {
        this.synergies.add(id);
        this.jeu.hud.annonce('SYNERGIE', 'eclat'); this.jeu.hud.sousAnnonce(s.nom + ' — ' + s.desc);
      }
    }
    this.jeu.hud.afficherGravures && this.jeu.hud.afficherGravures(this);
  }
  equiper(d) {
    const ancien = this.depouilles[d.emplacement];
    this.depouilles[d.emplacement] = d;
    if (d.appliquer) d.appliquer(this.j);
    if (d.heaume) this.j.sq.changerHeaume(d.heaume);
    this.jeu.meta && this.jeu.meta.decouvrir('depouille', d.id);
    this.jeu.hud.afficherGravures && this.jeu.hud.afficherGravures(this);
    return ancien;
  }
  syn(a, b) { return this.synergies.has(a + '+' + b) || this.synergies.has(b + '+' + a); }

  // ---------------------------------------------------------------- crochets de combat
  modifierCoup(e, c, degats, felures, j) {
    const h = j.h;
    if (this.a('forgevive') && h >= 0.6) degats *= 1.25;
    if (this.a('colere') && j.pv / j.stats.pvMax < 0.4) degats *= 1.3;
    if (this.a('aveuglante') && e.etat === 'etourdi') degats *= 1.5;
    if (this.a('h_veilleur') && j.cible === e) degats *= 1.2;
    if (this.a('g_forge') && !c.lourd) degats *= 1.12;
    if (this.a('profonde') && (c.cle === 'leger3' || c.cle === 'leger4')) felures += 1;
    if (this.a('rafale') && c.cle === 'estoc') felures += 2;
    if (this.a('g_thurifere') && c.lourd) { e.froid = 2; felures += 1; }
    if (this.riposte > 0) { degats *= 1.5; this.riposte = 0; }
    if (this.a('incandescence') && h >= 0.9) this.brulures.set(e, 3);
    if (this.a('j_bourdon') && c.sol) this.jeu.distorsions.onde(e.pos.clone().setY(0.5), 3, 0.8, 0.35);
    return { degats, felures };
  }
  seuilEclat() { return this.a('cassant') ? 2 : 3; }

  surTrempe(j, h, R, dansEau) {
    const J = this.jeu;
    if (this.a('source')) j.soigner(dansEau ? 12 : 6);
    if (this.a('geyser')) this.geysers.push({ p: j.pos.clone().add(new THREE.Vector3(Math.sin(j.cap) * 0.75, 0, Math.cos(j.cap) * 0.75)), t: 3, r: R * 0.6 });
    if (this.syn('braise', 'trempe') && h >= 0.9) for (const e of J.ennemis) if (e.vivant && e.felures >= 3 && e.pos.distanceTo(j.pos) < R + 1) J.combat.eclater(e, new THREE.Vector3(0, 0.3, 0), null, j);
    if (this.a('bain')) j.trempee = j.stats.dureeTrempee;
  }
  surEclatement(e) {
    const J = this.jeu, j = this.j;
    if (this.a('moisson')) j.soigner(4);
    if (this.a('chaine')) {
      for (const o of J.ennemis) if (o.vivant && o !== e && o.pos.distanceTo(e.pos) < 2.8) { o.felures = Math.min(5, o.felures + 2); o.flash = 1; }
      J.distorsions.onde(e.pos.clone().setY(1), 3, 1, 0.3);
    }
  }
  surEsquive() {
    if (this.a('riposte')) this.riposte = 1;
    const J = this.jeu, j = this.j;
    if (this.syn('eclat', 'vent')) for (let i = 0; i < 3; i++) J.eclats.disperserPetits && J.eclats.disperserPetits(j.pos.clone().setY(1), 6);
  }
  surContre() {
    const j = this.j;
    if (this.a('retour')) j.chaleur = 100;
    if (this.syn('vent', 'cendre')) j.soigner(10);
  }

  maj(dt) {
    const J = this.jeu, j = this.j;
    if (this.riposte > 0) this.riposte = Math.max(0, this.riposte - dt);
    if (this.a('cendrevive') && j.h >= 0.6) j.soigner(1.5 * dt);
    if (this.syn('trempe', 'cendre') && j.dansEau > 0.25) j.soigner(2 * dt);
    if (this.a('c_fondeur') && j.chaleur < 30) j.chaleur = 30;
    if (this.a('sillage') && j.etat === 'esquive') {
      for (const e of J.ennemis) if (e.vivant && !e._sillage && e.pos.distanceTo(j.pos) < e.rayon + 0.6) { e._sillage = true; e.felures = Math.min(5, e.felures + 1); e.flash = 0.8; setTimeout(() => (e._sillage = false), 500); }
    }
    for (const [e, t] of this.brulures) {
      if (!e.vivant || t <= 0) { this.brulures.delete(e); continue; }
      this.brulures.set(e, t - dt); e.pv -= 5 * dt;
      if (Math.random() < dt * 20) J.particules.flammeche(e.pos.clone().setY(alea(0.5, 1.8)), e.vel);
      if (e.pv <= 0) J.combat.effondrer(e, new THREE.Vector3(), null, j);
    }
    for (let i = this.geysers.length - 1; i >= 0; i--) {
      const g = this.geysers[i]; g.t -= dt;
      if (g.t <= 0) { this.geysers.splice(i, 1); continue; }
      if (Math.random() < dt * 30) J.particules.vapeur(g.p, 1, g.r * 0.5, 2.5, 0.5, 1.2);
      for (const e of J.ennemis) if (e.vivant && e.pos.distanceTo(g.p) < g.r) { e.pv -= 9 * dt; if (e.pv <= 0) J.combat.effondrer(e, new THREE.Vector3(0, 1, 0), null, j); }
    }
  }
}
