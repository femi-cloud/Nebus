// Uniqueness verifier (geometric hashing). Pure module: no @devvit imports.
//
// A figure lives in its own unit square. An occurrence is a similarity (rotation,
// uniform scale, translation, optionally a mirror) that sends the figure's points
// onto sky stars, each within the tolerance. The sky is valid when exactly one
// complete occurrence exists, mirrored copies included.
import type { Point, StarId } from '../../shared/types.ts';
import {
  MIN_STAR_DISTANCE,
  NEAR_MATCH_COVERAGE,
  NEAR_MATCH_MIN_STARS,
  VERIFY_TOLERANCE,
} from './params.ts';

export type SkyPoint = Point & { id: StarId };

export type Figure = {
  /** Figure stars in the unit square. */
  points: readonly Point[];
  /** Pairs of indices into `points`. */
  edges: ReadonlyArray<readonly [number, number]>;
};

export type VerifyOptions = {
  /** Max distance between a projected figure point and a sky star, in sky units. */
  tolerance?: number;
  /**
   * Smallest figure size to consider, in sky units per unit-square unit. Defaults to
   * the size under which two figure stars would be closer than MIN_STAR_DISTANCE
   * (minus the tolerance on both ends): such a copy cannot exist in a valid sky.
   */
  minSize?: number;
  /** Occurrences covering less than this share of the figure are not reported. */
  minCoverage?: number;
  /** Occurrences with fewer matched stars than this are not reported either. */
  minStars?: number;
};

export type Occurrence = {
  /** Sky ids of the matched stars, ascending. */
  starIds: StarId[];
  /** For each figure point, the sky star it landed on, or null. */
  mapping: (StarId | null)[];
  /** Matched stars / figure stars, in (0, 1]. */
  coverage: number;
  /** True if the figure had to be reflected to match. */
  mirrored: boolean;
  /** Scale of the similarity, in sky units per unit-square unit. */
  size: number;
  /** Rotation of the similarity, in degrees, [0, 360). */
  angleDeg: number;
};

/** Smallest distance between two points of the figure, in unit-square units. */
export const figureMinGap = (points: readonly Point[]): number => {
  let min = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const p = points[i];
      const q = points[j];
      if (p && q) min = Math.min(min, Math.hypot(p.x - q.x, p.y - q.y));
    }
  }
  return min;
};

/* Spatial grid, so "is there a star near this point" does not scan the whole sky. */

const CELL = 32;

type Grid = { cells: Map<string, SkyPoint[]>; tolerance: number };

const cellKey = (cx: number, cy: number) => `${cx},${cy}`;

const buildGrid = (stars: readonly SkyPoint[], tolerance: number): Grid => {
  const cells = new Map<string, SkyPoint[]>();
  for (const star of stars) {
    const key = cellKey(Math.floor(star.x / CELL), Math.floor(star.y / CELL));
    const cell = cells.get(key);
    if (cell) cell.push(star);
    else cells.set(key, [star]);
  }
  return { cells, tolerance };
};

/** Closest star within the tolerance that is not already used, or null. */
const nearestStar = (
  grid: Grid,
  x: number,
  y: number,
  used: Set<StarId>
): SkyPoint | null => {
  const t = grid.tolerance;
  let best: SkyPoint | null = null;
  let bestDist = t;
  for (
    let cx = Math.floor((x - t) / CELL);
    cx <= Math.floor((x + t) / CELL);
    cx++
  ) {
    for (
      let cy = Math.floor((y - t) / CELL);
      cy <= Math.floor((y + t) / CELL);
      cy++
    ) {
      for (const star of grid.cells.get(cellKey(cx, cy)) ?? []) {
        if (used.has(star.id)) continue;
        const d = Math.hypot(star.x - x, star.y - y);
        if (d <= bestDist) {
          best = star;
          bestDist = d;
        }
      }
    }
  }
  return best;
};

/**
 * Every occurrence of the figure in the sky covering at least `minCoverage` of its stars
 * and at least `minStars` stars (capped at the figure size), mirrored copies included,
 * deduplicated by star set (a symmetric figure counts once).
 */
export const findOccurrences = (
  stars: readonly SkyPoint[],
  figure: Figure,
  options: VerifyOptions = {}
): Occurrence[] => {
  const k = figure.points.length;
  const minCoverage = options.minCoverage ?? NEAR_MATCH_COVERAGE;
  const minStars = options.minStars ?? NEAR_MATCH_MIN_STARS;
  const needed = Math.min(k, Math.max(Math.ceil(minCoverage * k), minStars));
  // A partial copy may miss any star, so every segment is tried as a base.
  return search(stars, figure, options, needed, figure.edges);
};

/**
 * Only the complete occurrences, much faster than findOccurrences: a candidate is
 * dropped at its first missing star. Every segment is still tried as a base, because
 * with a position tolerance a borderline copy can match from one base and not from
 * another; this keeps the result identical to fullOccurrences(findOccurrences(...)).
 */
export const findFullOccurrences = (
  stars: readonly SkyPoint[],
  figure: Figure,
  options: VerifyOptions = {}
): Occurrence[] =>
  search(stars, figure, options, figure.points.length, figure.edges);

const search = (
  stars: readonly SkyPoint[],
  figure: Figure,
  options: VerifyOptions,
  needed: number,
  bases: Figure['edges']
): Occurrence[] => {
  const tolerance = options.tolerance ?? VERIFY_TOLERANCE;
  const gap = figureMinGap(figure.points);
  const minSize =
    options.minSize ??
    (gap > 0 ? Math.max(0, MIN_STAR_DISTANCE - 2 * tolerance) / gap : 0);

  const k = figure.points.length;
  const grid = buildGrid(stars, tolerance);
  const found = new Map<string, Occurrence>();

  for (const mirrored of [false, true]) {
    // Mirror = reflect y; with every rotation this covers every reflection axis.
    const pts = figure.points.map((p) => ({
      x: p.x,
      y: mirrored ? -p.y : p.y,
    }));

    for (const [i, j] of bases) {
      const pi = pts[i];
      const pj = pts[j];
      if (!pi || !pj)
        throw new Error(`Edge [${i}, ${j}] points outside the figure`);
      const ex = pj.x - pi.x;
      const ey = pj.y - pi.y;
      const elen2 = ex * ex + ey * ey;
      if (elen2 === 0) continue;

      for (const a of stars) {
        for (const b of stars) {
          if (a.id === b.id) continue;
          const sx = b.x - a.x;
          const sy = b.y - a.y;
          // Complex ratio k = (b - a) / (pj - pi): rotation and scale of the similarity.
          const kr = (sx * ex + sy * ey) / elen2;
          const ki = (sy * ex - sx * ey) / elen2;
          const size = Math.hypot(kr, ki);
          if (size < minSize) continue;

          const mapping: (StarId | null)[] = new Array<StarId | null>(k).fill(
            null
          );
          const used = new Set<StarId>([a.id, b.id]);
          mapping[i] = a.id;
          mapping[j] = b.id;
          let matched = 2;
          let missed = 0;

          for (let m = 0; m < k && missed <= k - needed; m++) {
            if (m === i || m === j) continue;
            const p = pts[m];
            if (!p) continue;
            const dx = p.x - pi.x;
            const dy = p.y - pi.y;
            const star = nearestStar(
              grid,
              a.x + kr * dx - ki * dy,
              a.y + ki * dx + kr * dy,
              used
            );
            if (star) {
              mapping[m] = star.id;
              used.add(star.id);
              matched++;
            } else {
              missed++;
            }
          }
          if (matched < needed) continue;

          const starIds = [...used].sort((x, y) => x - y);
          const key = starIds.join(',');
          const previous = found.get(key);
          // Same star set already found: keep the non-mirrored reading if there is one.
          if (previous && (mirrored || !previous.mirrored)) continue;
          const angle = (Math.atan2(ki, kr) * 180) / Math.PI;
          found.set(key, {
            starIds,
            mapping,
            coverage: matched / k,
            mirrored,
            size,
            angleDeg: (angle + 360) % 360,
          });
        }
      }
    }
  }

  return [...found.values()];
};

/** Occurrences that cover the whole figure. */
export const fullOccurrences = (
  occurrences: readonly Occurrence[]
): Occurrence[] => occurrences.filter((o) => o.coverage === 1);

export const countFull = (occurrences: readonly Occurrence[]): number =>
  fullOccurrences(occurrences).length;

/**
 * Partial copies (coverage in [NEAR_MATCH_COVERAGE, 1), at least NEAR_MATCH_MIN_STARS
 * matched stars) that could fool the player.
 * A partial occurrence made only of stars of a complete occurrence is not counted:
 * it is the real figure seen through another similarity, not a decoy.
 */
export const nearMatches = (
  occurrences: readonly Occurrence[]
): Occurrence[] => {
  const fullSets = fullOccurrences(occurrences).map((o) => new Set(o.starIds));
  return occurrences.filter(
    (o) =>
      o.coverage >= NEAR_MATCH_COVERAGE &&
      o.coverage < 1 &&
      o.starIds.length >= NEAR_MATCH_MIN_STARS &&
      !fullSets.some((set) => o.starIds.every((id) => set.has(id)))
  );
};

/** True when the sky holds exactly one complete copy of the figure, mirrors included. */
export const isUnique = (
  stars: readonly SkyPoint[],
  figure: Figure,
  options: VerifyOptions = {}
): boolean => findFullOccurrences(stars, figure, options).length === 1;
