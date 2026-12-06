// Fake Nebus server, contract-compliant (src/shared/api.ts). Client dev only.
// Loaded lazily by lib/api.ts when USE_MOCK is true. To be deleted at the J7 integration.
//
// URL switches (on the splash or game page):
//   ?mockguest    logged-out viewer (user: null)
//   ?mockarchive  post of a past day (isToday: false, practice only)
//   ?mockflaky    ~30% of segment calls fail at the network level (tests seq + retry)
//   ?mockreset    wipes the mock state stored in localStorage

import {
  ERROR_STATUS,
  betterThanPct,
  buildShareText,
  toEdge,
  type ErrorCode,
  type HintRequest,
  type ResultResponse,
  type SegmentRequest,
  type SegmentResponse,
  type SkyResponse,
  type StartRequest,
} from '../../shared/api';
import {
  SKY_EPOCH,
  SKY_HEIGHT,
  SKY_WIDTH,
  type DateKey,
  type Edge,
  type HintReveal,
  type Magnitude,
  type PlayMode,
  type Point,
  type Quadrant,
  type RunState,
  type SkyPublic,
  type Star,
  type StarId,
  type UserPublic,
} from '../../shared/types';
import { TUTORIAL_SEEN_KEY } from './tutorial';

// Flags -------------------------------------------------------------------------

const params = (() => {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams();
  }
})();

const GUEST = params.has('mockguest');
/** Demo post (?demo=1): practice only, and /api/sky carries the solution for the tour. */
const DEMO = params.has('demo');
const ARCHIVE = params.has('mockarchive') || DEMO;
const FLAKY = params.has('mockflaky');
/** Forces observe.inSeasonNow, to see the season badge and "See it tonight". */
const SEASON = params.has('mockseason');

// Deterministic sky -------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function todayKey(): DateKey {
  return new Date().toISOString().slice(0, 10);
}

/** A dipper-like figure, in sky units, every pair at least 44 units apart. */
const FIGURE: Point[] = [
  { x: 0, y: 90 },
  { x: 60, y: 50 },
  { x: 120, y: 40 },
  { x: 175, y: 60 },
  { x: 185, y: 130 },
  { x: 240, y: 140 },
  { x: 240, y: 60 },
];
const FIGURE_EDGES: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 3],
];

const STAR_COUNT = 45;
const MIN_DIST = 44;

interface MockSky {
  pub: SkyPublic;
  solution: Edge[];
  figureIds: StarId[];
  quadrant: Quadrant;
}

function pickMagnitude(rand: () => number): Magnitude {
  const r = rand();
  if (r < 0.2) return 1;
  if (r < 0.6) return 2;
  return 3;
}

function buildSky(date: DateKey): MockSky {
  const rand = mulberry32(
    [...date].reduce(
      (h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619),
      2166136261
    )
  );

  // Place the figure: rotation around its center, then translation into the sky.
  const angle = ((rand() - 0.5) * Math.PI) / 5;
  const cx = 120;
  const cy = 90;
  const tx = SKY_WIDTH / 2 + (rand() - 0.5) * 20;
  const ty = SKY_HEIGHT / 2 + (rand() - 0.5) * 120;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const figure = FIGURE.map((p) => ({
    x: tx + (p.x - cx) * cos - (p.y - cy) * sin,
    y: ty + (p.x - cx) * sin + (p.y - cy) * cos,
  }));

  // Decoys: rejection sampling with a minimum distance (good enough for a mock).
  const points: Point[] = [...figure];
  for (let tries = 0; tries < 5000 && points.length < STAR_COUNT; tries++) {
    const c = {
      x: 16 + rand() * (SKY_WIDTH - 32),
      y: 16 + rand() * (SKY_HEIGHT - 32),
    };
    if (points.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= MIN_DIST))
      points.push(c);
  }

  // Shuffle before assigning public ids, so ids never hint at the figure.
  const order = points.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j] as number, order[i] as number];
  }
  const idOf = new Map<number, StarId>();
  order.forEach((pointIndex, id) => idOf.set(pointIndex, id));

  const stars: Star[] = order.map((pointIndex, id) => {
    const p = points[pointIndex] as Point;
    return {
      id,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      mag: pickMagnitude(rand),
      twinkle: rand() < 0.25,
    };
  });

  const figureIds = figure.map((_, i) => idOf.get(i) as StarId);
  const solution = FIGURE_EDGES.map(([a, b]) =>
    toEdge(figureIds[a] as StarId, figureIds[b] as StarId)
  );

  // Preview in sky orientation, normalized into the unit square.
  const xs = figure.map((p) => p.x);
  const ys = figure.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  const padX = (1 - (Math.max(...xs) - minX) / size) / 2;
  const padY = (1 - (Math.max(...ys) - minY) / size) / 2;

  const centroid = {
    x: xs.reduce((s, v) => s + v, 0) / xs.length,
    y: ys.reduce((s, v) => s + v, 0) / ys.length,
  };
  const quadrant: Quadrant = `${centroid.y < SKY_HEIGHT / 2 ? 'top' : 'bottom'}-${
    centroid.x < SKY_WIDTH / 2 ? 'left' : 'right'
  }`;

  const dayMs =
    Date.parse(`${date}T00:00:00Z`) - Date.parse(`${SKY_EPOCH}T00:00:00Z`);

  return {
    pub: {
      date,
      // Same as the server: the demo sky is "Nebus #0", level 1.
      number: DEMO ? 0 : Math.max(1, Math.floor(dayMs / 86_400_000) + 1),
      difficulty: DEMO ? 1 : 2,
      stars,
      shape: {
        id: 'mock-dipper',
        name: 'Big Dipper',
        starCount: FIGURE.length,
        edgeCount: FIGURE_EDGES.length,
        points: figure.map((p) => ({
          x: (p.x - minX) / size + padX,
          y: (p.y - minY) / size + padY,
        })),
        edges: FIGURE_EDGES,
        orientation: 'sky',
        credit: { kind: 'real' },
        span: Math.round(size),
      },
    },
    solution,
    figureIds,
    quadrant,
  };
}

// Persistent state (localStorage, shared between splash and game iframes) -----------

interface MockRun {
  run: RunState;
  responses: Record<number, SegmentResponse>;
  shared: boolean;
}

interface MockDb {
  ranked: MockRun | null;
  practice: MockRun | null;
  user: UserPublic;
}

const memory = new Map<string, string>();

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memory.set(key, value);
  }
}

function dbKey(date: DateKey): string {
  return `nebus-mock:${date}${DEMO ? ':demo' : ARCHIVE ? ':archive' : ''}`;
}

function freshUser(date: DateKey): UserPublic {
  return {
    username: 'stargazer',
    streak: 2,
    bestStreak: 5,
    totalSolved: 11,
    lastSolvedDate: previousDay(date),
    seenTutorial: false,
    joined: false,
  };
}

/** ?mockreset wipes the state once per page load, not on every request. */
let resetPending = params.has('mockreset');

function loadDb(date: DateKey): MockDb {
  if (resetPending) {
    resetPending = false;
    try {
      window.localStorage.removeItem(TUTORIAL_SEEN_KEY);
    } catch {
      // ignore
    }
    return { ranked: null, practice: null, user: freshUser(date) };
  }
  const raw = storageGet(dbKey(date));
  if (raw) {
    try {
      return JSON.parse(raw) as MockDb;
    } catch {
      // fall through to a fresh state
    }
  }
  return { ranked: null, practice: null, user: freshUser(date) };
}

function saveDb(date: DateKey, db: MockDb): void {
  storageSet(dbKey(date), JSON.stringify(db));
}

// HTTP helpers ------------------------------------------------------------------

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

class MockError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function fail(code: ErrorCode, message: string): never {
  throw new MockError(code, message);
}

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function nextMidnightUtc(): number {
  const d = new Date();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

function slot(db: MockDb, mode: PlayMode): MockRun | null {
  return mode === 'ranked' ? db.ranked : db.practice;
}

function requireRun(db: MockDb, mode: PlayMode): MockRun {
  const r = slot(db, mode);
  if (!r) fail('RUN_NOT_STARTED', 'Call /api/start first');
  return r;
}

function previousDay(date: DateKey): DateKey {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Handlers ----------------------------------------------------------------------

function handleSky(sky: MockSky, db: MockDb): SkyResponse {
  return {
    sky: sky.pub,
    isToday: !ARCHIVE,
    rankedRun: GUEST ? null : (db.ranked?.run ?? null),
    practiceRun: GUEST ? null : (db.practice?.run ?? null),
    user: GUEST ? null : db.user,
    nextSkyAt: nextMidnightUtc(),
    serverNow: Date.now(),
    today: { players: 37, medianMs: 161_000 },
    ...(DEMO && { demo: { solution: sky.solution } }),
  };
}

function handleStart(sky: MockSky, db: MockDb, body: StartRequest) {
  if (body.mode === 'ranked') {
    if (ARCHIVE) fail('NOT_TODAY', 'Ranked runs are only for today’s post');
    if (db.ranked?.run.status === 'won')
      fail('ALREADY_PLAYED', 'Already played today');
    if (db.ranked) return { run: db.ranked.run, serverNow: Date.now() };
  }
  // Same rule as the server: practice reveals the solution, so on today's sky it
  // only opens after the ranked win.
  if (body.mode === 'practice' && !ARCHIVE && db.ranked?.run.status !== 'won')
    fail('NOT_FINISHED', "Practice on today's sky opens after the ranked win");
  const run: RunState = {
    mode: body.mode,
    status: 'playing',
    foundEdges: [],
    totalEdges: sky.solution.length,
    misses: 0,
    hints: [],
    startedAt: Date.now(),
    finishedAt: null,
    lastSeq: 0,
  };
  const fresh: MockRun = { run, responses: {}, shared: false };
  if (body.mode === 'ranked') db.ranked = fresh;
  else db.practice = fresh;
  return { run, serverNow: Date.now() };
}

/** Every line found: the run is won (and, ranked, the streak moves). */
function checkWin(sky: MockSky, db: MockDb, run: RunState, mode: PlayMode) {
  if (run.foundEdges.length < run.totalEdges) return;
  run.status = 'won';
  run.finishedAt = Date.now();
  if (mode !== 'ranked') return;
  const u = db.user;
  const today = sky.pub.date;
  if (u.lastSolvedDate !== today) {
    u.streak = u.lastSolvedDate === previousDay(today) ? u.streak + 1 : 1;
    u.bestStreak = Math.max(u.bestStreak, u.streak);
    u.totalSolved += 1;
    u.lastSolvedDate = today;
  }
}

function handleSegment(
  sky: MockSky,
  db: MockDb,
  body: SegmentRequest
): SegmentResponse {
  const slotRun = requireRun(db, body.mode);
  const stored = slotRun.responses[body.seq];
  if (body.seq <= slotRun.run.lastSeq && stored) return stored;
  if (slotRun.run.status === 'won') fail('RUN_FINISHED', 'Run already won');
  if (body.seq !== slotRun.run.lastSeq + 1)
    fail('BAD_SEQ', `Expected seq ${slotRun.run.lastSeq + 1}`);
  const ids = new Set(sky.pub.stars.map((s) => s.id));
  if (body.a === body.b || !ids.has(body.a) || !ids.has(body.b)) {
    fail('INVALID_STARS', 'Unknown star or same star twice');
  }

  const edge = toEdge(body.a, body.b);
  const same = (e: Edge) => e[0] === edge[0] && e[1] === edge[1];
  const run = slotRun.run;
  let result: SegmentResponse['result'];
  if (run.foundEdges.some(same)) {
    result = 'duplicate';
  } else if (sky.solution.some(same)) {
    result = 'valid';
    run.foundEdges = [...run.foundEdges, edge];
    db.user.seenTutorial = true;
  } else {
    result = 'miss';
    run.misses += 1;
  }
  run.lastSeq = body.seq;
  checkWin(sky, db, run, body.mode);

  const response: SegmentResponse = {
    result,
    edge,
    run: structuredClone(run),
    ...(result === 'miss' && {
      nearMiss:
        sky.figureIds.includes(edge[0]) || sky.figureIds.includes(edge[1]),
    }),
  };
  slotRun.responses[body.seq] = response;
  return response;
}

function handleHint(sky: MockSky, db: MockDb, body: HintRequest) {
  const slotRun = requireRun(db, body.mode);
  const run = slotRun.run;
  // Same rules as the server: level 3 is repeatable, idempotent on `index`.
  const at = body.level === 3 ? (body.index ?? -1) : body.level - 1;
  const existing = run.hints[at];
  if (existing && existing.level === body.level) return { hint: existing, run };
  if (existing) fail('HINT_ORDER', `Hint ${at} is another level`);
  if (run.status === 'won') fail('RUN_FINISHED', 'Run already won');
  if (body.level === 2 && run.hints.length < 1)
    fail('HINT_ORDER', 'Level 1 first');
  if (body.level === 3 && (run.hints.length < 2 || at !== run.hints.length))
    fail('HINT_ORDER', `Expected index ${run.hints.length}`);

  let hint: HintReveal;
  if (body.level === 1) {
    hint = { level: 1, quadrant: sky.quadrant };
  } else if (body.level === 3) {
    const key = (e: Edge) => `${e[0]}-${e[1]}`;
    const found = new Set(run.foundEdges.map(key));
    const missing = sky.solution.filter((e) => !found.has(key(e)));
    const linked = new Set(run.foundEdges.flat());
    const pulsing = run.hints.find((h) => h.level === 2);
    const edge =
      missing.find((e) => linked.has(e[0]) || linked.has(e[1])) ??
      (pulsing?.level === 2
        ? missing.find((e) => e.includes(pulsing.starId))
        : undefined) ??
      missing[0];
    if (!edge) fail('RUN_FINISHED', 'Every line is already found');
    hint = { level: 3, edge };
    run.foundEdges = [...run.foundEdges, edge];
    run.hints = [...run.hints, hint];
    checkWin(sky, db, run, body.mode);
    return { hint, run };
  } else {
    const linked = new Set(run.foundEdges.flat());
    const starId =
      sky.figureIds.find((id) => !linked.has(id)) ??
      (sky.figureIds[0] as StarId);
    hint = { level: 2, starId };
  }
  run.hints = [...run.hints, hint];
  return { hint, run };
}

function handleResult(
  sky: MockSky,
  db: MockDb,
  mode: PlayMode
): ResultResponse {
  const slotRun = slot(db, mode);
  if (!slotRun || slotRun.run.status !== 'won')
    fail('NOT_FINISHED', 'Run not won yet');
  const run = slotRun.run;
  const stats = {
    timeMs: (run.finishedAt ?? Date.now()) - (run.startedAt ?? Date.now()),
    misses: run.misses,
    hints: run.hints.length,
    reveals: run.hints.filter((h) => h.level === 3).length,
  };
  const ranked = mode === 'ranked';
  const players = 37;
  const rank = Math.min(players - 1, run.misses * 6 + run.hints.length * 4 + 3);
  const flairs: Record<number, string> = {
    3: 'Observer',
    7: 'Astronomer',
    30: 'Sky Cartographer',
  };
  return {
    date: sky.pub.date,
    number: sky.pub.number,
    mode,
    difficulty: sky.pub.difficulty,
    shapeName: sky.pub.shape.name,
    credit: sky.pub.shape.credit,
    fact: 'Its two end stars point toward Polaris, the North Star.',
    observe: {
      bestMonth: 4,
      latitudes: [-30, 90],
      pointer:
        'Seven bright stars shaped like a ladle, high in the northern sky.',
      dec: 55.5,
      // Same rule as the server: within one month of the current month, around the year.
      inSeasonNow:
        SEASON ||
        (() => {
          const d = Math.abs(4 - (new Date().getUTCMonth() + 1)) % 12;
          return Math.min(d, 12 - d) <= 1;
        })(),
    },
    solution: sky.solution,
    stats,
    rank: ranked
      ? { players, betterThanPct: betterThanPct(rank, players) }
      : null,
    streak: db.user.streak,
    bestStreak: db.user.bestStreak,
    flair: ranked ? (flairs[db.user.streak] ?? null) : null,
    shareText: ranked
      ? buildShareText(
          sky.pub.number,
          sky.pub.shape.name,
          sky.pub.difficulty,
          stats
        )
      : null,
    shared: slotRun.shared,
    showJoin: !db.user.joined,
    nextSkyAt: nextMidnightUtc(),
    missHistogram: ranked ? mockHistogram(run.misses) : null,
    tomorrow: { starCount: 6, difficulty: 3 },
  };
}

/** Fake distribution of 36 other finishers, plus the player, in %. */
function mockHistogram(misses: number): number[] {
  const counts = [14, 10, 7, 5];
  const mine = Math.min(misses, 3);
  counts[mine] = (counts[mine] ?? 0) + 1;
  const total = counts.reduce((s, c) => s + c, 0);
  return counts.map((c) => Math.round((100 * c) / total));
}

// Entry point -------------------------------------------------------------------

/** fetch-compatible handler. Errors follow the ApiError contract. */
export async function mockFetch(
  path: string,
  init?: RequestInit
): Promise<Response> {
  await delay(120 + Math.random() * 160);

  const date = ARCHIVE && !DEMO ? previousDay(todayKey()) : todayKey();
  const sky = buildSky(date);
  const db = loadDb(date);
  const url = new URL(path, 'https://nebus.local');
  const method = (init?.method ?? 'GET').toUpperCase();
  const body: unknown =
    typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;

  if (FLAKY && url.pathname === '/api/segment' && Math.random() < 0.3) {
    // Half of the failures happen after the server processed the segment (lost response).
    if (Math.random() < 0.5) {
      try {
        handleSegment(sky, db, body as SegmentRequest);
        saveDb(date, db);
      } catch {
        // ignore: the client will see a network error anyway
      }
    }
    throw new TypeError('Failed to fetch (mockflaky)');
  }

  try {
    const needsUser = url.pathname !== '/api/sky';
    if (needsUser && GUEST) fail('NOT_LOGGED_IN', 'Log in to play');

    let out: unknown;
    switch (`${method} ${url.pathname}`) {
      case 'GET /api/sky':
        out = handleSky(sky, db);
        break;
      case 'POST /api/start':
        out = handleStart(sky, db, body as StartRequest);
        break;
      case 'POST /api/segment':
        out = handleSegment(sky, db, body as SegmentRequest);
        break;
      case 'POST /api/hint':
        out = handleHint(sky, db, body as HintRequest);
        break;
      case 'GET /api/result':
        out = handleResult(
          sky,
          db,
          url.searchParams.get('mode') === 'practice' ? 'practice' : 'ranked'
        );
        break;
      case 'POST /api/share': {
        const r = db.ranked;
        if (!r || r.run.status !== 'won')
          fail('NOT_FINISHED', 'Ranked run not won');
        if (r.shared) fail('ALREADY_SHARED', 'Already shared today');
        r.shared = true;
        out = { commentId: `t1_mock${Date.now().toString(36)}` };
        break;
      }
      case 'POST /api/join':
        db.user.joined = true;
        out = { joined: true };
        break;
      default:
        return json(
          {
            error: 'INTERNAL',
            message: `No mock for ${method} ${url.pathname}`,
          },
          500
        );
    }
    saveDb(date, db);
    return json(out);
  } catch (err) {
    if (err instanceof MockError) {
      return json(
        { error: err.code, message: err.message },
        ERROR_STATUS[err.code]
      );
    }
    return json({ error: 'INTERNAL', message: String(err) }, 500);
  }
}
