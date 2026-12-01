import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { ApiError, SkyResponse } from '../../shared/api';
import type { RunState } from '../../shared/types';
import { getSkyForPost } from '../core/sky';

export const api = new Hono();

api.get('/sky', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ApiError>(
      {
        type: 'error',
        code: 'NO_SKY',
        message: 'postId is missing from the Devvit context',
      },
      400
    );
  }

  try {
    const [record, username] = await Promise.all([
      getSkyForPost(postId),
      reddit.getCurrentUsername(),
    ]);
    const loggedIn = Boolean(username);

    const run: RunState = {
      mode: loggedIn ? 'ranked' : 'free',
      status: 'new',
      found: [],
      edgeCount: record.solution.length,
      misses: 0,
      hints: [],
      elapsedMs: null,
      lastSeq: 0,
    };

    return c.json<SkyResponse>({
      type: 'sky',
      sky: record.sky,
      run,
      streak: 0,
      showTutorial: true,
      loggedIn,
    });
  } catch (error) {
    console.error(`GET /api/sky failed for post ${postId}:`, error);
    return c.json<ApiError>(
      { type: 'error', code: 'INTERNAL', message: 'Could not load the sky' },
      500
    );
  }
});
