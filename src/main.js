// TREMPE — amorçage, boucle à pas fixe, menus.
import './styles/style.styl';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { Rendu } from './rendu/rendu.js';
import { chargerManifest, partage, getManifest, initKTX2, prechargerTextures, jeuPBR } from './rendu/materiaux.js';
import { kit } from './acteurs/kit.js';
import { Entrees } from './moteur/entrees.js';
import { Juice } from './moteur/juice.js';
import { Particules } from './rendu/particules.js';
import { Trainee, Distorsions, Marques, LumieresImpact, Fantomes } from './rendu/vfx.js';
import { Pluie } from './rendu/pluie.js';
import { chargerProps } from './monde/arene.js';
import { construireDecor } from './monde/decors.js';
import { Combat } from './combat/combat.js';
import { Eclats, initPhysique } from './combat/eclats.js';
import { CameraRig } from './camera.js';
import { Hud } from './hud.js';
import { Partie } from './jeu/partie.js';
import { Dangers, creerBoss } from './acteurs/boss.js';
import { Ennemi } from './acteurs/ennemi.js';
import { Joueur } from './acteurs/joueur.js';
import { Menus } from './jeu/menus.js';
import { Personnage } from './rpg/perso.js';
import { Butin, NOMS_MONNAIE, COULEURS_RARETE } from './jeu/butin.js';
import { tirerButin, genererObjet } from './rpg/objets.js';
import { Sorts } from './magie/sorts.js';
import { poserSiLibre } from './magie/livre.js';
import { LumieresRosace } from './monde/rosace-arene.js';
import { SORTS, ORDRE_SORTS } from './magie/livre.js';
import { tirerEclatVitrail, tirerSaint, modsRosace, regleRosace, colonnesRosace, petalesOuverts, COULEURS as COULEURS_VITRAIL } from './rpg/rosace.js';

const PAS = 1 / 60;
const canvas = document.getElementById('scene');
const $ = (id) => document.getElementById(id);

const jeu = {
  etat: 'chargement', ennemis: [], scoriesPartie: 0,
  stats: null,
};
window.__jeu = jeu;

function progression(k, txt) { $('chg-barre').style.transform = `scaleX(${k})`; if (txt) $('chg-info').textContent = txt; }

async function demarrer() {
  progression(0.05, 'On rallume la forge…');
  const rendu = (jeu.rendu = new Rendu(canvas));
  await rendu.init();
  if (!rendu.webgpu) console.warn('WebGPU indisponible : repli WebGL2');
  jeu.entrees = new Entrees(canvas);
  jeu.juice = new Juice(); jeu.juice.entrees = jeu.entrees;
  jeu.perso = new Personnage();
  rendu.regler(jeu.perso.reglages.qualite || 'haute');
  await chargerManifest();
  initKTX2(rendu.renderer);
  await prechargerTextures();
  progression(0.2, 'Les armures se souviennent…');
  await kit.charger(() => {});
  progression(0.45, 'La pluie tombe sur Sainte-Ondine…');
  await chargerProps();
  // éclairage d'environnement : HDRI d'intérieur pour les reflets, ciel de nuit en fond
  const m = getManifest();
  if (m && m.hdri) {
    const hdr = new HDRLoader();
    try {
      const interieur = await hdr.loadAsync(m.hdri.interieur['1k']);
      interieur.mapping = THREE.EquirectangularReflectionMapping;
      rendu.environnement(interieur, 0.14);
      const nuit = await hdr.loadAsync(m.hdri.nuit['1k']);
      nuit.mapping = THREE.EquirectangularReflectionMapping;
      rendu.scene.background = nuit; rendu.scene.backgroundIntensity = 0.05;
    } catch (e) { console.warn('HDRI indisponible', e); }
  }
  progression(0.7, 'Les flaques s\'élargissent…');
  const scene = rendu.scene;
  jeu.particules = new Particules(scene);
  jeu.trainee = new Trainee(scene, rendu.sceneDistorsion);
  jeu.distorsions = new Distorsions(rendu.sceneDistorsion);
  jeu.marques = new Marques(scene);
  jeu.lumieres = new LumieresImpact(scene, 3);
  jeu.lumiereLame = new THREE.PointLight(0xff6a20, 0, 9, 1.6);
  scene.add(jeu.lumiereLame);
  jeu.fantomes = new Fantomes(scene);
  jeu.pluie = new Pluie(scene);
  jeu.combat = new Combat(jeu);
  await initPhysique();
  jeu.eclats = new Eclats(jeu);
  jeu.cameraRig = new CameraRig(rendu.camera);
  jeu.hud = new Hud(jeu);
  jeu.partie = new Partie(jeu);
  jeu.menus = new Menus(jeu);
  jeu.butin = new Butin(jeu);
  jeu.dangers = new Dangers(jeu);
  jeu.sorts = new Sorts(jeu);
  jeu.rosace = new LumieresRosace(jeu);
  brancherRPG(jeu);
  jeu.zoneFroide = (p) => jeu.combat.froidA(p);
  jeu.vagueFinale = () => jeu.partie.vagueFinale();
  jeu.gagnerScories = (n, pos) => {
    jeu.scoriesPartie += n;
    if (pos) jeu.particules.braises({ x: pos.x, y: 1, z: pos.z }, Math.min(30, n * 2), 0.4, 1.8);
  };
  jeu.surMortJoueur = () => {
    const j = jeu.joueur;
    if (j.stats.secondeVie && !j.revenu) {
      j.revenu = true;
      setTimeout(() => {
        j.mort = false; j.etat = 'libre'; j.pv = j.stats.pvMax * 0.4; j.chaleur = 100; j.invincible = 2;
        jeu.hud.annonce('SECONDE BRAISE', 'eclat'); jeu.juice.frameImpact(1, 1);
        jeu.combat.trempe(j, j.pos.clone());
      }, 900);
      return;
    }
    jeu.juice.ralenti(0.2, 2.2);
    jeu.hud.annonce('ÉTEINT', 'grand');
    jeu.eclats.disperser({ pos: j.pos, sq: j.sq }, new THREE.Vector3(0, 0, 0), 4, false);
    setTimeout(() => jeu.menus.fin(false), 2600);
  };
  jeu.entrees.surPause = () => jeu.menus.basculerPause();
  jeu.entrees.surAction = (a) => { if (jeu.etat === 'jeu' || jeu.etat === 'panneau' || jeu.etat === 'titre') jeu.menus.basculerPanneau(a); };
  jeu.entrees.surPerteVerrou = () => { if (jeu.etat === 'jeu' && !jeu.test) jeu.menus.pause(true); };
  progression(0.85, 'La lame chauffe…');
  // décor de l'écran titre : une première arène
  await jeu.partie.decorTitre();
  // précompilation : on rend une fois chaque armure, le joueur et les effets derrière l'écran de chargement
  progression(0.92, 'Les braises s\'éveillent…');
  await prechauffer();
  progression(1, 'Prêt.');
  setTimeout(() => { $('chargement').classList.remove('visible'); jeu.menus.titre(); }, 300);
  requestAnimationFrame(boucle);
}

async function prechauffer() {
  const J = jeu, cam = J.rendu.camera;
  J.partie.cameraTitre(0);
  cam.updateMatrixWorld();
  const devant = new THREE.Vector3(); cam.getWorldDirection(devant); devant.y = 0; devant.normalize();
  const droite = new THREE.Vector3(-devant.z, 0, devant.x);
  const point = (k, l) => cam.position.clone().setY(0).addScaledVector(devant, k).addScaledVector(droite, l);
  // chaque type d'armure, normale et d'élite, arme en main (sinon son shader se compile en plein combat)
  const temp = ['creux', 'rempart', 'heron', 'thurifere', 'noye'].flatMap((t, i) => [false, true].map((elite) => {
    const p = point(elite ? 7.5 : 6, (i - 2) * 1.3);
    const e = new Ennemi(J, t, p.x, p.z, { elite }); e.tEtat = 5; e._apparition(0); e._poser(0.016);
    if (e.sq.arme) e.sq.arme.visible = true; if (e.sq.bouclier) e.sq.bouclier.visible = true;
    return e;
  }));
  // les cinq gardiens
  for (let s = 0; s < 5; s++) {
    try { const b = creerBoss(J, s); b.pos.copy(point(10, (s - 2) * 2.4)); b.tEtat = 9; if (b._apparition) b._apparition(0); b._poser(0.016); if (b.sq && b.sq.arme) b.sq.arme.visible = true; temp.push(b); }
    catch (err) { console.warn('préchauffage gardien', s, err); }
  }
  const jt = new Joueur(J); const pj = point(4.5, 0); jt.pos.copy(pj); jt._poser(0.016); jt._effetsLame(0.016);
  const p = point(5, 0).setY(1);
  J.particules.etincelles(p, new THREE.Vector3(0, 1, 0), 20, 5, 1); J.particules.vapeur(p, 4, 0.3, 1, 0.5, 1); J.particules.cendres(p, new THREE.Vector3(0, 1, 0), 4, 1);
  J.trainee.ajouter(p, p.clone().add(new THREE.Vector3(1, 0, 0)), 1); J.trainee.ajouter(p.clone().add(new THREE.Vector3(0, 0.2, 0)), p.clone().add(new THREE.Vector3(1, 0.5, 0.3)), 1);
  J.marques.fissure(point(5, 1), 2, 1, 1); J.distorsions.onde(p, 2, 1, 0.5); J.fantomes.capturer(jt.sq.racine);
  J.dangers.anneau(point(5, -1)); J.dangers.explosion(point(5, 1.5)); J.dangers.flaque(point(5, -1.5));
  J.butin.lacher(p, [{ rarete: 'rare', nom: '…' }, { rarete: 'unique', nom: '…' }, { monnaie: 'braise', n: 1 }]);
  const S = J.sorts, vitrine = [...S.meteores.slice(0, 3), S.boules[0].m, S.croissants[0], S.cloche];
  vitrine.forEach((m, i) => { m.visible = true; m.position.copy(point(6.5, (i - 2) * 0.9)).setY(1.2); });
  S.croissants[1].material = S.croissants[0].material.userData.vapeur || S.croissants[1].material; S.croissants[1].visible = true; S.croissants[1].position.copy(point(6.5, 2.7)).setY(1.2);
  S.glyphe.dessiner([point(5.5, -0.5).setY(1.4), point(5.5, 0.5).setY(1.6), point(5.5, 0.2).setY(1)], cam, new THREE.Color(1, 0.5, 0.2), 7);
  J.rosace.prechauffer(point(7, 0));
  S.eclairs[0].dessiner([point(6, -1).setY(2), point(6, 1).setY(0.5)], cam, new THREE.Color(0.6, 0.8, 1), 8);
  const armesTemp = ['fleau', 'faux', 'maree', 'fendoir'].map((ame, i) => { const a = new (jt.armeV.constructor)(jt, { ame }); if (a.meshFroide) { a.meshFroide.position.copy(point(5.5, (i - 1.5) * 0.7)).setY(0.4); J.rendu.scene.add(a.meshFroide); } if (a.meshFusion) { a.meshFusion.visible = true; a.meshFusion.position.copy(point(5.6, (i - 1.5) * 0.7 + 0.3)).setY(0.4); J.rendu.scene.add(a.meshFusion); } if (a.tete) { a.tete.position.copy(point(5.5, (i - 1.5) * 0.7)).setY(1); J.rendu.scene.add(a.tete); } return a; });
  if (jt.armeV.meshFusion) { jt.armeV.meshFusion.visible = true; }
  // maillons du fléau, gantelets de forge, sceau, butin de chaque sorte
  const extras = [];
  for (const a of armesTemp) if (a.maillons) a.maillons.forEach((m, k) => { m.position.copy(point(5.5, -1.05 + k * 0.05)).setY(1.2); J.rendu.scene.add(m); extras.push(m); });
  if (kit.a('gantelet_forge')) { const gf = jt.sq.construire('gantelet_forge'); gf.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ar = jt.sq.ar; } }); gf.position.copy(point(5, -2)).setY(1); J.rendu.scene.add(gf); extras.push(gf); }
  try { const sc = J.partie._creerSceau(point(7, -3), 'vitrail'); extras.push(sc.g); } catch (err) { console.warn('préchauffage sceau', err); }
  // décors des quatre autres strates, en miniature devant la caméra (leurs matériaux et géométries)
  const faux = { groupe: new THREE.Group(), obstacles: [], follets: [], rayonPiliers: 15.6, r: Math.random, foyers: { ajouter: (src) => src } };
  const propsDecor = await chargerProps();
  for (let st = 1; st < 5; st++) construireDecor(faux, st, propsDecor);
  // sols des autres strates : leurs textures partent vers la carte graphique pendant le chargement
  for (const nomTex of ['pierre_mousse', 'pierre_brute', 'metal_rouille']) { const jt2 = jeuPBR(nomTex, [52 / 4, 52 / 4]); const dalle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: jt2.map, normalMap: jt2.normalMap, roughnessMap: jt2.roughnessMap, aoMap: jt2.aoMap })); dalle.position.set(Math.random() * 4 - 2, 1, -2); faux.groupe.add(dalle); }
  faux.groupe.scale.setScalar(0.2); faux.groupe.position.copy(point(7, 0)).setY(0.3); J.rendu.scene.add(faux.groupe); extras.push(faux.groupe);
  J.butin.lacher(point(5, 2).setY(1), [{ rarete: 'magique', nom: '…' }, { type: 'vitrail', couleur: 'bleu', taille: 1, nom: '…' }, { type: 'page', signe: 'v', nom: '…' }, { monnaie: 'scories', n: 1 }]);
  const debut = performance.now();
  for (let i = 0; i < 60 && performance.now() - debut < 2500; i++) {
    J.trainee.maj(0.016, jt.couleurChaleur); J.particules.maj(0.016); J.butin.maj(0.016); J.dangers.maj(0.016);
    J.rendu.rendre(1 / 60, J.juice);
    await new Promise((r) => setTimeout(r, 20)); // (pas de rAF : il est suspendu si l'onglet est masqué)
  }
  for (const e of temp) e.supprimer();
  J.rendu.scene.remove(jt.sq.racine);
  for (const a of armesTemp) { for (const m of [a.meshFroide, a.meshFusion, a.tete]) if (m) J.rendu.scene.remove(m); }
  for (const m of extras) if (m.parent) m.parent.remove(m);
  J.partie.planifies = []; // le Chapitre programme ses deux autres voix : on les annule
  S.vider(); J.rosace.configurer([]);
  J.marques.vider(); J.dangers.vider(); J.butin.vider(); J.particules.vider(); J.trainee.couper(); J.lumiereLame.intensity = 0;
}

let dernier = performance.now(), accu = 0, tReel = 0;
function boucle(t) {
  const dtR = Math.min(0.05, Math.max(0, (t - dernier) / 1000));
  dernier = t;
  if (!jeu.figer) { avancer(dtR); jeu.rendu.rendre(dtR, jeu.juice); }
  requestAnimationFrame(boucle);
}

/** Avance le jeu de dtR secondes réelles (utilisable par les tests). */
function avancer(dtR) {
  tReel += dtR;
  const E = jeu.entrees;
  E.lire(tReel);
  const enJeu = jeu.etat === 'jeu' || jeu.etat === 'titre' || jeu.etat === 'chute';
  if (jeu.etat === 'jeu' && jeu.perso) jeu.perso.d.tempsJeu += dtR;
  const dtJ = jeu.juice.maj(dtR);
  if (enJeu) {
    accu += dtJ;
    let n = 0;
    while (accu >= PAS && n < 6) { pas(PAS); accu -= PAS; n++; }
    if (n === 6) accu = 0;
  } else E.axeCam.x = E.axeCam.y = 0;
  if (jeu.joueur && jeu.etat !== 'titre') jeu.cameraRig.maj(dtR, jeu.joueur, E, jeu.juice, jeu.arene);
  else jeu.partie.cameraTitre && jeu.partie.cameraTitre(dtR);
  if (jeu.etat === 'jeu' || jeu.etat === 'chute') jeu.hud.maj(dtR);
  jeu.juice.sang = Math.max(jeu.joueur && jeu.etat === 'jeu' ? (jeu.joueur.pv / jeu.joueur.stats.pvMax < 0.3 ? 0.35 + Math.sin(tReel * 6) * 0.15 : 0) : 0, jeu.juice.sang - dtR * 1.5);
  // fond : ciel de nuit seulement à travers la voûte et les vitraux
}

function pas(dt) {
  partage.temps.value += dt;
  const J = jeu;
  if (J.etat === 'jeu' && J.joueur) {
    J.joueur.maj(dt, J.entrees, J.cameraRig.yaw);
    J.combat.balayage(J.joueur);
  }
  if (J.etat === 'jeu' || J.etat === 'titre') for (const e of J.ennemis) e.maj(dt);
  J.combat.maj(dt);
  if (J.etat === 'jeu') { J.butin.maj(dt); J.dangers.maj(dt); }
  J.sorts.maj(dt);
  J.rosace.maj(dt, J.etat === 'jeu', J.etat === 'titre');
  J.eclats.maj(dt);
  J.particules.maj(dt);
  J.trainee.maj(dt, J.joueur ? J.joueur.couleurChaleur : null);
  J.distorsions.maj(dt);
  J.marques.maj(dt);
  J.lumieres.maj(dt);
  J.fantomes.maj(dt);
  if (J.arene) J.arene.maj(dt, J.particules, J.juice);
  J.pluie.maj(dt, J.rendu.camera.position, J.particules, 1);
  J.partie.maj(dt);
}

// --- interface de test : avancer sans requestAnimationFrame (volet masqué) ---
jeu.avancer = (secondes, pas_ = 1 / 30, rendre = false) => {
  for (let t = 0; t < secondes; t += pas_) avancer(pas_);
  if (rendre) jeu.rendu.rendre(pas_, jeu.juice);
};

/** Test : lance un sort comme si le joueur avait appuyé sur son bouton (renvoie vrai s'il part). */
jeu.lancerSort = (id) => { const j = jeu.joueur; if (!j) return false; j.grimoire.appris.add(id); j.etat = 'libre'; return j.grimoire.lancerSort(id); };
jeu.tracer = (idSigne) => jeu.lancerSort({ cercle: 'couronne', triangle: 'meteores', v: 'larmes', eclair: 'foudre', chute: 'glas', trait: 'vapeur', spirale: 'maelstrom' }[idSigne] || idSigne) ? 'ok' : 'raté';

demarrer().catch((e) => { console.error(e); progression(1, 'Erreur : ' + e.message); });

// ---------------------------------------------------------------- couche RPG : expérience, butin, équipement visible
const XP_TYPE = { creux: 10, rempart: 18, heron: 14, thurifere: 15, noye: 8 };
function brancherRPG(J) {
  /** Recalcule les statistiques du joueur depuis le personnage (objets, Rosace) et son apparence (armes vivantes, armure). */
  J.appliquerPerso = () => {
    const P = J.perso, j = J.joueur;
    if (!j) { J.hud.construireBarre(null, J.entrees); return; }
    const ancienMax = j.stats.pvMax || 100;
    const st = P.stats();
    Object.assign(j.stats, st);
    j.regles = P.regles();
    if (j.pv > st.pvMax) j.pv = st.pvMax; else if (st.pvMax > ancienMax) j.pv += st.pvMax - ancienMax;
    // apparence : l'équipement se voit sur l'armure
    const eq = P.d.equipement;
    j.equiperArmes([eq.arme || { ame: 'braise' }]);
    // magie : sorts appris et barre d'actions ; Rosace : colonnes de lumière dans l'arène
    j.grimoire.configurer(P.d.signes);
    J.entrees.barre = { ...P.d.barreActions };
    J.rosace && J.rosace.configurer(colonnesRosace(P.d.rosace, P.d.niveau));
    J.hud.construireBarre(j, J.entrees);
    const heaume = (eq.heaume && eq.heaume.visuel && eq.heaume.visuel.heaume) || 'heaume_forgeron';
    if (j.heaumeActuel !== heaume) { j.sq.changerHeaume(heaume); j.heaumeActuel = heaume; }
    const pieces = { heaume: ['heaume'], spalieres: ['spaliere', 'brassard'], cuirasse: ['torse', 'bassin'], gantelets: ['gantelet', 'canon', 'coudiere'], jambieres: ['cuissard', 'genouillere', 'greve', 'soleret'] };
    for (const slot in pieces) {
      const o = eq[slot];
      j.sq.teinterPieces(pieces[slot], o && o.visuel && o.visuel.teinte != null ? o.visuel.teinte : 0x7a7672, o && o.visuel && o.visuel.lueur != null ? o.visuel.lueur : (o && o.rarete === 'unique' ? 0xff6a20 : null));
    }
  };

  J.surMortEnnemi = (e) => {
    const P = J.perso, j = J.joueur; if (!j) return;
    if (e.boss) {
      // Chapitre : les voix liées tombent ensemble
      if (e.pvCommun) for (const o of J.ennemis) if (o !== e && o.boss && o.vivant && o.pvCommun === e.pvCommun) J.partie.plus(0.15, () => o.vivant && J.combat.eclater(o, new THREE.Vector3(0, 0.5, 0), null, j));
      if (!J.ennemis.some((o) => o.boss && o.vivant && o !== e && !(e.pvCommun && o.pvCommun === e.pvCommun))) { J.partie.bossVaincu = true; J.partie.delaiVague = 1.5; }
    }
    const partie = J.partie;
    const b = partie.brasse || 1;
    // expérience
    let xp = (XP_TYPE[e.cle] || 10) * (1 + 0.14 * (b - 1)) * (e.elite ? 3 : 1) * (e.boss ? 18 : 1) * (e.amalgame ? 4 : 1) * (j.stats.xp || 1);
    const niv = P.gagnerXp(Math.round(xp));
    if (niv) niveauGagne(P.d.niveau);
    J.stats && J.stats.tues;
    // butin
    const st = j.stats, bonus = partie.bonus || { quantite: 0, rarete: 0 };
    const drops = tirerButin(partie.ilvl || 1, { quantite: (st.quantite || 0) + bonus.quantite, rarete: (st.rarete || 0) + bonus.rarete, elite: e.elite || e.amalgame, boss: e.boss });
    const ilvl = partie.ilvl || 1, rar = (st.rarete || 0) + bonus.rarete;
    // éclats de vitrail (Rosace)
    const chanceVitrail = e.boss ? 1 : e.elite || e.amalgame ? 0.35 : 0.035;
    if (Math.random() < chanceVitrail) drops.push(tirerEclatVitrail(ilvl, { bonus: rar }));
    if (e.boss && Math.random() < 0.6) drops.push(tirerEclatVitrail(ilvl, { bonus: rar + 50 }));
    // reliques de saints (oculus)
    if ((e.boss && Math.random() < 0.35) || ((e.elite || e.amalgame) && Math.random() < 0.012)) drops.push(tirerSaint());
    // pages de psautier : un signe pas encore appris
    const manquants = ORDRE_SORTS.filter((id) => !(P.d.signes || []).includes(id) && !J.butin.liste.some((b) => b.data && b.data.type === 'page' && b.data.signe === id));
    const chancePage = e.boss ? 0.7 : e.elite || e.amalgame ? 0.1 : 0.006;
    if (manquants.length && Math.random() < chancePage) { const id = manquants[Math.floor(Math.random() * manquants.length)]; drops.push({ type: 'page', signe: id, nom: `Page du psautier — ${SORTS[id].nom}`, rarete: 'page' }); }
    if (e.amalgame && j.regle('amalgameAffame')) drops.push(genererObjet({ ilvl: partie.ilvl || 1, rarete: 'rare' }));
    if (drops.length) J.butin.lacher(e.pos.clone().setY(1.1), drops);
  };

  J.ramasser = (b) => {
    const P = J.perso;
    const d = b.data || {};
    if (d.type === 'vitrail') { P.d.vitraux.push(d); P.sauver(); J.hud.ramasse(d.nom, COULEURS_VITRAIL[d.couleur] ? COULEURS_VITRAIL[d.couleur].hex : '#9fd0ff'); return true; }
    if (d.type === 'saint') { P.d.saints.push(d); P.sauver(); J.hud.ramasse(`Relique : ${d.nom}`, '#ffe6a8'); J.hud.annonce(d.nom.toUpperCase(), 'eclat'); return true; }
    if (d.type === 'page') {
      if (!P.d.signes.includes(d.signe)) P.d.signes.push(d.signe);
      P.d.barreActions = poserSiLibre(P.d.barreActions, 'sort:' + d.signe);
      P.sauver(); J.appliquerPerso();
      const s = SORTS[d.signe];
      const bouton = Object.keys(P.d.barreActions).find((k) => P.d.barreActions[k] === 'sort:' + d.signe);
      J.hud.annonce(`SORT APPRIS : ${s.nom.toUpperCase()}`, 'eclat'); J.hud.sousAnnonce(bouton ? `Posé sur ${J.entrees.touche(bouton)} — change tes boutons dans le Psautier (G)` : 'Pose-le sur un bouton dans le Psautier (G)');
      J.juice.frameImpact(0.4, 1);
      J.nouveauSigne = d.signe;
      return true;
    }
    if (!P.ajouterObjet(b.data)) { if (!b.plein) { b.plein = true; J.hud.sousAnnonce('Sac plein — fonds des objets dans l\'inventaire (I)'); } return false; }
    P.sauver();
    J.stats && (J.stats.objets = (J.stats.objets || 0) + 1);
    J.hud.ramasse(b.data.nom, COULEURS_RARETE[b.data.rarete]);
    if (b.data.rarete === 'unique') { J.hud.annonce(b.data.nom.toUpperCase(), 'eclat'); J.juice.frameImpact(0.6, 1); }
    return true;
  };

  J.gagnerMonnaie = (type, n) => {
    const P = J.perso;
    const k = type === 'scories' ? (J.joueur ? J.joueur.stats.scories || 1 : 1) : 1;
    const v = Math.max(1, Math.round(n * k));
    P.d.monnaies[type] = (P.d.monnaies[type] || 0) + v;
    if (type !== 'scories') J.hud.ramasse(`${NOMS_MONNAIE[type]} ×${v}`, '#ffb070');
  };
  // compat : anciennes scories de combat
  J.gagnerScories = (n, pos) => { if (pos) J.butin.lacher(new THREE.Vector3(pos.x, 1, pos.z), [{ monnaie: 'scories', n }]); };

  function niveauGagne(n) {
    const j = J.joueur;
    J.appliquerPerso();
    j.soigner(j.stats.pvMax);
    J.hud.annonce(`NIVEAU ${n}`, 'eclat');
    const ouverts = petalesOuverts(n), avant = petalesOuverts(n - 1);
    J.hud.sousAnnonce(ouverts > avant ? 'Un nouveau pétale de la Rosace s\'ouvre (P)' : 'Ta braise grandit');
    const p = j.pos.clone();
    J.particules.braises(p.clone().setY(0.2), 90, 0.5, 4);
    for (let i = 0; i < 40; i++) J.particules.lum.emettre({ x: p.x + Math.cos(i) * 0.6, y: 0.1, z: p.z + Math.sin(i) * 0.6, vx: 0, vy: 4 + Math.random() * 4, vz: 0, vie: 1.2, taille: 0.05, tailleFin: 0.01, etire: 0.03, chaud: 0.9, intensite: 10 });
    J.distorsions.onde(p.clone().setY(1), 4, 1.2, 0.6);
    J.lumieres.flash(p.clone().setY(1.5), new THREE.Color(1, 0.8, 0.45), 70, 0.8, 12);
    J.juice.zoom(-5); J.juice.vibrer(0.5, 0.5, 300);
  }
}
