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
  1: { stars: 34, nearMatches: 0 },
  2: { stars: 38, nearMatches: 1 },
  3: { stars: 42, nearMatches: 2 },
  4: { stars: 46, nearMatches: 3 },
};

/** The preview is drawn with the sky's rotation up to this level, canonical above. */
export const SKY_ORIENTED_MAX_LEVEL: Difficulty = 3;

/** ShapePreview.span (true-scale figure) is sent up to this level, absent above. */
export const SPAN_MAX_LEVEL: Difficulty = 3;

/**
 * Margin between a decoy and the sky border, in sky units. Same as SKY_MARGIN on
 * purpose: with a smaller one, any star near the border would be a sure decoy
 * (invariant 1). Measured at 34 to 46 stars: 0 failures over 1200 skies; plain dart
 * throwing falls short of 46 in about 1 sky in 4, the dense fill then takes over.
 * (It was 12 while the weekend sky had 54 stars, which 24 could not reach.)
 */
export const DECOY_MARGIN = 24;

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
