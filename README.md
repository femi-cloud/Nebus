<a href="https://www.reddit.com/r/Nebus/"><img src="docs/readme/hero.png" alt="Nebus, a daily constellation puzzle inside a Reddit post. Click to play on r/Nebus." width="100%"></a>

# Nebus

**A daily constellation puzzle that lives inside a Reddit post.** Play it on **[r/Nebus](https://www.reddit.com/r/Nebus/)**.

Every day at midnight UTC, a new night sky appears on the subreddit. Somewhere among its stars hides one constellation. Find it, then trace its lines with your finger. Everyone gets the same sky, everyone gets one ranked try, and the comments become the day's scoreboard.

Built with Devvit Web for Reddit's Game of the Day hackathon.

<img src="docs/readme/how-it-plays.jpg" alt="Four phone screens: the daily sky in the Reddit feed, tracing the figure star to star with a near miss in pale gold, the result with today's ranking and misses histogram, and the See it tonight guide." width="100%">

## How to play

1. Open today's post and look at the target figure (for example _Bootes, 7 stars_).
2. Find where that figure hides in the sky. The decoy stars look exactly like the real ones.
3. Drag from one star to another, or tap one star then the other, to trace a line.
   - A right line turns gold and plays a note.
   - A wrong line fades out as a dotted line and counts as a miss.
   - A near miss (one of the two stars belongs to the figure) fades out in pale gold: you are getting warmer.
4. Stuck? The first hint lights up the quarter of the sky that holds the figure, the second makes one of its stars pulse. After that, each tap on the hint button reveals one line of the figure, so nobody stays stuck; a revealed line weighs like a miss in the ranking. Tapping the figure thumbnail shows it at its real size on the sky.
5. Trace every line to complete the constellation. Your time runs from your first touch on the sky to the last line, measured by the server.

## Features

- **One sky a day, for everyone.** Each sky is generated from the date, then checked by a solver: the figure appears exactly once, so every puzzle has a single solution.
- **Ranked once, practice forever.** The first run of the day counts for the ranking, the streak and the flair. After that, Replay and the 90 second Blitz mode are pure practice.
- **Made for Reddit.**
  - Your result can be shared as a spoiler-free comment under the post.
  - A Join button subscribes you to the subreddit for tomorrow's sky.
  - Streaks of 3, 7 and 30 days earn a user flair.
- **Result screen.**
  - Your rank among today's players.
  - How many misses the others needed.
  - Your streak.
  - A teaser of tomorrow's sky (figure size and difficulty, never the shape).
- **From the puzzle to the real sky.** After the win, each real constellation shows when it is best seen, from which latitudes, and how to find it from a well-known neighbor. A gold badge marks the constellations that are in season right now, and a **See it tonight** guide tells you which way to face and how many fists above the horizon to look from your latitude. You pick your latitude band yourself; it stays in your browser and is never sent anywhere.
- **First-visit tutorial.** A three-star practice sky, judged in the browser, playable even when logged out.
- **15 figures from the real sky** (Orion, Cassiopeia, Southern Cross, the Big Dipper, the Teapot...), each with a short fact revealed on the result screen.
- **Four sky levels.** From a gentle sky of 34 stars to a deep sky of 46 stars with partial copies of the figure as decoys.
- **Accessible.**
  - Touch targets of at least 44 px and contrast of at least 4.5:1.
  - Screen reader labels.
  - Reduced motion respected: no twinkle, no pulse, and sounds off by default.
- **Self-contained.** Fonts and assets are served from the app, no external network calls. Sounds are generated with Web Audio.

## How it works

```mermaid
flowchart LR
  subgraph Post["Reddit post"]
    Feed["Feed preview<br/>splash.html, light SVG"]
    Game["Game<br/>game.html, React + one canvas"]
  end
  subgraph Server["Devvit Web server"]
    API["Hono API<br/>sky, start, segment, hint,<br/>result, share, join"]
    Job["Hourly scheduler"]
    Gen["Generator + solver<br/>exactly one solution"]
  end
  Redis[("Redis<br/>skies, runs, ranks, streaks")]
  Reddit["Reddit API<br/>posts, comments, flairs"]

  Feed -- "tap" --> Game
  Feed -- "GET /api/sky" --> API
  Game -- "each line, with a seq number" --> API
  API <--> Redis
  Job --> Gen --> Redis
  Job -- "daily post + pinned digest" --> Reddit
  API -- "share, flair, join" --> Reddit
```

| Part                    | Role                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/client/`           | React views. `splash.html` is the light inline preview in the feed (SVG only). `game.html` is the expanded game: one 2D canvas, the sky drawn in 320 x 480 logical units. |
| `src/server/`           | Hono routes on Devvit Web: `/api/sky`, `start`, `segment`, `hint`, `result`, `share`, `join`. Redis stores skies, runs, stats and streaks.                                |
| `src/server/generator/` | Seeded generator and uniqueness verifier (pure TypeScript, unit tested).                                                                                                  |
| `src/shared/`           | The HTTP contract shared by client and server (`api.ts`, `types.ts`).                                                                                                     |
| Scheduler               | An hourly job creates the day's post right after midnight UTC. It is idempotent, so a missed run repairs itself the next hour.                                            |

The rules the code keeps:

- **The solution never leaves the server before the win.** Star ids are shuffled, and decoys share the same magnitudes and twinkle as the figure stars.
- **The official time is computed from server timestamps.**
- **Each segment carries a sequence number,** so a retried request is never counted twice.

## Development

Requirements: Node 24 or later, and a Reddit account connected to Reddit Developers.

| Command              | What it does                                                                  |
| -------------------- | ----------------------------------------------------------------------------- |
| `npm run login`      | Logs the CLI into Reddit                                                      |
| `npm run dev`        | Builds in watch mode and playtests on the test subreddit set in `devvit.json` |
| `npm run build`      | Builds client and server                                                      |
| `npm run test:unit`  | Runs the generator and verifier tests (Node test runner)                      |
| `npm run test:types` | Type checks the whole project                                                 |
| `npm run lint`       | Lints the sources                                                             |
| `npm run deploy`     | Type checks, lints and uploads a new version                                  |

**Testing without Reddit:** run `npm run build`, serve the `dist/client` folder with any static file server, and open `game.html` (the Devvit Vite plugin does not support `vite` dev or preview). Outside Reddit, the client answers every call with a built-in mock server (`src/client/lib/mock.ts`). URL flags: `?mock=0` or `?mock=1` force one side, `?mockreset` starts over, `?demo=1` opens a demo post with the guided Demo Tour, `?mockseason` puts the constellation in season.

To create a post on the test subreddit, use the subreddit menu entry **Post today's Nebus sky**.

## Team

- **Loan:** server, sky generator, uniqueness verifier, constellation data.
- **Fèmi:** client, game feel, visual design.

## Credits

Constellation lines and star magnitudes come from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn (BSD-3-Clause).

Observation data (best month at 9 pm, visible latitude band) comes from the Wikipedia article of each IAU constellation; the declination of each figure's center is computed from the d3-celestial star positions ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). The finding tips are our own wording.

Fonts, served locally from `public/fonts` and licensed under the [SIL Open Font License 1.1](https://openfontlicense.org):

- [Fredoka](https://github.com/hafontia-zz/Fredoka) by Milena Brandão and Hafontia
- [Inter](https://github.com/rsms/inter) by Rasmus Andersson
- [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) by JetBrains

Font files obtained through [Fontsource](https://fontsource.org).
