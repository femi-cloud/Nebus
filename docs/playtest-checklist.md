# Nebus : playtest à deux comptes

Fèmi + Loan · à faire ensemble sur r/nebus_sky_dev

But : vérifier sur le vrai Reddit tout ce que les tests unitaires ne voient pas. On coche au fur et à mesure. Un test raté = une ligne dans "Problèmes trouvés" en bas, avec qui corrige.

## Préparation

- **Comptes :** A = le propriétaire de l'app (celui qui a fait `devvit upload`), B = un compte qui n'a jamais ouvert Nebus. Noter qui est qui : en playtest, les actions "au nom du joueur" ne se comportent pas pareil pour les deux (voir section 5).
- **Appareils :** un ordinateur (Chrome) et un téléphone (appli Reddit). Les deux comptes doivent passer au moins une fois sur mobile.
- **Build :** `npm run dev` tourne chez celui qui héberge le playtest. Recharger la page après chaque fin d'upload.
- **Post :** menu du subreddit, "Post today's Nebus sky". Supprimer les vieux posts sans ciel.
- **Logs :** garder le terminal du playtest ouvert pour lire les `console.error` du serveur.

## 1. Feed et ouverture

| #   | Test                                              | Attendu                                                                               | A   | B   |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------- | --- | --- |
| 1.1 | Voir le post dans le feed sans l'ouvrir           | Titre "Nebus #N", aperçu étoilé discret, carte de la figure, bouton "Start observing" |     |     |
| 1.2 | Même chose déconnecté (fenêtre privée)            | Bouton "Log in to play", ouvre la connexion Reddit                                    |     |     |
| 1.3 | Cliquer "Start observing" sur mobile              | Passage en mode étendu (game.html), pas d'écran blanc                                 |     |     |
| 1.4 | Ouvrir un vieux post sans ciel (s'il en reste un) | "No sky is linked to this post." + "Try again", pas de cadre vide                     |     |     |

## 2. Tutoriel (compte B seulement)

| #   | Test                      | Attendu                                                          | B   |
| --- | ------------------------- | ---------------------------------------------------------------- | --- |
| 2.1 | Première ouverture du jeu | Mini-ciel "First light", anneau guide sur l'étoile à relier      |     |
| 2.2 | Tracer un mauvais trait   | Pointillés qui s'effacent, aucun appel réseau, aucun raté compté |     |
| 2.3 | Finir le tutoriel         | Passage au vrai ciel du jour, chrono pas encore lancé            |     |
| 2.4 | Recharger                 | Le tutoriel ne revient pas                                       |     |

## 3. Partie classée

| #    | Test                                                             | Attendu                                                                                 | A   | B   |
| ---- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --- | --- |
| 3.1  | Premier trait                                                    | Le chrono démarre (`POST /api/start`)                                                   |     |     |
| 3.2  | Trait juste                                                      | Ligne or, barre de progression +1                                                       |     |     |
| 3.3  | Trait faux                                                       | Pointillés gris qui s'effacent, compteur de ratés +1 (et seulement +1)                  |     |     |
| 3.4  | Tap-tap (toucher une étoile puis une autre)                      | Même résultat qu'un glisser                                                             |     |     |
| 3.5  | Compter ses ratés à la main pendant une partie                   | Le total affiché sur Result est le même. À vérifier : une partie test a fini à 21 ratés |     |     |
| 3.6  | Indice 1 puis indice 2                                           | Quart du ciel surligné, puis une étoile qui pulse. Compteur d'indices à jour            |     |     |
| 3.7  | Recharger en pleine partie                                       | Reprise avec les mêmes traits, le même chrono, les mêmes ratés                          |     |     |
| 3.8  | Couper le réseau (mode avion) pendant un trait, puis le remettre | "Connection lost", puis le trait part une seule fois. Aucun raté en double              |     |     |
| 3.9  | Dernier trait                                                    | Animation finale, puis écran Result                                                     |     |     |
| 3.10 | Rouvrir le post après la victoire                                | Ouvre directement sur Result, "See your result" dans le feed                            |     |     |
| 3.11 | Temps officiel                                                   | Le temps de Result = fin moins début côté serveur, pas le chrono local                  |     |     |

## 4. Écran Result

| #   | Test                               | Attendu                                                                                                                        | A   | B   |
| --- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --- | --- |
| 4.1 | Figure résolue, nom, fait éducatif | Affichés, figure dessinée en or                                                                                                |     |     |
| 4.2 | Rang                               | 1er joueur : "You are among the first stargazers today". 2e joueur : "Ahead of X%" cohérent avec les deux scores               |     |     |
| 4.3 | Histogramme des ratés              | Masqué sous 5 joueurs classés. Pour le tester, baisser temporairement le seuil `MIN_HISTOGRAM_PLAYERS` de `ResultCard.tsx` à 1 |     |     |
| 4.4 | Teaser du lendemain                | "Tomorrow: a figure of N stars" + barres, ou rien si le ciel de demain n'existe pas                                            |     |     |
| 4.5 | Compte à rebours                   | Arrive à 0 à minuit UTC (1 h du matin à Paris)                                                                                 |     |     |

## 5. Actions Reddit (partage, abonnement, flair)

En playtest, l'app n'est pas approuvée : un `runAs: 'USER'` fait par un autre compte que le propriétaire de l'app est publié **au nom du compte de l'app (u/nebus-sky)**, pas du joueur. Seul le propriétaire voit l'action à son nom. Après l'approbation de l'app, tout le monde agit à son propre nom. Le client appelle maintenant `canRunAsUser` au clic, ce qui peut afficher une demande d'autorisation Reddit.

| #   | Test                                                      | Attendu                                                                                                                                           | A   | B   |
| --- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --- | --- |
| 5.1 | "Share result in comments"                                | Demande d'autorisation éventuelle, toast, bouton remplacé par "Shared in the comments" avec une coche                                             |     |     |
| 5.2 | Fermer le jeu, recharger le post, ouvrir les commentaires | Le commentaire est là. A : à son nom. B : au nom de u/nebus-sky. Vérifier aussi la file de modération et le spam (subreddit privé, comptes neufs) |     |     |
| 5.3 | Contenu du commentaire                                    | Ni position, ni quart du ciel, ni id d'étoile (invariant 7)                                                                                       |     |     |
| 5.4 | Rouvrir Result et retenter                                | Pas de second commentaire (`ALREADY_SHARED`)                                                                                                      |     |     |
| 5.5 | Refuser l'autorisation                                    | Message "Allow Nebus to comment for you, then share again.", aucun commentaire                                                                    |     |     |
| 5.6 | "Join for tomorrow's sky"                                 | Abonnement visible sur le subreddit, le bouton disparaît, et ne revient pas au rechargement                                                       |     |     |
| 5.7 | Flair au palier 3 jours                                   | Voir section 7. L'app a-t-elle le droit de poser un flair sur le sub de test ? Si Reddit refuse, `flair` vaut null et rien ne casse               |     |     |

## 6. Practice et Blitz

| #   | Test                                             | Attendu                                                                     | A   | B   |
| --- | ------------------------------------------------ | --------------------------------------------------------------------------- | --- | --- |
| 6.1 | Replay après la victoire                         | Partie practice, bandeau "Practice · not ranked", score et streak inchangés |     |     |
| 6.2 | Blitz 90 s, gagné                                | Result "Blitz cleared"                                                      |     |     |
| 6.3 | Blitz 90 s, laissé filer                         | Écran "Time's up" avec le nombre de lignes trouvées                         |     |     |
| 6.4 | Practice avant la victoire classée (appel forcé) | `NOT_FINISHED`, le client recharge et repart en classé                      |     |     |
| 6.5 | Ciel d'archive (post de la veille)               | "Play archive sky", practice seulement, aucun classement                    |     |     |

## 7. Jours suivants (tâche planifiée)

À vérifier sur 2 ou 3 jours, chacun de son côté, puis noter l'heure.

| #   | Test           | Attendu                                                                    | OK  |
| --- | -------------- | -------------------------------------------------------------------------- | --- |
| 7.1 | Minuit UTC     | Nouveau post "Nebus #N+1" créé seul, une seule fois                        |     |
| 7.2 | Si minuit rate | La tâche horaire rattrape, sans doublon                                    |     |
| 7.3 | Streak         | Jour 2 joué : streak 2. Un jour sauté : retour à 1. Best conservé          |     |
| 7.4 | Teaser         | La taille et la difficulté annoncées la veille sont celles du ciel du jour |     |
| 7.5 | Flair          | Posé au 3e jour d'affilée, jamais retiré ni redonné                        |     |

## 8. Confort et accessibilité

| #   | Test                                        | Attendu                                                    | OK  |
| --- | ------------------------------------------- | ---------------------------------------------------------- | --- |
| 8.1 | Ciel de 46 étoiles (niveau 4)               | Lisible, et on ne spamme plus pour trouver la forme        |     |
| 8.2 | Étoiles près du bord (marge de 24 unités)   | Faciles à toucher au doigt sur mobile                      |     |
| 8.3 | Réduire les animations (réglage du système) | Pas de scintillement ni de pulsation, le jeu reste jouable |     |
| 8.4 | Lecteur d'écran sur Result                  | Les boutons et l'histogramme sont annoncés                 |     |
| 8.5 | Petit téléphone (largeur 360 px)            | Rien ne déborde, cibles d'au moins 44 px                   |     |

## Problèmes trouvés

| # test | Ce qui se passe | Qui corrige | Fait |
| ------ | --------------- | ----------- | ---- |
|        |                 |             |      |
