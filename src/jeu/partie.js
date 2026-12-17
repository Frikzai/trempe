// La Descente : une nuit = 5 strates × (4 brasses + 1 boss). Vagues budgétées, sceaux de faille,
// effondrement du plancher et chute jusqu'à l'étage suivant, sans chargement.
import * as THREE from 'three';
import { matTransparent } from '../rendu/rendu.js';
import { float, uv, vec2, vec4, abs, dot, normalView, positionViewDirection, uniform, texture } from 'three/tsl';
import { Arene, STRATES } from '../monde/arene.js';
import { Joueur } from '../acteurs/joueur.js';
import { Ennemi } from '../acteurs/ennemi.js';
import { materiauPierre, partage } from '../rendu/materiaux.js';
import { COUCHE_SANS_REFLET } from '../rendu/rendu.js';
import { alea, rng, ease, sat, damp } from '../moteur/outils.js';
import { Gravures } from './gravures.js';
import { tirerButin } from '../rpg/objets.js';
import { tirerEclatVitrail } from '../rpg/rosace.js';

/** Sceaux de faille : ce que le sol brisé promet pour l'étage suivant. */
export const SCEAUX = {
  butin: { nom: 'Abondance', glyphe: '✦', couleur: 0xffc070, desc: '+60 % de quantité d\'objets' },
  rarete: { nom: 'Reliques', glyphe: '◈', couleur: 0xffff77, desc: '+80 % de rareté des objets' },
  monnaie: { nom: 'Trésor', glyphe: '⛁', couleur: 0xe8d090, desc: 'Coffre de monnaies' },
  vitrail: { nom: 'Vitraux', glyphe: '❁', couleur: 0x6ab0ff, desc: 'Trois éclats de vitrail pour la Rosace' },
  epreuve: { nom: 'Épreuve', glyphe: '☩', couleur: 0xff4030, desc: 'Élites, butin double' },
  forge: { nom: 'Forge', glyphe: '⚒', couleur: 0xff8a3a, desc: 'Soin complet' },
  boss: { nom: 'Le Gardien', glyphe: '♜', couleur: 0xff2a10, desc: 'Le gardien de la strate' },
};
import { creerBoss } from '../acteurs/boss.js';

const COUT = { creux: 2, noye: 1.4, heron: 3, thurifere: 3, rempart: 4 };
const DEBLOCAGE = [[1, 'creux'], [2, 'rempart'], [3, 'heron'], [4, 'thurifere'], [6, 'noye']];
export const BRASSES_PAR_STRATE = 5;

// Sceaux : matériaux et géométries communs à tous les sceaux (teinte et carte par objet : aucun shader neuf par type)
const ZERO2 = new THREE.Vector2();
const ETIQUETTES = new Map(); // étiquettes de sceau : un matériau par texte, réutilisé
let _atlasSceaux = null;
/** Les glyphes de tous les sceaux dans une seule texture (4 × 2 cases de 256 px). */
function atlasSceaux() {
  if (_atlasSceaux) return _atlasSceaux;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
  Object.values(SCEAUX).forEach((info, i) => {
    x.save(); x.translate((i % 4) * 256 + 128, Math.floor(i / 4) * 256 + 128);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff';
    x.lineWidth = 5; x.beginPath(); x.arc(0, 0, 118, 0, 7); x.stroke();
    x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 100, 0, 7); x.stroke();
    for (let k = 0; k < 24; k++) { x.save(); x.rotate(k / 24 * Math.PI * 2); x.fillRect(-1.5, -118, 3, k % 2 ? 10 : 18); x.restore(); }
    x.font = '700 92px "Cormorant Garamond", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(info.glyphe, 0, 6);
    x.restore();
  });
  _atlasSceaux = new THREE.CanvasTexture(c);
  return _atlasSceaux;
}
const celluleSceau = (type) => { const i = Object.keys(SCEAUX).indexOf(type); return new THREE.Vector2((i % 4) * 0.25, i < 4 ? 0.5 : 0); };
const GEO_SCEAU = { disque: new THREE.CircleGeometry(1.1, 48), colonne: new THREE.CylinderGeometry(0.9, 1.1, 6, 32, 1, true) };
let _matsSceau = null;
const BLANC = new THREE.Color(1, 1, 1);
export function materiauxSceau() {
  if (_matsSceau) return _matsSceau;
  const teinte = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object.userData.teinteSceau || BLANC);
  const cellule = uniform(new THREE.Vector2()).onObjectUpdate(({ object }) => object.userData.celluleSceau || ZERO2);
  const disque = matTransparent({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const carte = texture(atlasSceaux(), uv().mul(vec2(0.25, 0.5)).add(cellule));
  disque.colorNode = vec4(carte.rgb.mul(teinte), carte.a);
  const colonne = matTransparent({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const fondu = float(1).sub(uv().y);
  colonne.colorNode = vec4(teinte.mul(fondu.mul(fondu).mul(0.9)).mul(abs(dot(normalView, positionViewDirection)).pow(2.0)), 1);
  _matsSceau = { disque, colonne };
  return _matsSceau;
}
export const NB_STRATES = 5;

const _v = new THREE.Vector3();

export class Partie {
  constructor(jeu) {
    this.jeu = jeu;
    this.brasse = 0; this.vagues = []; this.delaiVague = 0; this.etat = 'inactif';
    this.sceaux = []; this.dalles = [];
    this.tTitre = 0;
    this.planifies = [];
  }
  /** Exécute fn après d secondes de temps de jeu (respecte pauses, ralentis et arrêts sur image). */
  plus(d, fn) { this.planifies.push({ t: d, fn }); }

  // ------------------------------------------------------------- écran titre
  async decorTitre() {
    const J = this.jeu;
    await this._construireArene(0, 7);
    J.etat = 'titre';
    // quelques armures immobiles dans la pénombre
    for (let i = 0; i < 3; i++) {
      const a = 0.6 + i * 0.5, e = new Ennemi(J, i === 1 ? 'rempart' : 'creux', Math.cos(a) * 6, Math.sin(a) * 6);
      e.tEtat = 5; e._apparition(0); e.etat = 'cercle'; e.figee = true;
      J.decorEnnemis = (J.decorEnnemis || []).concat(e);
    }
  }
  cameraTitre(dt) {
    const cam = this.jeu.rendu.camera; this.tTitre += dt;
    const a = this.tTitre * 0.035 + 2.2;
    cam.position.set(Math.cos(a) * 9, 2.1 + Math.sin(this.tTitre * 0.2) * 0.2, Math.sin(a) * 9);
    cam.lookAt(0, 1.6, 0);
  }
  nettoyerTitre() {
    const J = this.jeu;
    for (const e of J.decorEnnemis || []) e.supprimer();
    J.decorEnnemis = [];
  }

  // ------------------------------------------------------------- partie
  async nouvelle(options = {}) {
    const J = this.jeu;
    this.nettoyerTitre();
    J.stats = { tues: 0, eclatements: 0, trempes: 0, contres: 0, degatsRecus: 0, comboMax: 0, debut: performance.now(), brasses: 0, scories: 0, objets: 0 };
    J.scoriesPartie = 0;
    if (J.joueur) { J.joueur.grimoire.annuler(); J.joueur.armeV.desactiver(); J.rendu.scene.remove(J.joueur.sq.racine); if (J.joueur.lameLancee) J.rendu.scene.remove(J.joueur.sq.arme); }
    J.sorts && J.sorts.vider();
    J.joueur = new Joueur(J);
    this.planifies = [];
    J.joueur.gravures = new Gravures(J, J.joueur);
    J.appliquerPerso();
    J.joueur.pv = J.joueur.stats.pvMax;
    J.joueur.chaleur = 35 + (J.joueur.stats.chaleurDepart || 0);
    this.abysse = !!options.abysse;
    this.brasse = options.brasse ? options.brasse - 1 : 0;
    this.recompenseSuivante = 'butin';
    await this.etageSuivant(true);
  }

  get strate() { return Math.min(NB_STRATES - 1, Math.floor((this.brasse - 1) / BRASSES_PAR_STRATE)); }
  get indexDansStrate() { return ((this.brasse - 1) % BRASSES_PAR_STRATE) + 1; }
  get estBoss() { return this.indexDansStrate === BRASSES_PAR_STRATE && !this.abysse; }

  async _construireArene(strate, graine) {
    const J = this.jeu;
    if (J.arene) J.arene.detruire();
    for (const e of J.ennemis) e.supprimer();
    J.ennemis = [];
    J.eclats.vider(); J.marques.vider(); J.combat.vider(); J.particules.vider(); J.dangers && J.dangers.vider();
    J.arene = new Arene(J.rendu, strate, graine);
    await J.arene.construire();
    J.pluie.densite = J.arene.strate.pluie;
    J.particules.fum.mesh.material.userData.uLumiere.value.set(J.arene.strate.lune).multiplyScalar(0.35).add(new THREE.Color(0.08, 0.06, 0.05));
  }

  async etageSuivant(premier = false) {
    const J = this.jeu;
    this.brasse++;
    J.stats.brasses = this.brasse - 1;
    const s = this.strate;
    await this._construireArene(this.abysse ? (this.brasse % NB_STRATES) : s, this.brasse * 13 + Math.floor(Math.random() * 1000));
    this.ilvl = Math.min(80, 1 + this.brasse * 3 + (this.abysse ? 20 : 0));
    J.butin.vider();
    J.joueur.placer(0, 0, Math.PI);
    J.cameraRig.placerDerriere(J.joueur);
    J.cameraRig.yaw = J.joueur.cap;
    J.hud.profondeur(`${['I', 'II', 'III', 'IV', 'V'][this.abysse ? 4 : s]} · ${this.abysse ? 'L\'Abysse' : STRATES[s].nom}`, this.estBoss ? 'Brasse du gardien' : `Brasse ${this.brasse}`);
    this.recompense = this.recompenseSuivante || 'butin';
    this.bonus = { quantite: this.recompense === 'butin' ? 60 : 0, rarete: this.recompense === 'rarete' ? 80 : 0 };
    if (this.recompense === 'forge') J.joueur.soigner(J.joueur.stats.pvMax);
    // composition des vagues
    this.vagues = this.estBoss ? [] : this._composer();
    this.vagueCourante = 0;
    this.bossVaincu = false;
    this.delaiVague = premier ? 1.6 : 1.0;
    this.etat = 'combat';
    J.combat.maxJetons = Math.min(4, 2 + Math.floor(this.brasse / 7));
    J.etat = 'jeu';
    if (this.estBoss) { this.delaiVague = 99; this.plus(1.2, () => this._lancerBoss()); }
    J.perso.d.tempsJeu = (J.perso.d.tempsJeu || 0); J.perso.sauver();
  }

  _composer() {
    const b = this.brasse;
    const r = rng(b * 7 + 3);
    const dispo = DEBLOCAGE.filter(([n]) => b >= n).map(([, t]) => t);
    const nbVagues = b <= 2 ? 2 : b < 10 ? 3 : 4;
    const budget = 5 + b * 2.0;
    const vagues = [];
    for (let v = 0; v < nbVagues; v++) {
      let reste = budget * (0.7 + v * 0.25);
      const liste = [];
      let garde = 0;
      while (reste > 1 && garde++ < 30 && liste.length < 9) {
        const t = dispo[Math.floor(r() * dispo.length)];
        const elite = b > 3 && r() < 0.06 + b * 0.008;
        const cout = COUT[t] * (elite ? 3 : 1);
        if (cout > reste + 0.5) continue;
        liste.push({ type: t, elite }); reste -= cout;
      }
      if (!liste.length) liste.push({ type: 'creux', elite: false });
      vagues.push(liste);
    }
    if (this.recompense === 'epreuve') vagues[vagues.length - 1].push({ type: dispo[dispo.length - 1], elite: true }, { type: 'rempart', elite: true });
    return vagues;
  }

  _lancerVague() {
    const J = this.jeu;
    const liste = this.vagues[this.vagueCourante++];
    const j = J.joueur;
    const pvMult = 1 + (this.brasse - 1) * 0.06, degatsMult = 1 + (this.brasse - 1) * 0.04;
    liste.forEach((sp, i) => {
      // apparition hors de la vue directe mais pas trop loin
      let x, z, essais = 0;
      do { const a = alea(0, 6.28), d = alea(5, 12); x = Math.cos(a) * d; z = Math.sin(a) * d; essais++; }
      while (essais < 20 && Math.hypot(x - j.pos.x, z - j.pos.z) < 4.5);
      this.plus(i * 0.22, () => { if (J.etat !== 'jeu') return; J.ennemis.push(new Ennemi(J, sp.type, x, z, { elite: sp.elite, pvMult, degatsMult })); });
    });
    J.hud.vague(`Vague ${this.vagueCourante} / ${this.vagues.length}`);
  }

  async _lancerBoss() {
    const J = this.jeu;
    if (J.etat !== 'jeu') return;
    const b = creerBoss(J, this.abysse ? this.brasse % NB_STRATES : this.strate);
    J.ennemis.push(b);
    J.hud.vague(b.nom);
    J.hud.annonce(b.nom.toUpperCase(), 'boss');
    J.hud.sousAnnonce(b.titre || '');
  }

  /** Appelé par le combat quand le dernier ennemi tombe : vrai si c'était la dernière vague. */
  vagueFinale() { return this.etat === 'combat' && this.vagueCourante >= this.vagues.length && !this.estBossVivant(); }
  estBossVivant() { return this.jeu.ennemis.some((e) => e.vivant && e.boss); }

  maj(dt) {
    const J = this.jeu;
    for (let i = this.planifies.length - 1; i >= 0; i--) { const q = this.planifies[i]; q.t -= dt; if (q.t <= 0) { this.planifies.splice(i, 1); q.fn(); } }
    if (J.etat !== 'jeu') { this._majChute(dt); return; }
    if (this.etat === 'combat') {
      const vivants = J.ennemis.filter((e) => e.vivant).length;
      // nettoyage des morts
      if (J.ennemis.length > 24) J.ennemis = J.ennemis.filter((e) => e.vivant);
      if (vivants === 0) {
        this.delaiVague -= dt;
        if (this.delaiVague <= 0) {
          if (this.vagueCourante < this.vagues.length) { this._lancerVague(); this.delaiVague = 1.4; }
          else if (!this.estBoss || this.bossVaincu) this._finBrasse();
        }
      } else if (vivants <= 1 && this.vagueCourante < this.vagues.length) {
        // vague suivante un peu en avance quand il ne reste presque rien : rythme soutenu
        this.delaiVague -= dt * 0.5;
        if (this.delaiVague <= -1.5) { this._lancerVague(); this.delaiVague = 1.4; }
      }
      // fusion des débris en Amalgame
      this.tAmalgame = (this.tAmalgame || 0) + dt;
      const affame = J.joueur.regle('amalgameAffame');
      if (this.tAmalgame > (affame ? 1 : 2) && !J.joueur.regle('ossuaireVivant')) {
        this.tAmalgame = 0;
        const amas = J.eclats.amas(2.2, affame ? 6 : 9, affame ? 1.5 : 3);
        if (amas && J.ennemis.filter((e) => e.vivant).length > 0) this._amalgame(amas);
      }
    }
    if (this.etat === 'sceaux') this._majSceaux(dt);
    if (this.etat === 'atterrissage') this._majAtterrissage(dt);
  }

  _amalgame(amas) {
    const J = this.jeu;
    const c = new THREE.Vector3(); for (const d of amas) { c.add(d.obj.position); d.reserve = true; } c.divideScalar(amas.length);
    // les pièces rampent vers le centre, puis un Amalgame se lève
    J.eclats.attirer(amas, c);
    J.hud.sousAnnonce('Les éclats fusionnent…');
    this.plus(1.4, () => {
      if (J.etat !== 'jeu') return;
      for (const d of amas) { const i = J.eclats.debris.indexOf(d); if (i >= 0) J.eclats._retirer(i); }
      const e = new Ennemi(J, 'creux', c.x, c.z, { echelle: 1.45, pvMult: 2.4 + this.brasse * 0.08, surcharge: { nom: 'Amalgame', vitesse: 2.4, scories: 25, couleur: 0x6a625a }, degatsMult: 1.5 });
      e.amalgame = true;
      J.ennemis.push(e);
      J.particules.braises(_v.copy(c).setY(1), 40, 0.8, 2);
      J.distorsions.onde(_v.copy(c).setY(1), 4, 1, 0.5);
    });
  }

  // ------------------------------------------------------------- fin de brasse : récompense puis sceaux
  _finBrasse() {
    const J = this.jeu, P = J.perso;
    this.etat = 'recompense';
    J.hud.vague('');
    if (this.brasse > P.d.record) P.d.record = this.brasse;
    // un gardien vaincu ouvre un point de passage vers la strate suivante
    if (this.estBoss) P.d.waypoint = Math.max(P.d.waypoint || 1, this.strate + 2);
    P.sauver();
    if (!this.abysse && this.brasse >= NB_STRATES * BRASSES_PAR_STRATE) { setTimeout(() => J.menus.victoire(), 2200); return; }
    // reliquaire : le butin de l'étage jaillit au centre
    this.plus(1.1, () => {
      const c = J.joueur.pos.clone().add(new THREE.Vector3(Math.sin(J.cameraRig.yaw) * 2.5, 0, Math.cos(J.cameraRig.yaw) * 2.5));
      if (J.arene) J.arene.contraindre(c, 1);
      const st = J.joueur.stats;
      const drops = tirerButin(this.ilvl, { quantite: st.quantite + this.bonus.quantite + 40, rarete: st.rarete + this.bonus.rarete, elite: true, boss: this.estBoss });
      if (this.recompense === 'monnaie') drops.push({ monnaie: 'scories', n: 30 + this.brasse * 6 }, { monnaie: 'braise', n: 2 }, { monnaie: 'ferdor', n: 1 });
      if (this.recompense === 'vitrail') for (let i = 0; i < 3; i++) drops.push(tirerEclatVitrail(this.ilvl, { bonus: 40 }));
      else if (Math.random() < 0.25) drops.push(tirerEclatVitrail(this.ilvl));
      if (this.recompense === 'epreuve') drops.push(...tirerButin(this.ilvl, { rarete: 60, elite: true }));
      J.butin.lacher(c.clone().setY(1), drops);
      J.joueur.soigner(J.joueur.stats.pvMax * 0.2);
      J.particules.braises(c.clone().setY(0.5), 50, 0.6, 3);
      J.distorsions.onde(c.clone().setY(1), 3, 1, 0.4);
      J.lumieres.flash(c.clone().setY(1), new THREE.Color(1, 0.75, 0.4), 50, 0.6, 10);
      J.hud.annonce('Reliquaire', 'petit');
    });
    this.plus(3.2, () => this._poserSceaux());
  }

  _poserSceaux() {
    const J = this.jeu;
    this.etat = 'sceaux';
    const prochainBoss = (this.indexDansStrate + 1) === BRASSES_PAR_STRATE && !this.abysse;
    const choix = prochainBoss ? [{ type: 'boss' }] : this._tirerSceaux();
    const n = choix.length;
    this.sceaux = choix.map((c, i) => {
      const a = (i - (n - 1) / 2) * 1.0 + J.cameraRig.yaw;
      const x = J.joueur.pos.x + Math.sin(a) * 4.5, z = J.joueur.pos.z + Math.cos(a) * 4.5;
      const p = new THREE.Vector3(Math.max(-9, Math.min(9, x)), 0, Math.max(-9, Math.min(9, z)));
      return this._creerSceau(p, c.type);
    });
    J.hud.annonce('Choisis où briser le sol', 'petit');
    J.hud.sousAnnonce('Frappe un sceau d\'un coup lourd ou d\'une trempe');
  }
  _tirerSceaux() {
    const r = rng(this.brasse * 31 + 7);
    const pool = ['butin', 'butin', 'rarete', 'monnaie', 'vitrail', 'epreuve', 'forge'];
    const n = r() < 0.5 ? 3 : 2; const res = [];
    while (res.length < n) { const t = pool[Math.floor(r() * pool.length)]; if (!res.some((x) => x.type === t)) res.push({ type: t }); }
    return res;
  }
  _creerSceau(p, type) {
    const J = this.jeu;
    const info = SCEAUX[type];
    const g = new THREE.Group(); g.position.copy(p);
    const M = materiauxSceau();
    const disque = new THREE.Mesh(GEO_SCEAU.disque, M.disque);
    disque.userData.celluleSceau = celluleSceau(type); disque.userData.teinteSceau = new THREE.Color(info.couleur).multiplyScalar(3);
    disque.rotation.x = -Math.PI / 2; disque.position.y = 0.02; disque.layers.set(COUCHE_SANS_REFLET);
    g.add(disque);
    const l = { intensity: 0 }; // pas de lumière ponctuelle (nombre de lumières constant)
    const colonne = new THREE.Mesh(GEO_SCEAU.colonne, M.colonne);
    colonne.userData.teinteSceau = new THREE.Color(info.couleur);
    colonne.position.y = 3; g.add(colonne);
    // étiquette flottante
    const etiquette = this._etiquette(info.nom);
    etiquette.position.y = 1.6; g.add(etiquette);
    J.rendu.scene.add(g);
    return { g, type, p, disque, l, t: Math.random() * 6 };
  }
  _etiquette(txt) {
    if (ETIQUETTES.has(txt)) { const s = new THREE.Sprite(ETIQUETTES.get(txt)); s.scale.set(2.6, 0.49, 1); s.layers.set(COUCHE_SANS_REFLET); return s; }
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d');
    x.font = '600 50px "Cormorant Garamond", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 12; x.fillStyle = '#f2e6d0'; x.fillText(txt, 256, 50);
    const matE = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }); ETIQUETTES.set(txt, matE);
    const s = new THREE.Sprite(matE);
    s.scale.set(2.6, 0.49, 1); s.layers.set(COUCHE_SANS_REFLET);
    return s;
  }
  _majSceaux(dt) {
    const J = this.jeu, j = J.joueur;
    for (const s of this.sceaux) {
      s.t += dt; s.disque.rotation.z += dt * 0.4;
      s.l.intensity = 5 + Math.sin(s.t * 4) * 2;
      if (Math.random() < dt * 10) J.particules.braises(_v.copy(s.p).setY(0.1), 1, 0.9, 0.5);
    }
    // frappe d'un sceau : coup lourd actif ou trempe à proximité
    const frappe = (j.etat === 'attaque' && j.coup && j.coup.lourd && j.phaseCoup === 'actif') || (j.etat === 'trempe' && j.trempeFaite);
    if (!frappe) return;
    const pointe = j.etat === 'trempe' ? _v.set(j.pos.x + Math.sin(j.cap) * 0.75, 0, j.pos.z + Math.cos(j.cap) * 0.75) : _v.copy(j.pointe);
    for (const s of this.sceaux) {
      if (Math.hypot(pointe.x - s.p.x, pointe.z - s.p.z) < 2.0 || Math.hypot(j.pos.x - s.p.x, j.pos.z - s.p.z) < 1.4) { this._effondrer(s); return; }
    }
  }

  // ------------------------------------------------------------- effondrement et chute
  _effondrer(sceau) {
    const J = this.jeu;
    this.recompenseSuivante = sceau.type === 'boss' ? 'rarete' : sceau.type;
    for (const s of this.sceaux) J.rendu.scene.remove(s.g);
    this.sceaux = [];
    this.etat = 'chute'; J.etat = 'chute'; this.tChute = 0;
    const centre = sceau.p.clone();
    J.juice.frameImpact(1, 1); J.juice.arret(0.15); J.juice.secouer(0.9); J.juice.zoom(-8); J.juice.vibrer(1, 1, 700);
    J.distorsions.onde(_v.copy(centre).setY(0.5), 10, 1.6, 0.8, 0.06);
    J.lumieres.flash(_v.copy(centre).setY(1), new THREE.Color(1, 0.6, 0.3), 120, 0.8, 20);
    J.particules.poussiere(centre, 60, 4, 6);
    J.particules.etincelles(_v.copy(centre).setY(0.2), _v.set(0, 1, 0), 140, 12, 1, 1.5);
    J.hud.annonce('', '');
    // dalles physiques à partir du sol
    J.arene.sol.visible = false;
    const mat = J.arene.solMat;
    const segAng = 18, anneaux = [2.2, 4.4, 6.8, 9.4, 12.2, 15];
    this.dalles = [];
    let r0 = 0;
    for (const r1 of anneaux) {
      const n = Math.max(5, Math.round(segAng * r1 / 15));
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2 + alea(-0.05, 0.05), a1 = ((i + 1) / n) * Math.PI * 2;
        const forme = new THREE.Shape();
        const pts = [[r0, a0], [r1, a0], [r1, a1], [r0, a1]].map(([r, a]) => [Math.cos(a) * r + alea(-0.15, 0.15), Math.sin(a) * r + alea(-0.15, 0.15)]);
        forme.moveTo(...pts[0]); for (let k = 1; k < 4; k++) forme.lineTo(...pts[k]);
        const geo = new THREE.ExtrudeGeometry(forme, { depth: 0.35, bevelEnabled: false });
        geo.rotateX(Math.PI / 2);
        const uv = geo.attributes.uv, pos = geo.attributes.position;
        for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getX(k) / 52 + 0.5, -pos.getZ(k) / 52 + 0.5);
        geo.computeBoundingBox(); const c = new THREE.Vector3(); geo.boundingBox.getCenter(c); geo.translate(-c.x, -c.y, -c.z);
        const m = new THREE.Mesh(geo, mat); m.position.copy(c); m.castShadow = m.receiveShadow = true;
        J.rendu.scene.add(m);
        const d = Math.hypot(c.x - centre.x, c.z - centre.z);
        const tb = new THREE.Vector3(); geo.boundingBox.getSize(tb);
        const corps = J.eclats.dalle(m, { x: tb.x / 2 * 0.92, y: tb.y / 2, z: tb.z / 2 * 0.92 });
        this.dalles.push({ m, corps, lache: false, delai: d * 0.045 + alea(0, 0.12) });
      }
      r0 = r1;
    }
    J.eclats.retirerSol();
    J.eclats.enfoncer();
    J.rendu.solY = -999;
    J.rendu.refletActif = false;
  }

  _majChute(dt) {
    const J = this.jeu;
    if (this.etat !== 'chute') return;
    this.tChute += dt;
    const j = J.joueur;
    for (const d of this.dalles) {
      d.delai -= dt;
      if (d.delai <= 0 && !d.lache) {
        d.lache = true; d.corps.setGravityScale(1, true);
        d.corps.setAngvel({ x: alea(-1.5, 1.5), y: alea(-0.5, 0.5), z: alea(-1.5, 1.5) }, true);
        if (Math.random() < 0.3) J.particules.poussiere(d.m.position, 3, 0.4, 1.5);
      }
      const t = d.corps.translation(), r = d.corps.rotation();
      d.m.position.set(t.x, t.y, t.z); d.m.quaternion.set(r.x, r.y, r.z, r.w);
    }
    // le joueur tombe
    if (this.tChute > 0.25) {
      j.vy = (j.vy || 0) - 16 * dt; j.pos.y += j.vy * dt;
      j.sq.racine.position.y = j.pos.y;
      j.sq.j.torse.rotation.x = damp(j.sq.j.torse.rotation.x, -0.4, 3, dt);
    }
    if (Math.random() < 0.6) J.particules.poussiere(_v.set(alea(-12, 12), j.pos.y + 3, alea(-12, 12)), 1, 1, 1);
    const cam = J.rendu.camera;
    cam.position.y = Math.max(j.pos.y + 3.5, cam.position.y + Math.min(0, (j.pos.y + 4 - cam.position.y)) * dt * 3);
    cam.lookAt(j.pos.x, j.pos.y + 1, j.pos.z);
    J.rendu.finale.uniforms.uNoir.value = sat((this.tChute - 0.8) / 0.4);
    if (this.tChute > 1.25 && !this.enConstruction) {
      this.enConstruction = true;
      for (const d of this.dalles) { J.rendu.scene.remove(d.m); J.eclats.retirerCorps(d.corps); }
      J.eclats.remettreSol();
      this.dalles = [];
      j.pos.y = 0; j.vy = 0;
      this.etageSuivant().then(() => {
        this.enConstruction = false;
        J.rendu.solY = 0; J.rendu.refletActif = J.rendu.qualite !== 'basse';
        this.etat = 'atterrissage'; this.tAtterrissage = 0;
        j.pos.y = 9; j.vy = -2; j.sq.racine.position.y = 9; j.etat = 'libre';
        J.etat = 'jeu';
      });
    }
  }
  _majAtterrissage(dt) {
    const J = this.jeu, j = J.joueur;
    this.tAtterrissage += dt;
    J.rendu.finale.uniforms.uNoir.value = Math.max(0, 1 - this.tAtterrissage / 0.35);
    if (j.pos.y > 0) {
      j.vy -= 30 * dt; j.pos.y = Math.max(0, j.pos.y + j.vy * dt);
      j.sq.racine.position.y = j.pos.y;
      if (j.pos.y === 0) {
        const p = j.pos.clone();
        J.juice.secouer(0.8); J.juice.arret(0.1); J.juice.zoom(-6); J.juice.vibrer(1, 1, 300);
        J.particules.poussiere(p, 40, 1.2, 5); J.particules.etincelles(_v.copy(p).setY(0.1), _v.set(0, 1, 0), 70, 9, 0.8, 1.6);
        J.distorsions.onde(_v.copy(p).setY(0.4), 6, 1.2, 0.5, 0.08);
        J.marques.fissure(p, 4, 0.9, 3);
        if (J.arene.eau(p.x, p.z) > 0.2) J.particules.eclabousse(p, 60, 6);
        J.lumieres.flash(_v.copy(p).setY(1), j.couleurChaleur, 50, 0.4, 12);
        this.etat = 'combat';
      }
    } else this.etat = 'combat';
  }

  bossVaincu_() { this.bossVaincu = true; }
}
