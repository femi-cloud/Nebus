# Nebus : récapitulatif pour la soumission

État au 4 déc 2026 (J5) · pour Fèmi (et Loan)

## Les dates à ne pas rater

| Quand                                  | Quoi                                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 8 déc                                  | Premier post public : `SKY_EPOCH`, ce sera « Nebus #1 ». Avant, les numéros sont négatifs : c'est normal |
| 8 déc, 18:00 PT (9 déc, 03:00 à Paris) | Fin des soumissions sur Devpost                                                                          |
| Jusqu'au 16 déc                        | Jugement : le jeu doit tourner seul (post quotidien, streaks, résultats)                                 |

Interdit avant la fin du hackathon : lancer l'App Review ou `devvit publish` (`npm run launch`). Le seul envoi autorisé est `npm run deploy` (upload), et seulement après en avoir parlé à deux.

## 1. Ce qui est fait

### Le jeu, de bout en bout

- Un ciel généré chaque jour à partir de la date, avec une seule solution garantie par un vérificateur. Loan en a testé 1 200 sans échec.
- 15 constellations, 4 niveaux de ciel (40 à 54 étoiles, avec des copies partielles de la figure comme leurres).
- Le post « Nebus #N » est créé seul chaque jour. La tâche tourne toutes les heures pour rattraper un minuit raté, sans créer de doublon.
- Une partie classée par jour et par joueur. Le temps officiel est calculé par le serveur, et un trait renvoyé après une coupure n'est jamais compté deux fois.
- Les 7 routes du contrat v2 sont en place et branchées au client (Loan). 66 tests unitaires passent.

### Côté client et design (Fèmi)

| Écran ou fonction            | Détail                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aperçu dans le feed (splash) | Léger, en SVG, sans canvas. Ciel du jour en fond, carte de la figure, série en cours, nombre de joueurs du jour, bouton adapté à la situation (Start, Resume, See your result, Log in, Archive). Message clair si le post n'a pas de ciel                                                                                                                                       |
| Tutoriel                     | Mini-ciel de 3 étoiles à la première visite, jugé dans le navigateur, jouable sans compte                                                                                                                                                                                                                                                                                       |
| Partie                       | Canvas unique, glisser ou toucher deux étoiles, trait or si juste, pointillés gris si faux. Reprise après rechargement, gestion des coupures réseau                                                                                                                                                                                                                             |
| Aides                        | 2 indices (quart du ciel, puis étoile qui pulse). Le bouton d'indice pulse après 40 s sans progrès. La vignette affiche la figure à sa vraie taille sur le ciel*. Raté tiède en or pâle quand une des deux étoiles est bonne*                                                                                                                                                   |
| Son et vibrations            | Une note par trait, la gamme monte avec la figure, arpège à la fin, vibrations sur mobile. Bouton pour couper, coupé par défaut si le système demande moins d'animations                                                                                                                                                                                                        |
| Fin de partie                | Le reste du ciel s'efface et la constellation s'illumine                                                                                                                                                                                                                                                                                                                        |
| Result                       | La figure se dessine trait par trait, puis le nom et l'anecdote. Badge « Flawless » (0 raté, 0 indice), rang du jour, histogramme des ratés (dès 5 joueurs), série et record, flair, partage en commentaire, bouton Join, Replay, Blitz 90 s, teaser de demain, compte à rebours                                                                                                |
| Ciel réel                    | Sur Result, pour les 15 vraies constellations : meilleur mois (vers 21 h), latitudes où on la voit, repère pour la trouver, et badge or « In season » si on est à un mois près (le mois seul ne dit rien de l'hémisphère : la ligne VISIBLE donne les latitudes). Données dans `shapes.json` et `scripts/build_shapes.py`, source Wikipédia citée dans le README, test unitaire |
| See it tonight               | Sur Result, quand la constellation est de saison : le joueur choisit sa latitude parmi 5 (50°N à 30°S, gardée dans le navigateur, jamais envoyée), et le jeu lui dit vers où se tourner (le soleil couchant comme repère), à combien de poings au-dessus de l'horizon regarder, puis la phrase pour la trouver. Calcul pur `guideFor` dans `src/shared/guide.ts`, testé         |
| Demo Tour (client)           | Sur un post de démo (`SkyResponse.demo`), un tour guidé en 13 étapes pour filmer la vidéo : repères or, bulles, voile léger, bouton Skip tour. Le tour attend les vraies actions et se recale sur l'état réel du run (rechargement, mauvaise action). Testé avec le mock (`?mock=1&demo=1`) à 320 px, 390 px et en desktop. Attend la partie serveur de Loan                    |
| Blitz                        | Practice en 90 s, écran « Time's up »                                                                                                                                                                                                                                                                                                                                           |
| Direction artistique         | Ciel de nuit et un seul accent or. Fredoka pour les titres, Inter pour le texte, mono seulement pour les chiffres. Boutons en relief. Aucun emoji, aucun rouge. Polices servies depuis l'app                                                                                                                                                                                    |
| Accessibilité                | Cibles de 44 px, contraste de 4,5:1, libellés pour lecteur d'écran, réduction des animations respectée                                                                                                                                                                                                                                                                          |

\* La fonction est prête côté client mais attend un champ que le serveur de Loan doit remplir (voir section 2). Sans ce champ, elle ne s'affiche pas et rien ne casse.

### Docs déjà écrits

- `README.md` : présentation du jeu en anglais, prête pour les juges.
- `docs/propositions-v3.md` : toutes les idées d'amélioration, avec leur état côté client et côté serveur.
- `docs/playtest-checklist.md` : les tests à deux comptes, à faire avec Loan.

## 2. Ce qu'il reste à faire

### Loan (serveur)

| #   | Tâche                                                        | Effet si ce n'est pas fait                              |
| --- | ------------------------------------------------------------ | ------------------------------------------------------- |
| A   | Remplir `SegmentResponse.nearMiss`                           | Pas de raté tiède. Le jeu reste dur au départ           |
| B   | Remplir `shape.span`                                         | La vignette ne montre pas la taille réelle de la figure |
| E   | Remplir `SkyResponse.today` (joueurs, temps médian)          | Pas de ligne « X stargazers » dans le feed              |
| D   | Rampe de difficulté sur la semaine (lundi facile)            | Les nouveaux venus peuvent tomber sur un ciel dur       |
| F   | Commentaire épinglé quotidien avec les chiffres de la veille | Moins « Reddit-y »                                      |

### À deux

- **PR du contrat :** les 3 champs optionnels ajoutés aujourd'hui dans `src/shared/` (`nearMiss`, `span`, `today`). Il faut une PR à part, approuvée par les deux.
- **Partage plus visuel (G) :** décider si on modifie `buildShareText` pour ajouter la figure en caractères et « Flawless ».
- **Playtest à deux comptes :** dérouler `docs/playtest-checklist.md`, surtout le partage, le flair, le post de minuit et le nombre de ratés comptés.
- **Mock :** le retirer au J7, une fois le playtest passé.
- **CLAUDE.md :** le rendre neutre (les deux rôles), comme Loan l'a demandé. Pousser `docs/Nebus_cahier_des_charges.md`, auquel il renvoie.
- **README :** si A ou B ne sont pas en place le 8, retirer les phrases « near miss » et « real size » de la section How to play.

## 3. Préparer la soumission

Liste à recouper avec la page Devpost du hackathon : je ne l'ai pas sous les yeux, et c'est elle qui fait foi.

- [ ] Lien vers le post de démo jouable (le « Nebus #1 » du 8 déc) et vers le subreddit.
- [ ] Le subreddit de démo est **public** (r/nebus_sky_dev est privé aujourd'hui) et l'app y est installée avec la dernière version (`npm run deploy`).
- [ ] Lien vers le dépôt GitHub, avec le README à jour.
- [ ] Le 8 : ajouter dans le README, juste sous le titre, la ligne `Play it: [r/<subreddit de démo>](lien) · [today's sky](lien du post)`.
- [ ] Le 8 : si A (raté tiède) ou B (taille réelle) ne sont pas livrés, retirer dans le README la puce « A near miss... » et la phrase « Tapping the figure thumbnail shows it at its real size on the sky ». C'est la première chose qu'un juge testerait.
- [ ] Vidéo de démo (voir le plan plus bas).
- [ ] Texte de présentation en anglais (brouillon plus bas).
- [ ] Captures d'écran : splash dans le feed, partie en cours avec un trait or, écran Result.
- [ ] Vérifier sur mobile et sur ordinateur, connecté et déconnecté.
- [ ] Le post du 9 déc à minuit UTC s'est bien créé seul (preuve que le jeu tourne sans nous).

### Plan de vidéo (environ 60 s)

| Temps   | Image                                                                              | Message                                                   |
| ------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 0-5 s   | Le post dans le feed Reddit, l'aperçu étoilé                                       | A new sky every day, right in your feed                   |
| 5-12 s  | Ouverture, la carte de la figure                                                   | Find today's constellation hidden among the stars         |
| 12-30 s | Un raté gris, puis un raté tiède en or pâle, puis le premier trait or avec sa note | Every miss teaches you something                          |
| 30-40 s | Les traits s'enchaînent, la gamme monte, le ciel s'efface et la figure s'illumine  |                                                           |
| 40-52 s | Result : la figure se dessine, Flawless, rang, histogramme, série                  | One ranked try a day, the whole subreddit on the same sky |
| 52-60 s | Le commentaire partagé sous le post, le teaser de demain                           | Come back tomorrow                                        |

À filmer sur mobile si possible, son activé.

### Brouillon du texte Devpost (anglais)

> **Nebus** is a daily constellation puzzle that lives inside a Reddit post. Every day at midnight UTC a new night sky appears. One constellation hides among its stars, and you trace it with your finger.
>
> **Why it's fun.** The first line is a hunt; every line after is a deduction. Near misses glow pale gold to tell you you're getting warmer. Each right line plays the next note of a rising scale, and the finished figure lights up while the rest of the sky fades away.
>
> **Why it's Reddit.** The whole subreddit plays the same sky. Your first run of the day is ranked; you see how many misses others needed, share a spoiler-free result in the comments, and keep a streak that earns a user flair.
>
> **Daily content that runs itself.** Each sky is generated from the date and checked by a solver, so every puzzle has exactly one solution. A scheduled job posts the new sky every day, with no human in the loop.
>
> **From the game to the real sky.** After the win, real constellations show when and from where they can be seen. When one is in season, a See it tonight guide tells you which way to face and how high to look from your latitude, with no GPS and no compass: just the setting sun and your fist at arm's length.
>
> **What's next.** Today Nebus guides you to tonight's constellation. Next: your own sky journal, with every constellation you have solved and the ones you can go out and see tonight.
>
> **Built with** Devvit Web, React, a single 2D canvas, Hono and Redis.

À adapter selon les champs demandés par Devpost, et selon ce que Loan aura livré (raté tiède, taille réelle).

## 4. Risques à surveiller

- **Difficulté :** le premier trait reste dur tant que A (raté tiède) n'est pas en place côté serveur. C'est la priorité de Loan.
- **Partage en playtest :** le commentaire est publié sous le nom de l'app (u/nebus-sky), sauf pour le propriétaire de l'app. C'est normal avant l'approbation de l'app, mais à expliquer aux juges s'ils le remarquent.
- **Flair :** vérifier que l'app a le droit de poser un flair sur le subreddit de démo.
- **54 étoiles le week-end :** à juger au playtest. On peut redescendre à 50.
- **Jugement jusqu'au 16 déc :** plus de déploiement risqué après le 8 sans playtest complet.
