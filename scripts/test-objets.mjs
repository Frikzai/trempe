// Vérification de src/rpg/objets.js sous Node : node scripts/test-objets.mjs
// Code de sortie 1 au moindre écart.

import { STATS } from '../src/rpg/catalogue.js';
import * as O from '../src/rpg/objets.js';

const {
  BASES, AFFIXES, UNIQUES, REGLES, RARETES, MONNAIES, EMPLACEMENTS, TYPES_OBJET, LIMITES_AFFIXES,
  MESHES_ARME, MODELES_HEAUME, genererObjet, creerUnique, modsObjet, armeDe, tirerButin, appliquerMonnaie,
  nomRare, emplacementPour, libelleModSigne, semerAlea,
} = O;

let erreurs = 0;
const vues = new Map();
function echec(cle, detail) {
  erreurs++;
  const n = (vues.get(cle) || 0) + 1;
  vues.set(cle, n);
  if (n <= 3) console.error(`  ✗ ${cle}${detail ? ` — ${detail}` : ''}`);
}
const verifier = (cond, cle, detail) => { if (!cond) echec(cle, typeof detail === 'function' ? detail() : detail); };

semerAlea(20261216);

/* ---------------- données statiques ---------------- */
console.log('— Données statiques');
const types = Object.keys(TYPES_OBJET);
const nbBases = {};
for (const [id, b] of Object.entries(BASES)) {
  verifier(b.id === id, 'base.id', id);
  verifier(TYPES_OBJET[b.emplacement], 'base.emplacement', id);
  verifier(['m', 'f', 'mp', 'fp'].includes(b.genre), 'base.genre', id);
  verifier(b.niveauMin >= 1 && b.niveauMin <= 80, 'base.niveauMin', id);
  for (const m of b.implicites) verifier(STATS[m.stat] && m.min <= m.max, 'base.implicite', `${id} ${m.stat}`);
  verifier(new Set(b.implicites.map((m) => m.stat)).size === b.implicites.length, 'base.implicites dupliqués', id);
  nbBases[b.emplacement] = (nbBases[b.emplacement] || 0) + 1;
  if (b.emplacement === 'arme') {
    verifier(MESHES_ARME.includes(b.mesh), 'arme.mesh', id);
    verifier(b.arme && b.arme.vitesse >= 0.8 && b.arme.vitesse <= 1.4 && b.arme.degats >= 0.8 && b.arme.degats <= 1.5 && b.arme.crit >= 5 && b.arme.crit <= 9, 'arme.valeurs', id);
  } else if (b.emplacement === 'heaume') {
    verifier(MODELES_HEAUME.includes(b.heaume) && b.armure > 0, 'heaume.visuel', id);
  } else if (['spalieres', 'cuirasse', 'gantelets', 'jambieres'].includes(b.emplacement)) {
    verifier(b.armure > 0 && Number.isInteger(b.teinte), 'piece.armure/teinte', id);
  }
}
for (const t of types) {
  verifier(nbBases[t] >= 3 && nbBases[t] <= 10, 'bases par emplacement (3–10)', `${t}: ${nbBases[t]}`);
  verifier(Object.values(BASES).some((b) => b.emplacement === t && b.niveauMin === 1), 'base de niveau 1', t);
}
for (const [k, e] of Object.entries(EMPLACEMENTS)) verifier(TYPES_OBJET[e.accepte] && e.nom, 'EMPLACEMENTS', k);
verifier(Object.keys(EMPLACEMENTS).length === 10, 'EMPLACEMENTS = 10');

const idsAff = new Set();
const nomsAff = new Set();
const parStatEmp = new Map();
const cote = new Map();
for (const f of AFFIXES) {
  verifier(!idsAff.has(f.id), 'affixe id unique', f.id);
  idsAff.add(f.id);
  verifier(STATS[f.stat], 'affixe stat ∈ STATS', f.stat);
  verifier(f.type === 'prefixe' || f.type === 'suffixe', 'affixe type', f.id);
  verifier(f.emplacements.every((e) => TYPES_OBJET[e]), 'affixe emplacements', f.id);
  if (cote.has(f.stat)) verifier(cote.get(f.stat) === f.type, 'stat d\'un seul côté (préfixe/suffixe)', f.stat);
  cote.set(f.stat, f.type);
  for (const e of f.emplacements) {
    const k = `${f.stat}@${e}`;
    verifier(!parStatEmp.has(k), 'une famille par stat et emplacement', k);
    parStatEmp.set(k, f.id);
  }
  let prec = 0;
  for (const p of f.paliers) {
    verifier(p.ilvl >= prec && p.ilvl >= 1 && p.ilvl <= 80, 'paliers triés', f.id);
    verifier(p.min <= p.max, 'palier min ≤ max', f.id);
    prec = p.ilvl;
    const n = JSON.stringify(p.nom);
    verifier(!nomsAff.has(n), 'nom d\'affixe unique', n);
    nomsAff.add(n);
  }
}
// pools à ilvl 1 : au moins 3 préfixes et 3 suffixes par type d'objet
for (const t of types) {
  for (const ty of ['prefixe', 'suffixe']) {
    const n = AFFIXES.filter((f) => f.type === ty && f.emplacements.includes(t) && f.paliers[0].ilvl <= 1).length;
    verifier(n >= 3, `pool ilvl 1 ≥ 3 ${ty}s`, `${t}: ${n}`);
  }
}

verifier(UNIQUES.length >= 14 && UNIQUES.length <= 18, 'nombre d\'uniques 14–18', UNIQUES.length);
verifier(UNIQUES.filter((u) => u.regles.length).length >= 8, '≥ 8 uniques à règle');
const idsU = new Set();
const reglesUtilisees = new Set();
for (const u of UNIQUES) {
  verifier(!idsU.has(u.id), 'unique id', u.id);
  idsU.add(u.id);
  const b = BASES[u.base];
  verifier(b, 'unique.base', u.id);
  if (!b) continue;
  verifier(u.saveur && !u.saveur.includes('\n'), 'unique.saveur', u.id);
  const st = [...b.implicites.map((m) => m.stat), ...u.mods.map((m) => m[0])];
  verifier(new Set(st).size === st.length, 'unique sans stat dupliquée', u.id);
  for (const [s, mi, ma] of u.mods) verifier(STATS[s] && mi <= ma, 'unique.mods', `${u.id} ${s}`);
  for (const r of u.regles) { verifier(REGLES[r]?.desc && /^[a-z][a-zA-Z]+$/.test(r), 'unique.regles connues', `${u.id} ${r}`); reglesUtilisees.add(r); }
  if (u.visuel?.heaume) verifier(MODELES_HEAUME.includes(u.visuel.heaume), 'unique.visuel.heaume', u.id);
  if (u.visuel?.mesh) verifier(MESHES_ARME.includes(u.visuel.mesh), 'unique.visuel.mesh', u.id);
}
for (const r of Object.keys(REGLES)) verifier(reglesUtilisees.has(r), 'règle utilisée', r);
for (const t of types) verifier(UNIQUES.some((u) => BASES[u.base].emplacement === t), 'au moins un unique par type', t);
verifier(Object.keys(MONNAIES).join() === 'scories,braise,ferdor,larme', 'MONNAIES');
verifier(RARETES.normal.couleur === '#c8c8c8' && RARETES.magique.couleur === '#8888ff' && RARETES.rare.couleur === '#ffff77' && RARETES.unique.couleur === '#af6025', 'couleurs de rareté');

/* ---------------- validation d'un objet ---------------- */
const famillePar = new Map(AFFIXES.map((f) => [f.id, f]));
function validerObjet(o, ctx = '') {
  const b = BASES[o.base];
  verifier(b, 'objet.base', ctx);
  if (!b) return;
  verifier(typeof o.id === 'string' && o.id.length >= 8, 'objet.id', ctx);
  verifier(o.emplacement === b.emplacement, 'objet.emplacement', ctx);
  verifier(RARETES[o.rarete], 'objet.rarete', ctx);
  verifier(typeof o.nom === 'string' && o.nom.trim().length > 1, 'objet.nom', ctx);
  verifier(Number.isInteger(o.ilvl) && o.ilvl >= 1 && o.ilvl <= 80, 'objet.ilvl', ctx);
  verifier(Array.isArray(o.implicites) && Array.isArray(o.affixes) && Array.isArray(o.regles) && o.visuel, 'objet.champs', ctx);
  if (o.rarete !== 'unique') verifier(b.niveauMin <= o.ilvl, 'base.niveauMin ≤ ilvl', `${o.base} ${o.ilvl}`);
  const stats = [...o.implicites, ...o.affixes].map((m) => m.stat);
  for (const s of stats) verifier(STATS[s], 'stat ∈ STATS', s);
  verifier(new Set(stats).size === stats.length, 'pas de stat dupliquée', () => `${o.nom}: ${stats.join(',')}`);
  for (const m of [...o.implicites, ...o.affixes]) verifier(Number.isFinite(m.valeur), 'valeur finie', m.stat);
  // JSON pur
  const rt = JSON.parse(JSON.stringify(o));
  verifier(JSON.stringify(rt) === JSON.stringify(o), 'aller-retour JSON', ctx);
  verifier(!JSON.stringify(o, (k, v) => (v === undefined ? '__UNDEF__' : v)).includes('__UNDEF__'), 'aucun champ undefined', ctx);
  for (const m of modsObjet(o)) verifier(STATS[m.stat] && Number.isFinite(m.valeur), 'modsObjet', m.stat);
  verifier((armeDe(o) !== null) === (o.emplacement === 'arme'), 'armeDe', ctx);
  if (o.emplacement === 'arme') verifier(MESHES_ARME.includes(o.visuel.mesh), 'visuel.mesh', ctx);
  if (o.emplacement === 'heaume') verifier(MODELES_HEAUME.includes(o.visuel.heaume) && o.armure > 0, 'visuel.heaume', ctx);
  if (['spalieres', 'cuirasse', 'gantelets', 'jambieres'].includes(o.emplacement)) verifier(Number.isInteger(o.visuel.teinte) && o.armure > 0, 'visuel.teinte', ctx);
  const pre = o.affixes.filter((a) => a.type === 'prefixe').length;
  const suf = o.affixes.filter((a) => a.type === 'suffixe').length;
  if (o.rarete === 'unique') {
    const u = UNIQUES.find((x) => x.id === o.unique);
    verifier(u && u.nom === o.nom && u.base === o.base, 'unique connu', ctx);
    verifier(o.affixes.every((a) => a.type === 'unique'), 'unique : affixes de type unique', ctx);
    verifier(JSON.stringify(o.regles) === JSON.stringify(u?.regles), 'unique : règles', ctx);
    if (o.regles.length) verifier(Array.isArray(o.desc) && o.desc.length === o.regles.length, 'unique : desc', ctx);
    verifier(typeof o.saveur === 'string', 'unique : saveur', ctx);
    u?.mods.forEach(([s, mi, ma], i) => verifier(o.affixes[i]?.stat === s && o.affixes[i].valeur >= mi && o.affixes[i].valeur <= ma, 'unique : valeurs', `${u.id} ${s}`));
    return;
  }
  const lim = LIMITES_AFFIXES[o.rarete];
  verifier(o.affixes.length >= lim.min && o.affixes.length <= lim.max, `nb affixes ${o.rarete}`, () => `${o.affixes.length} (${o.base} ilvl ${o.ilvl})`);
  verifier(pre <= lim.prefixes && suf <= lim.suffixes, `préfixes/suffixes ${o.rarete}`, `${pre}/${suf}`);
  for (const a of o.affixes) {
    // retrouver la famille et le palier
    const f = AFFIXES.find((x) => x.stat === a.stat && x.type === a.type && x.emplacements.includes(o.emplacement));
    verifier(f, 'famille d\'affixe autorisée pour l\'emplacement', `${a.stat}@${o.emplacement}`);
    if (!f) continue;
    const idx = f.paliers.length - a.palier;
    const p = f.paliers[idx];
    verifier(p, 'palier valide', `${f.id} ${a.palier}`);
    if (!p) continue;
    verifier(p.ilvl <= o.ilvl, 'palier permis par ilvl', `${f.id} p${a.palier} ilvl ${o.ilvl}`);
    verifier(a.valeur >= p.min && a.valeur <= p.max, 'valeur dans le palier', `${f.id} ${a.valeur} ∉ [${p.min}, ${p.max}]`);
    verifier(typeof a.nomAffixe === 'string' && a.nomAffixe.length > 2, 'nomAffixe', f.id);
  }
}
void famillePar;

/* ---------------- génération massive ---------------- */
console.log('— Génération : 2000 objets × ilvl {1, 20, 40, 70} × rareté {tirée, normal, magique, rare, unique}');
const NIVEAUX = [1, 20, 40, 70];
const RARS = [undefined, 'normal', 'magique', 'rare', 'unique'];
const tableRarete = {};
const nbAffixes = { magique: {}, rare: {} };
let total = 0;
for (const ilvl of NIVEAUX) {
  for (const r of RARS) {
    const compte = { normal: 0, magique: 0, rare: 0, unique: 0 };
    for (let i = 0; i < 2000; i++) {
      const o = genererObjet({ ilvl, rarete: r });
      total++;
      validerObjet(o, `ilvl ${ilvl} ${r || 'tirée'}`);
      if (r) verifier(o.rarete === r, 'rareté imposée respectée', `${r} → ${o.rarete}`);
      compte[o.rarete]++;
      if (o.rarete === 'magique' || o.rarete === 'rare') nbAffixes[o.rarete][o.affixes.length] = (nbAffixes[o.rarete][o.affixes.length] || 0) + 1;
    }
    if (!r) tableRarete[`ilvl ${ilvl}`] = Object.fromEntries(Object.entries(compte).map(([k, v]) => [k, `${(v / 20).toFixed(1)} %`]));
  }
}
// matrice imposée emplacement × rareté à ilvl 1 (et 80)
for (const ilvl of [1, 80]) {
  for (const t of types) {
    for (const r of ['normal', 'magique', 'rare', 'unique']) {
      for (let i = 0; i < 60; i++) {
        const o = genererObjet({ ilvl, rarete: r, emplacement: t });
        total++;
        validerObjet(o, `${t} ${r} ilvl ${ilvl}`);
        verifier(o.emplacement === t && o.rarete === r, 'emplacement × rareté imposés', `${t} ${r} → ${o.emplacement} ${o.rarete}`);
      }
    }
  }
}
// tous les uniques au niveau minimal et au maximum
for (const u of UNIQUES) { validerObjet(creerUnique(u.id), u.id); validerObjet(creerUnique(u.id, 80), u.id); total += 2; }
// rareteBonus déplace les chances
const chances = (rb) => { let n = 0; for (let i = 0; i < 4000; i++) if (genererObjet({ ilvl: 40, rareteBonus: rb }).rarete !== 'normal') n++; return n / 4000; };
const c0 = chances(0);
const c200 = chances(200);
verifier(c200 > c0 + 0.1, 'rareteBonus augmente la rareté', `${c0} → ${c200}`);
console.log(`  ${total} objets générés et validés ; non-normal : ${(c0 * 100).toFixed(1)} % (rareté +0) → ${(c200 * 100).toFixed(1)} % (rareté +200)`);
console.table(tableRarete);
console.log('  Nombre d\'affixes (magique / rare) :', JSON.stringify(nbAffixes));

/* ---------------- noms ---------------- */
const exemples = [];
for (const t of types) exemples.push(nomRare(t));
console.log('  Noms rares :', exemples.join(' · '));
const ex = [];
for (let i = 0; i < 6; i++) ex.push(genererObjet({ ilvl: 40, rarete: 'magique' }).nom);
console.log('  Noms magiques :', ex.join(' · '));

/* ---------------- butin ---------------- */
console.log('— Butin (5000 tirages par ligne)');
const tableButin = {};
for (const [type, opts] of [['normal', {}], ['élite', { elite: true }], ['gardien', { boss: true }], ['normal +100 % qté/rar', { quantite: 100, rarete: 100 }],
  ['élite +200 % qté/rar', { elite: true, quantite: 200, rarete: 200 }], ['gardien +200 % qté/rar', { boss: true, quantite: 200, rarete: 200 }]]) {
  for (const ilvl of [20, 70]) {
    const s = { objets: 0, sansObjet: 0, normal: 0, magique: 0, rare: 0, unique: 0, scories: 0, braise: 0, ferdor: 0, larme: 0 };
    const N = 5000;
    for (let i = 0; i < N; i++) {
      const drops = tirerButin(ilvl, opts);
      const objs = drops.filter((d) => !d.monnaie);
      const mons = drops.filter((d) => d.monnaie);
      if (!objs.length) s.sansObjet++;
      s.objets += objs.length;
      for (const o of objs) { s[o.rarete]++; validerObjet(o, `butin ${type}`); verifier(o.ilvl === ilvl, 'butin.ilvl', `${o.ilvl}`); }
      for (const m of mons) { verifier(MONNAIES[m.monnaie] && Number.isInteger(m.n) && m.n > 0, 'pile de monnaie', JSON.stringify(m)); s[m.monnaie] += m.n; }
      verifier(new Set(mons.map((m) => m.monnaie)).size === mons.length, 'une pile par monnaie');
      if (opts.boss) {
        verifier(objs.length >= 3 && objs.length <= 5, 'gardien : 3–5 objets', objs.length);
        verifier(objs.some((o) => o.rarete === 'rare'), 'gardien : au moins un rare');
        verifier(objs.every((o) => o.rarete !== 'normal'), 'gardien : pas d\'objet normal');
      }
      if (opts.elite) {
        verifier(objs.length >= 1 && objs.length <= 2, 'élite : 1–2 objets', objs.length);
        verifier(objs.every((o) => o.rarete !== 'normal'), 'élite : au moins magique');
      }
      if (!opts.elite && !opts.boss) verifier(objs.length <= 1, 'normal : 0–1 objet', objs.length);
    }
    const pct = (v) => `${((v / N) * 100).toFixed(1)} %`;
    tableButin[`${type} @${ilvl}`] = {
      'objets/kill': (s.objets / N).toFixed(2),
      'kill sans objet': pct(s.sansObjet),
      'magique': s.objets ? `${((s.magique / s.objets) * 100).toFixed(0)} %` : '-',
      'rare': s.objets ? `${((s.rare / s.objets) * 100).toFixed(0)} %` : '-',
      'unique': s.objets ? `${((s.unique / s.objets) * 100).toFixed(1)} %` : '-',
      'scories/kill': (s.scories / N).toFixed(1),
      'braise/kill': (s.braise / N).toFixed(3),
      'ferdor/kill': (s.ferdor / N).toFixed(3),
      'larme/kill': (s.larme / N).toFixed(3),
    };
  }
}
console.table(tableButin);
const n0 = (() => { let n = 0; for (let i = 0; i < 20000; i++) n += tirerButin(30).filter((d) => !d.monnaie).length; return n / 20000; })();
verifier(n0 > 0.07 && n0 < 0.13, 'normal : ~10 % d\'objet', n0.toFixed(3));

/* ---------------- monnaies ---------------- */
console.log('— Monnaies');
function essai(nom, type, obj, attenduOk, rareteAttendue) {
  const avant = JSON.parse(JSON.stringify(obj));
  const res = appliquerMonnaie(type, obj);
  verifier(res && typeof res.ok === 'boolean' && typeof res.msg === 'string' && res.msg.length > 0, `${nom} : forme du résultat`);
  verifier(res.ok === attenduOk, `${nom} : ok attendu ${attenduOk}`, res.msg);
  verifier(obj.id === avant.id && obj.base === avant.base && obj.ilvl === avant.ilvl && JSON.stringify(obj.implicites) === JSON.stringify(avant.implicites), `${nom} : id/base/ilvl/implicites conservés`);
  if (!attenduOk) verifier(JSON.stringify(obj) === JSON.stringify(avant), `${nom} : objet inchangé si refus`);
  if (rareteAttendue) verifier(obj.rarete === rareteAttendue, `${nom} : rareté ${rareteAttendue}`, obj.rarete);
  validerObjet(obj, nom);
  return res;
}
for (let i = 0; i < 300; i++) {
  const ilvl = [1, 20, 40, 70][i % 4];
  const t = types[i % types.length];
  essai('braise sur normal', 'braise', genererObjet({ ilvl, rarete: 'normal', emplacement: t }), true, 'magique');
  essai('braise sur magique', 'braise', genererObjet({ ilvl, rarete: 'magique', emplacement: t }), true, 'magique');
  essai('braise sur rare', 'braise', genererObjet({ ilvl, rarete: 'rare', emplacement: t }), false, 'rare');
  essai('ferdor sur normal', 'ferdor', genererObjet({ ilvl, rarete: 'normal', emplacement: t }), true, 'rare');
  essai('ferdor sur magique', 'ferdor', genererObjet({ ilvl, rarete: 'magique', emplacement: t }), true, 'rare');
  essai('ferdor sur rare', 'ferdor', genererObjet({ ilvl, rarete: 'rare', emplacement: t }), false, 'rare');
  const rare = genererObjet({ ilvl, rarete: 'rare', emplacement: t });
  const nom = rare.nom;
  essai('larme sur rare', 'larme', rare, true, 'rare');
  verifier(rare.nom === nom, 'larme : nom conservé');
  essai('larme sur magique', 'larme', genererObjet({ ilvl, rarete: 'magique', emplacement: t }), false, 'magique');
  essai('larme sur normal', 'larme', genererObjet({ ilvl, rarete: 'normal', emplacement: t }), false, 'normal');
  for (const m of ['braise', 'ferdor', 'larme', 'scories']) essai(`${m} sur unique`, m, genererObjet({ ilvl, rarete: 'unique', emplacement: t }), false, 'unique');
  essai('scories sur normal', 'scories', genererObjet({ ilvl, rarete: 'normal', emplacement: t }), false, 'normal');
}
// la braise rebat vraiment
let change = 0;
for (let i = 0; i < 200; i++) {
  const o = genererObjet({ ilvl: 50, rarete: 'magique' });
  const a = JSON.stringify(o.affixes);
  appliquerMonnaie('braise', o);
  if (JSON.stringify(o.affixes) !== a) change++;
}
verifier(change > 150, 'braise : affixes rebattus', change);
console.log(`  Exemples : ${appliquerMonnaie('braise', genererObjet({ ilvl: 30, rarete: 'normal', emplacement: 'cuirasse' })).msg}`);
console.log(`             ${appliquerMonnaie('ferdor', genererObjet({ ilvl: 30, rarete: 'magique', emplacement: 'arme' })).msg}`);
console.log(`             ${appliquerMonnaie('larme', genererObjet({ ilvl: 30, rarete: 'unique' })).msg}`);

/* ---------------- divers ---------------- */
verifier(emplacementPour({ emplacement: 'anneau' }, {}) === 'anneau1', 'emplacementPour anneau vide');
verifier(emplacementPour({ emplacement: 'anneau' }, { anneau1: {} }) === 'anneau2', 'emplacementPour anneau2 libre');
verifier(emplacementPour({ emplacement: 'anneau' }, { anneau1: {}, anneau2: {} }) === 'anneau1', 'emplacementPour anneaux pleins');
verifier(libelleModSigne({ stat: 'vitesseAttaque', valeur: -10 }).includes('en moins'), 'libellé négatif « en moins »');
verifier(!libelleModSigne({ stat: 'pvMax', valeur: -5 }).includes('+'), 'libellé négatif sans « + »');
verifier(libelleModSigne({ stat: 'refroidissementPct', valeur: -15 }).includes('plus vite'), 'libellé refroidissement négatif');
const u = creerUnique('epine_du_heron');
console.log('  Unique :', u.nom, '—', modsObjet(u).map(libelleModSigne).join(' | '));
const ex2 = genererObjet({ ilvl: 70, rarete: 'rare', emplacement: 'arme' });
console.log('  Rare  :', ex2.nom, `(${ex2.base})`, '—', ex2.affixes.map((a) => `${a.type[0].toUpperCase()}${a.palier} ${a.nomAffixe}: ${libelleModSigne(a)}`).join(' | '));

/* ---------------- bilan ---------------- */
console.log('');
console.log(`Bases : ${Object.keys(BASES).length} · familles d'affixes : ${AFFIXES.length} (${AFFIXES.filter((f) => f.type === 'prefixe').length} préfixes, ${AFFIXES.filter((f) => f.type === 'suffixe').length} suffixes, ${AFFIXES.reduce((s, f) => s + f.paliers.length, 0)} paliers) · uniques : ${UNIQUES.length} (${UNIQUES.filter((x) => x.regles.length).length} à règle)`);
if (erreurs) {
  console.error(`\nÉCHEC : ${erreurs} vérification(s) en erreur :`);
  for (const [k, n] of vues) console.error(`  ${n} × ${k}`);
  process.exitCode = 1;
} else {
  console.log('\nOK : toutes les vérifications passent.');
}
