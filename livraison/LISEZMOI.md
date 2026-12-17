# TREMPE

*« Mets-leur une trempe. »*

Un hack and slash à la troisième personne, photoréaliste, avec une couche RPG : armes vivantes qui changent de forme avec la chaleur, sorts de braise en un appui, et une rosace de vitrail qui colore la lumière des arènes.
La cathédrale de Sainte-Ondine s'enfonce dans la mer sous une pluie sans fin. Les armures des chevaliers noyés se relèvent, vides, habitées par la Cendre.
Tu portes la dernière **Lame-Braise**. **Ta lumière, c'est ta rage** : la lame éclaire le monde autant qu'elle est chaude.

## Lancer le jeu

### Windows

1. Double-clic sur **`lancer.bat`**. Un petit serveur local démarre sans rien installer, puis le navigateur s'ouvre sur <http://localhost:8772/>.
2. Laisse la fenêtre noire ouverte pendant la partie.
3. Navigateur conseillé : **Chrome ou Edge récent** (moteur WebGPU). Plein écran avec **F11**. Si la machine est modeste, choisis « Rendu : Moyenne » ou « Basse » au Clocher.

### Mac

1. Décompresse le zip (double-clic), puis double-clic sur **`Lancer TREMPE (Mac).command`**. Un Terminal s'ouvre, le serveur local démarre (rien à installer) et le navigateur s'ouvre sur <http://localhost:8772/>.
2. **La première fois**, macOS bloque le fichier car il vient d'Internet : fais **clic droit (ou Ctrl+clic) > Ouvrir**, puis **Ouvrir**. Sur les versions récentes, si le bouton n'apparaît pas : *Réglages Système > Confidentialité et sécurité*, en bas, **Ouvrir quand même**.
3. Laisse la fenêtre du Terminal ouverte pendant la partie ; **Ctrl+C** (ou fermer la fenêtre) pour arrêter.
4. Navigateur conseillé : **Chrome récent** (WebGPU) ou **Safari 26** et plus. Plein écran avec **Ctrl+Cmd+F**.
5. Si le double-clic répond « autorisations insuffisantes », ouvre le Terminal dans le dossier du jeu et tape : `chmod +x "Lancer TREMPE (Mac).command"`.

**Sans lanceur (n'importe quel système)** : ouvre un terminal dans le dossier `jeu` et lance `python3 -m http.server 8772`, puis va sur <http://localhost:8772/>. Ouvrir `index.html` directement (double-clic) ne marche pas : les navigateurs bloquent le jeu hors d'un serveur.

**Moteur graphique** : si l'écran reste noir ou si le navigateur ne gère pas WebGPU, ajoute `?webgl` à l'adresse (<http://localhost:8772/?webgl>) pour passer en WebGL.

Le jeu est muet : tout le ressenti passe par l'image (et les vibrations si tu joues à la manette).

## Commandes

| Action | Clavier / souris | Manette |
|---|---|---|
| Se déplacer | Z Q S D (ou W A S D) | stick gauche |
| Caméra | souris | stick droit |
| Barre d'actions : gestes et sorts, réglable dans le Psautier (G) | clic gauche · clic droit · A · E · R · F · 1 · 2 · 3 · 4 | X · Y · LB · RB · RT · B · LT · croix |
| Par défaut | taille · marteau · boule de feu · art de l'arme · foudre · trempe · couronne de braise · pluie de fonte | |
| Esquive (au dernier moment = **contre-coup**) | Espace ou Maj | A / ✕ |
| Verrouiller une cible | C ou clic molette | R3 |
| Personnage (inventaire) · La Rosace · Le Psautier | I · P · G | Select |
| Pause | Échap | Start |

## Les règles qui comptent

| Règle | Ce que ça change |
|---|---|
| **Chaleur = puissance = lumière** | Tes coups chauffent la lame, tes compétences dépensent la chaleur, et elle retombe sans cesse. Reste offensif. |
| **Fêlures et éclatement** | Chaque coup fêle l'armure. À 3 fêlures, un **coup lourd** la fait **éclater** : ses éclats blessent les voisins, en chaîne. |
| **La Trempe** (F) | Plante la lame : toute la chaleur explose en vapeur, énorme **dans une flaque**. Ensuite l'acier trempé pose 2 fêlures par coup. |
| **Contre-coup** | Esquive juste avant d'être touché : ralenti, puis ton coup suivant te téléporte sur l'attaquant. |
| **Le sol se brise** | Une fois l'étage nettoyé, frappe un **sceau de faille** (coup lourd ou trempe) : il annonce le bonus de l'étage suivant. Le plancher s'effondre et tu tombes. |

## Progression (RPG)

- **Personnage persistant** : niveau, équipement, Rosace, sorts et barre d'actions sont sauvegardés dans le navigateur. Mourir coûte l'expédition et un peu d'expérience, pas ton butin. Une ancienne sauvegarde (gemmes et arbre) est convertie : niveau et objets gardés, gemmes et arbre remboursés en éclats de vitrail.
- **Butin** : objets normaux, magiques, rares et uniques, avec affixes aléatoires. Ils se ramassent en marchant dessus. L'arme et le heaume changent l'apparence de ton armure.
- **Armes vivantes** : tu joues l'arme que tu équipes (change-la dans l'inventaire, I). À 60 de chaleur l'arme entre en **fusion** : elle change de forme, de coups et d'effet. La Lance-Marée fait l'inverse, elle frappe fort à froid. E lance l'art propre à l'arme.
- **Sorts de braise** : un appui suffit (boule de feu, foudre, couronne de braise, pluie de fonte au départ) ; d'autres sorts s'apprennent avec les pages de psautier trouvées en butin. Dans le **Psautier (G)**, pose n'importe quel geste ou sort sur n'importe quel bouton, clics de souris compris.
- **La Rosace** (P) : sertis les éclats de vitrail trouvés en butin. Chaque pétale devient une colonne de lumière colorée dans l'arène : tiens-toi dans son halo pour en recevoir le pouvoir. La relique d'un saint, au centre, change une règle du jeu.
- **Monnaies** : dans l'inventaire, clique une monnaie puis un objet pour l'améliorer. Maj + clic fond un objet en scories.
- **Points de passage** : chaque gardien vaincu ouvre la strate suivante comme point de départ.

## Crédits

- Textures, ciels HDRI et accessoires : **Poly Haven** (licence CC0). Détail dans `jeu/assets/CREDITS.md`.
- Armures, armes et architecture : modélisées pour le jeu sous Blender (scripts dans le projet source).
- Moteur : three.js (WebGPU, TSL), Rapier, GSAP.
