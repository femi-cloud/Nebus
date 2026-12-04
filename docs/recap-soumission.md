# Nebus : récapitulatif pour la soumission

État au 4 déc 2026, fin de J5 (code de Fèmi et de Loan fusionné) · pour Fèmi et Loan

## Les dates à ne pas rater

| Quand                                        | Quoi                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Cette nuit, avant 01:00 à Paris (minuit UTC) | Régénérer le ciel de demain avec la nouvelle densité (voir « À faire tout de suite »)                    |
| 8 déc                                        | Premier post public : `SKY_EPOCH`, ce sera « Nebus #1 ». Avant, les numéros sont négatifs : c'est normal |
| 8 déc, 18:00 PT (9 déc, 03:00 à Paris)       | Fin des soumissions sur Devpost                                                                          |
| Jusqu'au 16 déc                              | Jugement : le jeu doit tourner seul (post quotidien, commentaire épinglé, streaks, résultats)            |

Interdit avant la fin du hackathon : lancer l'App Review ou `devvit publish` (`npm run launch`). Le seul envoi autorisé est `npm run deploy` (upload), et seulement après en avoir parlé à deux.

## À faire tout de suite

Le ciel de demain (samedi 5 déc, niveau 4) a été pré-généré avec l'ancienne densité (54 étoiles).

1. Le code de Loan est déjà fusionné sur ta branche (commit `1d765fe`).
2. Relance `npm run dev`.
3. Sur r/nebus_sky_dev, ouvre le menu du subreddit et choisis **« Regenerate tomorrow's sky »**. Le menu doit annoncer **46 étoiles, niveau 4**.

Si ce n'est pas fait avant minuit UTC, le playtest de samedi se fera sur l'ancien réglage.

## 1. Ce qui est fait

Vérifié sur la version fusionnée : type check, lint (0 erreur), **86 tests unitaires** et build passent.

### Serveur et contenu (Loan)

- Un ciel généré chaque jour à partir de la date, avec une seule solution garantie par un vérificateur : 0 échec sur 1 200 ciels, pire cas 177 ms.
- **4 niveaux de ciel : 34 / 38 / 42 / 46 étoiles**, avec 0 à 3 copies partielles de la figure comme leurres. La marge des leurres est de 24 unités, comme celle de la figure. Jusqu'au niveau 3, la vignette est orientée comme la figure dans le ciel. Au niveau 4, elle est dans son sens de référence.
- 15 figures du vrai ciel (12 constellations et 3 astérismes : Big Dipper, Little Dipper, Teapot).
- Le post « Nebus #N » est créé seul chaque jour. La tâche tourne toutes les heures pour rattraper un minuit raté, sans doublon.
- **Commentaire épinglé quotidien** sous le post du jour : « Yesterday on Nebus #N: X stargazers · median m:ss · Y% without a miss », sans le nom de la forme. Pour l'épingler, u/nebus-sky doit être modérateur du subreddit : c'est le cas sur r/nebus_sky_dev, à refaire sur le subreddit de démo.
- Une partie classée par jour et par joueur. Le temps officiel est calculé par le serveur. Un trait renvoyé après une coupure n'est jamais compté deux fois.
- Les 7 routes du contrat sont en place, et le serveur remplit tous les champs optionnels :
  - `nearMiss` : rempli sur les ratés (jamais quelle étoile), y compris dans les réponses rejouées ;
  - `span` : niveaux 1 à 3 ;
  - `today` : nombre de joueurs et temps médian ;
  - `missHistogram`, `tomorrow`, `observe` avec `dec`.
- Flawless dans le texte de partage (`buildShareText`).
- Menu modérateur « Regenerate tomorrow's sky » : il refait le ciel du lendemain avec les réglages actuels, tant qu'il n'a pas de post.

### Client et design (Fèmi)

| Écran ou fonction            | Détail                                                                                                                                                                                                                                                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aperçu dans le feed (splash) | Léger, en SVG, sans canvas. Ciel du jour en fond, carte de la figure avec la difficulté en mots (Gentle, Clear, Hazy, Deep sky), série en cours, « X stargazers solved it · median m:ss » dès 5 joueurs. Bouton adapté à la situation (Start, Resume, See your result, Log in, Archive). Message clair si le post n'a pas de ciel |
| Tutoriel                     | Mini-ciel de 3 étoiles à la première visite, jugé dans le navigateur, jouable sans compte                                                                                                                                                                                                                                         |
| Partie                       | Canvas unique, glisser ou toucher deux étoiles. Trait or si juste, pointillés gris si faux, **or pâle si raté tiède**. Reprise après rechargement, gestion des coupures réseau                                                                                                                                                    |
| Aides                        | 2 indices (quart du ciel, puis étoile qui pulse). Le bouton d'indice pulse après 40 s sans progrès. La vignette se touche : elle affiche la figure en grand et, aux niveaux 1 à 3, son contour à taille réelle sur le ciel                                                                                                        |
| Anti-spam                    | Au 3e raté en moins de 4 s, le ciel se voile 1,5 s avec « Take a breath. Look for the shape first, then trace. ». Sans effet sur le score                                                                                                                                                                                         |
| Son et vibrations            | Une note par trait, la gamme monte avec la figure, arpège à la fin, vibrations sur mobile. Bouton pour couper, coupé par défaut si le système demande moins d'animations                                                                                                                                                          |
| Fin de partie                | Le reste du ciel s'efface et la constellation s'illumine                                                                                                                                                                                                                                                                          |
| Result                       | La figure se dessine trait par trait, puis le nom et l'anecdote. Badge Flawless, rang du jour, histogramme des ratés (dès 5 joueurs), série et record, flair, partage en commentaire, Join (ou « Open r/... to join » quand Reddit refuse), Replay, Blitz 90 s, teaser de demain, compte à rebours                                |
| Ciel réel                    | Pour les 15 figures : meilleur mois (vers 21 h), latitudes où on la voit, repère pour la trouver, badge or « In season » à un mois près                                                                                                                                                                                           |
| See it tonight               | Quand la figure est de saison : le joueur choisit sa latitude parmi 5 (50°N à 30°S, gardée dans le navigateur, jamais envoyée). Le jeu lui dit vers où se tourner (le soleil couchant comme repère), à combien de poings au-dessus de l'horizon regarder, puis la phrase pour la trouver                                          |
| Demo Tour                    | Sur un post de démo uniquement : tour guidé en 13 étapes pour filmer la vidéo (repères or, bulles, bouton Skip tour). Le tour attend les vraies actions et se recale sur l'état réel. Testé avec le mock dans Chrome à 320 px, 390 px et en desktop. **Attend la partie serveur** (section 2)                                     |
| Blitz                        | Practice en 90 s, écran « Time's up »                                                                                                                                                                                                                                                                                             |
| Direction artistique         | Ciel de nuit, un seul accent or. Fredoka pour les titres, Inter pour le texte, mono seulement pour les chiffres et les libellés du ciel réel. Boutons en relief. Aucun emoji, aucun rouge. Polices servies depuis l'app                                                                                                           |
| Accessibilité                | Cibles de 44 px, contraste de 4,5:1, libellés pour lecteur d'écran, réduction des animations respectée                                                                                                                                                                                                                            |

### Docs

- `README.md` : présentation en anglais pour les juges. Toutes les fonctions qu'il décrit sont maintenant livrées.
- `docs/propositions-v3.md` : les idées et les décisions prises à deux.
- `docs/playtest-checklist.md` : les tests à deux comptes.

### Tester sans Reddit

Lancer `npm run build`, servir `dist/client` avec un serveur de fichiers statiques, puis ouvrir `game.html?mock=1`. Le plugin Devvit pour Vite refuse `vite` en dev et en preview. Drapeaux utiles :

- `?mockreset` : repartir de zéro ;
- `?demo=1` : post de démo avec le Demo Tour ;
- `?mockseason` : figure de saison ;
- `?mockguest` : déconnecté ;
- `?mockarchive` : ciel d'archive ;
- `?mockflaky` : réseau instable.

## 2. Ce qu'il reste à faire

### Loan : la partie serveur du Demo Tour

- Menu modérateur « Post a Nebus demo sky », qui pose `sky:post:{postId}` et `demo:post:{postId}`.
- Une forme de 5 à 7 étoiles pour ce post. Si le ciel du jour est plus grand, prendre le premier ciel futur qui convient.
- Sur un post de démo, `/api/sky` renvoie `isToday: false` et `demo: { solution }`. `/api/start` en classé renvoie `NOT_TODAY`.
- Pas de stats ni de commentaire épinglé pour un post de démo.
- Test unitaire : un post normal ne renvoie jamais `demo`.
- En option, pour la vidéo : renvoyer `rank`, `missHistogram` et la série du jour sur le Result d'un post de démo. Sans ça, l'étape 10 affiche seulement « Demo sky: not ranked ».

### À deux

- **Playtest de samedi** (`docs/playtest-checklist.md`) :
  - mode avion en partie classée ;
  - post de la veille en archive ;
  - post de minuit et commentaire épinglé ;
  - ciel de 46 étoiles : est-ce qu'on spamme encore ? ;
  - streak à 2 ;
  - tutoriel avec un 3e compte ;
  - Join sur Android (compte non propriétaire) ;
  - son et vibrations sur mobile.
- **Subreddit de démo :** le rendre public (r/nebus_sky_dev est privé), y installer la dernière version (`npm run deploy`), et faire de u/nebus-sky un modérateur, pour qu'il puisse épingler et poser les flairs.
- **CLAUDE.md :** le rendre neutre (les deux rôles), comme Loan l'a demandé. Pousser `docs/Nebus_cahier_des_charges.md`, auquel il renvoie.
- **Mock :** le garder. Il ne se charge que hors de Reddit (fichier séparé), et c'est lui qui permet de tester le Demo Tour en local.

### Décidé, pas fait

- Leurres plus pâles au niveau 1 : non (invariant 1). La baisse de densité et le raté tiède suffisent, à confirmer au playtest.
- Weekly Cup : seulement s'il reste du temps dimanche.
- Bilingue, atlas, constellations des joueurs, figure dessinée en caractères dans le partage : après la soumission.

## 3. Préparer la soumission

Liste à recouper avec la page Devpost du hackathon : c'est elle qui fait foi.

- [ ] Le subreddit de démo est public, à jour, et u/nebus-sky y est modérateur.
- [ ] Le 8 : ajouter dans le README, juste sous le titre, la ligne `Play it: [r/<subreddit de démo>](lien) · [today's sky](lien du post)`.
- [ ] Lien vers le dépôt GitHub, avec le README à jour.
- [ ] Vidéo de démo, filmée avec le Demo Tour (plan plus bas).
- [ ] Texte de présentation en anglais (brouillon plus bas).
- [ ] Captures d'écran : splash dans le feed, partie avec un trait or et un raté tiède, Result avec « See it tonight ».
- [ ] Vérifier sur mobile et sur ordinateur, connecté et déconnecté.
- [ ] Le post du 9 déc à minuit UTC s'est bien créé seul, avec son commentaire épinglé (preuve que le jeu tourne sans nous).
- [ ] Après le tournage : supprimer le post de démo.

### Tournage

- Créer le post de démo avec le menu modérateur, juste avant de filmer.
- Téléphone en Ne pas déranger, son activé, luminosité au maximum.
- Enregistreur d'écran du téléphone, dans l'appli Reddit. Commencer dans le feed, sur le post.
- Suivre le Demo Tour : il indique quoi toucher à chaque étape. Viser moins de 60 s.

### Plan de vidéo (environ 55 s, calé sur le Demo Tour)

| Temps   | Étapes du tour | Image                                                                                | Message                                                   |
| ------- | -------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| 0-6 s   | 1-2            | Le post dans le feed, l'aperçu étoilé, la carte de la figure                         | A new sky every day, right in your feed                   |
| 6-10 s  | 3              | Le jeu s'ouvre, la vignette de la figure                                             | Find today's constellation hidden among the stars         |
| 10-22 s | 4-6            | Un raté gris, puis un raté tiède en or pâle, puis l'indice                           | Every miss teaches you something                          |
| 22-36 s | 7-9            | Les traits or s'enchaînent, la gamme monte, le ciel s'efface et la figure s'illumine |                                                           |
| 36-46 s | 10-11          | Result : la figure se dessine, puis « See it tonight »                               | Now find it in the real sky                               |
| 46-55 s | 12-13          | Share, puis le teaser de demain                                                      | One sky a day for the whole subreddit. Come back tomorrow |

### Brouillon du texte Devpost (anglais)

> **Nebus** is a daily constellation puzzle that lives inside a Reddit post. Every day at midnight UTC a new night sky appears. One constellation hides among its stars, and you trace it with your finger.
>
> **Why it's fun.** The first line is a hunt; every line after is a deduction. Near misses glow pale gold to tell you you're getting warmer, and tapping the figure shows its real size on the sky. Each right line plays the next note of a rising scale, and the finished figure lights up while the rest of the sky fades away.
>
> **Why it's Reddit.** The whole subreddit plays the same sky. Your first run of the day is ranked: you see how many misses others needed, share a spoiler-free result in the comments (with a Flawless mark when you made no miss and took no hint), and keep a streak that earns a user flair. Every day the app pins yesterday's numbers under the new post.
>
> **Daily content that runs itself.** Each sky is generated from the date and checked by a solver, so every puzzle has exactly one solution. A scheduled job posts the new sky and its digest every day, with no human in the loop.
>
> **From the game to the real sky.** After the win, each figure shows when and from where it can be seen. When it is in season, a See it tonight guide tells you which way to face and how high to look from your latitude, with no GPS and no compass: just the setting sun and your fist at arm's length.
>
> **What's next.** Today Nebus guides you to tonight's constellation. Next: your own sky journal, with every constellation you have solved and the ones you can go out and see tonight.
>
> **Built with** Devvit Web, React, a single 2D canvas, Hono and Redis.

## 4. Risques à surveiller

- **Ciel de demain :** s'il n'est pas régénéré avant minuit UTC, samedi tourne avec l'ancienne densité (54 étoiles).
- **Difficulté :** à rejuger au playtest de samedi avec 46 étoiles, le raté tiède et la taille réelle. Le voile anti-spam se règle dans `src/client/lib/theme.ts`.
- **Partage et Join pour les juges :** avant l'approbation de l'app, le commentaire part au nom de u/nebus-sky, et Join renvoie vers la page du subreddit. C'est normal, à expliquer si un juge le remarque.
- **Épinglage et flair :** ils demandent que u/nebus-sky soit modérateur du subreddit de démo.
- **Cache :** les fichiers du client gardent le même nom d'une version à l'autre. Après un déploiement, recharger avec Ctrl+Maj+R avant de juger un affichage.
- **Jugement jusqu'au 16 déc :** plus de déploiement risqué après le 8 sans playtest complet.
