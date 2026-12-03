import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { publishDaily } from '../core/post';
import { submitPost } from './reddit';

export const menu = new Hono();

// INTERNAL.createPostMenu in src/shared/api.ts: /internal/menu/create-post.
// Same as the daily job: opens today's post, creating it only if it does not exist yet.
menu.post('/create-post', async (c) => {
  try {
    const post = await publishDaily(redis, submitPost, Date.now());
    return c.json<UiResponse>(
      {
        showToast: post.created
          ? "Today's sky is posted"
          : "Today's sky was already posted",
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.postId}`,
      },
      200
    );
  } catch (error) {
    console.error('create-post menu failed:', error);
    return c.json<UiResponse>({ showToast: "Could not post today's sky" }, 400);
  }
});
