// The daily post. No @devvit import: callers pass the Redis client and a submit function.
import type { DateKey } from '../../shared/types.ts';
import { postDailyDigest, type PostDigest } from './digest.ts';
import { DEMO_SKY_ID, ensureDemoSky, ensureSky } from './sky.ts';
import { KEYS, withLock, type Store } from './store.ts';
import { utcDay } from './time.ts';

/** reddit.submitCustomPost, reduced to what we use. postData is not read by the client. */
export type SubmitPost = (options: {
  title: string;
  postData: { date: DateKey } | { demo: true };
}) => Promise<{ id: string }>;

export type DailyPost = { date: DateKey; postId: string; created: boolean };

export const postTitle = (number: number): string => `Nebus #${number}`;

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

export const DEMO_POST_TITLE = 'Nebus · Demo sky';

/**
 * A demo post (moderator menu): shows the shared demo sky, practice only, with its
 * solution sent for the Demo Tour. A new post on every call.
 */
export const createDemoPost = async (
  store: Store,
  submit: SubmitPost,
  now: number
): Promise<{ postId: string }> => {
  await ensureDemoSky(store, now);
  const post = await submit({
    title: DEMO_POST_TITLE,
    postData: { demo: true },
  });
  await store.set(KEYS.skyOfPost(post.id), DEMO_SKY_ID);
  await store.set(KEYS.demoPost(post.id), '1');
  return { postId: post.id };
};

/** UTC day before `date`. */
export const previousDay = (date: DateKey): DateKey =>
  utcDay(Date.parse(`${date}T00:00:00Z`) - 86_400_000);

/** UTC day after `date`. */
export const nextDay = (date: DateKey): DateKey =>
  utcDay(Date.parse(`${date}T00:00:00Z`) + 86_400_000);

/**
 * Daily job (hourly scheduler, app install, moderator menu): today's sky and post,
 * the pinned digest of yesterday (when `postDigest` is given), then tomorrow's sky
 * ahead of time (ResultResponse.tomorrow). Idempotent.
 */
export const publishDaily = async (
  store: Store,
  submit: SubmitPost,
  now: number,
  postDigest?: PostDigest
): Promise<DailyPost> => {
  const today = utcDay(now);
  const post = await createDailyPost(store, submit, today);
  if (postDigest) {
    try {
      const outcome = await postDailyDigest(
        store,
        today,
        previousDay(today),
        post.postId,
        postDigest
      );
      if (outcome === 'posted') console.log(`digest of ${today} posted`);
    } catch (error) {
      // Never blocks the post; the next hourly run tries again.
      console.error(`Could not post the digest of ${today}:`, error);
    }
  }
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
