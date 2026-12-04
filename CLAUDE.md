# CLAUDE.md : Nebus (app Devvit nebus-sky)

Référence complète : `docs/Nebus_cahier_des_charges.md` (v2). En cas de doute, ce doc gagne. Les contrats `src/shared/types.ts` et `src/shared/api.ts` y sont recopiés en entier.

## Le projet en 6 lignes

- Puzzle quotidien dans un post Reddit (Devvit Web, Interactive Posts) : retrouver une constellation cachée dans un ciel généré, puis la tracer au doigt.
- Hackathon : Reddit's Game of the Day (Devpost). Fin de soumission 8 déc 2026 18:00 PT (9 déc 03:00 GMT+1). Jugement jusqu'au 16 déc : le jeu doit tourner seul jusque-là.
- Critères : Delightful UX, Polish, Reddit-y, Daily Content.
- Stack : TypeScript, React + un seul canvas 2D côté client, serveur Devvit Web (`redis`, `reddit`, `context`, `scheduler` depuis `@devvit/web/server`), bundle serveur en CommonJS.
- Langue : jeu, README et soumission en anglais. Code et commentaires en anglais. Conversation avec Femi en français, en la tutoyant.
- Repo : femi-cloud/nebus. Dossier local Windows : `C:\Femi\Hackathon\nebus-sky` (PowerShell).

## Qui possède quoi (ne jamais modifier hors de sa zone)

|          | A : Loan (serveur et contenu)                       | B : Femi (client et design)             |
| -------- | --------------------------------------------------- | --------------------------------------- |
| Dossiers | `src/server/**`, `scripts/**`, `src/shared/data/**` | `src/client/**`, `public/**`            |
| Config   | `devvit.json`                                       | `index.css`, `splash.html`, `game.html` |

Zone commune : `src/shared/types.ts`, `src/shared/api.ts`. Toute modif se fait dans une PR à part, approuvée par les deux. Ajouter un champ optionnel : OK. Renommer, supprimer, changer un sens : accord obligatoire. Si une tâche semble exiger de changer le contrat, s'arrêter et le signaler au lieu de le contourner.

`package.json` : une nouvelle dépendance = une PR qui ne contient que ça.

## Invariants (à vérifier à chaque PR)

1. Le client ne reçoit jamais la solution avant la victoire. Rien dans `SkyPublic` ne la trahit : ids d'étoiles mélangés, magnitudes et scintillement des leurres tirés comme ceux de la forme.
2. Temps officiel = `finishedAt - startedAt`, horodatages serveur. `POST /api/start` au premier contact avec le ciel.
3. Une seule partie classée par (date, utilisateur), et seulement si la date du post est la date UTC du jour. Sinon : practice.
4. `seq` déjà traité : renvoyer la réponse stockée, ne rien recompter.
5. Toute réponse non 2xx = `ApiError` avec le statut de `ERROR_STATUS`. Le client réessaie (3 fois) seulement sur erreur réseau ou 5xx.
6. Coordonnées d'étoiles en unités de ciel 320 × 480. Points de vignette dans le carré unité.
7. `shareText` ne contient ni position, ni quart du ciel, ni id d'étoile.
8. Aucun appel réseau externe (Devvit Rules) : polices et assets servis depuis `public/`.
9. Ne jamais lancer l'App Review ni `devvit publish` avant la fin du hackathon.

## Direction artistique (côté B)

Tokens : Ink #0A0F24, Night #131A36, Edge #232C52, Starlight #EEF0F7, Haze #A3ABC8, Gold #F2C46D, Miss #6B7398. Polices : Fredoka 600 (titres, boutons de marque), Inter 400 à 600 (texte et libellés, en casse normale, sans capitales espacées), JetBrains Mono 500 seulement pour les chiffres qui bougent (chrono, compteurs). Boutons principaux en relief (utilitaire `press`, bord inférieur plus foncé qui s'enfonce à l'appui). Un seul accent (or), ratés jamais rouges, aucun emoji, aucun dégradé de fond, aucun Snoo, icônes au trait 1,8 px. Rayons 20 / 16 / 999 px. Cibles tactiles 44 px, contraste 4,5:1, aria-label sur les boutons icônes, prefers-reduced-motion respecté.

## Commandes

- `npm run dev` : playtest sur son propre subreddit de test.
- `npm run test:unit` : tests du générateur et du vérificateur (test runner de Node).
- Vérif de types : `npx tsc --noEmit`.

## Façon de travailler avec Femi

- Patchs ciblés plutôt que réécrire des fichiers entiers. Un fichier à la fois, testé avant de passer au suivant.
- Pour chaque extrait de code, dire clairement ce qu'il remplace et où, ou ce qu'il ajoute et où. Pas de syntaxe diff +/-, pas d'étiquettes AVANT/APRÈS.
- Direct, sans remplissage. Pas de tirets cadratins ni de flèches dans la prose.
- Git : branches `client/...` (Femi) et `server/...` (Loan), main protégée, une PR par fonctionnalité. Commit seulement quand Femi le demande.

## Où on en est

Mettre à jour cette section à chaque fin de journée.

- 2 déc (J3) : contrats v2 figés (`/api/start`, `/api/join`, `seq`, coordonnées 320 × 480, densité 40 / 45 / 50 / 54). Intégration 1 prévue aujourd'hui : partie jouable de bout en bout sur le vrai serveur.
- 3 déc (J4) : serveur complet (7 routes), client branché sur le vrai serveur, premier playtest.
- 4 déc (J5) : après le playtest, densité ramenée à 34 / 38 / 42 / 46 étoiles (marge des leurres 24, comme la figure), vignette orientée jusqu'au niveau 3. Ajouts : raté tiède (`nearMiss`), taille réelle (`span`, niveaux 1 à 3), joueurs du jour (`today`), commentaire épinglé quotidien, Flawless dans le partage, voile anti-spam, son et vibrations, ciel réel et « See it tonight » sur Result, Demo Tour côté client. Polices : Fredoka, Inter, JetBrains Mono pour les chiffres.
- Prochain jalon : J6 (5 déc) playtest à deux comptes (`docs/playtest-checklist.md`), partie serveur du Demo Tour. État détaillé : `docs/recap-soumission.md`.

## À vérifier dans la doc Devvit Web avant de s'appuyer dessus

- Le cron du scheduler est-il en UTC ? `context.subredditName` est-il défini dans une tâche planifiée ?
- Noms exacts `zRank`, `zCard` du client Redis Devvit.
- Signature de `reddit.setUserFlair`.
- Comportement de `runAs: 'USER'` (commentaire, abonnement) en playtest.
- Passage de `splash.html` (inline dans le feed) à `game.html` (mode étendu) sur mobile.
