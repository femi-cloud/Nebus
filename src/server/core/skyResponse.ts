// GET /api/sky body, built from the stored sky and the viewer. No @devvit import.
import type { SkyResponse } from '../../shared/api.ts';
import type { PlayMode } from '../../shared/types.ts';
import { readRun, type Player } from './run.ts';
import { isTodaySky, type SkyRecord } from './sky.ts';
import { dayPulse } from './stats.ts';
import type { Store } from './store.ts';
import { nextUtcMidnight, utcDay } from './time.ts';
import { readUser } from './user.ts';

/**
 * The sky of a post and the viewer's state. `userId` is undefined when logged out.
 * Only a demo post carries `demo` (its solution, for the Demo Tour): a daily post
 * never does, since its solution must stay hidden until the win (invariant 1).
 */
export const buildSkyResponse = async (
  store: Store,
  record: SkyRecord,
  userId: string | undefined,
  username: string | undefined,
  now: number
): Promise<SkyResponse> => {
  const player = (mode: PlayMode): Player | null =>
    userId ? { record, userId, mode } : null;
  const ranked = player('ranked');
  const practice = player('practice');
  const [rankedRun, practiceRun, user, today] = await Promise.all([
    ranked ? readRun(store, ranked) : null,
    practice ? readRun(store, practice) : null,
    userId && username ? readUser(store, userId, username, utcDay(now)) : null,
    dayPulse(store, utcDay(now)),
  ]);

  return {
    sky: record.sky,
    isToday: isTodaySky(record, now),
    rankedRun,
    practiceRun,
    user,
    nextSkyAt: nextUtcMidnight(now),
    serverNow: now,
    today,
    ...(record.demo ? { demo: { solution: record.solution } } : {}),
  };
};
