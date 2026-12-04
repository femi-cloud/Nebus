import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { publishDaily } from '../core/post';
import { ensureSalt } from '../core/sky';
import { postDigest, submitPost } from './reddit';

export const triggers = new Hono();

// On install: create the salt, then today's sky and post (and tomorrow's sky).
triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    await ensureSalt(redis);
    const post = await publishDaily(redis, submitPost, Date.now(), postDigest);
    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Sky of ${post.date} in r/${context.subredditName}: post ${post.postId} (${post.created ? 'created' : 'already there'}, trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error('on-app-install failed:', error);
    return c.json<TriggerResponse>(
      { status: 'error', message: 'Failed to create the daily post' },
      400
    );
  }
});
