import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import { publishDaily } from '../core/post';
import { submitPost } from './reddit';

export const scheduler = new Hono();

/**
 * INTERNAL.dailySky, every day at 00:00 UTC (devvit.json): today's sky and post,
 * then tomorrow's sky ahead of time. Idempotent: a second run changes nothing.
 */
scheduler.post('/daily-sky', async (c) => {
  try {
    const post = await publishDaily(redis, submitPost, Date.now());
    console.log(
      `daily-sky: ${post.date} post ${post.postId} (${post.created ? 'created' : 'already there'})`
    );
    return c.json({ status: 'ok', ...post }, 200);
  } catch (error) {
    console.error('daily-sky failed:', error);
    return c.json({ status: 'error', message: String(error) }, 500);
  }
});
