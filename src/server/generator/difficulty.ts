// Daily difficulty curve, shape rotation and difficulty score. Pure module: no @devvit imports.
import type { DateKey, Difficulty } from '../../shared/types.ts';
import { LEVELS, SHAPE_COOLDOWN_DAYS, type LevelParams } from './params.ts';
import { createRng, seedFrom } from './rng.ts';
import { SHAPES, type ShapeDef } from './shapes.ts';

const DAY_MS = 86_400_000;

const parseDay = (date: DateKey): number => {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms))
    throw new Error(`Bad date "${date}", expected YYYY-MM-DD`);
  return ms;
};

/** Whole days from a to b (b - a). */
export const daysBetween = (a: DateKey, b: DateKey): number =>
  Math.round((parseDay(b) - parseDay(a)) / DAY_MS);

/** Level by UTC weekday: Monday 1, Tuesday and Wednesday 2, Thursday and Friday 3, weekend 4. */
export const levelForDate = (date: DateKey): Difficulty => {
  const weekday = new Date(parseDay(date)).getUTCDay(); // 0 = Sunday
  if (weekday === 1) return 1;
  if (weekday === 2 || weekday === 3) return 2;
  if (weekday === 4 || weekday === 5) return 3;
  return 4;
};

export const paramsForDate = (
  date: DateKey
): LevelParams & { level: Difficulty } => {
  const level = levelForDate(date);
  return { level, ...LEVELS[level] };
};

/** When each shape was last used: shapeId → date. */
export type ShapeUsage = ReadonlyMap<string, DateKey>;

/**
 * The shape of the day: one of the requested level not used within SHAPE_COOLDOWN_DAYS.
 * If that level has none left, the closest level (the easier one on a tie).
 * Deterministic for a given date, salt and usage.
 */
export const pickShape = (
  date: DateKey,
  level: Difficulty,
  recentlyUsed: ShapeUsage,
  salt = '',
  shapes: readonly ShapeDef[] = SHAPES
): ShapeDef => {
  const rested = shapes.filter((shape) => {
    const last = recentlyUsed.get(shape.id);
    return (
      last === undefined ||
      Math.abs(daysBetween(last, date)) >= SHAPE_COOLDOWN_DAYS
    );
  });
  if (rested.length === 0) throw new Error(`No shape available on ${date}`);

  const distance = (shape: ShapeDef) => Math.abs(shape.difficulty - level);
  const best = Math.min(...rested.map(distance));
  const closest = rested.filter((shape) => distance(shape) === best);
  const easiest = Math.min(...closest.map((shape) => shape.difficulty));
  const candidates = closest
    .filter((shape) => shape.difficulty === easiest)
    .sort((a, b) => a.id.localeCompare(b.id));

  return createRng(seedFrom(`${date}:shape:${salt}`)).pick(candidates);
};

export type DifficultyInputs = {
  /** Stars in the sky, figure included. */
  starCount: number;
  /** Partial copies of the figure planted by the generator. */
  plantedCopies: number;
  /** Other stars inside the figure's circle, per figure star. */
  localDensity: number;
};

/**
 * Calibration metric stored with the sky (not sent to the client): higher is harder.
 * Roughly 40 for an empty Monday sky, 100+ for a crowded weekend. To recalibrate after
 * the day-8 playtest.
 */
export const difficultyScore = ({
  starCount,
  plantedCopies,
  localDensity,
}: DifficultyInputs): number =>
  Math.round(starCount + 15 * plantedCopies + 20 * localDensity);
