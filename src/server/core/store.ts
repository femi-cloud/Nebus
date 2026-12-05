// The subset of the Devvit Redis client used by the core. Routes pass `redis` from
// @devvit/web/server; tests pass an in-memory fake. No @devvit import here, so the
// core logic runs under `node --test`.

export type ZMember = { member: string; score: number };

export type Store = {
  get(key: string): Promise<string | undefined>;
  set(
    key: string,
    value: string,
    options?: { nx?: boolean; expiration?: Date }
  ): Promise<string>;
  del(...keys: string[]): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  zAdd(key: string, ...members: ZMember[]): Promise<number>;
  zRange(key: string, start: number, stop: number): Promise<ZMember[]>;
  /** 0-based ascending rank, undefined if the member is absent. */
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  zRem(key: string, members: string[]): Promise<number>;
};

/** Redis keys (see the spec, "Données et endpoints"). */
export const KEYS = {
  /** Secret per install, mixed into every sky seed. */
  salt: 'app:salt',
  /** Hash: the sky of a UTC day (public part, solution, shape, post id). */
  sky: (date: string) => `sky:${date}`,
  /** String: storage id of the sky shown by a post (a UTC day, or 'demo'). */
  skyOfPost: (postId: string) => `sky:post:${postId}`,
  /** String '1' on demo posts (Demo Tour). */
  demoPost: (postId: string) => `demo:post:${postId}`,
  /** Sorted set: shapeId, score = epoch ms of the day it was last used. */
  shapesUsed: 'shapes:used',
  /** Short-lived lock, so two callers never generate or post the same day twice. */
  lock: (name: string) => `lock:${name}`,
  /** Hash: the ranked run of a day (field `state`) and its answers (fields `seq:{n}`). */
  ranked: (date: string, userId: string) => `run:${date}:${userId}`,
  /** Hash: the current practice run on the sky of a day, same fields as `ranked`. */
  practice: (date: string, userId: string) => `practice:${date}:${userId}`,
  /** Hash: player profile (streak, tutorial, join). */
  user: (userId: string) => `user:${userId}`,
  /** Sorted set: ranked finishers of a day, member userId, score compositeScore. */
  stats: (date: string) => `stats:${date}`,
  /** Hash: ranked runs of a day, userId -> 'started' or misses before the first valid segment. */
  diag: (date: string) => `diag:${date}`,
};

/**
 * Runs `work` under a lock. Ownership is checked by reading the token back, so it
 * does not depend on what SET NX returns. The lock expires on its own if we crash.
 * Returns null when someone else holds the lock.
 */
export const withLock = async <T>(
  store: Store,
  name: string,
  work: () => Promise<T>,
  ttlMs = 60_000
): Promise<T | null> => {
  const key = KEYS.lock(name);
  const token = `${Date.now()}-${Math.random()}`;
  await store.set(key, token, {
    nx: true,
    expiration: new Date(Date.now() + ttlMs),
  });
  if ((await store.get(key)) !== token) return null;
  try {
    return await work();
  } finally {
    await store.del(key);
  }
};

/**
 * Like withLock, but waits for the lock instead of giving up (one player's requests
 * on one run are short). Throws when still busy after `tries`, which the API turns
 * into a 500: the client retries, and `seq` makes the retry safe.
 */
export const withLockWait = async <T>(
  store: Store,
  name: string,
  work: () => Promise<T>,
  { tries = 40, delayMs = 50, ttlMs = 10_000 } = {}
): Promise<T> => {
  for (let i = 0; i < tries; i++) {
    const done = await withLock(
      store,
      name,
      async () => ({ value: await work() }),
      ttlMs
    );
    if (done) return done.value;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw new Error(`Lock ${name} is still busy`);
};
