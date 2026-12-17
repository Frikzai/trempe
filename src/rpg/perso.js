// Le personnage persistant : niveau, expérience, équipement (une arme vivante), sac, monnaies,
// Rosace (vitraux sertis, relique de l'oculus), sorts appris (psautier) et barre d'actions, points de passage.
// La mort coûte l'expédition (et un peu d'expérience), jamais le personnage.
import { calculerStats } from './catalogue.js';
import { genererObjet, modsObjet, armeDe, BASES } from './objets.js';
import { SORTS_DEPART, sortsAppris, barreActionsValide, BARRE_ACTIONS_DEPART } from '../magie/livre.js';
import { etatVide, modsRosace, regleRosace, nettoyerRosace, tirerEclatVitrail, tirerSaint, poserEclat, retirerEclat, peutSertir } from './rosace.js';

const CLE = 'trempe.perso.v2';
const CLE_V1 = 'trempe.perso.v1';
export const NIVEAU_MAX = 70;
export const XP_NIVEAU = (n) => Math.round(55 * Math.pow(n, 2.05));
export const TAILLE_SAC = 40;
export const SLOTS = ['arme', 'heaume', 'spalieres', 'cuirasse', 'gantelets', 'jambieres', 'anneau1', 'anneau2', 'amulette'];
const accepte = (slot, emp) => (slot === 'anneau1' || slot === 'anneau2' ? emp === 'anneau' : slot === emp);
export const SIGNES_DEPART = SORTS_DEPART;

/** Deux pétales déjà sertis (Braise et Ondine) : les colonnes de lumière se voient dès la première arène. */
function rosaceDeDepart() {
  const r = etatVide();
  poserEclat(r, 0, 0, tirerEclatVitrail(1, { couleur: 'rouge' }));
  poserEclat(r, 1, 0, tirerEclatVitrail(1, { couleur: 'bleu' }));
  return r;
}

function armeDeBase(base) {
  let arme = null;
  try { for (let i = 0; i < 80 && (!arme || arme.base !== base); i++) arme = genererObjet({ ilvl: 1, rarete: 'normal', emplacement: 'arme' }); } catch { arme = null; }
  return arme && arme.base === base ? arme : arme;
}

export class Personnage {
  constructor() { this.charger(); }

  defaut() {
    const equipement = {}; for (const s of SLOTS) equipement[s] = null;
    equipement.arme = armeDeBase('lame_braise');
    const fleau = armeDeBase('fleau_cloche');
    return {
      version: 2, niveau: 1, xp: 0, equipement, sac: fleau ? [fleau] : [], monnaies: { scories: 0, braise: 2, ferdor: 0, larme: 0 },
      rosace: rosaceDeDepart(), vitraux: [tirerEclatVitrail(1, { couleur: 'or' })], saints: [],
      signes: [...SORTS_DEPART], barreActions: { ...BARRE_ACTIONS_DEPART },
      waypoint: 1, record: 0, morts: 0, descentes: 0, victoires: 0, tempsJeu: 0, tutoriel: true,
      reglages: { qualite: 'haute', sensibilite: 1, inversionY: false },
    };
  }

  charger() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch { d = null; }
    const def = this.defaut();
    if (!d) d = this._migrerV1(def);
    this.d = d && d.version === 2 ? Object.assign(def, d) : def;
    this.d.reglages = Object.assign(def.reglages, this.d.reglages || {});
    for (const s of SLOTS) if (!(s in this.d.equipement)) this.d.equipement[s] = null;
    // une seule arme jouée : l'ancienne seconde arme retourne au sac (quitte à dépasser sa taille)
    if (this.d.equipement.arme2) { this.d.sac.push(this.d.equipement.arme2); }
    delete this.d.equipement.arme2;
    try { this.d.rosace = nettoyerRosace(this.d.rosace); } catch { this.d.rosace = etatVide(); }
    if (!Array.isArray(this.d.vitraux)) this.d.vitraux = [];
    if (!Array.isArray(this.d.saints)) this.d.saints = [];
    // sorts appris (les anciens signes tracés deviennent leurs sorts) et barre d'actions
    this.d.signes = [...sortsAppris(this.d.signes)];
    this.d.barreActions = barreActionsValide(this.d.barreActions, new Set(this.d.signes));
    // armes forgées avant les âmes : on la retrouve par la base
    for (const o of [...Object.values(this.d.equipement), ...this.d.sac]) if (o && o.emplacement === 'arme' && !o.ame) o.ame = (BASES[o.base] && BASES[o.base].ame) || undefined;
    this._stats = null;
  }

  /** Ancienne sauvegarde (gemmes + arbre) : on garde niveau, objets, monnaies ; gemmes et arbre deviennent des vitraux. */
  _migrerV1(def) {
    let v1 = null;
    try { v1 = JSON.parse(localStorage.getItem(CLE_V1) || 'null'); } catch { v1 = null; }
    if (!v1 || v1.version !== 1) return null;
    const d = { ...def };
    for (const k of ['niveau', 'xp', 'sac', 'monnaies', 'waypoint', 'record', 'morts', 'descentes', 'victoires', 'tempsJeu', 'reglages']) if (v1[k] !== undefined) d[k] = v1[k];
    d.tutoriel = false;
    d.equipement = { ...def.equipement, ...(v1.equipement || {}) };
    delete d.equipement.arme2;
    if (def.sac.length) d.sac = [...(d.sac || []), ...def.sac];
    // remboursement : un éclat de vitrail par niveau passé (arbre), plus un par gemme possédée, et une relique à partir du niveau 10
    const nGemmes = (v1.reserveGemmes || []).length + Object.values(v1.barre || {}).reduce((n, e) => n + (e && e.gemme ? 1 : 0) + ((e && e.supports) || []).length, 0);
    const n = Math.min(30, Math.max(0, (v1.niveau || 1) - 1) + Math.max(0, nGemmes - 3));
    d.rosace = def.rosace;
    d.vitraux = [...def.vitraux];
    for (let i = 0; i < n; i++) d.vitraux.push(tirerEclatVitrail(Math.max(1, v1.niveau || 1)));
    if ((v1.niveau || 1) >= 10) d.saints = [tirerSaint()];
    d.migre = true;
    try { localStorage.setItem(CLE, JSON.stringify(d)); } catch {}
    return d;
  }

  sauver() { try { localStorage.setItem(CLE, JSON.stringify(this.d)); } catch {} }
  reinitialiser() { this.d = this.defaut(); this.sauver(); this._stats = null; }
  get reglages() { return this.d.reglages; }

  // ---------------------------------------------------------- progression
  get niveau() { return this.d.niveau; }
  get xpProchain() { return XP_NIVEAU(this.d.niveau); }
  /** Ajoute de l'expérience ; renvoie le nombre de niveaux gagnés. */
  gagnerXp(n) {
    if (this.d.niveau >= NIVEAU_MAX) return 0;
    this.d.xp += n;
    let gagnes = 0;
    while (this.d.xp >= this.xpProchain && this.d.niveau < NIVEAU_MAX) { this.d.xp -= this.xpProchain; this.d.niveau++; gagnes++; }
    if (gagnes) this._stats = null;
    return gagnes;
  }

  /** Mort en expédition : on garde tout le butin, on perd 10 % de l'expérience du niveau en cours (jamais un niveau). */
  penaliteMort() {
    this.d.morts = (this.d.morts || 0) + 1;
    this.d.xp = Math.max(0, this.d.xp - Math.round(this.xpProchain * 0.1));
    this._stats = null;
  }

  // ---------------------------------------------------------- objets
  ajouterObjet(obj) { if (this.d.sac.length >= TAILLE_SAC) return false; this.d.sac.push(obj); return true; }
  equiper(obj, slotVoulu = null) {
    const i = this.d.sac.indexOf(obj); if (i < 0) return false;
    let slot = slotVoulu && accepte(slotVoulu, obj.emplacement) ? slotVoulu : null;
    slot = slot || SLOTS.find((s) => accepte(s, obj.emplacement) && !this.d.equipement[s]) || SLOTS.find((s) => accepte(s, obj.emplacement));
    if (!slot) return false;
    const ancien = this.d.equipement[slot];
    this.d.sac.splice(i, 1);
    this.d.equipement[slot] = obj;
    if (ancien) this.d.sac.push(ancien);
    this._stats = null; this.sauver(); return slot;
  }
  retirerEquipement(slot) {
    const o = this.d.equipement[slot]; if (!o || this.d.sac.length >= TAILLE_SAC) return false;
    if (slot === 'arme') return false; // il faut toujours une arme en main : on en équipe une autre à la place
    this.d.equipement[slot] = null;
    this.d.sac.push(o); this._stats = null; this.sauver(); return true;
  }
  jeter(obj) {
    const i = this.d.sac.indexOf(obj); if (i < 0) return 0;
    this.d.sac.splice(i, 1);
    const valeur = { normal: 1, magique: 3, rare: 8, unique: 25 }[obj.rarete] || 1;
    this.d.monnaies.scories += valeur; this.sauver(); return valeur;
  }
  equipePour(emplacement) { return SLOTS.filter((s) => accepte(s, emplacement)).map((s) => this.d.equipement[s]).find(Boolean) || null; }

  // ---------------------------------------------------------- Rosace
  sertir(petale, caseIndex, eclat) {
    const i = this.d.vitraux.indexOf(eclat); if (i < 0) return false;
    if (!peutSertir(this.d.niveau, petale, caseIndex)) return false;
    const ancien = this.d.rosace.petales[petale][caseIndex];
    poserEclat(this.d.rosace, petale, caseIndex, eclat);
    this.d.vitraux.splice(i, 1);
    if (ancien) this.d.vitraux.push(ancien);
    this._stats = null; this.sauver(); return true;
  }
  dessertir(petale, caseIndex) {
    const e = retirerEclat(this.d.rosace, petale, caseIndex); if (!e) return false;
    this.d.vitraux.push(e); this._stats = null; this.sauver(); return true;
  }
  poserSaint(saint) {
    const i = this.d.saints.indexOf(saint); if (i < 0) return false;
    const ancien = this.d.rosace.oculus;
    this.d.saints.splice(i, 1); this.d.rosace.oculus = saint;
    if (ancien) this.d.saints.push(ancien);
    this._stats = null; this.sauver(); return true;
  }
  retirerSaint() {
    const s = this.d.rosace.oculus; if (!s) return false;
    this.d.rosace.oculus = null; this.d.saints.push(s); this._stats = null; this.sauver(); return true;
  }

  // ---------------------------------------------------------- statistiques
  stats() {
    if (this._stats) return this._stats;
    const sources = [modsRosace(this.d.rosace, this.d.niveau)];
    for (const s of SLOTS) if (this.d.equipement[s]) sources.push(modsObjet(this.d.equipement[s]));
    const arme = this.d.equipement.arme ? armeDe(this.d.equipement.arme) : null;
    this._stats = calculerStats(this.d.niveau, sources, arme);
    return this._stats;
  }
  regles() {
    const r = new Set(regleRosace(this.d.rosace));
    for (const s of SLOTS) { const o = this.d.equipement[s]; if (o && o.regles) for (const x of o.regles) r.add(x); }
    return r;
  }
  invalider() { this._stats = null; }
}
