import { Hono, type Context } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  HintResponse,
  JoinResponse,
  ResultResponse,
  SegmentResponse,
  ShareResponse,
  SkyResponse,
  StartResponse,
} from '../../shared/api';
import type { PlayMode } from '../../shared/types';
import { isPlayMode, isRecord, isStarId } from '../core/guards';
import { apiError } from '../core/http';
import { grantFlair } from '../core/flair';
import { getResult } from '../core/result';
import { playSegment, startRun, takeHint, type Player } from '../core/run';
import { joinSubreddit, shareResult } from '../core/share';
import { getSkyForPost, isTodaySky, type SkyRecord } from '../core/sky';
import { buildSkyResponse } from '../core/skyResponse';

export const api = new Hono();

// Any uncaught error becomes an ApiError INTERNAL (500), never a bare Hono error.
api.onError((error) => {
  console.error('API error:', error);
  return apiError('INTERNAL', 'Unexpected server error');
});

// Unknown route or wrong method: still an ApiError (invariant 5). The contract has no
// "not found" code; INTERNAL matches what the client mock answers in that case.
api.notFound((c) =>
  apiError('INTERNAL', `No route ${c.req.method} ${c.req.path}`)
);

/** The sky of the current post, or the NO_SKY_FOR_POST error to send. */
const currentSky = async (): Promise<SkyRecord | Response> => {
  const { postId } = context;
  if (!postId) {
    return apiError(
      'NO_SKY_FOR_POST',
      'postId is missing from the Devvit context'
    );
  }
  const record = await getSkyForPost(redis, postId);
  return (
    record ?? apiError('NO_SKY_FOR_POST', `Post ${postId} has no Nebus sky`)
  );
};

/** Logged-in player on the current post's sky, or the error to send. */
const currentPlayer = async (mode: PlayMode): Promise<Player | Response> => {
  const { userId } = context;
  if (!userId) return apiError('NOT_LOGGED_IN', 'Log in to play');
  const record = await currentSky();
  if (record instanceof Response) return record;
  return { record, userId, mode };
};

/** JSON body as a plain object, {} when absent or not JSON (the field checks then fail). */
const readBody = async (c: Context): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await c.req.json();
    return isRecord(body) ? body : {};
  } catch {
    return {};
  }
};

// The contract has no generic "bad request" code: a malformed body is answered with
// the 400 code of the route (INVALID_STARS, BAD_SEQ), never with a retryable 5xx.
const badMode = () =>
  apiError('INVALID_STARS', "mode must be 'ranked' or 'practice'");

// GET /api/sky: sky of the current post + player state. Works logged out (user: null).
api.get('/sky', async (c) => {
  const record = await currentSky();
  if (record instanceof Response) return record;
  const { userId } = context;
  const username = userId ? await reddit.getCurrentUsername() : undefined;
  return c.json<SkyResponse>(
    await buildSkyResponse(redis, record, userId, username, Date.now())
  );
});

// POST /api/start { mode }: sets startedAt server side (invariant 2).
api.post('/start', async (c) => {
  const body = await readBody(c);
  if (!context.userId) return apiError('NOT_LOGGED_IN', 'Log in to play');
  if (!isPlayMode(body.mode)) return badMode();
  const player = await currentPlayer(body.mode);
  if (player instanceof Response) return player;

  const now = Date.now();
  const isToday = isTodaySky(player.record, now);
  const outcome = await startRun(redis, player, isToday, now);
  if (!outcome.ok) return apiError(outcome.error, outcome.message);
  return c.json<StartResponse>({ run: outcome.value, serverNow: now });
});

/**
 * Streak flair after a ranked win. Lowest priority: a failure is logged and never
 * fails the segment. Idempotent, so a retried winning seq can grant it again.
 */
const giveStreakFlair = async (player: Player): Promise<void> => {
  try {
    const username = await reddit.getCurrentUsername();
    if (!username) return;
    await grantFlair(redis, player.userId, player.record.date, (text) =>
      reddit.setUserFlair({
        subredditName: context.subredditName,
        username,
        text,
      })
    );
  } catch (error) {
    console.error('flair: setUserFlair failed:', error);
  }
};

const isSeq = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1;

// POST /api/segment { mode, seq, a, b }: one drag, answered once per seq (invariant 4).
api.post('/segment', async (c) => {
  const body = await readBody(c);
  if (!context.userId) return apiError('NOT_LOGGED_IN', 'Log in to play');
  if (!isPlayMode(body.mode)) return badMode();
  if (!isSeq(body.seq))
    return apiError('BAD_SEQ', 'seq must be an integer >= 1');
  const a: unknown = body.a;
  const b: unknown = body.b;
  if (!isStarId(a) || !isStarId(b)) {
    return apiError('INVALID_STARS', 'a and b must be star ids');
  }
  const player = await currentPlayer(body.mode);
  if (player instanceof Response) return player;

  const outcome = await playSegment(redis, player, body.seq, a, b, Date.now());
  if (!outcome.ok) return apiError(outcome.error, outcome.message);
  if (player.mode === 'ranked' && outcome.value.run.status === 'won') {
    await giveStreakFlair(player);
  }
  return c.json<SegmentResponse>(outcome.value);
});

// GET /api/result?mode=ranked|practice: end screen of a won run (reveals the solution).
api.get('/result', async (c) => {
  if (!context.userId) return apiError('NOT_LOGGED_IN', 'Log in to play');
  const mode: unknown = c.req.query('mode');
  if (!isPlayMode(mode)) return badMode();
  const player = await currentPlayer(mode);
  if (player instanceof Response) return player;

  const outcome = await getResult(redis, player, Date.now());
  if (!outcome.ok) return apiError(outcome.error, outcome.message);
  return c.json<ResultResponse>(outcome.value);
});

// POST /api/hint { mode, level, index? }: level 2 needs level 1, level 3 (reveal a line,
// repeatable) needs level 2 and an index; a taken hint costs nothing.
api.post('/hint', async (c) => {
  const body = await readBody(c);
  if (!context.userId) return apiError('NOT_LOGGED_IN', 'Log in to play');
  if (!isPlayMode(body.mode)) return badMode();
  const level = body.level;
  if (level !== 1 && level !== 2 && level !== 3) {
    return apiError('INVALID_STARS', 'level must be 1, 2 or 3');
  }
  const index: unknown = body.index;
  if (
    level === 3 &&
    !(typeof index === 'number' && Number.isInteger(index) && index >= 0)
  ) {
    return apiError('HINT_ORDER', 'level 3 needs an integer index >= 0');
  }
  const player = await currentPlayer(body.mode);
  if (player instanceof Response) return player;

  const outcome = await takeHint(
    redis,
    player,
    level,
    typeof index === 'number' ? index : undefined,
    Date.now()
  );
  if (!outcome.ok) return apiError(outcome.error, outcome.message);
  // A reveal can complete the figure: same streak flair as a winning segment.
  if (player.mode === 'ranked' && outcome.value.run.status === 'won') {
    await giveStreakFlair(player);
  }
  return c.json<HintResponse>(outcome.value);
});

// POST /api/share: the share line as a comment under the post, by the player, once a day.
api.post('/share', async (c) => {
  const player = await currentPlayer('ranked');
  if (player instanceof Response) return player;
  const { postId } = context;
  if (!postId) return apiError('NO_SKY_FOR_POST', 'postId is missing');

  // The name only signs the comment: if it cannot be read, the share goes out unsigned.
  const username =
    context.username ??
    (await reddit.getCurrentUsername().catch((error: unknown) => {
      console.error('share: getCurrentUsername failed:', error);
      return undefined;
    }));
  const outcome = await shareResult(redis, player, username, async (text) => {
    const comment = await reddit.submitComment({
      id: postId,
      text,
      runAs: 'USER',
    });
    return {
      id: comment.id,
      authorName: comment.authorName,
      // comment.edit always runs as the app: it can only sign the app's own comment.
      edit: async (signed) => {
        await comment.edit({ text: signed });
      },
    };
  });
  if (!outcome.ok) return apiError(outcome.error, outcome.message);
  return c.json<ShareResponse>(outcome.value);
});

// POST /api/join: subscribes the player to the subreddit (runs as the user).
api.post('/join', async (c) => {
  const { userId } = context;
  if (!userId) return apiError('NOT_LOGGED_IN', 'Log in to join');

  const outcome = await joinSubreddit(redis, userId, () =>
    reddit.subscribeToCurrentSubreddit()
  );
  if (!outcome.ok) return apiError(outcome.error, outcome.message);
  return c.json<JoinResponse>(outcome.value);
});
