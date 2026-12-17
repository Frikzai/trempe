// Contexte d'une action du joueur (multiplicateurs lus par le combat et les compétences),
// et fiche des compétences de base (trempe) et des arts d'armes (touche E).

export const INFOS_COMPETENCES = {
  trempe: { nom: 'Trempe', glyphe: '♨', couleur: '#7ab8ff', cout: 0, desc: 'Plante la lame : toute la chaleur devient une explosion de vapeur, puis l\'acier se durcit. Bien plus forte dans une flaque.' },
  ancre: { nom: 'Ancre', glyphe: '⚓', couleur: '#e8c890', cout: 10, desc: 'Lance la lame, qui se plante dans un ennemi ou au sol. Relance : ruée fulgurante qui tranche tout sur la ligne.' },
  harpon: { nom: 'Harpon', glyphe: '⥉', couleur: '#7fd0ff', cout: 12, desc: 'Lance la lance : elle se plante, fait jaillir un geyser et creuse une flaque. Relance : bondis jusqu\'à elle.' },
  tourbillon: { nom: 'Volée', glyphe: '◎', couleur: '#ffb070', cout: 18, canal: true, desc: 'Maintiens pour faire tournoyer la cloche autour de toi en te déplaçant. Coûte de la chaleur par seconde.' },
  moisson: { nom: 'Moisson', glyphe: '☾', couleur: '#ff8a3a', cout: 22, recharge: 4, desc: 'Fauche à 360° et attire les armures vers toi.' },
  cri: { nom: 'Cri de forge', glyphe: '✺', couleur: '#ffd27a', cout: 20, recharge: 8, desc: 'Les armures proches se fêlent deux fois et chancellent. +30 % de chaleur gagnée pendant 6 s.' },
  pas: { nom: 'Pas de cendre', glyphe: '➶', couleur: '#a8f0d8', cout: 12, recharge: 2.5, desc: 'Bond à travers les ennemis, traînée de cendre brûlante, et l\'arrivée explose.' },
  onde: { nom: 'Onde de fonte', glyphe: '≋', couleur: '#ff4a10', cout: 25, desc: 'Une ligne d\'éruptions de métal en fusion fend le sol devant toi.' },
  eclats: { nom: 'Pluie d\'éclats', glyphe: '✶', couleur: '#e8d2a0', cout: 15, desc: 'Une gerbe d\'éclats chauffés à blanc en cône.' },
};

/** Art (touche E) de chaque âme d'arme → compétence active. */
export const ART_VERS_COMPETENCE = { ancre: 'ancre', harpon: 'ancre', volee: 'tourbillon', moisson: 'moisson', pas: 'pas', cri: 'cri' };

/**
 * Contexte de base : les bonus viennent désormais des statistiques (objets, Rosace), de la forme de l'arme
 * et des pools de lumière de la Rosace (j.lumiereRosace), pas de gemmes.
 */
export function contexteBase(j, id = null) {
  const ctx = { id, degats: 1, zone: 1, felures: 0, recul: 1, brulure: 0, vol: 0, vitesse: 1, cout: 1,
    echo: false, geyser: false, chaine: false, sansChaleur: false, niveau: 1 };
  if (!j) return ctx;
  const L = j.lumiereRosace;
  if (L) {
    if (L.rouge) ctx.degats *= 1 + 0.04 * L.rouge;
    if (L.or) ctx.felures += 1;
    if (L.violet) ctx.vol += 0.005 * L.violet;
    if (L.blanc) ctx.cout *= Math.max(0.4, 1 - 0.06 * L.blanc);
  }
  return ctx;
}
