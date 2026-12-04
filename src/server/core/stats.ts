// Day stats from stats:{date} (member userId, score compositeScore). No @devvit import.
import { betterThanPct, type DayPulse } from '../../shared/api.ts';
import type { DateKey, DayRank } from '../../shared/types.ts';
import { KEYS, type Store } from './store.ts';

/** compositeScore puts the misses in the millions: the bucket can be read back from it. */
const MISS_UNIT = 1_000_000;
/** ...and the time, in tenths of a second, below the hints (hundred thousands). */
const TIME_UNIT = 100_000;

/** Pure: official time in ms read back from a composite score (tenths, capped). */
export const timeOfScore = (score: number): number => (score % TIME_UNIT) * 100;

/** Pure: median of numbers, null when empty (mean of the two middle values if even). */
export const medianOf = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid] ?? 0;
  return sorted.length % 2 === 1
    ? hi
    : Math.round(((sorted[mid - 1] ?? hi) + hi) / 2);
};

/** Rank of a ranked finisher among the day's finishers, null if not in stats:{date}. */
export const dayRank = async (
  store: Store,
  date: DateKey,
  userId: string
): Promise<DayRank | null> => {
  const [rank, players] = await Promise.all([
    store.zRank(KEYS.stats(date), userId),
    store.zCard(KEYS.stats(date)),
  ]);
  if (rank === undefined) return null;
  return { players, betterThanPct: betterThanPct(rank, players) };
};

/** Pure: % of finishers per number of misses [0, 1, 2, 3 or more], from their scores. */
export const histogramOf = (scores: number[]): number[] => {
  const buckets = [0, 0, 0, 0];
  for (const score of scores) {
    const misses = Math.floor(score / MISS_UNIT);
    const bucket = Math.min(Math.max(misses, 0), 3);
    buckets[bucket] = (buckets[bucket] ?? 0) + 1;
  }
  return buckets.map((n) =>
    scores.length === 0 ? 0 : Math.round((100 * n) / scores.length)
  );
};

/** ResultResponse.missHistogram of a day, player included. */
export const missHistogram = async (
  store: Store,
  date: DateKey
): Promise<number[]> => {
  const members = await store.zRange(KEYS.stats(date), 0, -1);
  return histogramOf(members.map(({ score }) => score));
};

/** SkyResponse.today: ranked finishers of a day and their median time. */
export const dayPulse = async (
  store: Store,
  date: DateKey
): Promise<DayPulse> => {
  const [players, members] = await Promise.all([
    store.zCard(KEYS.stats(date)),
    store.zRange(KEYS.stats(date), 0, -1),
  ]);
  return {
    players,
    medianMs: medianOf(members.map(({ score }) => timeOfScore(score))),
  };
};
