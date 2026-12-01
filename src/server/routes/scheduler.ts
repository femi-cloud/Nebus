import { Hono } from 'hono';

export const scheduler = new Hono();

/** Runs every day at 00:00 UTC (devvit.json). Sky generation and the daily post come on day 5. */
scheduler.post('/daily-sky', async (c) => {
  console.log(
    `daily-sky: triggered at ${new Date().toISOString()} (not implemented yet)`
  );
  return c.json({ status: 'ok' }, 200);
});
