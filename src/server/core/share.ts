// POST /api/share and POST /api/join. No @devvit import: the caller passes the
// Reddit calls, made as the player (runAs: 'USER').
import type { JoinResponse, ShareResponse } from '../../shared/api.ts';
import { buildShareText } from '../../shared/api.ts';
import { SHARED_FIELD } from './result.ts';
import {
  fail,
  readRun,
  runKey,
  runStats,
  withRunLock,
  type Outcome,
  type Player,
} from './run.ts';
import { KEYS, type Store } from './store.ts';

/** reddit.submitComment under the current post, as the player. */
export type PostComment = (text: string) => Promise<{ id: string }>;

/** reddit.subscribeToCurrentSubreddit, as the player. */
export type Subscribe = () => Promise<void>;

/**
 * Posts the spoiler-free share line (invariant 7) once per day, for the won ranked run.
 * Under the run lock, so a double tap never posts two comments.
 */
export const shareResult = async (
  store: Store,
  player: Player,
  postComment: PostComment
): Promise<Outcome<ShareResponse>> => {
  const ranked: Player = { ...player, mode: 'ranked' };
  return withRunLock(
    store,
    ranked,
    async (): Promise<Outcome<ShareResponse>> => {
      const run = await readRun(store, ranked);
      if (run?.status !== 'won') {
        return fail('NOT_FINISHED', 'Only a won ranked sky can be shared');
      }
      const key = runKey(ranked);
      if (await store.hGet(key, SHARED_FIELD)) {
        return fail('ALREADY_SHARED', 'Already shared today');
      }
      const { sky } = ranked.record;
      const text = buildShareText(
        sky.number,
        sky.shape.name,
        sky.difficulty,
        runStats(run)
      );
      let commentId: string;
      try {
        commentId = (await postComment(text)).id;
      } catch (error) {
        console.error('share: submitComment failed:', error);
        return fail('REDDIT_ERROR', 'Reddit refused the comment');
      }
      await store.hSet(key, { [SHARED_FIELD]: commentId });
      return { ok: true, value: { commentId } };
    }
  );
};

/** Subscribes the player to the subreddit and remembers it (hides Join for good). */
export const joinSubreddit = async (
  store: Store,
  userId: string,
  subscribe: Subscribe
): Promise<Outcome<JoinResponse>> => {
  try {
    await subscribe();
  } catch (error) {
    console.error('join: subscribeToCurrentSubreddit failed:', error);
    return fail('REDDIT_ERROR', 'Reddit refused the subscription');
  }
  await store.hSet(KEYS.user(userId), { joined: '1' });
  return { ok: true, value: { joined: true } };
};
