// Menus : le Clocher (hub du personnage), pause, fin d'expédition, commandes ; ouverture des panneaux
// (inventaire, Rosace, Psautier) en jeu comme au Clocher.
import gsap from 'gsap';
import { petalesOuverts } from '../rpg/rosace.js';
import { EMPLACEMENTS_BARRE, poserAction } from '../magie/livre.js';
import { appliquerMonnaie } from '../rpg/objets.js';
import { STRATES } from '../monde/arene.js';
import { BRASSES_PAR_STRATE } from './partie.js';

const $ = (id) => document.getElementById(id);
const AIDE = `
  <table class="commandes">
    <tr><th>Action</th><th>Clavier / souris</th><th>Manette</th></tr>
    <tr><td>Se déplacer</td><td>Z Q S D · W A S D</td><td>stick gauche</td></tr>
    <tr><td>Caméra</td><td>souris</td><td>stick droit</td></tr>
    <tr><td>Barre d'actions (gestes et sorts, réglable dans le Psautier)</td><td>clic G · clic D · A · E · R · F · 1 · 2 · 3 · 4</td><td>X · Y · LB · RB · RT · B · LT · croix</td></tr>
    <tr><td>Par défaut</td><td>taille · marteau · boule de feu · art · foudre · trempe · couronne · pluie de fonte</td><td></td></tr>
    <tr><td>Esquive (au dernier moment = contre-coup)</td><td>Espace / Maj</td><td>A / ✕</td></tr>
    <tr><td>Verrouiller une cible</td><td>C / clic molette</td><td>R3</td></tr>
    <tr><td>Inventaire · Rosace · Psautier</td><td>I · P · G</td><td>Select</td></tr>
    <tr><td>Pause</td><td>Échap</td><td>Start</td></tr>
  </table>
  <ul class="astuces">
    <li><b>Chaleur = puissance = lumière.</b> Les coups la remplissent, les compétences la dépensent, elle retombe sans cesse.</li>
    <li>3 fêlures + <b>coup lourd</b> = <b>éclatement</b> : les éclats blessent les voisins.</li>
    <li>La <b>trempe</b> vide la chaleur en explosion de vapeur (énorme dans une flaque), puis durcit l'acier.</li>
    <li>Léger, léger, <b>lourd</b> = Envol. Esquive puis léger = Estoc.</li>
    <li>À 60 de chaleur l'arme entre en <b>fusion</b> et change de forme et de coups. La Lance-Marée, elle, préfère le froid.</li>
    <li>Chaque pétale de la <b>Rosace</b> devient une colonne de lumière colorée dans l'arène : tiens-toi dans son halo.</li>
  </ul>`;

export class Menus {
  constructor(jeu) {
    this.jeu = jeu;
    this.ouvert = null;
    this.panneau = null;
    $('forge-retour').onclick = () => this.titre();
  }
  _ecran(id) {
    for (const s of document.querySelectorAll('.ecran')) s.classList.toggle('visible', s.id === id);
    if (id) requestAnimationFrame(() => gsap.fromTo(`#${id} .btn, #${id} h2, #${id} .logo`, { opacity: 0, x: -28 }, { opacity: 1, x: 0, duration: 0.5, stagger: 0.05, ease: 'power3.out', overwrite: true }));
    this.ouvert = id;
    const J = this.jeu;
    J.entrees.actif = !id && !this.panneau;
    if (id) J.entrees.liberer();
  }
  _bouton(parent, texte, action, classe = '') {
    const b = document.createElement('button'); b.className = 'btn ' + classe; b.innerHTML = texte; b.onclick = action; parent.appendChild(b); return b;
  }

  // ------------------------------------------------------------------ le Clocher
  titre() {
    const J = this.jeu, P = J.perso;
    this.fermerPanneau();
    J.hud.montrer(false);
    this._ecran('titre');
    const m = $('menu-titre'); m.innerHTML = '';
    this._bouton(m, 'Descendre', () => this.choixDescente(), 'principal');
    if (P.d.victoires > 0) this._bouton(m, "L'Abysse <small>sans fond</small>", () => this.lancer({ abysse: true }));
    this._bouton(m, `Personnage <small>niveau ${P.d.niveau}</small>`, () => this.ouvrirPanneau('inventaire'));
    this._bouton(m, `La Rosace <small>${P.d.vitraux.length} vitra${P.d.vitraux.length > 1 ? 'ux' : 'il'} · ${petalesOuverts(P.d.niveau)}/6 pétales</small>`, () => this.ouvrirPanneau('rosace'));
    this._bouton(m, `Le Psautier <small>${P.d.signes.length}/9 sorts · barre d'actions</small>`, () => this.ouvrirPanneau('psautier'));
    this._bouton(m, 'Commandes', () => { $('titre-stats').innerHTML = AIDE; }, 'discret');
    const q = document.createElement('div'); q.className = 'qualite'; q.innerHTML = 'Rendu : ';
    for (const [k, n] of [['haute', 'Haute'], ['moyenne', 'Moyenne'], ['basse', 'Basse']]) {
      const b = document.createElement('button'); b.textContent = n; b.classList.toggle('actif', P.reglages.qualite === k);
      b.onclick = () => { P.reglages.qualite = k; P.sauver(); J.rendu.regler(k); this.titre(); };
      q.appendChild(b);
    }
    const raz = document.createElement('button'); raz.textContent = 'Nouveau personnage'; raz.className = 'raz';
    raz.onclick = () => { if (confirm('Effacer définitivement ce personnage (niveau, objets, Rosace, sorts) ?')) { P.reinitialiser(); this.titre(); } };
    q.appendChild(raz);
    m.appendChild(q);
    const d = P.d;
    $('titre-stats').innerHTML = `Niveau <b>${d.niveau}</b> · brasse la plus profonde : <b>${d.record}</b> · ${d.victoires} victoire${d.victoires > 1 ? 's' : ''} · ${d.descentes} descente${d.descentes > 1 ? 's' : ''}`;
  }

  choixDescente() {
    const J = this.jeu, P = J.perso;
    const m = $('menu-titre'); m.innerHTML = '';
    const max = Math.max(1, P.d.waypoint || 1);
    for (let s = 0; s < max && s < STRATES.length; s++) {
      this._bouton(m, `${['I', 'II', 'III', 'IV', 'V'][s]} · ${STRATES[s].nom} <small>brasse ${s * BRASSES_PAR_STRATE + 1}</small>`, () => this.lancer({ brasse: s * BRASSES_PAR_STRATE + 1 }), s === max - 1 ? 'principal' : '');
    }
    this._bouton(m, 'Retour', () => this.titre(), 'discret');
  }

  async lancer(opts = {}) {
    const J = this.jeu;
    this.fermerPanneau();
    this._ecran(null);
    document.body.classList.add('transition');
    J.perso.d.descentes++; J.perso.sauver();
    await J.partie.nouvelle(opts);
    // deux images rendues sous le voile : les derniers shaders de la partie se compilent hors du jeu
    for (let i = 0; i < 2; i++) { J.rendu.rendre(1 / 60, J.juice); await new Promise((r) => setTimeout(r, 16)); }
    document.body.classList.remove('transition');
    J.hud.montrer(true);
    J.entrees.actif = true;
    J.entrees.verrouiller();
    // l'aide des touches à chaque nouvelle version des commandes, et pour les deux premières descentes
    if (J.perso.d.descentes <= 2 || J.perso.d.aideVue !== 3) { J.hud.aide && J.hud.aide(); J.perso.d.aideVue = 3; J.perso.sauver(); }
  }

  // ------------------------------------------------------------------ panneaux (inventaire / Rosace / Psautier)
  basculerPanneau(type) {
    if (this.panneau && this.panneau.type === type) return this.fermerPanneau();
    if (this.ouvert === 'pause' || this.ouvert === 'fin' || this.ouvert === 'choix') return;
    this.ouvrirPanneau(type);
  }
  async ouvrirPanneau(type) {
    const J = this.jeu, P = J.perso;
    // modules d'interface chargés à la demande
    const { ouvrirInventaire } = type === 'inventaire' ? await import('../ui/inventaire-ui.js') : {};
    const { ouvrirRosace } = type === 'rosace' ? await import('../ui/rosace-ui.js') : {};
    const { ouvrirPsautier } = type === 'psautier' ? await import('../ui/psautier-ui.js') : {};
    this.fermerPanneau(true);
    document.body.classList.add('panneau-ouvert');
    const enJeu = J.etat === 'jeu';
    if (enJeu) { J.etatAvantPanneau = J.etat; J.etat = 'panneau'; }
    J.entrees.actif = false; J.entrees.liberer();
    const conteneur = $('panneaux');
    const changer = () => { P.invalider(); P.sauver(); J.appliquerPerso && J.appliquerPerso(); };
    const fermer = () => this.fermerPanneau();
    let ctrl;
    if (type === 'psautier') {
      const touches = () => Object.fromEntries(EMPLACEMENTS_BARRE.map((k) => [k, J.entrees.touche(k)]));
      const etat = () => ({ appris: new Set(P.d.signes), nouveau: J.nouveauSigne || undefined, barre: P.d.barreActions, touches: touches() });
      ctrl = ouvrirPsautier(conteneur, etat(), {
        fermer,
        poser: (bouton, action) => {
          P.d.barreActions = poserAction(P.d.barreActions, bouton, action);
          P.sauver(); J.appliquerPerso();
          J.nouveauSigne = null; ctrl.maj(etat());
        },
      });
      J.nouveauSigne = null;
    } else if (type === 'rosace') {
      const inv = () => ({ eclats: P.d.vitraux, saints: P.d.saints });
      const maj = () => { changer(); ctrl.maj(P.d.rosace, inv(), P.d.niveau); };
      ctrl = ouvrirRosace(conteneur, P.d.rosace, inv(), P.d.niveau, {
        poser: (petale, c, eclat) => { if (P.sertir(petale, c, eclat)) maj(); else J.hud.sousAnnonce('Ce pétale est encore muré'); },
        retirer: (petale, c) => { if (P.dessertir(petale, c)) maj(); },
        poserSaint: (saint) => { if (P.poserSaint(saint)) maj(); },
        retirerSaint: () => { if (P.retirerSaint()) maj(); },
        fermer,
      });
    } else if (type === 'inventaire') {
      const etat = () => ({ equipement: P.d.equipement, sac: P.d.sac, monnaies: P.d.monnaies, niveau: P.d.niveau, stats: P.stats() });
      ctrl = ouvrirInventaire(conteneur, etat(), {
        equiper: (o, slot) => { P.equiper(o, slot); changer(); ctrl.maj(etat()); },
        retirer: (slot) => { P.retirerEquipement(slot); changer(); ctrl.maj(etat()); },
        jeter: (o) => {
          if ((o.rarete === 'rare' || o.rarete === 'unique') && !confirm(`Fondre « ${o.nom} » en scories ?`)) return { ok: false, msg: 'Conservé' };
          const v = P.jeter(o); J.hud.ramasse(`+${v} scories (objet fondu)`, '#e8d090'); ctrl.maj(etat()); },
        appliquerMonnaie: (type, o) => {
          if ((P.d.monnaies[type] || 0) <= 0) return { ok: false, msg: 'Plus de ' + type };
          const r = appliquerMonnaie(type, o);
          if (r.ok) { P.d.monnaies[type]--; changer(); }
          J.hud.sousAnnonce(r.msg);
          ctrl.maj(etat());
          return r;
        },
        fermer,
      });
    }
    this.panneau = { type, ctrl };
    const el = conteneur.lastElementChild; if (el) gsap.fromTo(el, { opacity: 0, y: 18, scale: 0.985 }, { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: 'power3.out' });
  }
  fermerPanneau(silencieux = false) {
    if (!this.panneau) return;
    const J = this.jeu;
    try { this.panneau.ctrl && this.panneau.ctrl.fermer(); } catch (e) { console.warn(e); }
    this.panneau = null;
    document.body.classList.remove('panneau-ouvert');
    if (J.etat === 'panneau') { J.etat = J.etatAvantPanneau || 'jeu'; }
    if (silencieux) return;
    if (J.etat === 'jeu') { J.entrees.actif = true; J.entrees.verrouiller(); }
    else if (this.ouvert === 'titre') this.titre();
  }

  // ------------------------------------------------------------------ pause
  basculerPause() {
    const J = this.jeu;
    if (this.panneau) return this.fermerPanneau();
    if (this.ouvert === 'pause') return this.reprendre();
    if (J.etat === 'jeu') this.pause(true);
  }
  pause() {
    const J = this.jeu;
    if (this.ouvert && this.ouvert !== 'pause') return;
    if (this.panneau) return;
    J.etatAvantPause = J.etat; J.etat = 'pause';
    this._ecran('pause');
    const m = $('menu-pause'); m.innerHTML = '';
    this._bouton(m, 'Reprendre', () => this.reprendre(), 'principal');
    this._bouton(m, 'Personnage', () => { this.reprendre(); this.ouvrirPanneau('inventaire'); });
    this._bouton(m, 'La Rosace', () => { this.reprendre(); this.ouvrirPanneau('rosace'); });
    this._bouton(m, 'Le Psautier', () => { this.reprendre(); this.ouvrirPanneau('psautier'); });
    this._bouton(m, 'Commandes', () => { $('pause-build').innerHTML = AIDE; });
    this._bouton(m, 'Remonter au Clocher <small>abandonne l\'expédition</small>', () => this.fin(false, true), 'discret');
    $('pause-build').innerHTML = '';
  }
  reprendre() {
    const J = this.jeu;
    this._ecran(null);
    J.etat = J.etatAvantPause || 'jeu';
    J.entrees.actif = true;
    J.entrees.verrouiller();
  }

  // ------------------------------------------------------------------ fin d'expédition
  fin(victoire, abandon = false) {
    const J = this.jeu, P = J.perso;
    this.fermerPanneau(true);
    J.etat = 'fin';
    J.hud.montrer(false);
    const s = J.stats || {};
    if (victoire) P.d.victoires++;
    else if (!abandon) P.penaliteMort();
    P.sauver();
    $('fin-sur').textContent = victoire ? 'Le Cœur-Forge est rallumé' : abandon ? 'Tu remontes au Clocher' : 'La braise s\'éteint';
    $('fin-titre').textContent = victoire ? 'Victoire' : `Brasse ${J.partie.brasse}`;
    const duree = Math.round((performance.now() - (s.debut || performance.now())) / 1000);
    $('fin-stats').innerHTML = `
      <div><b>${s.tues || 0}</b><span>armures</span></div>
      <div><b>${s.eclatements || 0}</b><span>éclatements</span></div>
      <div><b>${s.objets || 0}</b><span>objets ramassés</span></div>
      <div><b>${s.contres || 0}</b><span>contre-coups</span></div>
      <div><b>${s.comboMax || 0}</b><span>combo max</span></div>
      <div><b>${Math.floor(duree / 60)}:${String(duree % 60).padStart(2, '0')}</b><span>durée</span></div>
      <div class="large"><b>Niveau ${P.d.niveau}</b><span>${victoire || abandon ? 'ton butin est au Clocher' : 'tu gardes ton butin ; un peu d\'expérience s\'est perdue'}</span></div>`;
    const m = $('menu-fin'); m.innerHTML = '';
    this._bouton(m, 'Redescendre', () => this.choixDescente2(), 'principal');
    this._bouton(m, 'Retour au Clocher', () => { J.partie.decorTitre().then(() => this.titre()); }, 'discret');
    this._ecran('fin');
  }
  choixDescente2() { const J = this.jeu; J.partie.decorTitre().then(() => { this.titre(); this.choixDescente(); }); }
  victoire() { this.fin(true); }
}
