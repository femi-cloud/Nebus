// Daily digest: a pinned app comment under today's post with yesterday's numbers.
// One per day (sky:{date} field `digestCommentId`), so the hourly task can repass.
// No @devvit import: the caller passes the Reddit calls.
import { formatDuration } from '../../shared/api.ts';
import type { DateKey } from '../../shared/types.ts';
import { skyNumber } from './sky.ts';
import { dayPulse, histogramOf } from './stats.ts';
import { KEYS, withLock, type Store } from './store.ts';

/** Field of sky:{date}: the digest comment id, or NONE when nobody played the day before. */
export const DIGEST_FIELD = 'digestCommentId';
const NONE = 'none';

/**
 * reddit.submitComment as the app under a post. `pin` distinguishes and stickies it;
 * it is a separate step so the comment id is stored before anything else can fail.
 */
export type PostDigest = (
  postId: string,
  text: string
) => Promise<{ id: string; pin: () => Promise<void> }>;

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * Pure: the digest line. No shape name (yesterday stays playable in practice).
 * "0% without a miss" reads as a reproach: that part is left out at 0.
 */
export const digestText = (
  number: number,
  players: number,
  medianMs: number,
  noMissPct: number
): string =>
  `Yesterday on Nebus #${number}: ${plural(players, 'stargazer', 'stargazers')} ` +
  `· median ${formatDuration(medianMs)}` +
  (noMissPct > 0 ? ` · ${noMissPct}% without a miss` : '');

export type DigestOutcome = 'posted' | 'already' | 'nobody' | 'busy';

/**
 * Posts and pins the digest of the day before `date` under `postId`, once.
 * Nothing when nobody solved that day. A Reddit failure throws before anything is
 * stored, so the next hourly run tries again.
 */
export const postDailyDigest = async (
  store: Store,
  date: DateKey,
  yesterday: DateKey,
  postId: string,
  postDigest: PostDigest
): Promise<DigestOutcome> => {
  const done = await withLock(
    store,
    `digest:${date}`,
    async (): Promise<DigestOutcome> => {
      if (await store.hGet(KEYS.sky(date), DIGEST_FIELD)) return 'already';
      const pulse = await dayPulse(store, yesterday);
      if (pulse.players === 0 || pulse.medianMs === null) {
        await store.hSet(KEYS.sky(date), { [DIGEST_FIELD]: NONE });
        return 'nobody';
      }
      const scores = await store.zRange(KEYS.stats(yesterday), 0, -1);
      const [noMissPct = 0] = histogramOf(scores.map(({ score }) => score));
      const text = digestText(
        skyNumber(yesterday),
        pulse.players,
        pulse.medianMs,
        noMissPct
      );
      const comment = await postDigest(postId, text);
      await store.hSet(KEYS.sky(date), { [DIGEST_FIELD]: comment.id });
      try {
        await comment.pin();
      } catch (error) {
        // The comment stays, unpinned: posting it again would duplicate it.
        console.error(
          `digest ${comment.id}: distinguish/sticky failed:`,
          error
        );
      }
      return 'posted';
    }
  );
  return done ?? 'busy';
};
