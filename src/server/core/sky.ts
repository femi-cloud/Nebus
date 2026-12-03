import type { DateKey, Edge, SkyPublic, StarId } from '../../shared/types';
import { SKY_EPOCH } from '../../shared/types';
import { daysBetween, levelForDate, pickShape } from '../generator/difficulty';
import { generateSky } from '../generator/generate';

/** What the server knows about a sky. Only `sky` is ever sent before the win. */
export type SkyRecord = {
  sky: SkyPublic;
  /** The figure's segments, as sky star ids. Server-side only until the win. */
  solution: Edge[];
  /** Sky id of each figure star, for hints. Server-side only. */
  figureStarIds: StarId[];
  shapeId: string;
  /** One educational line for real constellations, null otherwise. */
  fact: string | null;
  difficultyScore: number;
};

const utcDay = (now: Date): DateKey => now.toISOString().slice(0, 10);

/** Public number: days since SKY_EPOCH + 1 (zero or negative before the epoch). */
export const skyNumber = (date: DateKey): number =>
  daysBetween(SKY_EPOCH, date) + 1;

/**
 * Today's generated sky. Until Redis lands (phase 3), every post gets today's sky,
 * built from a fixed development salt and no shape history.
 */
export const getSkyForPost = async (
  _postId: string,
  now: Date = new Date()
): Promise<SkyRecord> => {
  const date = utcDay(now);
  const level = levelForDate(date);
  const shape = pickShape(date, level, new Map(), 'dev');
  const generated = generateSky({ date, shape, level, salt: 'dev' });
  return {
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
    difficultyScore: generated.difficultyScore,
  };
};
