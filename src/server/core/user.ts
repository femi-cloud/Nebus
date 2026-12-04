// Player profile: user:{userId}. No @devvit import.
// Fields: streak, bestStreak, totalSolved, lastSolvedDate, seenTutorial, joined.
import type { DateKey, UserPublic } from '../../shared/types.ts';
import { KEYS, type Store } from './store.ts';
import { applyWin, displayStreak, type StreakState } from './streak.ts';

const count = (raw: string | undefined): number => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 0;
};

const streakState = (h: Record<string, string>): StreakState => ({
  streak: count(h.streak),
  bestStreak: count(h.bestStreak),
  totalSolved: count(h.totalSolved),
  lastSolvedDate: h.lastSolvedDate ? h.lastSolvedDate : null,
});

/** The stored profile as shown on `today`, with defaults for a new player. */
export const readUser = async (
  store: Store,
  userId: string,
  username: string,
  today: DateKey
): Promise<UserPublic> => {
  const h = await store.hGetAll(KEYS.user(userId));
  const state = streakState(h);
  return {
    username,
    ...state,
    streak: displayStreak(state, today),
    seenTutorial: h.seenTutorial === '1',
    joined: h.joined === '1',
  };
};

/** Streak, best streak and total after a ranked win on `date`. Idempotent per date. */
export const recordWin = async (
  store: Store,
  userId: string,
  date: DateKey
): Promise<StreakState> => {
  const before = streakState(await store.hGetAll(KEYS.user(userId)));
  const after = applyWin(before, date);
  if (after !== before) {
    await store.hSet(KEYS.user(userId), {
      streak: String(after.streak),
      bestStreak: String(after.bestStreak),
      totalSolved: String(after.totalSolved),
      lastSolvedDate: after.lastSolvedDate ?? '',
    });
  }
  return after;
};

/** Set after the first valid segment ever: hides the drag tutorial for good. */
export const markTutorialSeen = async (
  store: Store,
  userId: string
): Promise<void> => {
  if ((await store.hGet(KEYS.user(userId), 'seenTutorial')) === '1') return;
  await store.hSet(KEYS.user(userId), { seenTutorial: '1' });
};
