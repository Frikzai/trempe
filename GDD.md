# TREMPE — document de game design

> *« Mets-leur une trempe. »*
> Hack and slash à la troisième personne, photoréaliste, jouable dans le navigateur (clavier + souris ou manette). Jeu muet : tout le ressenti passe par l'image et les vibrations de la manette.

**Trempe** a trois sens : la trempe du forgeron (plonger l'acier rouge dans l'eau), être trempé sous la pluie, et « mettre une trempe » (une raclée).

---

## 1. Pitch

La cathédrale de Sainte-Ondine s'enfonce dans la mer, sous une pluie qui ne s'arrête jamais. Les armures des chevaliers noyés se relèvent, vides, habitées par la **Cendre** de la Grande Forge éteinte tout au fond.
Tu portes la dernière **Lame-Braise**, encore rouge de la Forge. Tu descends la cathédrale **en brisant ses planchers**, étage par étage, jusqu'au Cœur-Forge.

**Ta lumière, c'est ta rage** : la lame éclaire le monde exactement autant qu'elle est chaude.

## 2. Piliers

| Pilier | Traduction concrète |
|---|---|
| **Nerveux** | Tampon d'entrée de 150 ms, annulations, esquive avec invincibilité, aide à la visée en cône, ennemis agressifs. La chaleur retombe en continu : on ne peut pas jouer en défense. |
| **Juicy sans son** | Arrêt sur image proportionnel au coup, tremblement de caméra par « trauma », coup de zoom, aberration chromatique et flou radial sur les finishers, ralenti au dernier ennemi, étincelles, braises, vapeur, éclats physiques, vibrations manette. |
| **Photoréaliste** | Textures scannées (Poly Haven, CC0), armures modélisées sous Blender, sol mouillé avec reflets plans, pluie, brouillard volumétrique, lumière dynamique de la lame, tonemapping filmique, grain. |
| **Long à jouer** | Descente procédurale, builds combinatoires, méta-progression persistante, 3 lames, reliquaire à compléter, serments de difficulté, mode Abysse infini. |

## 3. Mécaniques signatures

### 3.1 Chaleur = lumière = puissance
- Jauge 0 → 100. Chaque coup qui touche chauffe la lame. Elle refroidit en continu, plus vite sous la pluie, encore plus debout dans l'eau.
- Paliers : **Froide** (< 25, dégâts × 0,6), **Rouge** (× 1), **Orange** (× 1,4), **Blanche** (≥ 90, × 1,8, traînée de feu, coups plus rapides).
- La lame est la **source de lumière principale** : intensité et température de couleur (corps noir) suivent la chaleur. Lame froide = monde sombre.

### 3.2 La Trempe
- Plante la lame au sol : toute la chaleur se convertit en **explosion de vapeur** (rayon et dégâts proportionnels).
- **Dans une flaque** : rayon × 1,8, les ennemis sont étourdis et un nuage de vapeur masque la zone.
- Après la trempe, la lame est froide mais **trempée** pendant 6 s : acier durci, chaque coup pose **2 fêlures** au lieu d'une.
- Cycle de jeu : **chauffer → tremper → durcir → rechauffer**.

### 3.3 Fêlures et Éclatement
- Chaque coup pose une fêlure sur l'armure (lignes de braise visibles qui s'étendent sur le métal), jusqu'à 5.
- Un coup lourd sur une armure à **3 fêlures ou plus** la fait **éclater** : les pièces volent en éclats physiques qui blessent et fêlent les voisins. **Réactions en chaîne.**
- L'éclatement rend de la chaleur et rapporte plus de Scories qu'une mort simple.

### 3.4 Contre-coup
- Esquiver dans les 150 ms avant un impact déclenche le **Contre-coup** : ralenti à 30 % pendant 0,8 s, monde désaturé sauf les braises.
- Le coup suivant téléporte sur l'attaquant et pose 3 fêlures d'un coup.

### 3.5 L'Ancre
- Lance la lame : elle se plante dans un ennemi ou dans le sol. Pendant ce temps tu frappes aux gantelets (rapide, faible).
- Rappuie : **Ruée** vers la lame en tranchant tout sur la ligne. Outil de mobilité et d'ouverture.

### 3.6 Amalgames
- Les éclats d'armure restent au sol et s'éteignent lentement. S'ils sont assez nombreux et proches pendant trop longtemps, ils **rampent les uns vers les autres et fusionnent** en un **Amalgame** : plus gros, plus dangereux, mais il lâche une Dépouille rare.
- Une trempe sur les éclats les fige. Le joueur choisit : **nettoyer ou laisser fusionner pour le butin**.

## 4. Structure : la Descente par effondrement

La cathédrale est un puits vertical. Chaque étage (**brasse**) est une arène.
1. Les armures **se recomposent** (leurs pièces volent et s'assemblent) : le combat commence.
2. Une fois l'étage nettoyé, le sol se fend et affiche **2 ou 3 sceaux de faille**. Chaque sceau montre la récompense de l'étage du dessous : Gravure, Dépouille, Forge (soin + amélioration), Reliquaire (Scories), Épreuve (élite, double récompense).
3. Tu frappes le sceau choisi d'un coup lourd ou d'une trempe : **le plancher s'effondre en dalles physiques et tu tombes** à l'étage suivant, sans chargement.

**Une nuit = 5 strates × 4 brasses + 1 brasse de boss = 25 étages.**

| Strate | Ambiance | Particularité | Boss |
|---|---|---|---|
| I. La Nef | Clair de lune par les vitraux brisés, pluie | Flaques | **Le Bourdon** : cloche géante, ondes de choc |
| II. Le Cloître des Noyés | Eau jusqu'aux chevilles | L'eau refroidit, les Noyés en sortent | **L'Écluse** : armure-vanne qui inonde l'arène |
| III. L'Ossuaire | Bougies, brume épaisse | Visibilité réduite, la lame éclaire | **Le Chapitre** : trois armures liées, PV partagés |
| IV. La Fonderie | Rigoles de métal en fusion | Les rigoles chauffent la lame mais brûlent | **Le Fondeur** : armure de métal liquide |
| V. Le Cœur-Forge | Abîme, braise et eau | Tout à la fois | **La Forge Éteinte** |

## 5. Couche RPG (profondeur d'un ARPG, systèmes propres à TREMPE)

Le **personnage est persistant** ; une descente est une **expédition**. Mourir coûte l'expédition et un peu d'expérience, jamais le personnage ni son butin.

| Système | Contenu |
|---|---|
| **Niveaux** | 1 à 70. Chaque niveau donne des points de vie ; tous les 5 niveaux un **pétale de la Rosace** s'ouvre (2 au départ, 6 au niveau 21). |
| **Armes vivantes** | On joue **l'arme équipée, et elle seule** (on en change dans l'inventaire). Chaque arme a une **âme** : à 60 de chaleur elle entre en **fusion**, change de modèle, d'enchaînement et gagne un effet. Lame-Braise → Espadon de fonte (arcs immenses, brûlure) · Fléau-Cloche → Glas (chaîne physique, coups lourds en onde de choc) · Faux du Fondeur → croissants de métal projetés · Lance-Marée (inversée : forte à froid, coups lourds qui creusent des flaques ; chaude = Vapeur qui explose) · Gantelets de forge (rafales de poings, gantelets qui gonflent et explosent) · Fendoir-Enclume (double fêlure ; en fusion, ligne d'éruptions). |
| **Arts (E)** | Chaque âme apporte son art : Ancre, Volée (tournoiement canalisé), Moisson (fauche à 360° qui attire), Harpon (geyser + flaque, relance = bond), Pas de cendre, Cri de forge. |
| **Sorts de braise** | Un appui lance le sort, visé sur l'armure la plus pertinente dans l'axe de la caméra ; il coûte de la chaleur et se recharge (on peut bouger pendant la courte incantation et enchaîner aussitôt). Au départ : **Boule de feu** (projectile guidé qui explose, à enchaîner), **Foudre** (éclair depuis la lame, en chaîne), **Couronne de braise** (anneau de piliers de feu), **Pluie de fonte** (ultime : consomme toute la chaleur, pluie de météores d'autant plus dense que la lame était chaude). À trouver en **pages de psautier** : Lame de vapeur, Forge céleste, Larmes d'Ondine, Glas, Maelström. |
| **Barre d'actions** | 10 boutons (clic G, clic D, A/Q, E, R, F, 1–4 ; manette X, Y, LB, RB, RT, B, LT, croix) : chacun porte n'importe quel geste (taille, marteau, trempe, art de l'arme) ou sort. On règle la barre dans le **Psautier (G)** ; poser une action déjà placée échange les deux boutons. |
| **La Rosace** (P) | Un vitrail circulaire à composer avec des **éclats de vitrail** trouvés en butin (6 couleurs, 3 tailles). Chaque pétale serti devient une **colonne de lune colorée qui descend dans l'arène** et dérive : se tenir dans son halo donne le pouvoir de la couleur (Braise : la lame ne refroidit plus ; Ondine : flaque profonde et soins ; Éclat : fêlure en plus ; Vent : vitesse et contre ; Cendre : réduction et vol de vie ; Lune : sorts moins chers et critiques). Les armures dans un halo en souffrent aussi. Un pétale d'une seule couleur est *pur* (passifs doublés). L'**oculus** accueille la relique d'un **saint** qui change une règle du jeu. |
| **Butin** | Objets à raretés (normal, **magique**, **rare**, **unique**) et affixes aléatoires selon le niveau d'objet. Colonnes de lumière au sol, étiquettes flottantes, ramassage au passage. |
| **Équipement visible** | 9 emplacements (arme, heaume, spalières, cuirasse, gantelets, jambières, 2 anneaux, amulette). Les armes et le heaume changent le modèle, les pièces d'armure la finition du métal ; les uniques rougeoient. |
| **Ressource** | La **chaleur** : les attaques la remplissent, les arts et les sorts la dépensent — et la dépenser peut faire retomber l'arme hors de sa forme de fusion. |
| **Monnaies** | Scories (fonte d'objets, remboursements), Braise vive, Fer d'or, Larme de la Noyée (artisanat façon orbes). |
| **Points de passage** | Chaque gardien vaincu ouvre la strate suivante comme point de départ. |
| **Sceaux de faille** | Bonus de l'étage suivant : Abondance, Reliques, Trésor, Vitraux, Épreuve, Forge. Un **reliquaire** de butin jaillit à la fin de chaque étage. |
| **Fin de partie** | L'Abysse (sans fond) après la première victoire. |

## 6. Ennemis (armures habitées)

| Nom | Rôle | À retenir |
|---|---|---|
| **Creux** | Fantassin à l'épée | Combo de 2 coups, bien lisible |
| **Rempart** | Bouclier | Bloque les coups légers de face : lourd, trempe, ancre ou contournement |
| **Héron** | Lancier | Ruée longue annoncée par une ligne au sol |
| **Thurifère** | Encensoir à distance | Lance des nuages de fumée froide qui refroidissent la lame : à tuer en premier |
| **Noyé** | Rampant sorti de l'eau | Agrippe ; contre-coup pour s'en défaire |
| **Amalgame** | Fusion d'éclats | Gros, lent, se divise en éclatant |

Signal d'attaque universel : les fentes du heaume s'embrasent et l'arme jette un éclair blanc. Les attaques imparables sont annoncées en rouge.

## 7. Commandes

| Action | Clavier / souris | Manette |
|---|---|---|
| Se déplacer | Z Q S D / W A S D | stick gauche |
| Caméra | souris | stick droit |
| Coup léger | clic gauche | X / Carré |
| Coup lourd (maintenir = chargé) | clic droit | Y / Triangle |
| Esquive | Espace | A / Croix |
| Trempe | F | B / Rond |
| Art de l'arme | E | RB / R1 |
| Barre d'actions (par défaut : taille, marteau, boule de feu, art, foudre, trempe, couronne, pluie de fonte) | clic G, clic D, A, E, R, F, 1, 2, 3, 4 | X, Y, LB, RB, RT, B, LT, croix |
| Inventaire · Rosace · Psautier | I · P · G | Select |
| Verrouiller une cible | C / molette clic | R3 |
| Pause | Échap | Start |

## 8. Technique

- **three.js r187, moteur WebGPU + TSL** (repli WebGL 2 automatique), modules ES, **Vite** (dev et build), **Stylus** pour l'interface, **GSAP** pour ses animations, **Rapier** pour les débris et l'effondrement du sol. Livré en build statique servi par un petit serveur PowerShell (aucune installation).
- Rendu (TSL) : passe MRT, **réflexions en espace écran** masquées par l'humidité du sol, **GTAO**, **godrays** de la lune, bloom HDR, tonemapping ACES, passe finale maison (distorsion de chaleur et ondes de choc, aberration chromatique, flou radial, frames d'impact, désaturation du contre-coup, vignette, grain).
- Personnages : pièces d'armure rigides (Blender → glTF), animées **procéduralement** par poses clés et ressorts : pas de squelette skinné, et l'éclatement vient naturellement.
- Simulation à pas fixe (`__jeu.avancer()` pour les tests), boucle de rendu découplée, tampon d'entrée, vibrations via `vibrationActuator`.
