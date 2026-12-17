// Le « jus » : arrêt sur image, ralentis, secousses, coups de zoom, impulsions de post-traitement, vibrations.
// Tout le ressenti d'impact passe par ici (le jeu est muet).
import { Ressort, sat, damp } from './outils.js';

export class Juice {
  constructor() {
    this.gel = 0;              // arrêt sur image restant (s, temps réel)
    this.ralentiEchelle = 1;   // échelle de temps visée par le ralenti
    this.ralentiReste = 0;
    this.ralentiDuree = 0;
    this.echelle = 1;          // échelle effective
    this.trauma = 0;           // 0..1, secousse = trauma²
    this.fov = new Ressort(260, 18, 0);
    this.recul = new Ressort(220, 16, 0); // recul caméra (m)
    this.ca = 0;               // aberration chromatique
    this.radial = 0;           // flou radial
    this.radialCentre = [0.5, 0.5];
    this.flash = 0;            // flash blanc
    this.impact = 0;           // « frame d'impact » noir et blanc
    this.impactCouleur = 0;
    this.desat = 0;            // désaturation (contre-coup)
    this.contre = 0;
    this.sang = 0;             // vignette rouge
    this.distorsionGlobale = 0;
    this.entrees = null;
    this.directionSecousse = [0, 0];
  }

  /** Arrêt sur image (hit-stop) : court, sinon il se lit comme un freeze. Plafonné à 55 ms. */
  arret(duree) { this.gel = Math.max(this.gel, Math.min(0.055, duree)); }
  ralenti(echelle, duree) { this.ralentiEchelle = Math.min(this.ralentiEchelle === 1 ? 1 : this.ralentiEchelle, echelle); this.ralentiReste = Math.max(this.ralentiReste, duree); this.ralentiDuree = Math.max(this.ralentiDuree, duree); }
  secouer(t, dx = 0, dy = 0) { this.trauma = sat(this.trauma + t); if (dx || dy) { this.directionSecousse[0] = dx; this.directionSecousse[1] = dy; } }
  zoom(deg) { this.fov.impulsion(deg * 30); }
  reculer(m) { this.recul.impulsion(m * 25); }
  aberration(v) { this.ca = Math.max(this.ca, v); }
  flouRadial(v, centre) { this.radial = Math.max(this.radial, v); if (centre) this.radialCentre = centre; }
  eclair(v) { this.flash = Math.max(this.flash, v); }
  frameImpact(v = 1, couleur = 0) { this.impact = Math.max(this.impact, v); this.impactCouleur = couleur; }
  vibrer(f, F, ms) { if (this.entrees) this.entrees.vibrer(f, F, ms); }

  /** Coup porté : combine tout selon le poids (0..1+). */
  coup(poids, ecran) {
    this.arret(0.012 + poids * 0.028);
    this.secouer(0.12 + poids * 0.32);
    this.zoom(-1.2 - poids * 3.5);
    this.aberration(0.08 + poids * 0.3);
    if (poids > 0.6) this.flouRadial(0.1 + poids * 0.18, ecran);
    this.vibrer(0.3 + poids * 0.5, poids * 0.9, 60 + poids * 140);
  }

  /** Renvoie le pas de temps de jeu ; dtReel en secondes. */
  maj(dtReel) {
    if (this.gel > 0) { this.gel -= dtReel; this.echelleJeu = 0; }
    if (this.ralentiReste > 0) {
      this.ralentiReste -= dtReel;
      const k = sat(this.ralentiReste / Math.max(0.0001, this.ralentiDuree));
      // sortie progressive : on remonte vers 1 sur le dernier tiers
      const e = k > 0.33 ? this.ralentiEchelle : this.ralentiEchelle + (1 - this.ralentiEchelle) * (1 - k / 0.33);
      this.echelle = e;
      if (this.ralentiReste <= 0) { this.ralentiEchelle = 1; this.ralentiDuree = 0; this.echelle = 1; }
    } else this.echelle = damp(this.echelle, 1, 10, dtReel);
    this.trauma = Math.max(0, this.trauma - dtReel * 1.6);
    this.fov.maj(dtReel); this.recul.maj(dtReel);
    this.ca = damp(this.ca, 0, 9, dtReel);
    this.radial = damp(this.radial, 0, 8, dtReel);
    this.flash = damp(this.flash, 0, 12, dtReel);
    this.impact = Math.max(0, this.impact - dtReel * 14);
    this.desat = damp(this.desat, this.contre > 0 ? 1 : 0, 12, dtReel);
    this.contre = Math.max(0, this.contre - dtReel);
    this.distorsionGlobale = damp(this.distorsionGlobale, 0, 6, dtReel);
    return this.gel > 0 ? 0 : dtReel * this.echelle;
  }
}
