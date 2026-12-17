// Inventaire : poupée d'équipement, besace 8 × 5, monnaies d'artisanat, infobulles façon ARPG.
// Le module ne modifie jamais l'état : il appelle les rappels, puis l'intégrateur renvoie le nouvel état via maj().

import '../styles/inventaire.styl';
import { STATS } from '../rpg/catalogue.js';
import {
  BASES, RARETES, EMPLACEMENTS, TYPES_OBJET, MONNAIES, REGLES, modsObjet, libelleModSigne, emplacementPour,
} from '../rpg/objets.js';

const TAILLE_SAC = 40;

/* ------------------------------------------------------------------------------------------------
 * Outils
 * ---------------------------------------------------------------------------------------------- */

const ECHAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ECHAP[c]);
const hex = (n) => `#${((Number(n) >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`;
const nombre = (v, dec = 2) => Number(Number(v).toFixed(dec)).toLocaleString('fr-FR');
const maintenant = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/* ------------------------------------------------------------------------------------------------
 * Icônes (SVG 24 × 24, couleur = currentColor)
 * ---------------------------------------------------------------------------------------------- */

const svg = (corps) => `<svg viewBox="0 0 24 24" aria-hidden="true">${corps}</svg>`;

// Armes : icônes hautes (24 × 64), une par modèle 3D.
const svgArme = (corps) => `<svg viewBox="0 0 24 64" aria-hidden="true">${corps}</svg>`;
const ICONES_ARME = {
  lame_braise: svgArme('<path d="M12 1l3.4 5.5V44H8.6V6.5z"/><path class="inv-ic-fil inv-ic-tranchant" d="M12 6v36"/><path d="M2.5 44h19L20 47.6H4z"/><path d="M10.5 47.6h3v10h-3z"/><circle cx="12" cy="60.4" r="2.6"/>'),
  fendoir: svgArme('<path d="M7.5 3h9.5l3.5 9-2.5 32H7.5z"/><path class="inv-ic-fil inv-ic-tranchant" d="M17.6 9l-1.8 33"/><path d="M3 44h18v3.4H3z"/><path d="M10.4 47.4h3.2v10.6h-3.2z"/><path d="M9.4 58h5.2v4.6H9.4z"/>'),
  epee_creux: svgArme('<path d="M12 .8l2.2 4.6V45H9.8V5.4z"/><path class="inv-ic-fil inv-ic-tranchant" d="M12 5v38"/><path d="M4.5 44.8h15v2.4h-15z"/><circle cx="12" cy="46" r="3.8" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.8 47.2h2.4v10h-2.4z"/><circle cx="12" cy="59.6" r="2.1"/>'),
  fleau: svgArme('<path d="M10.6 36h2.8v24h-2.8z"/><circle cx="12" cy="61" r="2.2"/><circle cx="12" cy="33.6" r="2.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path class="inv-ic-fil" d="M12 31.6c-1.5-3 1.5-5 0-8s1.5-5 0-8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M12 4.5c-4 0-6 3.4-6 7.4v2.8L4 17.6h16l-2-2.9v-2.8c0-4-2-7.4-6-7.4z"/><path class="inv-ic-tranchant" d="M3 16l-2 1.2M21 16l2 1.2M12 2.2V.6"/>'),
  lance_maree: svgArme('<path d="M11 12h2v50h-2z"/><path d="M12 1l2.2 7-2.2 4-2.2-4z"/><path class="inv-ic-tranchant" d="M5 2l1.8 7.2L11 12M19 2l-1.8 7.2L13 12" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M9 20h6v1.6H9zM9 40h6v1.6H9z"/>'),
  poings: svgArme('<path d="M5 30c0-6 2-9 7-9s7 3 7 9v8c0 4-3 7-7 7s-7-3-7-7z"/><path class="inv-ic-fil" d="M7 30h10M7 34h10" stroke="currentColor" stroke-width="1"/><path class="inv-ic-tranchant" d="M8 21v-3M12 21v-4M16 21v-3"/><path d="M7 45h10v12H7z"/>'),
  faux: svgArme('<path d="M11 6h2v56h-2z"/><path d="M12 6c4-4 9-4 11 1-4-1.5-7-.5-9.6 2.8z"/><path class="inv-ic-tranchant" d="M13 5c4-3 8-3 10 2" fill="none" stroke="currentColor" stroke-width="1"/><path d="M9.5 30h5v2h-5z"/>'),
};

const ICONES = {
  arme: ICONES_ARME.lame_braise,
  heaume: svg('<path d="M4.6 20.6V12a7.4 7.4 0 0 1 14.8 0v8.6z"/><path class="inv-ic-fente" d="M7.4 11.6h9.2v1.5H7.4z"/><path class="inv-ic-fil" d="M12 4.8v6.4M12 14.5v5.6"/>'),
  spalieres: svg('<path d="M2.4 15.4c0-6 4.3-10 9.6-10s9.6 4 9.6 10l-3.3 1.6c-.4-4.6-3-7.6-6.3-7.6s-5.9 3-6.3 7.6z"/><path d="M4.8 19.4c1-3.2 3.7-5.2 7.2-5.2s6.2 2 7.2 5.2l-1.9.9c-1-2.3-3-3.5-5.3-3.5s-4.3 1.2-5.3 3.5z"/>'),
  cuirasse: svg('<path d="M6 2.8l3.2 1.9h5.6L18 2.8l2.7 3.7-2.3 3.1v8.5L12 21.6l-6.4-3.5V9.6L3.3 6.5z"/><path class="inv-ic-fil" d="M12 5.2v15.6M7.4 13c3-1.3 6.2-1.3 9.2 0"/>'),
  gantelets: svg('<path d="M7 22.4v-6.6L4.5 12.2l1.6-1.3 2.4 2.4V5.3a1.1 1.1 0 0 1 2.2 0V11V3.6a1.1 1.1 0 0 1 2.2 0V11V4.4a1.1 1.1 0 0 1 2.2 0V11.2V6.3a1.1 1.1 0 0 1 2.2 0v9.5l-1.6 6.6z"/><path class="inv-ic-fil" d="M7.6 17.4h8.6"/>'),
  jambieres: svg('<path d="M8.4 1.8h7.2v8.4l1 5.6-1.6 4.5H8.4l1-4.5-1-5.6z"/><circle class="inv-ic-fil" cx="12" cy="11" r="2.2"/><path d="M7.4 20.6h9.6l1.6 2H6.8z"/>'),
  anneau: svg('<circle cx="12" cy="14.6" r="6.2" fill="none" stroke="currentColor" stroke-width="2.4"/><path class="inv-ic-gemme" d="M12 2.6l2.7 2.9L12 8.2 9.3 5.5z"/>'),
  amulette: svg('<path d="M4.6 2.6c0 6.2 3.3 9.6 7.4 9.6s7.4-3.4 7.4-9.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="1.6 1.1"/><path class="inv-ic-gemme" d="M12 11.2l3.7 4.3L12 22.4l-3.7-6.9z"/>'),
};

const ICONES_MONNAIE = {
  scories: svg('<path fill="#6f655d" d="M4.2 15.2l2.1-6.3 5.3-3.2 6.3 2.1 2.1 6.3-4.2 5.3-7.4 1z"/><path fill="#3a332e" d="M9 11.5l2.2-1.4 2 1.6-1 2.4-2.6.2z M14.8 15.2l1.4-.8 1 1.3-1.2 1.1z M7 16.6l1-.6.8 1-1 .7z"/>'),
  braise: svg('<path fill="#ff7a2a" d="M12 1.8c1 4.2 6.2 6.2 6.2 12.2a6.2 6.2 0 0 1-12.4 0c0-3.1 2-5.2 3.1-6.2 0 2.1 1 3.1 2.1 3.1 0-3.1-1-6.2 1-9.1z"/><path fill="#ffd08a" d="M12 11.5c.6 2 2.8 3 2.8 5.2a2.8 2.8 0 0 1-5.6 0c0-1.6 1.3-2.6 2.8-5.2z"/>'),
  ferdor: svg('<path fill="#b8862e" d="M2.8 17.4l3.2-7.6h12l3.2 7.6z"/><path fill="#f0c860" d="M6 9.8l1.6-3.4h8.8L18 9.8z"/><path fill="#ffe7a8" d="M8.6 7.4h6.8l.5 1.2H8.1z"/>'),
  larme: svg('<path fill="#7fc8e8" d="M12 1.8c3.2 5.2 6.3 8.9 6.3 12.6a6.3 6.3 0 0 1-12.6 0c0-3.7 3.1-7.4 6.3-12.6z"/><path fill="#e6f7ff" opacity=".8" d="M9.4 14.6c0-1.6.8-3 1.8-4.4-.2 1.8.2 3.6 1 4.6a1.4 1.4 0 0 1-2.8-.2z"/>'),
};

/* ------------------------------------------------------------------------------------------------
 * Silhouette gothique de la poupée (SVG, 340 × 350)
 * ---------------------------------------------------------------------------------------------- */

const MOITIE_GAUCHE = `
  <path d="M140 100C118 92 96 98 88 118c-2 10 4 18 12 20 4-12 14-22 32-24z"/>
  <path d="M100 141c4-10 14-18 30-20l2 8c-14 2-22 8-26 18z"/>
  <path d="M104 148l18-10 4 48-20 4z"/>
  <circle cx="115" cy="193" r="7"/>
  <path d="M106 200l18-2-2 30-14 2z"/>
  <path d="M104 233l22-2 2 18c-6 8-16 10-22 4z"/>
  <path d="M142 238h26l-2 44-20 2z"/>
  <circle cx="156" cy="290" r="8"/>
  <path d="M146 298h20l-2 34h-16z"/>
  <path d="M140 334h26v9h-32c0-4 2-7 6-9z"/>`;

const SILHOUETTE = `
<svg class="inv-silhouette" viewBox="0 0 340 350" aria-hidden="true">
  <defs>
    <linearGradient id="inv-fer" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#2c2724"/><stop offset="0.55" stop-color="#191614"/><stop offset="1" stop-color="#0e0c0b"/>
    </linearGradient>
    <radialGradient id="inv-halo" cx="50%" cy="42%" r="55%">
      <stop offset="0" stop-color="#ff7a2a" stop-opacity="0.13"/><stop offset="1" stop-color="#ff7a2a" stop-opacity="0"/>
    </radialGradient>
    <filter id="inv-flou" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="2.4"/></filter>
  </defs>
  <ellipse cx="170" cy="180" rx="160" ry="175" fill="url(#inv-halo)"/>
  <g fill="url(#inv-fer)" stroke="rgba(201,163,90,0.36)" stroke-width="1" stroke-linejoin="round">
    <g>${MOITIE_GAUCHE}</g>
    <g transform="translate(340 0) scale(-1 1)">${MOITIE_GAUCHE}</g>
    <path d="M142 80l-2-44c2-28 14-30 30-30s28 2 30 30l-2 44c-18 8-38 8-56 0z"/>
    <path d="M150 84h40l8 16h-56z"/>
    <path d="M134 104c24-8 48-8 72 0 10 46 6 82-4 118-22 8-42 8-64 0-10-36-14-72-4-118z"/>
    <path d="M138 224c22 8 42 8 64 0l4 12c-24 10-48 10-72 0z"/>
  </g>
  <g fill="none" stroke="rgba(201,163,90,0.2)" stroke-width="0.8">
    <path d="M170 8v28M170 50v34M170 102v124M140 168c20-8 40-8 60 0M144 196c17-6 35-6 52 0"/>
    <path d="M156 58h28M158 64h24"/>
  </g>
  <path class="inv-sil-halo" d="M150 42h40" stroke="#ff7a2a" stroke-width="7" stroke-linecap="round" filter="url(#inv-flou)"/>
  <path class="inv-sil-fente" d="M150 42h40" stroke="#ffb070" stroke-width="2.2" stroke-linecap="round"/>
  <g class="inv-sil-braises" fill="#ff8a3a">
    <circle class="b1" cx="122" cy="320" r="1.4"/><circle class="b2" cx="214" cy="300" r="1.1"/>
    <circle class="b3" cx="170" cy="250" r="1.3"/><circle class="b4" cx="96" cy="240" r="1"/>
    <circle class="b5" cx="246" cy="236" r="1.2"/><circle class="b6" cx="186" cy="330" r="1"/>
  </g>
</svg>`;

// Position des emplacements sur la poupée : [gauche, haut, largeur, hauteur] (px, repère 340 × 350).
const POSITIONS = {
  heaume: [134, 10, 72, 72],
  amulette: [216, 42, 42, 42],
  arme: [10, 70, 64, 132],
  arme2: [10, 212, 64, 124],
  spalieres: [266, 96, 64, 64],
  cuirasse: [134, 104, 72, 112],
  anneau1: [84, 154, 42, 42],
  anneau2: [214, 154, 42, 42],
  gantelets: [266, 200, 64, 64],
  jambieres: [134, 232, 72, 104],
};

/* ------------------------------------------------------------------------------------------------
 * Infobulle d'objet
 * ---------------------------------------------------------------------------------------------- */

const SEP = '<div class="inv-sep" aria-hidden="true"></div>';

function sommeMods(obj) {
  const t = {};
  for (const m of modsObjet(obj)) t[m.stat] = (t[m.stat] || 0) + m.valeur;
  return t;
}

function blocComparaison(obj, porte) {
  const lignes = [];
  const ligne = (texte, bon) => lignes.push(`<div class="inv-delta ${bon ? 'plus' : 'moins'}">${esc(texte)}</div>`);
  if (obj.arme && porte.arme) {
    const props = [['vitesse', 'Vitesse d\'attaque de base', 2, ''], ['degats', 'Dégâts de base', 2, ''], ['crit', 'Coup critique de base', 1, ' %']];
    for (const [cle, lib, dec, unite] of props) {
      const d = Math.round((obj.arme[cle] - porte.arme[cle]) * 100) / 100;
      if (Math.abs(d) >= 0.005) ligne(`${lib} : ${d > 0 ? '+' : '−'}${nombre(Math.abs(d), dec)}${unite}`, d > 0);
    }
  }
  const a = sommeMods(obj);
  const b = sommeMods(porte);
  for (const stat of Object.keys(STATS)) {
    const d = Math.round(((a[stat] || 0) - (b[stat] || 0)) * 100) / 100;
    if (Math.abs(d) < 0.005) continue;
    ligne(libelleModSigne({ stat, valeur: d }), d > 0);
  }
  const ra = obj.regles || [];
  const rb = porte.regles || [];
  for (const r of ra) if (!rb.includes(r)) ligne(`Gagne : ${REGLES[r]?.nom || r}`, true);
  for (const r of rb) if (!ra.includes(r)) ligne(`Perd : ${REGLES[r]?.nom || r}`, false);
  return `<div class="inv-compare">
    <div class="inv-compare-titre">Comparé à l'objet porté</div>
    <div class="inv-compare-porte" style="color:${(RARETES[porte.rarete] || RARETES.normal).couleur}">${esc(porte.nom)}</div>
    ${lignes.length ? lignes.join('') : '<div class="inv-delta neutre">Aucune différence</div>'}
  </div>`;
}

/**
 * Infobulle d'objet façon ARPG.
 * @param {object} obj — objet (voir objets.js)
 * @param {object|null} compare — objet porté dans l'emplacement visé : ajoute les écarts (vert / rouge)
 * @returns {HTMLElement}
 */
export function infobulleObjet(obj, compare = null) {
  const el = document.createElement('div');
  const rar = RARETES[obj.rarete] || RARETES.normal;
  el.className = `inv-bulle r-${obj.rarete}`;
  el.style.setProperty('--rarete', rar.couleur);
  const base = BASES[obj.base];
  const deux = obj.rarete === 'rare' || obj.rarete === 'unique';

  let h = `<header class="inv-bulle-tete${deux ? ' deux' : ''}">
    <div class="inv-bulle-nom">${esc(obj.nom)}</div>
    ${deux ? `<div class="inv-bulle-base">${esc(base?.nom || '')}</div>` : ''}
  </header><div class="inv-bulle-corps">`;
  h += `<div class="inv-bulle-type">${esc(TYPES_OBJET[obj.emplacement]?.nom || '')}${obj.rarete !== 'normal' ? ` · ${esc(rar.nom)}` : ''}</div>`;

  const props = [];
  if (obj.arme) {
    props.push(['Vitesse d\'attaque', `× ${nombre(obj.arme.vitesse)}`], ['Dégâts', `× ${nombre(obj.arme.degats)}`], ['Coup critique', `${nombre(obj.arme.crit, 1)} %`]);
  }
  if (obj.armure) props.push(['Armure', obj.armure]);
  if (props.length) h += `<div class="inv-bulle-props">${props.map(([k, v]) => `<div>${esc(k)} : <b>${esc(v)}</b></div>`).join('')}</div>`;

  if (obj.implicites?.length) {
    h += SEP + `<div class="inv-bulle-mods implicites">${obj.implicites.map((m) => `<div class="inv-mod">${esc(libelleModSigne(m))}</div>`).join('')}</div>`;
  }
  if (obj.affixes?.length) {
    h += SEP + `<div class="inv-bulle-mods">${obj.affixes.map((m) => {
      const titre = m.type === 'prefixe' || m.type === 'suffixe'
        ? ` title="${esc(`${m.type === 'prefixe' ? 'Préfixe' : 'Suffixe'} « ${m.nomAffixe} » · palier ${m.palier}`)}"` : '';
      return `<div class="inv-mod${m.valeur < 0 ? ' negatif' : ''}"${titre}>${esc(libelleModSigne(m))}</div>`;
    }).join('')}</div>`;
  }
  const desc = Array.isArray(obj.desc) ? obj.desc : obj.desc ? [obj.desc] : (obj.regles || []).map((r) => REGLES[r]?.desc).filter(Boolean);
  if (desc.length) h += SEP + `<div class="inv-bulle-regles">${desc.map((d) => `<div>${esc(d)}</div>`).join('')}</div>`;
  if (obj.saveur) h += SEP + `<div class="inv-bulle-saveur">${esc(obj.saveur)}</div>`;
  h += SEP + `<div class="inv-bulle-ilvl">Niveau d'objet : <b>${esc(obj.ilvl)}</b></div>`;
  if (compare && compare !== obj) h += blocComparaison(obj, compare);
  h += '</div>';
  el.innerHTML = h;
  return el;
}

function bulleMonnaie(type, n) {
  const m = MONNAIES[type];
  const el = document.createElement('div');
  el.className = 'inv-bulle r-monnaie';
  el.style.setProperty('--rarete', m.couleur);
  el.innerHTML = `<header class="inv-bulle-tete"><div class="inv-bulle-nom">${esc(m.nom)}</div></header>
    <div class="inv-bulle-corps">
      <div class="inv-bulle-props"><div>Réserve : <b>${esc(n)}</b></div></div>${SEP}
      <div class="inv-bulle-monnaie-desc">${esc(m.desc)}</div>${SEP}
      <div class="inv-bulle-aide">${m.surObjet ? 'Clic pour la prendre en main, puis clic sur un objet.' : 'Se dépense à la Forge du Clocher.'}</div>
    </div>`;
  return el;
}

/* ------------------------------------------------------------------------------------------------
 * Inventaire
 * ---------------------------------------------------------------------------------------------- */

function glypheObjet(obj, typeVide) {
  if (!obj) return `<span class="inv-glyphe inv-glyphe-vide${typeVide === 'arme' ? ' inv-glyphe-arme' : ''}">${ICONES[typeVide] || ''}</span>`;
  const metal = obj.visuel?.teinte != null ? hex(obj.visuel.teinte) : obj.emplacement === 'anneau' || obj.emplacement === 'amulette' ? '#c9a35a' : '#b9b2a8';
  const lueur = obj.visuel?.lueur != null ? hex(obj.visuel.lueur) : '#ff7a2a';
  const arme = obj.emplacement === 'arme';
  const icone = arme ? ICONES_ARME[obj.visuel?.mesh] || ICONES.arme : ICONES[obj.emplacement] || '';
  return `<span class="inv-glyphe${arme ? ' inv-glyphe-arme' : ''}" style="--metal:${metal};--lueur:${lueur}">${icone}</span>`;
}

function gabarit() {
  const monnaies = Object.entries(MONNAIES).map(([k, m]) => `
    <button type="button" class="inv-monnaie${m.surObjet ? '' : ' forge'}" data-monnaie="${k}" style="--monnaie:${m.couleur}">
      <span class="inv-monnaie-icone">${ICONES_MONNAIE[k] || ''}</span>
      <span class="inv-monnaie-nom">${esc(m.nom)}</span>
      <span class="inv-monnaie-n">0</span>
    </button>`).join('');
  return `
  <div class="inv-cadre">
    <span class="inv-rivet hg"></span><span class="inv-rivet hd"></span><span class="inv-rivet bg"></span><span class="inv-rivet bd"></span>
    <header class="inv-entete">
      <h2 class="inv-titre">Inventaire</h2>
      <button type="button" class="inv-fermer" aria-label="Fermer l'inventaire" title="Fermer (Échap)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </header>
    <div class="inv-corps">
      <section class="inv-poupee">
        <h3 class="inv-rubrique"><span>Armure portée</span></h3>
        <div class="inv-poupee-scene">${SILHOUETTE}<div class="inv-poupee-cases"></div></div>
      </section>
      <section class="inv-sac">
        <h3 class="inv-rubrique"><span>Besace</span> <em class="inv-compte">0 / ${TAILLE_SAC}</em></h3>
        <div class="inv-grille"></div>
        <p class="inv-aide">Clic : équiper · Maj + clic : détruire · Clic sur une pièce portée : la retirer</p>
      </section>
    </div>
    <footer class="inv-pied">
      <div class="inv-indice" hidden></div>
      <div class="inv-monnaies">${monnaies}</div>
      <div class="inv-message" aria-live="polite"></div>
    </footer>
  </div>
  <div class="inv-curseur" hidden></div>`;
}

/**
 * Ouvre l'inventaire en surimpression plein écran.
 * @param {HTMLElement} conteneur — parent du calque (document.body par défaut)
 * @param {{ equipement: Object<string, object|null>, sac: object[], monnaies: { scories, braise, ferdor, larme } }} etat
 * @param {{ equiper?(obj), retirer?(emplacement), jeter?(obj), appliquerMonnaie?(type, obj), fermer?() }} rappels
 *   Les rappels peuvent renvoyer { ok, msg } (ou une chaîne) : le message s'affiche au pied du panneau.
 * @returns {{ maj(etat): void, fermer(): void }}
 */
export function ouvrirInventaire(conteneur, etat, rappels = {}) {
  const racine = document.createElement('div');
  racine.className = 'inv-voile';
  racine.setAttribute('role', 'dialog');
  racine.setAttribute('aria-modal', 'true');
  racine.setAttribute('aria-label', 'Inventaire');
  racine.innerHTML = gabarit();
  (conteneur || document.body).appendChild(racine);

  const $ = (s) => racine.querySelector(s);
  const casesPoupee = $('.inv-poupee-cases');
  const grille = $('.inv-grille');
  const compteur = $('.inv-compte');
  const message = $('.inv-message');
  const indice = $('.inv-indice');
  const fantome = $('.inv-curseur');

  let courant = etat || { equipement: {}, sac: [], monnaies: {} };
  let enMain = null; // monnaie prise en main
  let bulle = null;
  let survol = null; // { zone: 'sac'|'equip'|'monnaie', cle }
  let eclat = null; // { id, t } : objet qui vient d'être travaillé
  let ferme = false;
  let minuterieMsg = 0;
  let sourisX = 0;
  let sourisY = 0;

  const objetDe = (zone, cle) => (zone === 'sac' ? courant.sac?.[Number(cle)] || null : zone === 'equip' ? courant.equipement?.[cle] || null : null);

  /* ---------- rendu ---------- */

  function classesCase(obj) {
    if (!obj) return 'inv-case vide';
    let c = `inv-case a-objet r-${obj.rarete}`;
    if (eclat && eclat.id === obj.id && maintenant() - eclat.t < 700) c += ' inv-forge';
    return c;
  }
  const styleRarete = (obj) => (obj ? `--rarete:${(RARETES[obj.rarete] || RARETES.normal).couleur};` : '');

  function rendreEquipement() {
    const eq = courant.equipement || {};
    casesPoupee.innerHTML = Object.entries(EMPLACEMENTS).map(([cle, e]) => {
      const obj = eq[cle] || null;
      const [x, y, l, hh] = POSITIONS[cle];
      return `<button type="button" class="${classesCase(obj)} inv-equip e-${cle}" data-zone="equip" data-cle="${cle}"
        style="left:${x}px;top:${y}px;width:${l}px;height:${hh}px;${styleRarete(obj)}" aria-label="${esc(obj ? `${e.nom} : ${obj.nom}` : `${e.nom} (vide)`)}">
        ${glypheObjet(obj, e.accepte)}${obj ? '' : `<span class="inv-etiquette">${esc(e.nom)}</span>`}
      </button>`;
    }).join('');
  }

  function rendreSac() {
    const sac = courant.sac || [];
    let h = '';
    for (let i = 0; i < TAILLE_SAC; i++) {
      const obj = sac[i] || null;
      h += `<button type="button" class="${classesCase(obj)} inv-du-sac" data-zone="sac" data-cle="${i}" style="${styleRarete(obj)}"
        aria-label="${esc(obj ? obj.nom : 'Case vide')}"${obj ? '' : ' tabindex="-1"'}>${obj ? glypheObjet(obj) : ''}</button>`;
    }
    grille.innerHTML = h;
    compteur.textContent = `${Math.min(sac.length, TAILLE_SAC)} / ${TAILLE_SAC}`;
    compteur.classList.toggle('plein', sac.length >= TAILLE_SAC);
  }

  function rendreMonnaies() {
    const m = courant.monnaies || {};
    for (const b of racine.querySelectorAll('.inv-monnaie')) {
      const n = m[b.dataset.monnaie] || 0;
      b.querySelector('.inv-monnaie-n').textContent = n;
      b.classList.toggle('epuisee', n <= 0);
      b.classList.toggle('en-main', enMain === b.dataset.monnaie);
    }
  }

  function rendre() {
    rendreEquipement();
    rendreSac();
    if (enMain && !((courant.monnaies?.[enMain] || 0) > 0)) desarmer();
    rendreMonnaies();
    rafraichirBulle();
  }

  /* ---------- infobulles ---------- */

  function masquerBulle() {
    if (bulle) bulle.remove();
    bulle = null;
  }

  function placerBulle(el, r) {
    el.style.left = '0px';
    el.style.top = '0px';
    const b = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let x = r.right + 14;
    if (x + b.width > vw - 8) x = r.left - 14 - b.width;
    if (x < 8) x = Math.max(8, Math.min(vw - b.width - 8, r.left + r.width / 2 - b.width / 2));
    let y = r.top;
    if (y + b.height > vh - 8) y = vh - 8 - b.height;
    y = Math.max(8, y);
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
  }

  function rafraichirBulle() {
    masquerBulle();
    if (!survol || ferme) return;
    const sel = survol.zone === 'monnaie'
      ? `.inv-monnaie[data-monnaie="${survol.cle}"]`
      : `.inv-case[data-zone="${survol.zone}"][data-cle="${survol.cle}"]`;
    const cible = racine.querySelector(sel);
    if (!cible) return;
    if (survol.zone === 'monnaie') {
      bulle = bulleMonnaie(survol.cle, courant.monnaies?.[survol.cle] || 0);
    } else {
      const obj = objetDe(survol.zone, survol.cle);
      if (!obj) return;
      let compare = null;
      if (survol.zone === 'sac') {
        const emp = emplacementPour(obj, courant.equipement || {});
        compare = emp ? courant.equipement?.[emp] || null : null;
      }
      bulle = infobulleObjet(obj, compare);
    }
    bulle.classList.add('inv-bulle-flottante');
    racine.appendChild(bulle);
    placerBulle(bulle, cible.getBoundingClientRect());
  }

  /* ---------- messages ---------- */

  function afficherMessage(texte, ton = 'ok') {
    clearTimeout(minuterieMsg);
    message.textContent = texte;
    message.className = `inv-message visible ${ton}`;
    minuterieMsg = setTimeout(() => { message.className = 'inv-message'; }, 3600);
  }

  function resultat(res) {
    if (!res) return;
    if (typeof res === 'string') afficherMessage(res);
    else if (res.msg) afficherMessage(res.msg, res.ok === false ? 'erreur' : 'ok');
  }

  /* ---------- monnaie en main ---------- */

  function placerFantome() {
    fantome.style.transform = `translate(${sourisX + 14}px, ${sourisY + 12}px)`;
  }

  function armer(type) {
    enMain = type;
    const m = MONNAIES[type];
    racine.classList.add('inv-en-main');
    racine.style.setProperty('--monnaie', m.couleur);
    fantome.innerHTML = ICONES_MONNAIE[type] || '';
    fantome.hidden = false;
    placerFantome();
    indice.innerHTML = `<b>${esc(m.nom)}</b> en main — clique un objet pour l'utiliser. <span>Maj + clic : la garder en main · Échap ou clic droit : la reposer</span>`;
    indice.hidden = false;
    rendreMonnaies();
  }

  function desarmer() {
    if (!enMain) return;
    enMain = null;
    racine.classList.remove('inv-en-main');
    fantome.hidden = true;
    indice.hidden = true;
    rendreMonnaies();
  }

  function clicMonnaie(type) {
    const m = MONNAIES[type];
    if (!m) return;
    if (!m.surObjet) { afficherMessage(`${m.nom} : se dépensent à la Forge du Clocher.`, 'info'); return; }
    if (enMain === type) { desarmer(); return; }
    if (!((courant.monnaies?.[type] || 0) > 0)) { afficherMessage(`Plus de ${m.nom.toLowerCase()} en réserve.`, 'erreur'); return; }
    armer(type);
  }

  function appliquer(obj, garder) {
    const type = enMain;
    const res = rappels.appliquerMonnaie ? rappels.appliquerMonnaie(type, obj) : null;
    resultat(res);
    const reussi = !res || res.ok !== false;
    if (reussi) {
      eclat = { id: obj.id, t: maintenant() };
      if (!garder) desarmer();
      rendre(); // l'objet a pu changer sur place : on redessine même si maj() n'est pas appelé
    }
  }

  /* ---------- événements ---------- */

  function surClic(e) {
    if (e.button !== 0) return;
    if (e.target.closest('.inv-fermer')) { fermerDepuisInterface(); return; }
    const bm = e.target.closest('.inv-monnaie');
    if (bm) { clicMonnaie(bm.dataset.monnaie); return; }
    const c = e.target.closest('.inv-case[data-zone]');
    if (!c) return;
    const { zone, cle } = c.dataset;
    const obj = objetDe(zone, cle);
    if (enMain) { if (obj) appliquer(obj, e.shiftKey); return; }
    if (!obj) return;
    if (zone === 'equip') { resultat(rappels.retirer ? rappels.retirer(cle) : null); return; }
    // Maj + clic : destruction (l'intégrateur peut refuser ou demander confirmation en renvoyant { ok: false, msg }).
    if (e.shiftKey) { resultat(rappels.jeter ? rappels.jeter(obj) : null); return; }
    resultat(rappels.equiper ? rappels.equiper(obj) : null);
  }

  function surMouvement(e) {
    sourisX = e.clientX;
    sourisY = e.clientY;
    if (enMain) placerFantome();
    const cible = e.target.closest?.('.inv-case[data-zone], .inv-monnaie');
    let s = null;
    if (cible?.classList.contains('inv-monnaie')) s = { zone: 'monnaie', cle: cible.dataset.monnaie };
    else if (cible) s = { zone: cible.dataset.zone, cle: cible.dataset.cle };
    const a = survol ? `${survol.zone}:${survol.cle}` : '';
    const b = s ? `${s.zone}:${s.cle}` : '';
    if (a !== b) {
      survol = s;
      rafraichirBulle();
    }
  }

  function surSortie() {
    survol = null;
    masquerBulle();
  }

  function surMenu(e) {
    e.preventDefault();
    if (enMain) desarmer();
  }

  function surTouche(e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (enMain) desarmer();
    else fermerDepuisInterface();
  }

  racine.addEventListener('click', surClic);
  racine.addEventListener('mousemove', surMouvement);
  racine.addEventListener('mouseleave', surSortie);
  racine.addEventListener('contextmenu', surMenu);
  window.addEventListener('keydown', surTouche, true);

  /* ---------- cycle de vie ---------- */

  function fermer() {
    if (ferme) return;
    ferme = true;
    clearTimeout(minuterieMsg);
    window.removeEventListener('keydown', surTouche, true);
    masquerBulle();
    racine.remove();
  }

  function fermerDepuisInterface() {
    fermer();
    if (rappels.fermer) rappels.fermer();
  }

  function maj(nouvelEtat) {
    if (ferme) return;
    if (nouvelEtat) courant = nouvelEtat;
    rendre();
  }

  rendre();
  return { maj, fermer };
}
