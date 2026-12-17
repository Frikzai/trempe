/**
 * TREMPE — « Le Psautier de braise »
 * ------------------------------------------------------------
 * Double page de manuscrit enluminé qui recense les Signes de braise
 * appris (pages de psautier trouvées en butin). Chaque signe connu est
 * tracé en boucle à la braise (chemin SVG animé) ; les pages encore
 * perdues apparaissent déchirées.
 *
 *   const ui = ouvrirPsautier(conteneur, { appris: new Set(['trait']), nouveau: 'trait' }, { fermer() { … } });
 *   ui.maj({ appris, nouveau });   // re-rend les pages
 *   ui.fermer();                    // retire le DOM et les écouteurs (idempotent)
 *
 * Échap ou le bouton de fermeture appellent rappels.fermer() : c'est au jeu
 * de décider (reprendre la partie, puis appeler ui.fermer()). ui.fermer()
 * n'appelle JAMAIS rappels.fermer(), pour éviter toute récursion.
 *
 * Attention : sous verrouillage du pointeur, le navigateur consomme Échap
 * pour sortir du verrouillage ; libérer le pointeur avant d'ouvrir le
 * psautier.
 */
import '../styles/psautier.styl';
import { SORTS, ORDRE_SORTS, cheminSort, GESTES, EMPLACEMENTS_BARRE } from '../magie/livre.js';
const SIGNES = SORTS, ORDRE_SIGNES = ORDRE_SORTS, cheminSVG = cheminSort;

const ROMAINS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const CYCLE = 3.6; // durée d'une boucle de tracé (s)
let compteurInstances = 0;
let grainEnCache = null;

// ------------------------------------------------------------------
// Petits outils
// ------------------------------------------------------------------

const echapper = (t) => String(t)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function normaliserEtat(etat) {
  const appris = new Set();
  const source = etat && etat.appris;
  if (source && typeof source[Symbol.iterator] === 'function') {
    for (const id of source) if (SIGNES[id]) appris.add(id);
  }
  const nouveau = etat && etat.nouveau && SIGNES[etat.nouveau] ? etat.nouveau : null;
  if (nouveau) appris.add(nouveau); // une page « nouvelle » est forcément apprise
  return { appris, nouveau, barre: (etat && etat.barre) || {}, touches: (etat && etat.touches) || {} };
}

/** Grain de parchemin généré une fois (aucun fichier externe). */
function grainParchemin() {
  if (grainEnCache !== null) return grainEnCache;
  grainEnCache = '';
  try {
    const taille = 220;
    const c = document.createElement('canvas');
    c.width = taille;
    c.height = taille;
    const ctx = c.getContext('2d');
    if (!ctx) return grainEnCache;
    const img = ctx.createImageData(taille, taille);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random();
      img.data[i] = 150 + v * 70;
      img.data[i + 1] = 110 + v * 50;
      img.data[i + 2] = 70 + v * 30;
      img.data[i + 3] = 10 + v * 26;
    }
    ctx.putImageData(img, 0, 0);
    // fibres du vélin
    for (let k = 0; k < 70; k++) {
      const x = Math.random() * taille, y = Math.random() * taille;
      const a = Math.random() * Math.PI, l = 6 + Math.random() * 22;
      ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(20,10,4,0.16)' : 'rgba(220,180,120,0.10)';
      ctx.lineWidth = 0.6 + Math.random() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5 - 2, x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    grainEnCache = c.toDataURL('image/png');
  } catch {
    grainEnCache = '';
  }
  return grainEnCache;
}

// guillemets simples : la valeur finit dans un attribut style="…"
const versUrl = (svg) => `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}')`;

// ------------------------------------------------------------------
// Ornements (SVG en ligne)
// ------------------------------------------------------------------

/** Tuile verticale de rinceau pour les marges (se répète sans couture). */
function tuileVigne() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="140" viewBox="0 0 36 140">
  <g fill="none" stroke="#c9963a" stroke-width="1.3" stroke-linecap="round">
    <path d="M18 0 C32 30 4 40 18 70 C32 100 4 110 18 140"/>
    <path d="M24 24 C30 14 34 18 33 26 C31 32 26 30 24 24Z" fill="#8a5d1c" fill-opacity="0.55"/>
    <path d="M12 94 C6 84 2 88 3 96 C5 102 10 100 12 94Z" fill="#8a5d1c" fill-opacity="0.55"/>
    <path d="M20 52 C26 50 28 44 25 40"/>
    <path d="M16 122 C10 120 8 114 11 110"/>
  </g>
  <circle cx="25.5" cy="40" r="2.6" fill="#d0533a"/>
  <circle cx="10.5" cy="110" r="2.6" fill="#d0533a"/>
  <circle cx="29" cy="60" r="1.5" fill="#f6dc8f"/>
  <circle cx="7" cy="130" r="1.5" fill="#f6dc8f"/>
  <circle cx="9" cy="62" r="1.2" fill="#3c5ea8"/>
  <circle cx="27" cy="132" r="1.2" fill="#3c5ea8"/>
</svg>`;
}

/** Fleuron d'angle. */
function fleuron() {
  return `<svg viewBox="0 0 60 60" aria-hidden="true" focusable="false">
  <g fill="none" stroke="#d9a441" stroke-width="1.2" stroke-linecap="round">
    <path d="M4 56 V14 C4 8 8 4 14 4 H56"/>
    <path d="M10 56 V20 C10 14 14 10 20 10 H56" stroke-opacity="0.45"/>
    <path d="M14 14 C24 14 28 22 24 28 C20 34 12 30 14 24 C16 19 22 20 22 24"/>
    <path d="M26 4 C30 12 38 12 40 6" stroke-opacity="0.7"/>
    <path d="M4 26 C12 30 12 38 6 40" stroke-opacity="0.7"/>
  </g>
  <circle cx="14" cy="14" r="3" fill="#d0533a"/>
  <circle cx="14" cy="14" r="1.2" fill="#f6dc8f"/>
  <path d="M44 4 l3 -3 l3 3 l-3 3z M4 44 l-3 3 l3 3 l3 -3z" fill="#d9a441"/>
</svg>`;
}

/** Séparateur orné (losange et volutes). */
function separateur() {
  return `<svg class="psautier__separateur" viewBox="0 0 320 24" aria-hidden="true" focusable="false">
  <g fill="none" stroke="#d9a441" stroke-width="1.1" stroke-linecap="round">
    <path d="M8 12 H128 M192 12 H312" stroke-opacity="0.6"/>
    <path d="M128 12 C138 2 148 4 146 12 C144 18 136 16 138 11"/>
    <path d="M192 12 C182 2 172 4 174 12 C176 18 184 16 182 11"/>
    <path d="M128 12 C138 22 148 20 146 12" stroke-opacity="0.5"/>
    <path d="M192 12 C182 22 172 20 174 12" stroke-opacity="0.5"/>
  </g>
  <path d="M160 2 L168 12 L160 22 L152 12Z" fill="#d0533a" stroke="#f6dc8f" stroke-width="0.8"/>
  <circle cx="160" cy="12" r="2" fill="#f6dc8f"/>
  <circle cx="4" cy="12" r="2" fill="#d9a441"/><circle cx="316" cy="12" r="2" fill="#d9a441"/>
</svg>`;
}

/** Petite flamme (coût en chaleur). */
function flamme() {
  return `<svg class="psautier__flamme" viewBox="0 0 16 20" aria-hidden="true" focusable="false">
  <path d="M8 1 C9 6 14 8 14 13 C14 17 11 19 8 19 C5 19 2 17 2 13 C2 10 4 8 5 6 C5 9 6 10 7 10 C6 6 7 3 8 1Z" fill="#ff7a2a"/>
  <path d="M8 9 C9 12 11 13 11 15 C11 17 9.6 18 8 18 C6.4 18 5 17 5 15 C5 13.5 6.5 12.5 8 9Z" fill="#ffd27a"/>
</svg>`;
}

/** Volute dorée tracée sous le sort d'une page nouvellement trouvée. */
function volute() {
  return `<svg class="psautier__volute" viewBox="0 0 220 26" aria-hidden="true" focusable="false">
  <path pathLength="1" d="M4 14 C30 2 52 24 80 12 C96 5 104 6 110 13 C116 20 124 21 130 13 C140 0 168 24 216 12" fill="none" stroke="#f6dc8f" stroke-width="1.6" stroke-linecap="round"/>
  <circle cx="110" cy="13" r="2.4" fill="#ff7a2a"/>
</svg>`;
}

/** Fond de lettrine : entrelacs et rinceaux. */
function fondLettrine() {
  return `<svg class="psautier__lettrine-fond" viewBox="0 0 100 100" aria-hidden="true" focusable="false" preserveAspectRatio="none">
  <rect x="3" y="3" width="94" height="94" fill="none" stroke="#f6dc8f" stroke-width="2"/>
  <rect x="8" y="8" width="84" height="84" fill="none" stroke="#d9a441" stroke-width="0.8" stroke-opacity="0.7"/>
  <g fill="none" stroke="#d9a441" stroke-width="1" stroke-opacity="0.55">
    <path d="M10 90 C30 70 20 50 40 40 C60 30 70 10 90 10"/>
    <path d="M10 70 C20 64 18 54 26 50 M90 30 C80 36 82 46 74 50"/>
    <path d="M14 18 C22 14 26 22 20 26 C16 28 14 24 17 22 M86 82 C78 86 74 78 80 74 C84 72 86 76 83 78"/>
  </g>
  <g fill="#f6dc8f"><circle cx="12" cy="12" r="2"/><circle cx="88" cy="12" r="2"/><circle cx="12" cy="88" r="2"/><circle cx="88" cy="88" r="2"/></g>
</svg>`;
}

const lettrine = (lettre) => `<span class="psautier__lettrine" aria-hidden="true">${fondLettrine()}<span class="psautier__lettrine-lettre">${echapper(lettre)}</span></span>`;

// ------------------------------------------------------------------
// Miniatures des signes
// ------------------------------------------------------------------

function miniature(id, uid, retard, mouvementReduit) {
  const s = SIGNES[id];
  const d = cheminSVG(id, 100);
  const g = `${uid}-degrade-${id}`;
  const f = `${uid}-lueur-${id}`;
  const m = `${uid}-medaillon-${id}`;
  const debut = `${retard.toFixed(2)}s`;
  const temps = `dur="${CYCLE}s" begin="${debut}" repeatCount="indefinite"`;
  const animTrace = mouvementReduit ? '' : `
        <animate attributeName="stroke-dashoffset" values="1.02;0;0;0" keyTimes="0;0.5;0.86;1" ${temps}/>
        <animate attributeName="opacity" values="1;1;1;0" keyTimes="0;0.5;0.86;1" ${temps}/>`;
  const etincelle = mouvementReduit ? '' : `
      <circle r="3.6" fill="#fff4d8" filter="url(#${f})" opacity="0">
        <animateMotion path="${d}" keyPoints="0;1;1;1" keyTimes="0;0.5;0.86;1" calcMode="linear" ${temps}/>
        <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;0.5;0.55;1" ${temps}/>
      </circle>`;
  return `<svg class="psautier__svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="8" y1="6" x2="92" y2="94">
        <stop offset="0" stop-color="#fff7e0"/>
        <stop offset="0.28" stop-color="#ffd27a"/>
        <stop offset="0.62" stop-color="#ff7a2a"/>
        <stop offset="1" stop-color="#c2360c"/>
      </linearGradient>
      <radialGradient id="${m}" cx="50%" cy="46%" r="58%">
        <stop offset="0" stop-color="${s.couleur}" stop-opacity="0.34"/>
        <stop offset="0.5" stop-color="#2a1409" stop-opacity="0.92"/>
        <stop offset="1" stop-color="#0f0804"/>
      </radialGradient>
      <filter id="${f}" filterUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">
        <feGaussianBlur in="SourceGraphic" stdDeviation="2.6" result="flou"/>
        <feMerge><feMergeNode in="flou"/><feMergeNode in="flou"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <circle cx="50" cy="50" r="47" fill="url(#${m})"/>
    <circle cx="50" cy="50" r="47" fill="none" stroke="#d9a441" stroke-width="1.4"/>
    <circle cx="50" cy="50" r="43.2" fill="none" stroke="#d9a441" stroke-opacity="0.5" stroke-width="0.6" stroke-dasharray="1.4 2.6"/>
    <g transform="translate(10 10) scale(0.8)">
      <path d="${d}" fill="none" stroke="#ffcf9a" stroke-opacity="0.14" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="psautier__trace" d="${d}" pathLength="1" fill="none" stroke="url(#${g})" stroke-width="5.5"
        stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 1.05"
        stroke-dashoffset="${mouvementReduit ? 0 : 1.02}" filter="url(#${f})">${animTrace}
      </path>${etincelle}
    </g>
  </svg>`;
}

function miniatureVide(uid, n) {
  const f = `${uid}-brulure-${n}`;
  return `<svg class="psautier__svg psautier__svg--vide" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="${f}" cx="50%" cy="50%" r="55%">
        <stop offset="0.55" stop-color="#000" stop-opacity="0"/>
        <stop offset="1" stop-color="#000" stop-opacity="0.45"/>
      </radialGradient>
    </defs>
    <circle cx="50" cy="50" r="46" fill="url(#${f})" stroke="#8a5d1c" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="3 4"/>
    <text x="50" y="64" text-anchor="middle" font-size="46" font-style="italic" fill="#8a5d1c" fill-opacity="0.45" font-family="Cormorant Garamond, Georgia, serif">?</text>
  </svg>`;
}

// ------------------------------------------------------------------
// Pages
// ------------------------------------------------------------------

function folio(id, index, etat, uid, mouvementReduit) {
  const s = SIGNES[id];
  const numero = ROMAINS[index] || String(index + 1);
  const retardEntree = (0.08 * index + 0.15).toFixed(2);
  if (!etat.appris.has(id)) {
    return `<article class="psautier__folio est-manquant ${index % 2 ? 'dechirure-b' : 'dechirure-a'}" style="--retard:${retardEntree}s"
      aria-label="Psaume ${numero} : page manquante">
      <span class="psautier__numero">Ps. ${numero}</span>
      <div class="psautier__miniature">${miniatureVide(uid, index)}</div>
      <div class="psautier__texte">
        <p class="psautier__manquant">Page manquante <span class="psautier__tiret">—</span> <em>trouve-la dans les profondeurs</em></p>
      </div>
    </article>`;
  }
  const nouveau = etat.nouveau === id;
  const escarbilles = nouveau && !mouvementReduit
    ? Array.from({ length: 12 }, (_, k) => {
      const x = (4 + Math.random() * 92).toFixed(1);
      const dx = (-24 + Math.random() * 48).toFixed(0);
      const d = (Math.random() * 3).toFixed(2);
      const t = (2.2 + Math.random() * 2).toFixed(2);
      return `<span class="psautier__escarbille" style="--x:${x}%;--dx:${dx}px;--d:${d}s;--t:${t}s"></span>`;
    }).join('')
    : '';
  return `<article class="psautier__folio est-appris${nouveau ? ' est-nouveau' : ''}" data-signe="${id}"
    style="--teinte:${s.couleur};--retard:${retardEntree}s"
    aria-label="Psaume ${numero} : ${echapper(s.nom)}${nouveau ? ', page nouvellement retrouvée' : ''}">
    ${escarbilles}
    ${nouveau ? '<span class="psautier__ruban">Page retrouvée</span>' : ''}
    <span class="psautier__numero">Ps. ${numero}</span>
    <div class="psautier__miniature">${miniature(id, uid, 0.25 + index * 0.45, mouvementReduit)}</div>
    <div class="psautier__texte">
      <h3 class="psautier__nom">${echapper(s.nom)}</h3>
      <p class="psautier__sort">${s.ultime ? 'Sort ultime' : 'Sort de braise'} · recharge ${String(s.recharge).replace('.', ',')} s</p>
      ${nouveau ? volute() : ''}
      <p class="psautier__desc">${echapper(s.desc)}</p>
      <p class="psautier__cout">${flamme()}${s.ultime ? `toute ta chaleur <small>(au moins ${s.min})</small>` : `<strong>${s.cout}</strong> de chaleur`}</p>
      ${rangeeBoutons('sort:' + id, etat)}
    </div>
  </article>`;
}

/** Rangée de boutons : poser l'action sur un bouton de la barre (l'actuel est allumé). */
function rangeeBoutons(action, etat) {
  return `<div class="psautier__boutons" role="group" aria-label="Poser sur un bouton">${EMPLACEMENTS_BARRE.map((k) => {
    const actif = etat.barre[k] === action;
    const lib = echapper(etat.touches[k] || k.toUpperCase());
    return `<button type="button" class="psautier__bouton${actif ? ' est-actif' : ''}" data-poser="${k}" data-action="${echapper(action)}" title="Poser sur ${lib}">${lib}</button>`;
  }).join('')}</div>`;
}
function gestes(etat) {
  return Object.entries(GESTES).map(([id, g]) => `<div class="psautier__geste" style="--teinte:${g.couleur}">
      <span class="psautier__geste-glyphe" aria-hidden="true">${g.glyphe}</span>
      <div class="psautier__geste-texte"><strong>${echapper(g.nom)}</strong><small>${echapper(g.desc)}</small></div>
      ${rangeeBoutons(id, etat)}
    </div>`).join('');
}

function texteCompte(n, total) {
  if (n === 0) return `Aucune page retrouvée sur ${total}`;
  if (n === 1) return `1 page retrouvée sur ${total}`;
  return `${n} pages retrouvées sur ${total}`;
}

function texteColophon(n, total) {
  const reste = total - n;
  if (reste <= 0) return 'Le psautier est complet. Que la braise te garde, et que l’eau te pardonne.';
  if (reste === 1) return 'Une dernière page dort encore dans les profondeurs de Sainte-Ondine.';
  return `${reste} pages dorment encore dans les profondeurs de Sainte-Ondine.`;
}

function squelette(uid, vigne, grain) {
  const coins = ['hg', 'hd', 'bg', 'bd'].map((c) => `<span class="psautier__coin psautier__coin--${c}">${fleuron()}</span>`).join('');
  const fond = grain ? `--grain:url(${grain});` : '';
  return `
  <div class="psautier__voile" aria-hidden="true"></div>
  <div class="psautier__livre">
    <button type="button" class="psautier__fermer" aria-label="Refermer le psautier (Échap)">
      <span aria-hidden="true">✕</span>
    </button>
    <span class="psautier__echap" aria-hidden="true">Échap</span>

    <section class="psautier__page psautier__page--gauche" style="${fond}">
      <span class="psautier__marge" style="background-image:${vigne}" aria-hidden="true"></span>
      <span class="psautier__cadre" aria-hidden="true"></span>${coins}
      <div class="psautier__contenu">
        <header class="psautier__entete">
          <h2 class="psautier__titre" id="${uid}-titre">
            <span class="psautier__invisible">Le Psautier de braise</span>
            <span aria-hidden="true">${lettrine('L')}<span class="psautier__titre-texte">e Psautier</span>
            <span class="psautier__titre-suite">de braise</span></span>
          </h2>
          <p class="psautier__compte" data-role="compte"></p>
        </header>
        ${separateur()}
        <p class="psautier__epigraphe">« Ce que la braise écrit, seule l’eau l’efface. »</p>

        <section class="psautier__tracer" aria-labelledby="${uid}-tracer">
          <h3 class="psautier__rubrique" id="${uid}-tracer">Ta barre d’actions</h3>
          <ol class="psautier__etapes">
            <li><span class="psautier__chiffre" aria-hidden="true">I</span><span>Chaque bouton — clic gauche, clic droit, <kbd>A</kbd> <kbd>E</kbd> <kbd>R</kbd> <kbd>F</kbd>, <kbd>1</kbd> à <kbd>4</kbd> — porte un geste ou un sort.</span></li>
            <li><span class="psautier__chiffre" aria-hidden="true">II</span><span>Clique un bouton sous un sort ou un geste pour l’y poser ; s’il était ailleurs, les deux s’échangent.</span></li>
            <li><span class="psautier__chiffre" aria-hidden="true">III</span><span>Un appui lance le sort, visé sur l’armure la plus proche dans l’axe : il coûte de la chaleur et se recharge.</span></li>
          </ol>
          <div class="psautier__gestes" data-zone="gestes"></div>
        </section>

        <div class="psautier__folios" data-zone="gauche"></div>
      </div>
    </section>

    <div class="psautier__reliure" aria-hidden="true"></div>

    <section class="psautier__page psautier__page--droite" style="${fond}">
      <span class="psautier__marge" style="background-image:${vigne}" aria-hidden="true"></span>
      <span class="psautier__cadre" aria-hidden="true"></span>${coins}
      <div class="psautier__contenu">
        <p class="psautier__titre-courant"><span>Sorts de braise</span></p>
        <div class="psautier__folios" data-zone="droite"></div>
        <footer class="psautier__colophon">
          ${separateur()}
          <p data-role="colophon"></p>
        </footer>
      </div>
    </section>
  </div>`;
}

// ------------------------------------------------------------------
// API
// ------------------------------------------------------------------

/**
 * Ouvre le psautier dans `conteneur`.
 * @param {HTMLElement} conteneur
 * @param {{appris: Set<string>|string[], nouveau?: string}} etat
 * @param {{fermer: () => void}} rappels  appelé sur Échap ou le bouton de fermeture
 * @returns {{maj: (etat) => void, fermer: () => void}}
 */
export function ouvrirPsautier(conteneur, etat, rappels = {}) {
  const hote = conteneur || document.body;
  const uid = `psautier${++compteurInstances}`;
  const mouvementReduit = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const focusPrecedent = document.activeElement;

  const racine = document.createElement('div');
  racine.className = 'psautier';
  racine.setAttribute('role', 'dialog');
  racine.setAttribute('aria-modal', 'true');
  racine.setAttribute('aria-labelledby', `${uid}-titre`);
  racine.innerHTML = squelette(uid, versUrl(tuileVigne()), grainParchemin());
  hote.appendChild(racine);

  const zoneGauche = racine.querySelector('[data-zone="gauche"]');
  const zoneDroite = racine.querySelector('[data-zone="droite"]');
  const compte = racine.querySelector('[data-role="compte"]');
  const colophon = racine.querySelector('[data-role="colophon"]');
  const bouton = racine.querySelector('.psautier__fermer');

  let ferme = false;
  let etatCourant = normaliserEtat(etat);

  function rendre() {
    const total = ORDRE_SIGNES.length;
    const moitie = 4; // 4 sorts à gauche (sous la notice), 5 à droite
    const zoneGestes = racine.querySelector('[data-zone="gestes"]');
    if (zoneGestes) zoneGestes.innerHTML = gestes(etatCourant);
    zoneGauche.innerHTML = ORDRE_SIGNES.slice(0, moitie).map((id, i) => folio(id, i, etatCourant, uid, mouvementReduit)).join('');
    zoneDroite.innerHTML = ORDRE_SIGNES.slice(moitie).map((id, i) => folio(id, i + moitie, etatCourant, uid, mouvementReduit)).join('');
    compte.textContent = texteCompte(etatCourant.appris.size, total);
    colophon.textContent = texteColophon(etatCourant.appris.size, total);
    if (etatCourant.nouveau) {
      const cible = racine.querySelector(`[data-signe="${etatCourant.nouveau}"]`);
      if (cible && typeof cible.scrollIntoView === 'function') {
        requestAnimationFrame(() => { if (!ferme) cible.scrollIntoView({ block: 'nearest', behavior: mouvementReduit ? 'auto' : 'smooth' }); });
      }
    }
  }

  function demanderFermeture() {
    if (ferme) return;
    if (rappels && typeof rappels.fermer === 'function') rappels.fermer();
  }

  function surTouche(e) {
    if (ferme) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      e.stopPropagation();
      demanderFermeture();
    }
  }

  // poser un sort ou un geste sur un bouton de la barre
  function surPoser(e) {
    const b = e.target.closest('[data-poser]');
    if (!b || !racine.contains(b)) return;
    e.preventDefault();
    if (rappels && typeof rappels.poser === 'function') rappels.poser(b.dataset.poser, b.dataset.action);
  }
  racine.addEventListener('click', surPoser);
  window.addEventListener('keydown', surTouche, true);
  bouton.addEventListener('click', demanderFermeture);
  rendre();
  try { bouton.focus({ preventScroll: true }); } catch { /* rien */ }

  return {
    maj(nouvelEtat) {
      if (ferme) return;
      etatCourant = normaliserEtat(nouvelEtat);
      rendre();
    },
    fermer() {
      if (ferme) return;
      ferme = true;
      window.removeEventListener('keydown', surTouche, true);
      bouton.removeEventListener('click', demanderFermeture);
      racine.removeEventListener('click', surPoser);
      racine.remove();
      if (focusPrecedent && typeof focusPrecedent.focus === 'function' && document.contains(focusPrecedent)) {
        try { focusPrecedent.focus({ preventScroll: true }); } catch { /* rien */ }
      }
    },
  };
}
