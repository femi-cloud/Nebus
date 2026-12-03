import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type { SkyResponse } from '../../shared/api';
import type { UserPublic } from '../../shared/types';
import { apiError } from '../core/http';
import { getSkyForPost } from '../core/sky';
import { nextUtcMidnight, utcDay } from '../core/time';

export const api = new Hono();

// Any uncaught error becomes an ApiError INTERNAL (500), never a bare Hono error.
api.onError((error) => {
  console.error('API error:', error);
  return apiError('INTERNAL', 'Unexpected server error');
});

/** Default profile until user:{userId} is stored in Redis (phase 5). */
const newUser = (username: string): UserPublic => ({
  username,
  streak: 0,
  bestStreak: 0,
  totalSolved: 0,
  lastSolvedDate: null,
  seenTutorial: false,
  joined: false,
});

// GET /api/sky: sky of the current post + player state. Works logged out (user: null).
api.get('/sky', async (c) => {
  const { postId } = context;
  if (!postId) {
    return apiError(
      'NO_SKY_FOR_POST',
      'postId is missing from the Devvit context'
    );
  }

  const [record, username] = await Promise.all([
    getSkyForPost(redis, postId),
    reddit.getCurrentUsername(),
  ]);
  if (!record) {
    return apiError('NO_SKY_FOR_POST', `Post ${postId} has no Nebus sky`);
  }
  const now = Date.now();

  return c.json<SkyResponse>({
    sky: record.sky,
    isToday: record.sky.date === utcDay(now),
    // Runs come with POST /api/start (phase 4).
    rankedRun: null,
    practiceRun: null,
    user: username ? newUser(username) : null,
    nextSkyAt: nextUtcMidnight(now),
    serverNow: now,
  });
});
