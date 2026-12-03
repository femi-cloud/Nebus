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

| # | Idée | Critère servi | Serveur (Loan) | Client (moi) | Contrat |
| --- | --- | --- | --- | --- | --- |
| 1 | Répartition des ratés du jour sur Result ("0 raté : 38 %"), barre du joueur en or | Delightful UX, Reddit-y | Compter les ratés par joueur dans `stats:{date}` ou un hash `missdist:{date}` | Fait : petit histogramme | Fait : `ResultResponse.missHistogram?: number[] \| null` (index 0, 1, 2, 3+ ; en %) |
| 2 | Commentaire épinglé chaque jour par l'app : chiffres de la veille (joueurs, temps médian, % sans faute) | Reddit-y, Daily Content | Ajout dans la tâche quotidienne : `submitComment` + `distinguish` / `sticky` (à vérifier) | Rien | Aucun |
| 3 | Mention "Flawless" dans le partage (0 raté, 0 indice) | Reddit-y | Rien | Rien | Modifier `buildShareText` dans `api.ts` (changement de comportement, à valider à deux) |
| 4 | Teaser du lendemain sous le compte à rebours : "Tomorrow: a figure of 6 stars, ★★★☆" | Réengagement | `sky:{d+1}` est déjà pré-généré : en lire `starCount` et `difficulty` | Fait : une ligne sous le compte à rebours de Result | Fait : `ResultResponse.tomorrow?: SkyTeaser \| null` (`{ starCount, difficulty }`) |
| 5 | Atlas personnel : "7 / 15 constellations charted", grille des formes résolues | Daily Content, rétention | Ajouter un set `user:{userId}:atlas` (shapeIds) | Écran ou section atlas | `UserPublic.atlas?: string[]` + liste légère des formes (id, nom, points), à décider |
| 6 | Constellations des joueurs + votes (v2 déjà prévue) | Reddit-y (le plus fort) | Gros chantier | Gros chantier | Contrat v2 à écrire |

## 5. Ordre proposé

1. Prérequis (section 0) et intégration avec le mock retiré.
2. Weekly Cup + histogramme des ratés (1) + commentaire épinglé (2).
3. Flawless (3) et teaser (4), petits et rapides.
4. Atlas (5), puis le bilingue s'il reste du temps.
5. Constellations des joueurs (6) seulement si tout est vert au J8.

## Décisions à prendre ensemble

- On fait la Weekly Cup ? Si oui : la règle de classement ci-dessus convient-elle ?
- Bilingue : oui ou non pour la soumission ?
- Flawless dans `buildShareText` : d'accord pour modifier le helper partagé ?
- Atlas : liste des formes envoyée par le serveur, ou importée côté client depuis `shapes.json` (poids du bundle à mesurer) ?
