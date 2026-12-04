// Typed access to the shape library (src/shared/data/shapes.json).
// Pure module: no @devvit imports.
import type { Difficulty, Point, ShapeCredit } from '../../shared/types.ts';
import library from '../../shared/data/shapes.json' with { type: 'json' };

export type ShapeDef = {
  id: string;
  name: string;
  credit: ShapeCredit;
  /** One educational line for real constellations, null otherwise. */
  fact: string | null;
  /** Where and when to see the real constellation; null for invented and player shapes. */
  observe: ShapeObserve | null;
  /** Level the shape is meant for, 1 (easy) to 4 (hard). */
  difficulty: Difficulty;
  /** Figure stars in the unit square, x right, y down. */
  points: Point[];
  /** Apparent magnitude of each figure star (astronomical: smaller is brighter). */
  mags: number[];
  /** Pairs of indices into `points`. */
  edges: (readonly [number, number])[];
};

/** Static part of ObserveInfo (inSeasonNow is computed per request). */
export type ShapeObserve = {
  bestMonth: number;
  latitudes: readonly [number, number];
  pointer: string;
  /** Declination of the figure's center, in degrees. */
  dec: number;
};

const toObserve = (
  raw: (typeof library.shapes)[number]
): ShapeObserve | null => {
  const o = 'observe' in raw ? raw.observe : undefined;
  if (!o) return null;
  const [south, north] = o.latitudes;
  if (south === undefined || north === undefined) {
    throw new Error(`Shape "${raw.id}" has a bad latitude band`);
  }
  return {
    bestMonth: o.bestMonth,
    latitudes: [south, north],
    pointer: o.pointer,
    dec: o.dec,
  };
};

const isDifficulty = (n: number): n is Difficulty =>
  n === 1 || n === 2 || n === 3 || n === 4;

const toCredit = (source: string, credit: string | null): ShapeCredit => {
  if (source === 'real') return { kind: 'real' };
  if (source === 'invented') return { kind: 'invented' };
  if (source === 'player' && credit)
    return { kind: 'player', username: credit };
  throw new Error(`Unknown shape source "${source}"`);
};

const toShape = (raw: (typeof library.shapes)[number]): ShapeDef => {
  if (!isDifficulty(raw.difficulty)) {
    throw new Error(`Shape "${raw.id}" has difficulty ${raw.difficulty}`);
  }
  return {
    id: raw.id,
    name: raw.name,
    credit: toCredit(raw.source, raw.credit),
    fact: raw.fact,
    observe: toObserve(raw),
    difficulty: raw.difficulty,
    points: raw.stars.map(({ x, y }) => ({ x, y })),
    mags: raw.stars.map(({ mag }) => mag),
    edges: raw.edges.map(([a, b]): readonly [number, number] => {
      if (
        a === undefined ||
        b === undefined ||
        !raw.stars[a] ||
        !raw.stars[b]
      ) {
        throw new Error(`Shape "${raw.id}" has a bad edge`);
      }
      return [a, b];
    }),
  };
};

export const SHAPES: readonly ShapeDef[] = library.shapes.map(toShape);

export const getShape = (id: string): ShapeDef => {
  const shape = SHAPES.find((s) => s.id === id);
  if (!shape) throw new Error(`Shape "${id}" not found`);
  return shape;
};
