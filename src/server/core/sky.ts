// Daily sky storage: sky:{date}, sky:post:{postId}, shapes:used, app:salt.
// No @devvit import: callers pass the Redis client as a Store.
import type {
  DateKey,
  Difficulty,
  Edge,
  SkyPublic,
  StarId,
} from '../../shared/types.ts';
import { SKY_EPOCH } from '../../shared/types.ts';
import {
  daysBetween,
  levelForDate,
  pickShape,
} from '../generator/difficulty.ts';
import { generateSky } from '../generator/generate.ts';
import { createRng, seedFrom } from '../generator/rng.ts';
import { SHAPES } from '../generator/shapes.ts';
import {
  isDifficulty,
  isEdgeList,
  isSkyPublic,
  isStarIdList,
  parseAs,
} from './guards.ts';
import { KEYS, withLock, type Store } from './store.ts';
import { utcDay } from './time.ts';

/** Storage id of the demo sky (sky:demo). Never a date: no daily code path can reach it. */
export const DEMO_SKY_ID = 'demo';

/** What the server knows about a sky. Only `sky` is sent before the win. */
export type SkyRecord = {
  /** Storage id: the UTC day for a daily sky, DEMO_SKY_ID for the demo sky. Run keys use it. */
  id: string;
  /** True for the demo sky: practice only, its solution is public (Demo Tour). */
  demo: boolean;
  /** Calendar day shown with the sky (sky.date). For the demo: the day it was generated. */
  date: DateKey;
  sky: SkyPublic;
  /** The figure's segments, as sky star ids. Server-side only until the win. */
  solution: Edge[];
  /** Sky id of each figure star (hints). Server-side only. */
  figureStarIds: StarId[];
  shapeId: string;
  /** One educational line for real constellations, null otherwise. */
  fact: string | null;
  level: Difficulty;
  difficultyScore: number;
  /** Partial copies planted by the generator. */
  nearMatches: number;
  /** The daily post, null until it is created. */
  postId: string | null;
};

/** Public number: days since SKY_EPOCH + 1 (zero or negative before the epoch). */
export const skyNumber = (date: DateKey): number =>
  daysBetween(SKY_EPOCH, date) + 1;

/** The install's secret salt, created once (first caller wins). */
export const ensureSalt = async (store: Store): Promise<string> => {
  const existing = await store.get(KEYS.salt);
  if (existing) return existing;
  const candidate = crypto.randomUUID(); // cryptographically random: the salt must not be guessable
  await store.set(KEYS.salt, candidate, { nx: true });
  const salt = await store.get(KEYS.salt);
  if (!salt) throw new Error('Could not create app:salt');
  return salt;
};

const readNumber = (raw: string | undefined, what: string): number => {
  const n = Number(raw);
  if (raw === undefined || !Number.isFinite(n))
    throw new Error(`Corrupt ${what}`);
  return n;
};

/** The stored sky of a day (or DEMO_SKY_ID), or null if it was never generated. */
export const readSky = async (
  store: Store,
  id: string
): Promise<SkyRecord | null> => {
  const h = await store.hGetAll(KEYS.sky(id));
  if (!h.sky) return null;
  const level = readNumber(h.level, `sky:${id} level`);
  if (!isDifficulty(level)) throw new Error(`Corrupt sky:${id} level`);
  const sky = parseAs(h.sky, isSkyPublic, `sky:${id} sky`);
  return {
    id,
    demo: id === DEMO_SKY_ID,
    date: sky.date,
    sky,
    solution: parseAs(h.solution, isEdgeList, `sky:${id} solution`),
    figureStarIds: parseAs(
      h.figureStarIds,
      isStarIdList,
      `sky:${id} figureStarIds`
    ),
    shapeId: h.shapeId ?? '',
    fact: h.fact ? h.fact : null,
    level,
    difficultyScore: readNumber(h.difficultyScore, `sky:${id} difficultyScore`),
    nearMatches: readNumber(h.nearMatches, `sky:${id} nearMatches`),
    postId: h.postId ? h.postId : null,
  };
};

/** shapeId → last day it was used, for the 14-day cooldown. */
const shapeUsage = async (store: Store): Promise<Map<string, DateKey>> => {
  const members = await store.zRange(KEYS.shapesUsed, 0, -1);
  return new Map(members.map(({ member, score }) => [member, utcDay(score)]));
};

/** One HSET: all fields appear together. readSky treats a hash without `sky` as absent. */
const storeRecord = async (store: Store, record: SkyRecord): Promise<void> => {
  await store.hSet(KEYS.sky(record.id), {
    solution: JSON.stringify(record.solution),
    figureStarIds: JSON.stringify(record.figureStarIds),
    shapeId: record.shapeId,
    fact: record.fact ?? '',
    level: String(record.level),
    difficultyScore: String(record.difficultyScore),
    nearMatches: String(record.nearMatches),
    sky: JSON.stringify(record.sky),
  });
};

const generateAndStore = async (
  store: Store,
  date: DateKey
): Promise<SkyRecord> => {
  const salt = await ensureSalt(store);
  const level = levelForDate(date);
  const shape = pickShape(date, level, await shapeUsage(store), salt);
  const generated = generateSky({ date, shape, level, salt });
  const record: SkyRecord = {
    id: date,
    demo: false,
    date,
    sky: {
      date,
      number: skyNumber(date),
      difficulty: level,
      stars: generated.stars,
      shape: generated.preview,
    },
    solution: generated.solution,
    figureStarIds: generated.figureStarIds,
    shapeId: shape.id,
    fact: shape.fact,
    level,
    difficultyScore: generated.difficultyScore,
    nearMatches: generated.nearMatches,
    postId: null,
  };
  await storeRecord(store, record);
  await store.zAdd(KEYS.shapesUsed, {
    member: shape.id,
    score: Date.parse(`${date}T00:00:00Z`),
  });
  return record;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The sky of a day, generated and stored on first use. Idempotent and safe under
 * concurrent calls: one caller generates, the others wait for its result.
 */
export const ensureSky = (store: Store, date: DateKey): Promise<SkyRecord> =>
  ensureStored(store, date, () => generateAndStore(store, date));

/** Reads sky:{id}, or makes it under the lock sky:{id} while the other callers wait. */
const ensureStored = async (
  store: Store,
  id: string,
  make: () => Promise<SkyRecord>
): Promise<SkyRecord> => {
  const existing = await readSky(store, id);
  if (existing) return existing;
  const made = await withLock(store, `sky:${id}`, async () => {
    // Another caller may have finished between our read and our lock.
    return (await readSky(store, id)) ?? (await make());
  });
  if (made) return made;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const ready = await readSky(store, id);
    if (ready) return ready;
  }
  throw new Error(`Timed out waiting for sky:${id}`);
};

/** Shapes of the demo sky: small enough for a guided first game. */
export const DEMO_MIN_STARS = 5;
export const DEMO_MAX_STARS = 7;

/**
 * The demo sky (sky:demo), made once: its own seed ("demo" + salt), level 1, a shape
 * of 5 to 7 stars. Never tied to a calendar day and never in shapes:used, so it is
 * never a daily sky and never sends a daily solution early. Shown as "Nebus #0".
 */
export const ensureDemoSky = (store: Store, now: number): Promise<SkyRecord> =>
  ensureStored(store, DEMO_SKY_ID, async () => {
    const salt = await ensureSalt(store);
    const candidates = SHAPES.filter(
      (shape) =>
        shape.points.length >= DEMO_MIN_STARS &&
        shape.points.length <= DEMO_MAX_STARS
    ).sort((a, b) => a.id.localeCompare(b.id));
    const shape = createRng(seedFrom(`${DEMO_SKY_ID}:shape:${salt}`)).pick(
      candidates
    );
    const level = 1;
    const generated = generateSky({ date: DEMO_SKY_ID, shape, level, salt });
    const date = utcDay(now);
    const record: SkyRecord = {
      id: DEMO_SKY_ID,
      demo: true,
      date,
      sky: {
        date,
        number: 0,
        difficulty: level,
        stars: generated.stars,
        shape: generated.preview,
      },
      solution: generated.solution,
      figureStarIds: generated.figureStarIds,
      shapeId: shape.id,
      fact: shape.fact,
      level,
      difficultyScore: generated.difficultyScore,
      nearMatches: generated.nearMatches,
      postId: null,
    };
    await storeRecord(store, record);
    return record;
  });

/** Ranked play is open: the sky of the current UTC day, never the demo. */
export const isTodaySky = (record: SkyRecord, now: number): boolean =>
  !record.demo && record.sky.date === utcDay(now);

export type Regenerated =
  { ok: true; record: SkyRecord } | { ok: false; reason: 'HAS_POST' | 'BUSY' };

/**
 * Moderator tool: drops the sky of `date` and generates it again with the current
 * settings, only while it has no post (a posted sky is never touched). Its shape is
 * removed from shapes:used first, so the cooldown sees the new pick only.
 */
export const regenerateSky = async (
  store: Store,
  date: DateKey
): Promise<Regenerated> => {
  const done = await withLock(
    store,
    `sky:${date}`,
    async (): Promise<Regenerated> => {
      if (await store.hGet(KEYS.sky(date), 'postId')) {
        return { ok: false, reason: 'HAS_POST' };
      }
      const shapeId = await store.hGet(KEYS.sky(date), 'shapeId');
      if (shapeId) {
        const usedOn = Date.parse(`${date}T00:00:00Z`);
        const used = await store.zRange(KEYS.shapesUsed, 0, -1);
        // Only if this day is its last use (else the entry belongs to another day).
        if (used.some((m) => m.member === shapeId && m.score === usedOn)) {
          await store.zRem(KEYS.shapesUsed, [shapeId]);
        }
      }
      await store.del(KEYS.sky(date));
      return { ok: true, record: await generateAndStore(store, date) };
    }
  );
  return done ?? { ok: false, reason: 'BUSY' };
};

/** The sky shown by a post, or null if the post is not a Nebus daily post. */
export const getSkyForPost = async (
  store: Store,
  postId: string
): Promise<SkyRecord | null> => {
  const date = await store.get(KEYS.skyOfPost(postId));
  return date ? readSky(store, date) : null;
};
