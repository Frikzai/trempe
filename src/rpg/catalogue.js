// Catalogue des statistiques : le contrat commun entre les objets (affixes), la Rosace et le combat.
// Toute source de bonus produit des « mods » { stat, valeur } ; calculerStats() les additionne puis dérive les
// valeurs que lisent le joueur et le combat (joueur.stats).

/** stat → libellé (le # est remplacé par la valeur), et format d'affichage. */
export const STATS = {
  // vie et défense
  pvMax: { lib: '+# points de vie maximum', cat: 'defense' },
  pvPct: { lib: '#% de points de vie maximum en plus', cat: 'defense' },
  regenPv: { lib: 'Régénère # points de vie par seconde', cat: 'defense' },
  volVie: { lib: '#% des dégâts infligés rendus en vie', cat: 'defense' },
  armure: { lib: '+# d\'armure', cat: 'defense' },
  armurePct: { lib: '#% d\'armure en plus', cat: 'defense' },
  reductionPct: { lib: '#% de dégâts subis en moins', cat: 'defense' },
  // attaque
  degatsPct: { lib: '#% de dégâts en plus', cat: 'attaque' },
  degatsPlats: { lib: 'Ajoute # dégâts aux attaques', cat: 'attaque' },
  vitesseAttaque: { lib: '#% de vitesse d\'attaque en plus', cat: 'attaque' },
  critChance: { lib: '+#% de chance de coup critique', cat: 'attaque' },
  critMulti: { lib: '+#% au multiplicateur de critique', cat: 'attaque' },
  degatsLourdsPct: { lib: '#% de dégâts des coups lourds en plus', cat: 'attaque' },
  degatsBossPct: { lib: '#% de dégâts contre les gardiens et élites', cat: 'attaque' },
  degatsEtourdisPct: { lib: '#% de dégâts contre les ennemis étourdis', cat: 'attaque' },
  brulureDps: { lib: 'Vos coups embrasent : # dégâts par seconde pendant 3 s', cat: 'attaque' },
  zonePct: { lib: '#% de zone d\'effet en plus', cat: 'attaque' },
  // chaleur (ressource)
  chaleurGainPct: { lib: '#% de chaleur gagnée en plus', cat: 'braise' },
  refroidissementPct: { lib: 'La lame refroidit #% moins vite', cat: 'braise' },
  chaleurDepart: { lib: 'Commence chaque brasse avec +# de chaleur', cat: 'braise' },
  chaleurMin: { lib: 'La chaleur ne descend pas sous #', cat: 'braise' },
  coutChaleurPct: { lib: 'Les compétences coûtent #% de chaleur en moins', cat: 'braise' },
  // trempe
  trempeRayonPct: { lib: '#% de rayon de trempe en plus', cat: 'trempe' },
  trempeDegatsPct: { lib: '#% de dégâts de trempe en plus', cat: 'trempe' },
  dureeTrempeePct: { lib: '#% de durée d\'acier trempé en plus', cat: 'trempe' },
  // éclats
  felureBonus: { lib: '+# fêlure par coup', cat: 'eclat' },
  felureLourdBonus: { lib: '+# fêlure par coup lourd', cat: 'eclat' },
  eclatsDegatsPct: { lib: '#% de dégâts des éclats en plus', cat: 'eclat' },
  seuilEclat: { lib: 'Éclatement possible avec # fêlure de moins', cat: 'eclat' },
  // mobilité
  vitesseDeplacement: { lib: '#% de vitesse de déplacement en plus', cat: 'vent' },
  esquiveDistancePct: { lib: '#% de distance d\'esquive en plus', cat: 'vent' },
  fenetreContrePct: { lib: '#% de fenêtre de contre-coup en plus', cat: 'vent' },
  // butin
  xpPct: { lib: '#% d\'expérience en plus', cat: 'butin' },
  scoriesPct: { lib: '#% de scories en plus', cat: 'butin' },
  rareteObjetsPct: { lib: '#% de rareté des objets trouvés', cat: 'butin' },
  quantiteObjetsPct: { lib: '#% de quantité d\'objets trouvés', cat: 'butin' },
};

/** Libellé lisible d'un mod. */
export function libelleMod(m) {
  const d = STATS[m.stat];
  const v = Math.abs(m.valeur) < 10 && m.valeur % 1 !== 0 ? m.valeur.toFixed(1) : Math.round(m.valeur);
  return d ? d.lib.replace('#', v) : `${m.stat} ${v}`;
}

/** Valeurs de base du personnage (niveau 1, sans rien). */
export const BASE = { pv: 100, pvParNiveau: 12, vitesse: 6.4, decroissance: 5.5, esquiveDist: 4.6, crit: 5, critMulti: 150, dureeTrempee: 6, fenetreContre: 0.18 };

/**
 * Additionne des listes de mods et dérive joueur.stats.
 * @param {number} niveau
 * @param {Array<Array<{stat:string, valeur:number}>>} sources
 * @param {object} arme — base d'arme équipée { vitesse, degats, crit } (facultatif)
 */
export function calculerStats(niveau, sources, arme = null) {
  const t = {};
  for (const liste of sources) for (const m of liste || []) t[m.stat] = (t[m.stat] || 0) + m.valeur;
  const g = (k) => t[k] || 0;
  const pvMax = (BASE.pv + BASE.pvParNiveau * (niveau - 1) + g('pvMax')) * (1 + g('pvPct') / 100);
  return {
    totaux: t,
    pvMax: Math.round(pvMax),
    regenPv: g('regenPv'),
    volVie: g('volVie') / 100,
    armure: (g('armure')) * (1 + g('armurePct') / 100),
    reduction: Math.min(0.6, g('reductionPct') / 100),
    degats: (1 + g('degatsPct') / 100) * (arme ? arme.degats : 1),
    degatsPlats: g('degatsPlats'),
    vitesseCoups: (1 + g('vitesseAttaque') / 100) * (arme ? arme.vitesse : 1),
    crit: Math.min(95, (arme ? arme.crit : BASE.crit) + g('critChance')),
    critMulti: (BASE.critMulti + g('critMulti')) / 100,
    degatsLourds: 1 + g('degatsLourdsPct') / 100,
    degatsBoss: 1 + g('degatsBossPct') / 100,
    degatsEtourdis: 1 + g('degatsEtourdisPct') / 100,
    brulureDps: g('brulureDps'),
    zone: 1 + g('zonePct') / 100,
    chaleurGain: 1 + g('chaleurGainPct') / 100,
    decroissance: Math.max(0.8, BASE.decroissance * (1 - g('refroidissementPct') / 100)),
    chaleurDepart: g('chaleurDepart'),
    chaleurMin: g('chaleurMin'),
    coutChaleur: Math.max(0.2, 1 - g('coutChaleurPct') / 100),
    trempeRayon: 1 + g('trempeRayonPct') / 100,
    trempeDegats: 1 + g('trempeDegatsPct') / 100,
    dureeTrempee: BASE.dureeTrempee * (1 + g('dureeTrempeePct') / 100),
    felureBonus: g('felureBonus'),
    felureLourdBonus: g('felureLourdBonus'),
    eclatsDegats: 1 + g('eclatsDegatsPct') / 100,
    seuilEclat: Math.max(1, 3 - g('seuilEclat')),
    vitesse: BASE.vitesse * (1 + g('vitesseDeplacement') / 100),
    esquiveDist: BASE.esquiveDist * (1 + g('esquiveDistancePct') / 100),
    fenetreContre: BASE.fenetreContre * (1 + g('fenetreContrePct') / 100),
    xp: 1 + g('xpPct') / 100,
    scories: 1 + g('scoriesPct') / 100,
    rarete: g('rareteObjetsPct'),
    quantite: g('quantiteObjetsPct'),
  };
}

/** Réduction des dégâts par l'armure (façon ARPG) : armure / (armure + 8 × coup), plafonnée à 75 %. */
export const reductionArmure = (armure, degats) => (armure <= 0 ? 0 : Math.min(0.75, armure / (armure + 8 * degats)));
