import { Hono, type Context } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  ResultResponse,
  SegmentResponse,
  SkyResponse,
  StartResponse,
} from '../../shared/api';
import type { PlayMode } from '../../shared/types';
import { isPlayMode, isRecord, isStarId } from '../core/guards';
import { apiError } from '../core/http';
import { getResult } from '../core/result';
import { playSegment, readRun, startRun, type Player } from '../core/run';
import { getSkyForPost, type SkyRecord } from '../core/sky';
import { nextUtcMidnight, utcDay } from '../core/time';
import { readUser } from '../core/user';

export const api = new Hono();

// Any uncaught error becomes an ApiError INTERNAL (500), never a bare Hono error.
api.onError((error) => {
  console.error('API error:', error);
  return apiError('INTERNAL', 'Unexpected server error');
});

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
  const now = Date.now();

  const player = (mode: PlayMode): Player | null =>
    userId ? { record, userId, mode } : null;
  const ranked = player('ranked');
  const practice = player('practice');
  const [rankedRun, practiceRun, user] = await Promise.all([
    ranked ? readRun(redis, ranked) : null,
    practice ? readRun(redis, practice) : null,
    userId && username ? readUser(redis, userId, username, utcDay(now)) : null,
  ]);

  return c.json<SkyResponse>({
    sky: record.sky,
    isToday: record.sky.date === utcDay(now),
    rankedRun,
    practiceRun,
    user,
    nextSkyAt: nextUtcMidnight(now),
    serverNow: now,
  });
});

// POST /api/start { mode }: sets startedAt server side (invariant 2).
api.post('/start', async (c) => {
  const body = await readBody(c);
  if (!context.userId) return apiError('NOT_LOGGED_IN', 'Log in to play');
  if (!isPlayMode(body.mode)) return badMode();
  const player = await currentPlayer(body.mode);
  if (player instanceof Response) return player;

  const now = Date.now();
  const isToday = player.record.sky.date === utcDay(now);
  const outcome = await startRun(redis, player, isToday, now);
  if (!outcome.ok) return apiError(outcome.error, outcome.message);
  return c.json<StartResponse>({ run: outcome.value, serverNow: now });
});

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
