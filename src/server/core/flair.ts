// Streak flair: "Observer" at 3 days, "Astronomer" at 7, "Sky Cartographer" at 30.
// Stored in user:{userId} as `flair` and `flairDate` (day of the win that granted it).
// No @devvit import: the caller passes the Reddit call.
import type { DateKey } from '../../shared/types.ts';
import { KEYS, type Store } from './store.ts';

/** Highest tier first. */
export const FLAIRS: { streak: number; text: string }[] = [
  { streak: 30, text: 'Sky Cartographer' },
  { streak: 7, text: 'Astronomer' },
  { streak: 3, text: 'Observer' },
];

/** Pure: the flair a streak deserves, null under 3 days. */
export const flairFor = (streak: number): string | null =>
  FLAIRS.find((tier) => streak >= tier.streak)?.text ?? null;

/** 0 for no flair, then 1 (Observer) to 3 (Sky Cartographer). */
const tierRank = (text: string | undefined): number => {
  const index = FLAIRS.findIndex((tier) => tier.text === text);
  return index === -1 ? 0 : FLAIRS.length - index;
};

/** reddit.setUserFlair for the current user and subreddit, reduced to the text. */
export type SetFlair = (text: string) => Promise<void>;

/**
 * After a ranked win on `date`: sets the flair when the streak reaches a higher tier
 * than the one already granted (never downgrades after a broken streak).
 * Returns the flair granted, null if none.
 */
export const grantFlair = async (
  store: Store,
  userId: string,
  date: DateKey,
  setFlair: SetFlair
): Promise<string | null> => {
  const h = await store.hGetAll(KEYS.user(userId));
  if (h.lastSolvedDate !== date) return null; // not the win that moved the streak
  const flair = flairFor(Number(h.streak));
  if (flair === null || tierRank(flair) <= tierRank(h.flair)) return null;
  await setFlair(flair);
  await store.hSet(KEYS.user(userId), { flair, flairDate: date });
  return flair;
};

/** ResultResponse.flair: the flair granted by the ranked win of `date`, if any. */
export const flairOfWin = async (
  store: Store,
  userId: string,
  date: DateKey
): Promise<string | null> => {
  const h = await store.hGetAll(KEYS.user(userId));
  return h.flair && h.flairDate === date ? h.flair : null;
};
