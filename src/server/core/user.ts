// Player profile: user:{userId}. No @devvit import.
import type { UserPublic } from '../../shared/types.ts';
import { KEYS, type Store } from './store.ts';

/** The stored profile, with defaults for a new player. Streak rules come in phase 5. */
export const readUser = async (
  store: Store,
  userId: string,
  username: string
): Promise<UserPublic> => {
  const h = await store.hGetAll(KEYS.user(userId));
  const count = (raw: string | undefined): number => {
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : 0;
  };
  return {
    username,
    streak: count(h.streak),
    bestStreak: count(h.bestStreak),
    totalSolved: count(h.totalSolved),
    lastSolvedDate: h.lastSolvedDate ? h.lastSolvedDate : null,
    seenTutorial: h.seenTutorial === '1',
    joined: h.joined === '1',
  };
};

/** Set after the first valid segment ever: hides the drag tutorial for good. */
export const markTutorialSeen = async (
  store: Store,
  userId: string
): Promise<void> => {
  if ((await store.hGet(KEYS.user(userId), 'seenTutorial')) === '1') return;
  await store.hSet(KEYS.user(userId), { seenTutorial: '1' });
};
