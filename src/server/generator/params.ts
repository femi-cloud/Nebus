// Generator constants. Pure module: no @devvit imports.
// Geometry comes from the shared contract so client and server agree on the sky.
import type { Difficulty } from '../../shared/types.ts';

export {
  MIN_STAR_DISTANCE,
  SKY_HEIGHT,
  SKY_MARGIN,
  SKY_WIDTH,
  VERIFY_TOLERANCE,
} from '../../shared/types.ts';

export type LevelParams = {
  /** Total number of stars in the sky, figure included. */
  stars: number;
  /** Partial copies of the figure (2 or 3 of its segments) planted elsewhere. */
  nearMatches: number;
};

export const LEVELS: Record<Difficulty, LevelParams> = {
  1: { stars: 40, nearMatches: 0 },
  2: { stars: 45, nearMatches: 1 },
  3: { stars: 50, nearMatches: 2 },
  4: { stars: 54, nearMatches: 3 },
};

/**
 * Margin between a decoy and the sky border, in sky units. SKY_MARGIN (24) applies to
 * the figure only. With 24 for decoys too, random filling cannot reach 54 stars at
 * MIN_STAR_DISTANCE (measured: 0/30 skies by dart throwing, 11/30 with tight Bridson);
 * with 12 every measured sky reaches 57 or more.
 */
export const DECOY_MARGIN = 12;

/** A shape is not reused within this many days. */
export const SHAPE_COOLDOWN_DAYS = 14;

/** Decoy moves allowed to remove an extra copy of the figure, per seed. */
export const MAX_REPAIRS = 50;

/** Derived seeds tried (date + salt + n) before giving up. */
export const MAX_SEED_TRIES = 20;

/** Share of stars that twinkle, figure and decoys alike. */
export const TWINKLE_RATE = 0.25;

/** An occurrence covering at least this share of the figure's stars is a near match. */
export const NEAR_MATCH_COVERAGE = 0.5;

/**
 * ...and has at least this many matched stars. The base pair of the similarity always
 * matches, so without it any pair of sky stars would be half of a 4-star figure.
 */
export const NEAR_MATCH_MIN_STARS = 3;
