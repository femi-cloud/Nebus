// The daily post. No @devvit import: callers pass the Redis client and a submit function.
import type { DateKey } from '../../shared/types.ts';
import { ensureSky } from './sky.ts';
import { KEYS, withLock, type Store } from './store.ts';
import { utcDay } from './time.ts';

/** reddit.submitCustomPost, reduced to what we use. */
export type SubmitPost = (options: {
  title: string;
  postData: { date: DateKey };
}) => Promise<{ id: string }>;

export type DailyPost = { date: DateKey; postId: string; created: boolean };

export const postTitle = (number: number): string => `Nebus · Sky #${number}`;

/**
 * The post of a day: created once, then reused (idempotent). Generates the sky first
 * if needed and links both ways: sky:{date}.postId and sky:post:{postId}.
 */
export const createDailyPost = async (
  store: Store,
  submit: SubmitPost,
  date: DateKey
): Promise<DailyPost> => {
  const sky = await ensureSky(store, date);
  if (sky.postId) return { date, postId: sky.postId, created: false };

  const result = await withLock(store, `post:${date}`, async () => {
    const postId = await store.hGet(KEYS.sky(date), 'postId');
    if (postId) return { date, postId, created: false };
    const post = await submit({
      title: postTitle(sky.sky.number),
      postData: { date },
    });
    await store.hSet(KEYS.sky(date), { postId: post.id });
    await store.set(KEYS.skyOfPost(post.id), date);
    return { date, postId: post.id, created: true };
  });
  if (result) return result;
  // Another call holds the lock: wait for its post instead of failing.
  for (let i = 0; i < 40; i++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const postId = await store.hGet(KEYS.sky(date), 'postId');
    if (postId) return { date, postId, created: false };
  }
  throw new Error(`Timed out waiting for the post of ${date}`);
};

/** UTC day after `date`. */
export const nextDay = (date: DateKey): DateKey =>
  utcDay(Date.parse(`${date}T00:00:00Z`) + 86_400_000);

/**
 * Daily job (scheduler at 00:00 UTC, app install, moderator menu): today's sky and
 * post, then tomorrow's sky ahead of time (ResultResponse.tomorrow). Idempotent.
 */
export const publishDaily = async (
  store: Store,
  submit: SubmitPost,
  now: number
): Promise<DailyPost> => {
  const today = utcDay(now);
  const post = await createDailyPost(store, submit, today);
  try {
    await ensureSky(store, nextDay(today));
  } catch (error) {
    // Tomorrow's sky is only a teaser; it will be generated again tomorrow if needed.
    console.error(
      `Could not pre-generate the sky of ${nextDay(today)}:`,
      error
    );
  }
  return post;
};
