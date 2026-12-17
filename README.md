# TREMPE

*« Mets-leur une trempe. »*

Hack and slash à la troisième personne, photoréaliste, dans le navigateur. La cathédrale de Sainte-Ondine s'enfonce dans la mer sous une pluie sans fin ; les armures des chevaliers noyés se relèvent, vides, habitées par la Cendre. Tu portes la dernière Lame-Braise : **ta lumière, c'est ta rage**.

**▶ Jouer : [frikzai.github.io/trempe](https://frikzai.github.io/trempe/)**
Chrome ou Edge récent (WebGPU) conseillé ; Safari 26 et plus fonctionne aussi. Si l'écran reste noir, ajoute `?webgl` à l'adresse. Le jeu est muet : tout passe par l'image (et les vibrations à la manette).

## Ce qui fait TREMPE

- **Chaleur = puissance = lumière.** Les coups chauffent la lame, qui éclaire la nef ; la chaleur retombe sans cesse.
- **Armes vivantes.** Deux armes portées (Q/A pour permuter, en plein combo = relais foudroyant). À 60 de chaleur l'arme entre en **fusion** et change de forme : Lame-Braise → Espadon de fonte, Fléau-Cloche → Glas, Faux du Fondeur, Lance-Marée (forte à froid), Gantelets de forge, Fendoir-Enclume. E lance l'art de l'arme.
- **Signes de braise.** Maintiens R : le temps ralentit et la pointe incandescente grave un signe dans l'air. Sept signes, sept sorts (couronne de feu, météores, lances d'eau, foudre en chaîne, cloche spectrale, lame de vapeur, maelström), appris en trouvant des pages de psautier.
- **La Rosace.** Un vitrail à composer avec les éclats trouvés en butin : chaque pétale devient une colonne de lumière colorée qui dérive dans l'arène et donne son pouvoir à qui se tient dans son halo.
- **La Trempe, les fêlures, l'éclatement, le contre-coup**, et une descente par effondrement : on brise le sol pour tomber à l'étage suivant (5 strates, 5 gardiens).

## Commandes

| Action | Clavier / souris | Manette |
|---|---|---|
| Se déplacer | Z Q S D / W A S D | stick gauche |
| Taille · Marteau (maintenir = charger) | clic G · clic D | X · Y |
| Esquive (au dernier moment = contre-coup) | Espace | A |
| Trempe | F | B |
| Permuter l'arme | A (AZERTY) / Q (QWERTY) | RT |
| Art de l'arme | E | RB |
| Tracer un signe | maintenir R + souris | LB + stick droit |
| Inventaire · Rosace · Psautier | I · P · G | Select |

## Développement

```bash
npm install
npm run dev      # http://localhost:5173 (ou le port indiqué)
npm run build    # site statique dans dist/
```

- Rendu : three.js r187 (WebGPURenderer, TSL, SSR, GTAO, godrays, bloom), repli WebGL avec `?webgl`.
- Physique des débris : Rapier. Interface : GSAP + Stylus. Build : Vite.
- Modèles générés par scripts Blender (`blender/build_all.py`), compressés avec glTF-Transform (meshopt) ; textures en KTX2 (`scripts/compresser-textures.mjs`).
- Document de game design : [GDD.md](GDD.md).
- La version à télécharger (Windows et Mac, avec lanceurs) se construit dans `livraison/` ; voir [livraison/LISEZMOI.md](livraison/LISEZMOI.md).

Le site est publié automatiquement sur GitHub Pages à chaque push sur `main` (`.github/workflows/pages.yml`).

## Crédits

Textures, ciels HDRI et accessoires : [Poly Haven](https://polyhaven.com) (licence CC0), détail dans `public/assets/CREDITS.md`.
