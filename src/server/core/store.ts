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
};

/** Redis keys (see the spec, "Données et endpoints"). */
export const KEYS = {
  /** Secret per install, mixed into every sky seed. */
  salt: 'app:salt',
  /** Hash: the sky of a UTC day (public part, solution, shape, post id). */
  sky: (date: string) => `sky:${date}`,
  /** String: UTC day of the sky shown by a post. */
  skyOfPost: (postId: string) => `sky:post:${postId}`,
  /** Sorted set: shapeId, score = epoch ms of the day it was last used. */
  shapesUsed: 'shapes:used',
  /** Short-lived lock, so two callers never generate or post the same day twice. */
  lock: (name: string) => `lock:${name}`,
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
