# Nebus : propositions après le scaffold client

3 déc 2026 · Fèmi → Loan · à discuter à l'intégration 2

But : rendre le jeu plus compétitif et plus "Reddit-y" sans casser le MVP. Chaque proposition dit ce qui est déjà fait côté client, ce qu'il faut côté serveur, et ce que ça change dans le contrat. Rien n'a été modifié dans `src/server/` ni dans `src/shared/`.

## 0. Prérequis (avant tout le reste)

Le client est prêt pour le contrat v2 et tourne pour l'instant sur le mock (`src/client/lib/mock.ts`). Pour brancher le vrai serveur, il manque :

- **Serveur aligné sur le contrat v2.** `npm run test:types` échoue sur `src/server/core/sky.ts` et `src/server/routes/api.ts` (anciens champs `type: 'error'`, `loggedIn`, `status: 'new'`...).
- **devvit.json** : ajouter le bloc `permissions` (redis, `asUser: ["SUBMIT_COMMENT", "SUBSCRIBE_TO_SUBREDDIT"]`). L'endpoint du menu est `/internal/menu/post-create`, le contrat dit `/internal/menu/create-post` : choisir l'un et aligner `INTERNAL` dans `api.ts`.

Tant que ces deux points ne sont pas faits, les propositions ci-dessous attendent.

## 1. Déjà fait côté client, rien à faire côté serveur

**Ciel tutoriel (première visite).** Un mini-ciel de 8 étoiles avec une figure de 3 étoiles, jugé en local, sans appel serveur ni score. Il s'affiche si `user.seenTutorial === false`, s'il n'y a pas de partie en cours et si le navigateur ne l'a pas déjà vu. Il est jouable même déconnecté, ce qui aide les juges qui arrivent sans compte. Le serveur continue de passer `seenTutorial` à vrai au premier segment valide du vrai ciel.

**Mode Blitz (practice, 90 s).** Bouton "Blitz 90 s" sur l'écran Result. C'est une partie practice normale côté serveur (`POST /api/start` avec `mode: 'practice'`) : le client applique seul la limite de 90 s à partir de `startedAt`. Temps écoulé : écran "Time's up" avec le nombre de lignes trouvées. Jamais en partie classée, aucun effet sur score, streak ou stats.

Point à vérifier ensemble : une partie practice abandonnée reste en `status: 'playing'` dans Redis. Ce n'est pas gênant, puisque `POST /api/start` en practice l'écrase, mais il faut le savoir.

## 2. Weekly Cup (tournoi asynchrone)

Le tournoi en direct (tout le monde en même temps) ne marche pas ici : les juges jouent seuls à des heures différentes, et le cahier des charges exclut le temps réel. La Weekly Cup garde la compétition, la fenêtre qui se ferme et un gagnant, sans exiger que les joueurs soient là ensemble.

**Règle :** les 7 ciels du lundi au dimanche (UTC) forment une manche. Classement : d'abord le nombre de ciels classés résolus dans la semaine (plus c'est mieux), puis la somme des `compositeScore` (moins c'est mieux). Fermeture le dimanche à 23:59 UTC.

> Attention : additionner seulement les `compositeScore` favoriserait ceux qui ont joué moins de jours. D'où le critère "jours résolus" en premier.

**Côté serveur (Loan) :**

- Redis : `cup:{weekKey}` en sorted set, avec `weekKey` = date du lundi. Score proposé : `(7 - joursRésolus) * 1e9 + sommeComposite`, classé par ordre croissant. Plus un hash `cup:{weekKey}:days` (userId → nombre de jours) pour recalculer.
- À chaque victoire classée : mise à jour de `cup:{weekKey}` (mêmes appels que `stats:{date}`).
- Nouvelle tâche planifiée hebdomadaire (`"cron": "5 0 * * 1"`), idempotente : elle publie un post "Weekly Cup #N : podium" (top 3 et nombre de participants) et pose le flair "Star of the Week" au premier, sans écraser un flair existant.

**Contrat (champ optionnel, donc PR normale) :**

```ts
// src/shared/api.ts, dans ResultResponse
/** Weekly Cup standing after this win. Null in practice. */
cup?: { week: DateKey; rank: number; players: number; daysSolved: number; endsAt: number } | null;
```

**Côté client (moi) :** une ligne sur Result ("Weekly Cup: 12th of 340 · 4/7 skies") et un compte à rebours "Cup ends in 2d 14h".

## 3. Bilingue français / anglais

L'anglais reste la langue par défaut (tous les supports Devpost doivent être en anglais).

- **Client (moi) :** dictionnaire `en` / `fr` d'environ 60 textes, langue choisie avec `navigator.language`.
- **Serveur (Loan) :** Devvit transmet la langue du joueur dans l'en-tête `devvit-accept-language` (défini dans `@devvit/shared-types`, à vérifier en pratique dans Hono avec `c.req.header(...)`). Le serveur renvoie dans la langue du joueur : nom de la forme, `fact`, flair, messages d'erreur. Aucun champ renommé dans le contrat.
- **Données :** ajouter `nameFr` et `factFr` dans `shapes.json` (Grande Casserole, Cassiopée, Croix du Sud...).
- **Texte de partage :** on le garde en anglais, pour que les commentaires restent lisibles par tous.

Priorité basse : à faire au J7 seulement si tout le reste est vert.

## 4. Autres idées, classées par rapport qualité / coût

| #   | Idée                                                                                                    | Critère servi            | Serveur (Loan)                                                                            | Client (moi)                                        | Contrat                                                                                |
| --- | ------------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | Répartition des ratés du jour sur Result ("0 raté : 38 %"), barre du joueur en or                       | Delightful UX, Reddit-y  | Compter les ratés par joueur dans `stats:{date}` ou un hash `missdist:{date}`             | Fait : petit histogramme                            | Fait : `ResultResponse.missHistogram?: number[] \| null` (index 0, 1, 2, 3+ ; en %)    |
| 2   | Commentaire épinglé chaque jour par l'app : chiffres de la veille (joueurs, temps médian, % sans faute) | Reddit-y, Daily Content  | Ajout dans la tâche quotidienne : `submitComment` + `distinguish` / `sticky` (à vérifier) | Rien                                                | Aucun                                                                                  |
| 3   | Mention "Flawless" dans le partage (0 raté, 0 indice)                                                   | Reddit-y                 | Rien                                                                                      | Rien                                                | Modifier `buildShareText` dans `api.ts` (changement de comportement, à valider à deux) |
| 4   | Teaser du lendemain sous le compte à rebours : "Tomorrow: a figure of 6 stars, ★★★☆"                    | Réengagement             | `sky:{d+1}` est déjà pré-généré : en lire `starCount` et `difficulty`                     | Fait : une ligne sous le compte à rebours de Result | Fait : `ResultResponse.tomorrow?: SkyTeaser \| null` (`{ starCount, difficulty }`)     |
| 5   | Atlas personnel : "7 / 15 constellations charted", grille des formes résolues                           | Daily Content, rétention | Ajouter un set `user:{userId}:atlas` (shapeIds)                                           | Écran ou section atlas                              | `UserPublic.atlas?: string[]` + liste légère des formes (id, nom, points), à décider   |
| 6   | Constellations des joueurs + votes (v2 déjà prévue)                                                     | Reddit-y (le plus fort)  | Gros chantier                                                                             | Gros chantier                                       | Contrat v2 à écrire                                                                    |

## 5. Ordre proposé

1. Prérequis (section 0) et intégration avec le mock retiré.
2. Weekly Cup + histogramme des ratés (1) + commentaire épinglé (2).
3. Flawless (3) et teaser (4), petits et rapides.
4. Atlas (5), puis le bilingue s'il reste du temps.
5. Constellations des joueurs (6) seulement si tout est vert au J8.

## 6. Après le premier playtest (4 déc) : difficulté et plaisir de jeu

Constat : le premier trait est très dur à trouver. Au départ, le joueur cherche à l'aveugle parmi environ 1 000 paires d'étoiles, et un raté ne lui apprend rien. Une fois le premier trait trouvé, le reste se déduit et devient agréable. Les ajouts ci-dessous rendent ce début moins aveugle sans retirer le défi.

**Partage :** la partie client est faite par Fèmi, la partie serveur revient à Loan. Les 3 champs de contrat sont déjà ajoutés dans `src/shared/` (tous optionnels : le client marche sans eux), à valider dans une PR à part.

| #   | Ajout                                                                                                                                                                                                | Critère servi                       | Serveur                                                                                                                       | Client                                                                                              | Contrat (champ optionnel)                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A   | **Raté "tiède"** : trait faux dont une des deux étoiles appartient à la figure, qui s'efface en or pâle au lieu du gris (principe de la case jaune de Wordle)                                        | Delightful UX                       | Dans `playSegment`, si le trait est faux : `nearMiss = solution touche a ou b`. Stocké avec la réponse du `seq` (invariant 4) | Nouvel état de raté dans `drawSky` (or pâle, même fondu de 600 ms) + texte du lecteur d'écran       | `SegmentResponse.nearMiss?: boolean`                                                                                          |
| B   | **Échelle de la figure** : bouton "œil" maintenu qui affiche, en transparence et au centre du ciel, le contour de la figure à sa vraie taille                                                        | Delightful UX                       | Taille de la figure en unités de ciel (le plus grand côté du rectangle qui l'entoure)                                         | Contour dans `drawSky` à partir de `shape.points` × `span`, bouton icône de 44 px avec `aria-label` | `ShapePreview.span?: number`, à n'envoyer que les jours faciles si besoin                                                     |
| C   | **Coup de pouce automatique** : après 40 s sans trait juste, le bouton d'indice pulse et le texte devient "Stuck? Light up a quarter of the sky". L'indice reste payant                              | Delightful UX                       | Rien                                                                                                                          | Minuteur dans `useSky`, pulsation coupée si moins d'animations                                      | Aucun                                                                                                                         |
| D   | **Rampe sur la semaine** : lundi vraiment facile (40 étoiles, figure dans le sens de la vignette, peu de leurres brillants), puis la difficulté monte jusqu'au dimanche                              | Daily Content, accueil des nouveaux | Réglages du générateur par jour de la semaine (`params.ts`)                                                                   | "Monday: gentle sky" sur le splash                                                                  | Aucun (`difficulty` existe déjà)                                                                                              |
| E   | **Preuve sociale dans le feed** : "143 stargazers · median 2:41" sur le splash                                                                                                                       | Reddit-y                            | Lecture de `stats:{date}` (nombre de joueurs, temps médian) dans `GET /api/sky`                                               | Une ligne sur le splash, masquée sous 5 joueurs                                                     | `SkyResponse.today?: { players: number; medianMs: number \| null }`                                                           |
| F   | **Commentaire épinglé quotidien** (idée 2 de la section 4, validée par Loan)                                                                                                                         | Reddit-y, Daily Content             | Dans la tâche quotidienne : chiffres de la veille, `submitComment` puis épinglage (à vérifier dans la doc)                    | Rien                                                                                                | Aucun                                                                                                                         |
| G   | **Partage plus visuel** : figure dessinée en caractères (sans emoji) + "0 miss · 1:12 · Flawless" (reprend l'idée 3)                                                                                 | Reddit-y                            | Rien                                                                                                                          | Rien                                                                                                | Modifier `buildShareText` (changement de comportement : à valider avec Loan). Invariant 7 toujours respecté : aucune position |
| H   | **Son et vibration** : note douce à chaque trait juste (gamme pentatonique montante), accord final, vibration de 12 ms sur mobile. Bouton pour couper le son, coupé par défaut si moins d'animations | Delightful UX, Polish               | Rien                                                                                                                          | Web Audio généré dans le code (aucun fichier, aucun appel externe), `navigator.vibrate`             | Aucun                                                                                                                         |
| I   | **Fin plus mémorable** : le ciel s'assombrit, la constellation s'illumine, puis le nom et l'anecdote apparaissent comme sur une carte du ciel ancienne                                               | Polish                              | Rien                                                                                                                          | Animation de fin dans `drawSky` + `ResultCard`                                                      | Aucun                                                                                                                         |

**État au 4 déc (fin de journée) :**

| #   | Client (Fèmi)                                                                                                                                                | Serveur (Loan)                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| A   | Fait : raté tiède en or pâle (1,2 s), son grave discret, message "Close: one of those two stars is in the figure"                                            | À faire : remplir `nearMiss` dans `playSegment`                                                     |
| B   | Fait : la vignette de la barre du haut devient un bouton, qui affiche le contour à vraie taille pendant 2,6 s (tap, plus fiable qu'un appui long sur mobile) | À faire : remplir `shape.span`                                                                      |
| C   | Fait : le bouton d'indice pulse en or après 40 s sans progrès, avec "Stuck? A hint lights up a quarter of the sky"                                           | Rien                                                                                                |
| D   | Fait : un mot par difficulté sur la carte cible (Gentle, Clear, Hazy, Deep sky)                                                                              | À faire : rampe de difficulté par jour dans le générateur                                           |
| E   | Fait : "37 stargazers solved it · median 2:41" sur le splash, masqué sous 5 joueurs                                                                          | À faire : remplir `SkyResponse.today`                                                               |
| F   | Rien                                                                                                                                                         | À faire                                                                                             |
| G   | Rien                                                                                                                                                         | À décider à deux (`buildShareText`). En attendant, Result affiche un badge "Flawless" (client seul) |
| H   | Fait : note pentatonique par trait, arpège final, vibrations, bouton son à côté de la barre de progression, réglage gardé dans le navigateur                 | Rien                                                                                                |
| I   | Fait : le reste du ciel s'efface à 30 %, la figure s'illumine, puis sur Result la figure se dessine trait par trait avant le nom et l'anecdote               | Rien                                                                                                |

Contrat ajouté : `SegmentResponse.nearMiss?: boolean`, `ShapePreview.span?: number` (dans `types.ts`), `SkyResponse.today?: DayPulse | null` avec `DayPulse = { players: number; medianMs: number | null }`.

**Ordre :**

1. J5 (4 déc) : C et H (client seul), puis A et D.
2. J6 : B, E, F.
3. J7 : G, I, puis le playtest à deux avec `docs/playtest-checklist.md`.
4. J8 : gel du code, vidéo et texte de soumission.

Si on ne garde que deux ajouts : A (la difficulté baisse sans perdre le défi) et H (chaque trait fait plaisir).

## Décisions (prises le 4 déc)

| Sujet                                         | Décision                                                                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Weekly Cup                                    | Seulement s'il reste du temps dimanche. La règle de classement de la section 2 est validée                                                     |
| Bilingue                                      | Non avant la soumission                                                                                                                        |
| Atlas                                         | Non avant la soumission                                                                                                                        |
| Constellations des joueurs                    | Non avant la soumission                                                                                                                        |
| Flawless dans `buildShareText`                | Oui, via une petite PR commune proposée par Loan. Le dessin de la figure en caractères viendra plus tard, s'il reste du temps                  |
| A, B, D, E, F côté serveur                    | Oui, pris par Loan                                                                                                                             |
| `nearMiss`                                    | Oui                                                                                                                                            |
| D, densité                                    | 34 / 38 / 42 / 46 étoiles, vignette orientée comme dans le ciel jusqu'au niveau 3                                                              |
| B, `span`                                     | Envoyé aux niveaux 1 à 3, pas au niveau 4. Le client le gère : sans `span`, la vignette s'agrandit quand même, sans le contour à taille réelle |
| +5 s par raté                                 | Abandonné : le classement trie déjà d'abord par nombre de ratés                                                                                |
| Indice gratuit ou forme révélée après X ratés | Non : ça récompenserait le spam                                                                                                                |
| Voile anti-spam (client)                      | Fait                                                                                                                                           |

**Point ouvert : leurres plus pâles au niveau 1.** C'est contraire à l'invariant 1 du CLAUDE.md (« magnitudes et scintillement des leurres tirés comme ceux de la forme »). Avec des leurres plus pâles, il suffit de relier les étoiles les plus brillantes : le niveau 1 se résout sans chercher la forme, et un script peut lire la solution dans `SkyPublic`. Deux options :

1. Ne pas le faire. Le niveau 1 est déjà plus facile avec 34 étoiles, aucune copie partielle de la figure, la vignette orientée, `span` et `nearMiss`.
2. Le faire en connaissance de cause, et modifier l'invariant 1 dans le CLAUDE.md pour l'écrire noir sur blanc (« sauf au niveau 1 »).

Recommandation : option 1, puis rejuger au playtest avec les nouveaux réglages.
