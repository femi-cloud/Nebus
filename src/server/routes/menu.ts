import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { dayDifficulty, difficultyLine } from '../core/diag';
import {
  createDemoPost,
  nextDay,
  previousDay,
  publishDaily,
} from '../core/post';
import { regenerateSky } from '../core/sky';
import { utcDay } from '../core/time';
import { postDigest, submitPost } from './reddit';

export const menu = new Hono();

// INTERNAL.createPostMenu in src/shared/api.ts: /internal/menu/create-post.
// Same as the daily job: opens today's post, creating it only if it does not exist yet.
menu.post('/create-post', async (c) => {
  try {
    const post = await publishDaily(redis, submitPost, Date.now(), postDigest);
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

// Regenerates tomorrow's (UTC) sky with the current settings, if it has no post yet.
// Today's sky is never touched. The toast never names the shape (moderators play too).
menu.post('/regenerate-tomorrow', async (c) => {
  const date = nextDay(utcDay(Date.now()));
  try {
    const outcome = await regenerateSky(redis, date);
    const showToast = outcome.ok
      ? `Sky of ${date} regenerated: ${outcome.record.sky.stars.length} stars, level ${outcome.record.level}`
      : outcome.reason === 'HAS_POST'
        ? `The sky of ${date} is already posted: nothing changed`
        : `The sky of ${date} is being generated: try again in a minute`;
    return c.json<UiResponse>({ showToast }, 200);
  } catch (error) {
    console.error('regenerate-tomorrow menu failed:', error);
    return c.json<UiResponse>(
      { showToast: `Could not regenerate the sky of ${date}` },
      400
    );
  }
});

// Posts a demo sky (Demo Tour): the shared demo sky, practice only, never ranked.
// A new post on every use.
menu.post('/create-demo-post', async (c) => {
  try {
    const { postId } = await createDemoPost(redis, submitPost, Date.now());
    return c.json<UiResponse>(
      {
        showToast: 'Demo sky posted',
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${postId}`,
      },
      200
    );
  } catch (error) {
    console.error('create-demo-post menu failed:', error);
    return c.json<UiResponse>(
      { showToast: 'Could not post the demo sky' },
      400
    );
  }
});

// Difficulty report: misses before the first valid segment on ranked runs, today and
// the 7 days before. Today in the toast, every day in the logs (devvit logs).
// Numbers only: the toast never names the shape (moderators play too).
const REPORT_DAYS = 8;

menu.post('/difficulty-report', async (c) => {
  try {
    const dates: string[] = [];
    let date = utcDay(Date.now());
    while (dates.length < REPORT_DAYS) {
      dates.push(date);
      date = previousDay(date);
    }
    const days = await Promise.all(
      dates.map((date) => dayDifficulty(redis, date))
    );
    for (const day of days) console.log(`difficulty ${difficultyLine(day)}`);
    const [today] = days;
    return c.json<UiResponse>(
      {
        showToast: today
          ? `${difficultyLine(today)} (7 more days in the logs)`
          : 'No data',
      },
      200
    );
  } catch (error) {
    console.error('difficulty-report menu failed:', error);
    return c.json<UiResponse>(
      { showToast: 'Could not build the difficulty report' },
      400
    );
  }
});
