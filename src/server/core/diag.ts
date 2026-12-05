// Difficulty diagnostic: how many misses before the first valid segment. Server only,
// never in the contract nor sent to the client. Every run hash keeps its own counters
// (fields below, next to `state`); ranked runs also land in diag:{date}, a hash
// userId -> STARTED, then the FirstValid JSON, read by the moderator report.
// No @devvit import.
import { formatDuration, type SegmentResponse } from '../../shared/api.ts';
import type { DateKey, RunState } from '../../shared/types.ts';
import { isRecord } from './guards.ts';
import { medianOf } from './stats.ts';
import { KEYS, type Store } from './store.ts';

/** Run hash fields: near misses so far, then the frozen values at the first valid segment. */
export const DIAG_FIELDS = {
  nearMisses: 'nearMisses',
  misses: 'missesBeforeFirst',
  nearMissesBefore: 'nearMissesBeforeFirst',
  ms: 'msToFirst',
};

/** diag:{date} value of a ranked run started but without a valid segment yet. */
export const STARTED = 'started';

/** Misses (and near misses among them) before the first valid segment, and its time. */
export type FirstValid = { misses: number; nearMisses: number; ms: number };

export type DiagStep = {
  /** Extra fields for the run hash, written in the same HSET as the new state. */
  fields: Record<string, string>;
  /** Set on the first valid segment only. */
  first: FirstValid | null;
};

/**
 * Pure: what a new segment answer adds to the counters of a run. `frozen` once the
 * first valid segment is recorded; `nearSoFar` counts the near misses before it.
 * Every miss comes before the first valid segment, so run.misses is the count.
 */
export const diagStep = (
  run: RunState,
  step: SegmentResponse,
  frozen: boolean,
  nearSoFar: number,
  now: number
): DiagStep => {
  if (frozen) return { fields: {}, first: null };
  if (step.result === 'miss') {
    return step.nearMiss
      ? {
          fields: { [DIAG_FIELDS.nearMisses]: String(nearSoFar + 1) },
          first: null,
        }
      : { fields: {}, first: null };
  }
  if (step.result !== 'valid') return { fields: {}, first: null };
  const first: FirstValid = {
    misses: run.misses,
    nearMisses: nearSoFar,
    ms: now - (run.startedAt ?? now),
  };
  return {
    fields: {
      [DIAG_FIELDS.misses]: String(first.misses),
      [DIAG_FIELDS.nearMissesBefore]: String(first.nearMisses),
      [DIAG_FIELDS.ms]: String(first.ms),
    },
    first,
  };
};

/** Counters of a run before its new segment: frozen?, near misses so far. */
export const readDiag = async (
  store: Store,
  runKey: string
): Promise<{ frozen: boolean; nearSoFar: number }> => {
  const [frozen, near] = await Promise.all([
    store.hGet(runKey, DIAG_FIELDS.misses),
    store.hGet(runKey, DIAG_FIELDS.nearMisses),
  ]);
  return { frozen: frozen !== undefined, nearSoFar: Number(near ?? 0) || 0 };
};

/** A new ranked run of a day (called once, when the run is created). */
export const markStarted = async (
  store: Store,
  date: DateKey,
  userId: string
): Promise<void> => {
  await store.hSet(KEYS.diag(date), { [userId]: STARTED });
};

/** The first valid segment of a ranked run. Idempotent (same value on a retry). */
export const recordFirstValid = async (
  store: Store,
  date: DateKey,
  userId: string,
  first: FirstValid
): Promise<void> => {
  await store.hSet(KEYS.diag(date), { [userId]: JSON.stringify(first) });
};

const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

const parseFirst = (raw: string): FirstValid | null => {
  if (raw === STARTED) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return isRecord(v) &&
      isCount(v.misses) &&
      isCount(v.nearMisses) &&
      isCount(v.ms)
      ? { misses: v.misses, nearMisses: v.nearMisses, ms: v.ms }
      : null;
  } catch {
    return null;
  }
};

export type DayDifficulty = {
  date: DateKey;
  /** Ranked runs started that day. */
  started: number;
  /** ...of which reached a first valid segment (the others: still playing or gave up). */
  reached: number;
  /** Medians over the runs that reached it, to the tenth; null when none did. */
  medianMisses: number | null;
  medianNearMisses: number | null;
  medianMsToFirst: number | null;
};

/** Median to the tenth (medianOf rounds the mean of the two middle values). */
const medianTenth = (values: number[]): number | null => {
  const m = medianOf(values.map((v) => v * 10));
  return m === null ? null : m / 10;
};

/** Pure: the difficulty of a day from the diag:{date} hash. */
export const difficultyOf = (
  date: DateKey,
  entries: Record<string, string>
): DayDifficulty => {
  const values = Object.values(entries);
  const firsts = values
    .map(parseFirst)
    .filter((f): f is FirstValid => f !== null);
  return {
    date,
    started: values.length,
    reached: firsts.length,
    medianMisses: medianTenth(firsts.map((f) => f.misses)),
    medianNearMisses: medianTenth(firsts.map((f) => f.nearMisses)),
    medianMsToFirst: medianOf(firsts.map((f) => f.ms)),
  };
};

export const dayDifficulty = async (
  store: Store,
  date: DateKey
): Promise<DayDifficulty> =>
  difficultyOf(date, await store.hGetAll(KEYS.diag(date)));

/** Pure: one line of the moderator report. Numbers only, never the shape. */
export const difficultyLine = (d: DayDifficulty): string => {
  if (d.started === 0) return `${d.date}: no ranked run`;
  const head = `${d.date}: ${d.reached}/${d.started} ranked runs reached a first valid segment`;
  if (d.medianMisses === null) return head;
  return (
    `${head} · median ${d.medianMisses} misses before it ` +
    `(${d.medianNearMisses ?? 0} near) · ${formatDuration(d.medianMsToFirst ?? 0)}`
  );
};
