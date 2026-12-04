// Daily sky generator. Pure module: no @devvit imports.
//
// 1. Seed from date + salt (+ n on retries).
// 2. Place the figure: random rotation, size between the one that keeps its stars
//    MIN_STAR_DISTANCE apart and the largest that fits inside SKY_MARGIN at that angle.
// 3. Plant the level's partial copies of the figure elsewhere, with another rotation.
// 4. Fill with decoys, at least MIN_STAR_DISTANCE from every star.
// 5. While another complete copy of the figure exists, move one of its decoys
//    (MAX_REPAIRS), else try the next derived seed (MAX_SEED_TRIES).
// 6. Shuffle the stars so figure ids say nothing; draw magnitudes and twinkle for
//    decoys from the same distribution as the figure's (invariant 1).
import { toEdge } from '../../shared/api.ts';
import type {
  DateKey,
  Difficulty,
  Edge,
  Magnitude,
  Point,
  ShapePreview,
  Star,
  StarId,
} from '../../shared/types.ts';
import { difficultyScore } from './difficulty.ts';
import {
  DECOY_MARGIN,
  LEVELS,
  SKY_ORIENTED_MAX_LEVEL,
  SPAN_MAX_LEVEL,
  MAX_REPAIRS,
  MAX_SEED_TRIES,
  MIN_STAR_DISTANCE,
  NEAR_MATCH_COVERAGE,
  NEAR_MATCH_MIN_STARS,
  SKY_HEIGHT,
  SKY_MARGIN,
  SKY_WIDTH,
  TWINKLE_RATE,
  VERIFY_TOLERANCE,
} from './params.ts';
import { createRng, seedFrom, type Rng } from './rng.ts';
import type { ShapeDef } from './shapes.ts';
import {
  figureMinGap,
  findFullOccurrences,
  findOccurrences,
  nearMatches,
  type SkyPoint,
} from './verify.ts';

export type GenerateInput = {
  date: DateKey;
  shape: ShapeDef;
  level: Difficulty;
  /** Secret per install (app:salt), so skies cannot be predicted from the date. */
  salt: string;
};

/** Where the figure sits: its unit square's center (0.5, 0.5) goes to (cx, cy). */
export type FigureTransform = {
  angleDeg: number;
  /** Sky units per unit-square unit. */
  size: number;
  cx: number;
  cy: number;
};

export type GeneratedSky = {
  stars: Star[];
  /** Figure segments as sky star ids, each normalized with toEdge, sorted. */
  solution: Edge[];
  /** Sky id of each figure point, in the shape's own order. */
  figureStarIds: StarId[];
  preview: ShapePreview;
  /** Partial copies planted (and found by the verifier): the level's target. */
  nearMatches: number;
  /** Accidental near matches with 4 stars or more. Diagnostic only, never blocking. */
  accidentalNearMatches: number;
  /** Other stars inside the figure's circle, per figure star. */
  localDensity: number;
  difficultyScore: number;
  transform: FigureTransform;
  /** Derived seeds used (0 = the first seed worked). */
  seedRetries: number;
  /** Decoys moved to remove extra copies of the figure. */
  repairs: number;
};

/* Geometry --------------------------------------------------------------- */

const round1 = (n: number) => Math.round(n * 10) / 10;
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Offsets from the square's center, rotated (y down, angle clockwise on screen). */
const rotatedOffsets = (
  points: readonly Point[],
  angleDeg: number
): Point[] => {
  const a = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return points.map((p) => {
    const dx = p.x - 0.5;
    const dy = p.y - 0.5;
    return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
  });
};

const bounds = (points: readonly Point[]) => ({
  minX: Math.min(...points.map((p) => p.x)),
  maxX: Math.max(...points.map((p) => p.x)),
  minY: Math.min(...points.map((p) => p.y)),
  maxY: Math.max(...points.map((p) => p.y)),
});

type Placed = { transform: FigureTransform; points: Point[] };

/**
 * Random rotation, size and position for `points` (unit square) so that every point
 * stays `margin` away from the border and the size is between `minSize` and `sizeCap`.
 * Redraws the angle when no size fits; null after 100 angles.
 */
const placeRandomly = (
  points: readonly Point[],
  minSize: number,
  margin: number,
  rng: Rng,
  sizeCap = Infinity
): Placed | null => {
  for (let attempt = 0; attempt < 100; attempt++) {
    const angleDeg = rng.range(0, 360);
    const offsets = rotatedOffsets(points, angleDeg);
    const b = bounds(offsets);
    const maxSize = Math.min(
      sizeCap,
      (SKY_WIDTH - 2 * margin) / Math.max(b.maxX - b.minX, 1e-9),
      (SKY_HEIGHT - 2 * margin) / Math.max(b.maxY - b.minY, 1e-9)
    );
    if (maxSize < minSize) continue;
    const size = rng.range(minSize, maxSize);
    const cx = rng.range(
      margin - b.minX * size,
      SKY_WIDTH - margin - b.maxX * size
    );
    const cy = rng.range(
      margin - b.minY * size,
      SKY_HEIGHT - margin - b.maxY * size
    );
    return {
      transform: { angleDeg, size, cx, cy },
      points: offsets.map((o) => ({
        x: round1(cx + o.x * size),
        y: round1(cy + o.y * size),
      })),
    };
  }
  return null;
};

/** Rotates the figure like in the sky, then fits it back into the unit square. */
const orientPreview = (points: readonly Point[], angleDeg: number): Point[] => {
  const offsets = rotatedOffsets(points, angleDeg);
  const b = bounds(offsets);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const span = Math.max(w, h) || 1;
  return offsets.map((o) => ({
    x: round4((o.x - b.minX + (span - w) / 2) / span),
    y: round4((o.y - b.minY + (span - h) / 2) / span),
  }));
};

/* Spacing ---------------------------------------------------------------- */

/** Grid of placed points, to check MIN_STAR_DISTANCE without scanning the sky. */
type Field = Map<string, Point[]>;

const cellOf = (p: Point): [number, number] => [
  Math.floor(p.x / MIN_STAR_DISTANCE),
  Math.floor(p.y / MIN_STAR_DISTANCE),
];

const addTo = (field: Field, p: Point) => {
  const [cx, cy] = cellOf(p);
  const key = `${cx},${cy}`;
  const cell = field.get(key);
  if (cell) cell.push(p);
  else field.set(key, [p]);
};

const isFree = (field: Field, p: Point): boolean => {
  const [cx, cy] = cellOf(p);
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (const q of field.get(`${x},${y}`) ?? []) {
        if (Math.hypot(p.x - q.x, p.y - q.y) < MIN_STAR_DISTANCE) return false;
      }
    }
  }
  return true;
};

const fieldOf = (points: readonly Point[]): Field => {
  const field: Field = new Map();
  for (const p of points) addTo(field, p);
  return field;
};

const insideDecoyArea = (p: Point) =>
  p.x >= DECOY_MARGIN &&
  p.x <= SKY_WIDTH - DECOY_MARGIN &&
  p.y >= DECOY_MARGIN &&
  p.y <= SKY_HEIGHT - DECOY_MARGIN;

/** Dart throwing until `patience` consecutive misses. Adds to `field`. */
const dartFill = (field: Field, rng: Rng, patience: number): Point[] => {
  const out: Point[] = [];
  for (let misses = 0; misses < patience;) {
    const p = {
      x: round1(rng.range(DECOY_MARGIN, SKY_WIDTH - DECOY_MARGIN)),
      y: round1(rng.range(DECOY_MARGIN, SKY_HEIGHT - DECOY_MARGIN)),
    };
    if (isFree(field, p)) {
      addTo(field, p);
      out.push(p);
      misses = 0;
    } else {
      misses++;
    }
  }
  return out;
};

/** Tight Bridson growth (annulus [d, 1.15 d]) from existing points, then dart fill. */
const denseFill = (fixed: readonly Point[], rng: Rng): Point[] => {
  const field = fieldOf(fixed);
  const out: Point[] = [];
  const active = [...fixed];
  while (active.length > 0) {
    const index = rng.int(0, active.length - 1);
    const from = active[index];
    if (!from) break;
    let grown = false;
    for (let t = 0; t < 60 && !grown; t++) {
      const angle = rng.range(0, 2 * Math.PI);
      const d = rng.range(MIN_STAR_DISTANCE, 1.15 * MIN_STAR_DISTANCE);
      const p = {
        x: round1(from.x + d * Math.cos(angle)),
        y: round1(from.y + d * Math.sin(angle)),
      };
      if (insideDecoyArea(p) && isFree(field, p)) {
        addTo(field, p);
        out.push(p);
        active.push(p);
        grown = true;
      }
    }
    if (!grown) active.splice(index, 1);
  }
  return [...out, ...dartFill(field, rng, 2000)];
};

/**
 * Candidate decoy spots, all at least MIN_STAR_DISTANCE from `fixed` and from each
 * other. Plain dart throwing looks the most natural; the dense fill is used only
 * when darts cannot reach the count.
 */
const decoySpots = (
  fixed: readonly Point[],
  needed: number,
  rng: Rng
): Point[] => {
  const darts = dartFill(fieldOf(fixed), rng, 3000);
  return darts.length >= needed ? darts : denseFill(fixed, rng);
};

/* Figure helpers ----------------------------------------------------------- */

/** Connected-first subset of `m` figure stars (grows along segments). */
const pickSubset = (shape: ShapeDef, m: number, rng: Rng): number[] => {
  const k = shape.points.length;
  const chosen = [rng.int(0, k - 1)];
  while (chosen.length < m) {
    const frontier = shape.edges
      .filter(([a, b]) => chosen.includes(a) !== chosen.includes(b))
      .map(([a, b]) => (chosen.includes(a) ? b : a));
    const rest = Array.from({ length: k }, (_, i) => i).filter(
      (i) => !chosen.includes(i)
    );
    chosen.push(rng.pick(frontier.length > 0 ? frontier : rest));
  }
  return chosen.sort((a, b) => a - b);
};

/** Magnitude class of each figure star: brightest third 1, middle 2, faintest 3. */
const figureMagnitudes = (mags: readonly number[]): Magnitude[] => {
  const order = mags
    .map((mag, i) => ({ mag, i }))
    .sort((a, b) => a.mag - b.mag);
  const out: Magnitude[] = new Array<Magnitude>(mags.length).fill(3);
  order.forEach(({ i }, rank) => {
    const third = Math.floor((3 * rank) / mags.length);
    out[i] = third === 0 ? 1 : third === 1 ? 2 : 3;
  });
  return out;
};

/* Generator ---------------------------------------------------------------- */

/** Random placements tried per partial copy (a crowded weekend sky needs a few hundred). */
const COPY_PLACEMENT_TRIES = 1000;

type Role = 'figure' | 'copy' | 'decoy';
type Slot = { point: Point; role: Role };

const attempt = (
  input: GenerateInput,
  seedRetry: number
): GeneratedSky | string => {
  const { date, shape, level, salt } = input;
  const rng = createRng(
    seedFrom(seedRetry === 0 ? `${date}${salt}` : `${date}${salt}${seedRetry}`)
  );
  const params = LEVELS[level];
  const k = shape.points.length;
  // +0.2: positions are rounded to 0.1, keep the gap above MIN_STAR_DISTANCE after rounding.
  const minSize = (MIN_STAR_DISTANCE + 0.2) / figureMinGap(shape.points);

  // 2. The figure.
  const figure = placeRandomly(shape.points, minSize, SKY_MARGIN, rng);
  if (!figure)
    throw new Error(`Shape "${shape.id}" cannot fit in the sky at any angle`);
  const slots: Slot[] = figure.points.map((point) => ({
    point,
    role: 'figure',
  }));
  const field = fieldOf(figure.points);

  // 3. Partial copies: enough stars to be a near match (50%, at least 3), always fewer than k.
  // A copy is never larger than the figure. Its own stars must stay MIN_STAR_DISTANCE
  // apart, and it must stay above the verifier's minimum size so it is seen.
  const copySize = Math.min(
    k - 1,
    Math.max(NEAR_MATCH_MIN_STARS, Math.ceil(NEAR_MATCH_COVERAGE * k))
  );
  const verifierMinSize =
    (MIN_STAR_DISTANCE - 2 * VERIFY_TOLERANCE) / figureMinGap(shape.points);
  const copies: number[][] = [];
  for (let c = 0; c < params.nearMatches; c++) {
    let planted = false;
    for (let t = 0; t < COPY_PLACEMENT_TRIES && !planted; t++) {
      const subset = pickSubset(shape, copySize, rng);
      const subsetPoints = subset.map(
        (i) => shape.points[i] ?? { x: 0.5, y: 0.5 }
      );
      const placed = placeRandomly(
        subsetPoints,
        Math.max(
          verifierMinSize + 1,
          (MIN_STAR_DISTANCE + 0.2) / figureMinGap(subsetPoints)
        ),
        SKY_MARGIN,
        rng,
        figure.transform.size
      );
      if (!placed || !placed.points.every((p) => isFree(field, p))) continue;
      const indices: number[] = [];
      for (const point of placed.points) {
        addTo(field, point);
        indices.push(slots.length);
        slots.push({ point, role: 'copy' });
      }
      copies.push(indices);
      planted = true;
    }
    if (!planted) return 'could not plant a partial copy';
  }

  // 4. Decoys, plus a reserve of free spots for repairs.
  const needed = params.stars - slots.length;
  const spots = rng.shuffle(
    decoySpots(
      slots.map((s) => s.point),
      needed,
      rng
    )
  );
  if (spots.length < needed)
    return `only ${spots.length} decoy spots for ${needed}`;
  for (const point of spots.slice(0, needed))
    slots.push({ point, role: 'decoy' });
  const reserve = spots.slice(needed);

  // 5. Exactly one complete copy: move decoys of any extra one.
  const figureKey = Array.from({ length: k }, (_, i) => i).join(',');
  const skyPoints = (): SkyPoint[] =>
    slots.map((s, id) => ({ id, ...s.point }));
  let repairs = 0;
  for (;;) {
    const full = findFullOccurrences(skyPoints(), shape);
    const extras = full.filter((o) => o.starIds.join(',') !== figureKey);
    if (extras.length === 0 && full.length === 1) break;
    if (repairs >= MAX_REPAIRS) return 'extra copies left after MAX_REPAIRS';
    const faulty = [...new Set(extras.flatMap((o) => o.starIds))].filter(
      (id) => slots[id]?.role === 'decoy'
    );
    const victim = faulty.length > 0 ? slots[rng.pick(faulty)] : undefined;
    if (!victim) return 'extra copy made of figure or planted stars only';
    // Reserve spots are free by construction; when it runs out, look for a hole.
    const replacement =
      reserve.pop() ??
      dartFill(
        fieldOf(slots.filter((s) => s !== victim).map((s) => s.point)),
        rng,
        3000
      )[0];
    if (!replacement) return 'no free spot left to move a decoy';
    victim.point = replacement;
    repairs++;
  }

  // Every planted copy must be seen by the verifier.
  const occurrences = findOccurrences(skyPoints(), shape);
  const containsCopy = (ids: readonly number[], copy: readonly number[]) =>
    copy.every((id) => ids.includes(id));
  if (
    !copies.every((copy) =>
      occurrences.some((o) => containsCopy(o.starIds, copy))
    )
  ) {
    return 'a planted copy is not seen by the verifier';
  }
  const accidentalNearMatches = nearMatches(occurrences).filter(
    (o) =>
      o.starIds.length >= 4 &&
      !copies.some((copy) => containsCopy(o.starIds, copy))
  ).length;

  // 6. Magnitudes and twinkle: decoys drawn from the figure's own distribution.
  const figureMags = figureMagnitudes(shape.mags);
  const looks = slots.map((slot, index) => ({
    mag:
      slot.role === 'figure' ? (figureMags[index] ?? 3) : rng.pick(figureMags),
    twinkle: rng.next() < TWINKLE_RATE,
  }));

  // Shuffle: public ids must not reveal the figure (never ids 0..k-1).
  let order = rng.shuffle(slots.map((_, i) => i));
  while (order.slice(0, k).every((slotIndex) => slotIndex < k))
    order = rng.shuffle(order);
  const publicId = new Array<StarId>(slots.length).fill(0);
  order.forEach((slotIndex, id) => {
    publicId[slotIndex] = id;
  });
  const stars: Star[] = order.map((slotIndex, id) => {
    const slot = slots[slotIndex];
    const look = looks[slotIndex];
    if (!slot || !look) throw new Error('unreachable');
    return {
      id,
      x: slot.point.x,
      y: slot.point.y,
      mag: look.mag,
      twinkle: look.twinkle,
    };
  });

  const figureStarIds = Array.from({ length: k }, (_, i) => publicId[i] ?? 0);
  const solution = shape.edges
    .map(([a, b]) => toEdge(figureStarIds[a] ?? 0, figureStarIds[b] ?? 0))
    .sort((e, f) => e[0] - f[0] || e[1] - f[1]);

  // Difficulty inputs: crowding around the figure.
  const { cx, cy } = figure.transform;
  const radius = Math.max(
    ...figure.points.map((p) => Math.hypot(p.x - cx, p.y - cy))
  );
  const around = slots.filter(
    (s) =>
      s.role !== 'figure' &&
      Math.hypot(s.point.x - cx, s.point.y - cy) <= radius
  ).length;
  const localDensity = Math.round((around / k) * 100) / 100;

  const skyOriented = level <= SKY_ORIENTED_MAX_LEVEL;
  const xs = figure.points.map((p) => p.x);
  const ys = figure.points.map((p) => p.y);
  const span = round1(
    Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys)
    )
  );
  const preview: ShapePreview = {
    id: shape.id,
    name: shape.name,
    starCount: k,
    edgeCount: shape.edges.length,
    points: skyOriented
      ? orientPreview(shape.points, figure.transform.angleDeg)
      : shape.points.map((p) => ({ x: p.x, y: p.y })),
    edges: shape.edges,
    orientation: skyOriented ? 'sky' : 'canonical',
    credit: shape.credit,
    ...(level <= SPAN_MAX_LEVEL ? { span } : {}),
  };

  return {
    stars,
    solution,
    figureStarIds,
    preview,
    nearMatches: copies.length,
    accidentalNearMatches,
    localDensity,
    difficultyScore: difficultyScore({
      starCount: stars.length,
      plantedCopies: copies.length,
      localDensity,
    }),
    transform: figure.transform,
    seedRetries: seedRetry,
    repairs,
  };
};

/** The sky of a day. Deterministic for a given date, shape, level and salt. */
export const generateSky = (input: GenerateInput): GeneratedSky => {
  const failures = new Map<string, number>();
  for (let seedRetry = 0; seedRetry < MAX_SEED_TRIES; seedRetry++) {
    const sky = attempt(input, seedRetry);
    if (typeof sky !== 'string') return sky;
    failures.set(sky, (failures.get(sky) ?? 0) + 1);
  }
  const reasons = [...failures]
    .map(([reason, n]) => `${n}x ${reason}`)
    .join(', ');
  throw new Error(
    `Could not generate a sky for ${input.date} (${input.shape.id}, level ${input.level}): ${reasons}`
  );
};
