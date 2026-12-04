// GET /api/result: the end screen of a won run. No @devvit import.
import type { ResultResponse, SkyTeaser } from '../../shared/api.ts';
import { buildShareText } from '../../shared/api.ts';
import { flairOfWin } from './flair.ts';
import { observeFor } from './observe.ts';
import { nextDay } from './post.ts';
import { readRun, runStats, type Outcome, type Player } from './run.ts';
import { readSky } from './sky.ts';
import { dayRank, missHistogram } from './stats.ts';
import { KEYS, type Store } from './store.ts';
import { nextUtcMidnight, utcDay } from './time.ts';
import { readUser } from './user.ts';

/** Field of the ranked run hash holding the share comment id (set by POST /api/share). */
export const SHARED_FIELD = 'sharedCommentId';

/** Figure size and difficulty of the next daily sky, null if not generated yet. */
const tomorrowTeaser = async (
  store: Store,
  now: number
): Promise<SkyTeaser | null> => {
  const next = await readSky(store, nextDay(utcDay(now)));
  return next
    ? { starCount: next.sky.shape.starCount, difficulty: next.sky.difficulty }
    : null;
};

/** The result of a won run. Reveals the solution, so NOT_FINISHED until the win. */
export const getResult = async (
  store: Store,
  player: Player,
  now: number
): Promise<Outcome<ResultResponse>> => {
  const run = await readRun(store, player);
  if (run?.status !== 'won') {
    return { ok: false, error: 'NOT_FINISHED', message: 'Solve the sky first' };
  }
  const { record, userId, mode } = player;
  const { sky } = record;
  const stats = runStats(run);
  // A demo post never has a ranked run (NOT_TODAY), and shows no standings at all.
  const ranked = mode === 'ranked' && !record.demo;
  const observe = observeFor(sky.shape.id, now);

  const [user, rank, histogram, sharedId, flair, tomorrow] = await Promise.all([
    readUser(store, userId, '', utcDay(now)),
    ranked ? dayRank(store, record.date, userId) : null,
    ranked ? missHistogram(store, record.date) : null,
    ranked
      ? store.hGet(KEYS.ranked(record.id, userId), SHARED_FIELD)
      : undefined,
    ranked ? flairOfWin(store, userId, record.date) : null,
    record.demo ? null : tomorrowTeaser(store, now),
  ]);

  return {
    ok: true,
    value: {
      date: record.date,
      number: sky.number,
      mode,
      difficulty: sky.difficulty,
      shapeName: sky.shape.name,
      credit: sky.shape.credit,
      fact: record.fact,
      ...(observe && { observe }),
      solution: record.solution,
      stats,
      rank,
      streak: record.demo ? 0 : user.streak,
      bestStreak: record.demo ? 0 : user.bestStreak,
      flair,
      shareText: ranked
        ? buildShareText(sky.number, sky.shape.name, sky.difficulty, stats)
        : null,
      shared: Boolean(sharedId),
      showJoin: !user.joined,
      nextSkyAt: nextUtcMidnight(now),
      missHistogram: histogram,
      tomorrow,
    },
  };
};
