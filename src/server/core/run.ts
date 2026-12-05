// Runs: run:{date}:{userId} (ranked, one per day) and practice:{date}:{userId}.
// Each run is a hash: `state` (RunState as JSON) and `seq:{n}` (the stored answer of
// segment n, invariant 4). Both are written in one HSET, with the difficulty counters
// of diag.ts. No @devvit import.
import type {
  ErrorCode,
  HintResponse,
  SegmentResponse,
  SegmentResult,
} from '../../shared/api.ts';
import { compositeScore, toEdge } from '../../shared/api.ts';
import type {
  Edge,
  HintReveal,
  PlayMode,
  Quadrant,
  ResultStats,
  RunState,
  StarId,
} from '../../shared/types.ts';
import { SKY_HEIGHT, SKY_WIDTH } from '../../shared/types.ts';
import { diagStep, markStarted, readDiag, recordFirstValid } from './diag.ts';
import { isRunState, isSegmentResponse, parseAs } from './guards.ts';
import type { SkyRecord } from './sky.ts';
import { KEYS, withLockWait, type Store } from './store.ts';
import { markTutorialSeen, recordWin } from './user.ts';

/** Success, or an ApiError code for the route to send. */
export type Outcome<T> =
  { ok: true; value: T } | { ok: false; error: ErrorCode; message: string };

export const fail = <T>(error: ErrorCode, message: string): Outcome<T> => ({
  ok: false,
  error,
  message,
});

/** Who plays which sky: the context of every run operation. */
export type Player = { record: SkyRecord; userId: string; mode: PlayMode };

export const runKey = ({ record, userId, mode }: Player): string =>
  mode === 'ranked'
    ? KEYS.ranked(record.id, userId)
    : KEYS.practice(record.id, userId);

/** Runs `work` alone on this run: one request at a time per player and mode. */
export const withRunLock = <T>(
  store: Store,
  player: Player,
  work: () => Promise<T>
): Promise<T> => withLockWait(store, `run:${runKey(player)}`, work);

/** The run of a player, or null if never started. */
export const readRun = async (
  store: Store,
  player: Player
): Promise<RunState | null> => {
  const raw = await store.hGet(runKey(player), 'state');
  return raw === undefined
    ? null
    : parseAs(raw, isRunState, `${runKey(player)} state`);
};

/** Official stats of a won run: time from server timestamps only (invariant 2). */
export const runStats = (run: RunState): ResultStats => ({
  timeMs:
    run.finishedAt !== null && run.startedAt !== null
      ? run.finishedAt - run.startedAt
      : 0,
  misses: run.misses,
  hints: run.hints.length,
});

const freshRun = (
  mode: PlayMode,
  totalEdges: number,
  now: number
): RunState => ({
  mode,
  status: 'playing',
  foundEdges: [],
  totalEdges,
  misses: 0,
  hints: [],
  startedAt: now,
  finishedAt: null,
  lastSeq: 0,
});

/**
 * POST /api/start. Ranked: only on today's sky, once per day, idempotent while playing.
 * Practice: always a fresh run, replacing the previous one and its stored answers;
 * free on past skies, after the ranked win on today's sky (NOT_FINISHED otherwise).
 */
export const startRun = async (
  store: Store,
  player: Player,
  isToday: boolean,
  now: number
): Promise<Outcome<RunState>> => {
  if (player.mode === 'ranked' && !isToday) {
    return fail('NOT_TODAY', 'Ranked play is only open on the sky of the day');
  }
  if (player.mode === 'practice' && isToday) {
    // Practice reveals the solution: on today's sky, only after the ranked win.
    const ranked = await readRun(store, { ...player, mode: 'ranked' });
    if (ranked?.status !== 'won') {
      return fail(
        'NOT_FINISHED',
        "Practice on today's sky opens after the ranked win"
      );
    }
  }
  const key = runKey(player);
  return withRunLock(store, player, async () => {
    if (player.mode === 'ranked') {
      const existing = await readRun(store, player);
      if (existing?.status === 'won') {
        return fail<RunState>(
          'ALREADY_PLAYED',
          'Ranked sky already solved today'
        );
      }
      if (existing) return { ok: true, value: existing };
    } else {
      await store.del(key);
    }
    const run = freshRun(player.mode, player.record.solution.length, now);
    if (player.mode === 'ranked') {
      await markStarted(store, player.record.date, player.userId);
    }
    await store.hSet(key, { state: JSON.stringify(run) });
    return { ok: true, value: run };
  });
};

const edgeKey = (edge: Edge): string => `${edge[0]}-${edge[1]}`;

/**
 * Pure step of POST /api/segment, for a seq that was never processed.
 * Classifies the pair and returns the answer, whose `run` is the new state.
 * A miss also tells whether one of its stars belongs to the figure (nearMiss).
 */
export const nextSegment = (
  run: RunState,
  record: SkyRecord,
  seq: number,
  a: StarId,
  b: StarId,
  now: number
): Outcome<SegmentResponse> => {
  if (run.status !== 'playing') {
    return fail('RUN_FINISHED', 'This run is already won');
  }
  if (seq !== run.lastSeq + 1) {
    return fail('BAD_SEQ', `Expected seq ${run.lastSeq + 1}, got ${seq}`);
  }
  const ids = new Set(record.sky.stars.map((star) => star.id));
  if (a === b || !ids.has(a) || !ids.has(b)) {
    return fail(
      'INVALID_STARS',
      'A segment needs two different stars of this sky'
    );
  }

  const edge = toEdge(a, b);
  const found = new Set(run.foundEdges.map(edgeKey));
  const solution = new Set(record.solution.map(edgeKey));
  const result: SegmentResult = found.has(edgeKey(edge))
    ? 'duplicate'
    : solution.has(edgeKey(edge))
      ? 'valid'
      : 'miss';

  const foundEdges =
    result === 'valid' ? [...run.foundEdges, edge] : run.foundEdges;
  const won = foundEdges.length >= run.totalEdges;
  const next: RunState = {
    ...run,
    foundEdges,
    misses: run.misses + (result === 'miss' ? 1 : 0),
    status: won ? 'won' : 'playing',
    finishedAt: won ? now : null,
    lastSeq: seq,
  };
  if (result !== 'miss')
    return { ok: true, value: { result, edge, run: next } };
  // A miss touching the figure: says so, never which star (stored with the seq answer).
  const figure = new Set(record.figureStarIds);
  const nearMiss = figure.has(a) || figure.has(b);
  return { ok: true, value: { result, edge, run: next, nearMiss } };
};

/**
 * POST /api/segment. A seq already processed returns its stored answer and counts
 * nothing (invariant 4). A ranked win enters stats:{date} with its composite score
 * and updates the streak.
 */
export const playSegment = async (
  store: Store,
  player: Player,
  seq: number,
  a: StarId,
  b: StarId,
  now: number
): Promise<Outcome<SegmentResponse>> => {
  const key = runKey(player);
  const outcome = await withRunLock(
    store,
    player,
    async (): Promise<Outcome<SegmentResponse>> => {
      const run = await readRun(store, player);
      if (!run) return fail('RUN_NOT_STARTED', 'Call /api/start first');

      if (seq <= run.lastSeq) {
        const stored = await store.hGet(key, `seq:${seq}`);
        return {
          ok: true,
          value: parseAs(stored, isSegmentResponse, `${key} seq:${seq}`),
        };
      }

      const step = nextSegment(run, player.record, seq, a, b, now);
      if (!step.ok) return step;
      const next = step.value.run;
      const counters = await readDiag(store, key);
      const diag = diagStep(
        run,
        step.value,
        counters.frozen,
        counters.nearSoFar,
        now
      );
      if (diag.first && player.mode === 'ranked' && !player.record.demo) {
        // Before saving the run, like stats: a retry writes the same value.
        await recordFirstValid(
          store,
          player.record.date,
          player.userId,
          diag.first
        );
      }
      if (next.status === 'won' && player.mode === 'ranked') {
        // Before saving the run: zAdd is idempotent, so a crash here is safe to retry.
        await store.zAdd(KEYS.stats(player.record.date), {
          member: player.userId,
          score: compositeScore(runStats(next)),
        });
        // Idempotent per date too, so it also stays before saving the run.
        await recordWin(store, player.userId, player.record.date);
      }
      await store.hSet(key, {
        ...diag.fields,
        state: JSON.stringify(next),
        [`seq:${seq}`]: JSON.stringify(step.value),
      });
      return step;
    }
  );
  if (outcome.ok && outcome.value.result === 'valid') {
    await markTutorialSeen(store, player.userId);
  }
  return outcome;
};

/** Quadrant of the sky holding a point (the halves split at SKY_WIDTH/2, SKY_HEIGHT/2). */
export const quadrantOf = (x: number, y: number): Quadrant =>
  y < SKY_HEIGHT / 2
    ? x < SKY_WIDTH / 2
      ? 'top-left'
      : 'top-right'
    : x < SKY_WIDTH / 2
      ? 'bottom-left'
      : 'bottom-right';

/**
 * Pure. Level 1: quadrant of the figure's centroid. Level 2: a figure star not linked
 * yet (or, if every star has a segment, an end of a segment still missing).
 */
export const hintFor = (
  level: 1 | 2,
  run: RunState,
  record: SkyRecord
): HintReveal => {
  if (level === 1) {
    const ids = new Set(record.figureStarIds);
    const stars = record.sky.stars.filter((star) => ids.has(star.id));
    const cx = stars.reduce((sum, star) => sum + star.x, 0) / stars.length;
    const cy = stars.reduce((sum, star) => sum + star.y, 0) / stars.length;
    return { level: 1, quadrant: quadrantOf(cx, cy) };
  }
  const linked = new Set(run.foundEdges.flat());
  const found = new Set(run.foundEdges.map(edgeKey));
  const starId =
    record.figureStarIds.find((id) => !linked.has(id)) ??
    record.solution.find((edge) => !found.has(edgeKey(edge)))?.[0] ??
    record.figureStarIds[0] ??
    0;
  return { level: 2, starId };
};

/**
 * POST /api/hint. A level already taken is returned again at no cost; level 2 needs
 * level 1 (HINT_ORDER). Each new hint counts in the score.
 */
export const takeHint = async (
  store: Store,
  player: Player,
  level: 1 | 2
): Promise<Outcome<HintResponse>> =>
  withRunLock(store, player, async (): Promise<Outcome<HintResponse>> => {
    const run = await readRun(store, player);
    if (!run) return fail('RUN_NOT_STARTED', 'Call /api/start first');
    const taken = run.hints[level - 1];
    if (taken) return { ok: true, value: { hint: taken, run } };
    if (run.status !== 'playing') {
      return fail('RUN_FINISHED', 'This run is already won');
    }
    if (level === 2 && run.hints.length === 0) {
      return fail('HINT_ORDER', 'Take the level 1 hint first');
    }
    const hint = hintFor(level, run, player.record);
    const next: RunState = { ...run, hints: [...run.hints, hint] };
    await store.hSet(runKey(player), { state: JSON.stringify(next) });
    return { ok: true, value: { hint, run: next } };
  });
