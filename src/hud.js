// Interface en jeu : vie, jauge de chaleur (corps noir), acier trempé, combo et rang, annonces, cible verrouillée.
import * as THREE from 'three';
import gsap from 'gsap';
import { corpsNoir, chaleurVersKelvin } from './moteur/outils.js';
import { INFOS_COMPETENCES as COMPETENCES, ART_VERS_COMPETENCE } from './rpg/contexte.js';
import { AMES, ARTS } from './combat/ames.js';
import { SIGNES, ORDRE_SIGNES, cheminSVG } from './magie/signes.js';
import { COULEURS as COULEURS_VITRAIL } from './rpg/rosace.js';

const GLYPHES_AME = { braise: '†', fleau: '♁', faux: '☾', maree: '♆', poings: '✊', fendoir: '⚒' };

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();

export class Hud {
  constructor(jeu) {
    this.jeu = jeu;
    this.el = {
      hud: $('hud'), pv: $('pv-barre'), perte: $('pv-perte'), pvTxt: $('pv-txt'), ch: $('ch-barre'), palier: $('ch-palier'), chaleur: $('chaleur'),
      trempee: $('trempee'), comboN: $('combo-n'), comboRang: $('combo-rang'), comboJauge: $('combo-jauge'), combo: $('combo'),
      annonce: $('annonce'), sous: $('sous-annonce'), cible: $('cible'), scories: $('scories-n'), strate: $('prof-strate'), brasse: $('prof-brasse'), vague: $('vague'),
      gravures: $('gravures-hud'), aide: $('aide-touches'), barre: $('barre-competences'), xp: $('xp-barre'), niveau: $('niveau'), ramasse: $('ramasse'),
    };
    this.pvAff = 1; this.perteAff = 1; this.dernierRang = ''; this.dernierCombo = 0; this.tAnnonce = 0;
  }
  montrer(v) { this.el.hud.classList.toggle('visible', v); }

  /** Barre d'action : les deux armes vivantes (Q), puis taille, marteau, trempe, art de l'arme (E), signes (R). */
  construireBarre(j, entrees) {
    const el = this.el.barre;
    el.innerHTML = '';
    this.cases = {}; this.joueur = j;
    if (!j) return;
    const T = (k) => (entrees ? entrees.touche(k) : k.toUpperCase());
    const armes = document.createElement('div'); armes.className = 'armes-vivantes';
    armes.innerHTML = `<div class="arme-v" data-i="0"></div><span class="permut"><span class="k">${T('q')}</span>⇄</span><div class="arme-v" data-i="1"></div>`;
    el.appendChild(armes);
    this.cartesArmes = [...armes.querySelectorAll('.arme-v')];
    const ajouter = (cle, touche, c, id) => {
      const d = document.createElement('div'); d.className = 'comp';
      d.style.setProperty('--c', c.couleur);
      d.innerHTML = `<span class="k">${touche}</span><b>${c.glyphe}</b>${c.cout ? `<span class="cout">${c.cout}</span>` : ''}<i class="rch"></i><em>${c.nom}</em>`;
      d.title = c.desc || c.nom;
      el.appendChild(d);
      this.cases[cle] = { d, rch: d.querySelector('.rch'), c, id, b: d.querySelector('b'), em: d.querySelector('em'), cout: d.querySelector('.cout') };
    };
    ajouter('g', T('g'), { nom: 'Taille', glyphe: '⟋', couleur: '#ffb070' }, 'taille');
    ajouter('d', T('d'), { nom: 'Marteau', glyphe: '⤓', couleur: '#ff8a3a' }, 'marteau');
    ajouter('f', T('f'), COMPETENCES.trempe, 'trempe');
    ajouter('e', T('e'), COMPETENCES.ancre, 'art');
    ajouter('r', T('r'), { nom: 'Signes', glyphe: '✎', couleur: '#ffd27a', desc: 'Maintiens et trace un signe avec la lame' }, 'signe');
    this.majArmes(j, false);
  }

  /** Cartes des armes vivantes : forme (froide / fusion), arme en main. */
  majArmes(j, eclat = false) {
    if (!this.cartesArmes || !j) return;
    this.cartesArmes.forEach((c, i) => {
      const a = j.armes[i];
      if (!a) { c.className = 'arme-v vide'; c.innerHTML = '<b>·</b><span>—</span>'; return; }
      const fusion = a.forme === 'fusion';
      c.className = 'arme-v' + (i === j.iArme ? ' main' : '') + (fusion ? (a.ame.inverse ? ' vapeur' : ' fusion') : '');
      c.innerHTML = `<b>${GLYPHES_AME[a.id] || '†'}</b><span>${a.ame.nom}</span><small>${a.def.forme}</small>`;
      if (eclat && i === j.iArme) gsap.fromTo(c, { scale: 1.25, filter: 'brightness(2.4)' }, { scale: 1, filter: 'brightness(1)', duration: 0.5, ease: 'power3.out' });
    });
    // l'art suit l'arme en main
    const e = this.cases && this.cases.e;
    if (e) {
      const art = j.armeV.ame.art, info = COMPETENCES[ART_VERS_COMPETENCE[art]] || COMPETENCES.cri;
      const nom = (ARTS[art] && ARTS[art].nom) || info.nom;
      e.c = { ...info, nom }; e.id = ART_VERS_COMPETENCE[art];
      e.b.textContent = art === 'harpon' ? COMPETENCES.harpon.glyphe : info.glyphe; e.em.textContent = nom;
      e.d.style.setProperty('--c', art === 'harpon' ? COMPETENCES.harpon.couleur : info.couleur);
      if (e.cout) e.cout.textContent = info.cout || '';
      e.d.title = (ARTS[art] && ARTS[art].desc) || info.desc;
    }
    const r = this.cases && this.cases.r;
    if (r) r.em.textContent = `Signes · ${j.grimoire.appris.size}/7`;
  }

  /** Pendant le tracé : rappel des signes appris (forme, sort, coût). */
  grimoire(actif, appris) {
    let o = document.getElementById('grimoire-hud');
    if (!o) { o = document.createElement('div'); o.id = 'grimoire-hud'; this.el.hud.appendChild(o); }
    if (actif) {
      o.innerHTML = ORDRE_SIGNES.filter((id) => appris.has(id)).map((id) => { const s = SIGNES[id]; return `<div class="sg" style="--c:${s.couleur}"><svg viewBox="0 0 100 100"><path d="${cheminSVG(id, 100)}"/></svg><b>${s.sort}</b><small>${s.cout} chaleur</small></div>`; }).join('');
      o.classList.add('visible');
    } else o.classList.remove('visible');
  }

  /** Halo de la Rosace sous les pieds. */
  lumiereRosace(L) {
    let o = document.getElementById('halo-hud');
    if (!o) { o = document.createElement('div'); o.id = 'halo-hud'; this.el.hud.appendChild(o); }
    if (!L) { o.classList.remove('visible'); return; }
    o.innerHTML = Object.entries(L).map(([c, f]) => { const d = COULEURS_VITRAIL[c]; return d ? `<span style="--c:${d.hex}">Halo ${d.genitif || d.nom} <b>×${f}</b></span>` : ''; }).join('');
    o.classList.add('visible');
  }
  ramasse(texte, couleur) {
    const s = document.createElement('span'); s.textContent = texte; s.style.color = couleur || '#e8dccb'; s.style.animation = 'none';
    this.el.ramasse.appendChild(s);
    gsap.timeline({ onComplete: () => s.remove() }).fromTo(s, { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.3, ease: 'power3.out' }).to(s, { opacity: 0, x: 10, duration: 0.5 }, '+=2.4');
    while (this.el.ramasse.children.length > 6) this.el.ramasse.firstChild.remove();
  }
  critique(point) {
    _v.copy(point).project(this.jeu.rendu.camera);
    if (_v.z > 1) return;
    const d = document.createElement('div'); d.className = 'critique'; d.textContent = 'Critique';
    d.style.left = (_v.x * 0.5 + 0.5) * innerWidth + 'px'; d.style.top = (-_v.y * 0.5 + 0.5) * innerHeight + 'px';
    document.body.appendChild(d); setTimeout(() => d.remove(), 750);
  }

  annonce(texte, style = '') {
    const a = this.el.annonce;
    a.textContent = texte; a.className = style;
    gsap.killTweensOf(a);
    const long = style === 'boss' ? 2.6 : style === 'grand' ? 1.4 : 0.9;
    gsap.timeline()
      .fromTo(a, { opacity: 0, scale: 1.7, letterSpacing: '0.55em', filter: 'blur(10px)', y: 0 }, { opacity: 1, scale: 1, letterSpacing: style === 'boss' ? '0.22em' : '0.16em', filter: 'blur(0px)', duration: 0.28, ease: 'expo.out' })
      .to(a, { opacity: 0, y: -16, filter: 'blur(3px)', duration: 0.5, ease: 'power2.in' }, '+=' + long);
  }
  sousAnnonce(texte) {
    const a = this.el.sous; a.textContent = texte; gsap.killTweensOf(a);
    gsap.timeline().fromTo(a, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }).to(a, { opacity: 0, duration: 0.6 }, '+=2.2');
  }
  refus(texte) { this.sousAnnonce(texte); this.el.chaleur.classList.remove('refus'); void this.el.chaleur.offsetWidth; this.el.chaleur.classList.add('refus'); }
  degats() { document.body.classList.remove('touche'); void document.body.offsetWidth; document.body.classList.add('touche'); }
  aide() {
    const a = this.el.aide;
    const E = this.jeu.entrees;
    a.innerHTML = `Coup léger<b>Clic G</b><br>Lourd (maintenir)<b>Clic D</b><br>Esquive<b>Espace</b><br>Trempe<b>F</b><br>Verrouiller<b>${E.etiquettes.KeyC || 'C'}</b><br>Permuter l'arme<b>${E.etiquettes.KeyQ || 'Q'}</b><br>Art de l'arme<b>${E.etiquettes.KeyE || 'E'}</b><br>Tracer un signe (maintenir)<b>${E.etiquettes.KeyR || 'R'}</b><br>Inventaire · Rosace · Psautier<b>${E.etiquettes.KeyI || 'I'} · ${E.etiquettes.KeyP || 'P'} · ${E.etiquettes.KeyG || 'G'}</b>`;
    a.classList.add('visible');
    clearTimeout(this._aideT); this._aideT = setTimeout(() => a.classList.remove('visible'), 14000);
  }
  afficherGravures(g) {
    const fam = { braise: '#ff7a2a', trempe: '#7ab8ff', eclat: '#e8d2a0', vent: '#a8f0d8', cendre: '#c07070' };
    this.el.gravures.innerHTML = g.liste.map((x) => `<span style="--c:${fam[x.famille]}">${x.nom}</span>`).join('') +
      Object.values(g.depouilles).filter(Boolean).map((d) => `<span style="--c:#b0a0ff">${d.nom}</span>`).join('');
  }
  profondeur(strate, brasse) { this.el.strate.textContent = strate; this.el.brasse.textContent = brasse; }
  vague(txt) { this.el.vague.textContent = txt; }

  maj(dt) {
    const J = this.jeu, j = J.joueur; if (!j) return;
    const pv = j.pv / j.stats.pvMax;
    this.pvAff += (pv - this.pvAff) * Math.min(1, dt * 20);
    if (pv < this.perteAff) this.perteAff = Math.max(pv, this.perteAff - dt * 0.35); else this.perteAff = pv;
    this.el.pv.style.transform = `scaleX(${this.pvAff})`;
    this.el.perte.style.transform = `scaleX(${this.perteAff})`;
    this.el.pvTxt.textContent = Math.ceil(j.pv);
    const h = j.h;
    this.el.ch.style.transform = `scaleX(${Math.max(0.001, h)})`;
    const c = corpsNoir(chaleurVersKelvin(h));
    const css = `rgb(${Math.min(255, c.r * 255 * 1.4) | 0},${Math.min(255, c.g * 255 * 1.2) | 0},${Math.min(255, c.b * 255) | 0})`;
    this.el.ch.style.background = `linear-gradient(90deg, #3a0c04, ${css})`;
    this.el.ch.style.boxShadow = `0 0 ${6 + h * 22}px ${css}`;
    this.el.palier.textContent = j.palier.nom; this.el.palier.style.color = h < 0.25 ? '#8aa0b8' : css;
    this.el.trempee.classList.toggle('actif', j.trempee > 0);
    this.el.trempee.querySelector('i').style.transform = `scaleX(${j.trempee / 6})`;
    // combo
    const cb = J.combat;
    if (cb.combo !== this.dernierCombo) {
      this.el.comboN.textContent = cb.combo;
      if (cb.combo > this.dernierCombo) gsap.fromTo(this.el.comboN, { scale: 1.5, rotate: -5 }, { scale: 1, rotate: 0, duration: 0.28, ease: 'back.out(3)', overwrite: true });
      this.dernierCombo = cb.combo;
    }
    this.el.combo.classList.toggle('visible', cb.combo > 1 || cb.style > 60);
    const r = cb.rang;
    if (r.nom !== this.dernierRang) {
      this.el.comboRang.textContent = r.nom ? `${r.lettre} · ${r.nom}` : '';
      this.el.comboRang.className = 'r-' + (r.lettre || 'x');
      if (r.nom) gsap.fromTo(this.el.comboRang, { x: 50, skewX: -20, opacity: 0 }, { x: 0, skewX: 0, opacity: 1, duration: 0.45, ease: 'back.out(2.2)', overwrite: true });
      this.dernierRang = r.nom;
    }
    const prochain = [80, 220, 420, 700, 1050, 1500, 1800].find((m) => m > cb.style) || 1800;
    const precedent = [0, 80, 220, 420, 700, 1050, 1500].filter((m) => m <= cb.style).pop() || 0;
    this.el.comboJauge.style.transform = `scaleX(${Math.min(1, (cb.style - precedent) / (prochain - precedent))})`;
    // cible verrouillée
    if (j.cible && j.cible.vivant) {
      _v.copy(j.cible.pos).setY(j.cible.hauteur * 0.6).project(J.rendu.camera);
      this.el.cible.style.display = 'block';
      this.el.cible.style.transform = `translate(${(_v.x * 0.5 + 0.5) * innerWidth}px, ${(-_v.y * 0.5 + 0.5) * innerHeight}px)`;
    } else this.el.cible.style.display = 'none';
    this.el.scories.textContent = J.perso ? J.perso.d.monnaies.scories : 0;
    // barre de compétences
    if (this.cases && this.joueur === j) for (const k in this.cases) {
      const cs = this.cases[k]; if (!cs.c) continue;
      const rch = j.recharges[cs.id] || 0;
      cs.rch.style.transform = `scaleY(${cs.c.recharge ? Math.min(1, rch / cs.c.recharge) : 0})`;
      const cout = (cs.c.cout || 0) * (j.stats.coutChaleur || 1);
      cs.d.classList.toggle('indispo', (!cs.c.canal && cout > j.chaleur) || (cs.id === 'trempe' && j.chaleur < 12) || (cs.id === 'signe' && (j.chaleur < 8 || !j.grimoire.appris.size)) || rch > 0);
      cs.d.classList.toggle('actif', (j.etatCompetence ? j.etatCompetence.id === cs.id || (cs.id === 'ancre' && j.lameLancee) : false) || (cs.id === 'signe' && j.etat === 'signe'));
    }
    if (this.cartesArmes && this.joueur !== j) this.construireBarre(j, J.entrees);
    // barre du gardien
    const boss = J.ennemis.find((e) => e.boss && e.vivant && e.etat !== 'apparition');
    const bb = document.getElementById('boss');
    if (boss) {
      bb.classList.add('visible'); document.getElementById('boss-nom').textContent = boss.nom;
      const k = Math.max(0, boss.pv / boss.pvMax); this.bossAff = this.bossAff === undefined ? k : Math.max(k, this.bossAff - dt * 0.25);
      document.getElementById('boss-barre').style.transform = `scaleX(${k})`; document.getElementById('boss-perte').style.transform = `scaleX(${this.bossAff})`;
    } else { bb.classList.remove('visible'); this.bossAff = undefined; }
    if (J.perso) { this.el.xp.style.width = (J.perso.d.xp / J.perso.xpProchain * 100) + '%'; this.el.niveau.textContent = J.perso.d.niveau; }
    document.body.classList.toggle('blesse', pv < 0.3);
  }
}
