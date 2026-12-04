// Runs: run:{date}:{userId} (ranked, one per day) and practice:{date}:{userId}.
// Each run is a hash: `state` (RunState as JSON) and `seq:{n}` (the stored answer of
// segment n, invariant 4). Both are written in one HSET. No @devvit import.
import type {
  ErrorCode,
  SegmentResponse,
  SegmentResult,
} from '../../shared/api.ts';
import { compositeScore, toEdge } from '../../shared/api.ts';
import type {
  Edge,
  PlayMode,
  ResultStats,
  RunState,
  StarId,
} from '../../shared/types.ts';
import { isRunState, isSegmentResponse, parseAs } from './guards.ts';
import type { SkyRecord } from './sky.ts';
import { KEYS, withLockWait, type Store } from './store.ts';
import { markTutorialSeen, recordWin } from './user.ts';

/** Success, or an ApiError code for the route to send. */
export type Outcome<T> =
  { ok: true; value: T } | { ok: false; error: ErrorCode; message: string };

const fail = <T>(error: ErrorCode, message: string): Outcome<T> => ({
  ok: false,
  error,
  message,
});

/** Who plays which sky: the context of every run operation. */
export type Player = { record: SkyRecord; userId: string; mode: PlayMode };

const runKey = ({ record, userId, mode }: Player): string =>
  mode === 'ranked'
    ? KEYS.ranked(record.date, userId)
    : KEYS.practice(record.date, userId);

const lockName = (player: Player): string => `run:${runKey(player)}`;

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
  return withLockWait(store, lockName(player), async () => {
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
    await store.hSet(key, { state: JSON.stringify(run) });
    return { ok: true, value: run };
  });
};

const edgeKey = (edge: Edge): string => `${edge[0]}-${edge[1]}`;

/**
 * Pure step of POST /api/segment, for a seq that was never processed.
 * Classifies the pair and returns the answer, whose `run` is the new state.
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
  return { ok: true, value: { result, edge, run: next } };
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
  const outcome = await withLockWait(
    store,
    lockName(player),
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
