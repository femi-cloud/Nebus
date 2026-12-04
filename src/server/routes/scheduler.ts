import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import { publishDaily } from '../core/post';
import { postDigest, submitPost } from './reddit';

export const scheduler = new Hono();

/**
 * INTERNAL.dailySky, every hour on the hour (devvit.json): the 00:00 UTC run posts
 * today's sky and generates tomorrow's; the other runs change nothing (idempotent)
 * but repair a missed or failed midnight run within the hour, with nobody around.
 */
scheduler.post('/daily-sky', async (c) => {
  try {
    const post = await publishDaily(redis, submitPost, Date.now(), postDigest);
    console.log(
      `daily-sky: ${post.date} post ${post.postId} (${post.created ? 'created' : 'already there'})`
    );
    return c.json({ status: 'ok', ...post }, 200);
  } catch (error) {
    console.error('daily-sky failed:', error);
    return c.json({ status: 'error', message: String(error) }, 500);
  }
});
