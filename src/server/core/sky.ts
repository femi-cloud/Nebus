import type {
  Edge,
  Point,
  ShapePreview,
  ShapeSource,
  Sky,
  Star,
} from '../../shared/types';
import library from '../../shared/data/shapes.json';

/** What the server knows about a sky. Only `sky` is ever sent to the client. */
export type SkyRecord = {
  sky: Sky;
  /** The figure's segments, as sky star ids. Server-side only. */
  solution: Edge[];
  /** One educational line for real constellations, null otherwise. */
  fact: string | null;
};

type ShapeDef = {
  id: string;
  name: string;
  source: ShapeSource;
  credit: string | null;
  fact: string | null;
  stars: { x: number; y: number; mag: number }[];
  edges: Edge[];
};

const SHAPE_SOURCES: readonly ShapeSource[] = ['real', 'invented', 'player'];

const isShapeSource = (value: string): value is ShapeSource =>
  SHAPE_SOURCES.some((source) => source === value);

const toEdge = (pair: number[]): Edge => {
  const [a, b] = pair;
  if (a === undefined || b === undefined)
    throw new Error(`Bad edge: ${JSON.stringify(pair)}`);
  return [a, b];
};

const getShape = (id: string): ShapeDef => {
  const raw = library.shapes.find((shape) => shape.id === id);
  if (!raw) throw new Error(`Shape "${id}" not found in shapes.json`);
  if (!isShapeSource(raw.source))
    throw new Error(`Shape "${id}" has bad source "${raw.source}"`);
  return {
    id: raw.id,
    name: raw.name,
    source: raw.source,
    credit: raw.credit,
    fact: raw.fact,
    stars: raw.stars.map(({ x, y, mag }) => ({ x, y, mag })),
    edges: raw.edges.map(toEdge),
  };
};

/** Rotation + uniform scale + translation, applied around the shape's center (0.5, 0.5). */
type Similarity = { angleDeg: number; scale: number; center: Point };

const applySimilarity = (
  p: Point,
  { angleDeg, scale, center }: Similarity
): Point => {
  const angle = (angleDeg * Math.PI) / 180;
  const dx = p.x - 0.5;
  const dy = p.y - 0.5;
  return {
    x: center.x + scale * (dx * Math.cos(angle) - dy * Math.sin(angle)),
    y: center.y + scale * (dx * Math.sin(angle) + dy * Math.cos(angle)),
  };
};

/** Small seeded PRNG (mulberry32), so the fixed sky is identical on every call. */
const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const utcDay = (now: Date): string => now.toISOString().slice(0, 10);

/* Fixed sky (until the generator lands) ---------------------------------- */

const FIXED_SHAPE_ID = 'cas';
const FIXED_SIMILARITY: Similarity = {
  angleDeg: 28,
  scale: 0.34,
  center: { x: 0.58, y: 0.42 },
};
const FIXED_SEED = 20261201;
const FIXED_STAR_COUNT = 40;
/** Minimum distance between two stars, in unit-square units. */
const MIN_STAR_DISTANCE = 0.09;
/** Decoys stay this far from the sky's edges. */
const MARGIN = 0.05;

const buildFixedSky = (date: string): SkyRecord => {
  const shape = getShape(FIXED_SHAPE_ID);
  const random = mulberry32(FIXED_SEED);

  type Placed = Point & { mag: number; shapeIndex: number | null };
  const placed: Placed[] = shape.stars.map((star, shapeIndex) => ({
    ...applySimilarity(star, FIXED_SIMILARITY),
    mag: star.mag,
    shapeIndex,
  }));

  const farEnough = (p: Point) =>
    placed.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= MIN_STAR_DISTANCE);

  for (let attempt = 0; placed.length < FIXED_STAR_COUNT; attempt++) {
    if (attempt > 10_000) throw new Error('Could not place enough decoy stars');
    const candidate = {
      x: MARGIN + random() * (1 - 2 * MARGIN),
      y: MARGIN + random() * (1 - 2 * MARGIN),
    };
    if (!farEnough(candidate)) continue;
    const mag = Math.round((2.5 + random() * 3) * 100) / 100;
    placed.push({ ...candidate, mag, shapeIndex: null });
  }

  // Fisher-Yates shuffle, so the figure's stars do not get ids 0..k-1.
  for (let i = placed.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = placed[i];
    const b = placed[j];
    if (a && b) [placed[i], placed[j]] = [b, a];
  }

  const skyIdOfShapeStar = new Map<number, number>();
  const stars: Star[] = placed.map((p, id) => {
    if (p.shapeIndex !== null) skyIdOfShapeStar.set(p.shapeIndex, id);
    return { id, x: round4(p.x), y: round4(p.y), mag: p.mag };
  });

  const solution: Edge[] = shape.edges.map(([a, b]) => {
    const skyA = skyIdOfShapeStar.get(a);
    const skyB = skyIdOfShapeStar.get(b);
    if (skyA === undefined || skyB === undefined)
      throw new Error('Shape edge has no sky star');
    return [skyA, skyB];
  });

  const preview: ShapePreview = {
    name: shape.name,
    source: shape.source,
    credit: shape.credit,
    stars: orientPreview(shape.stars, FIXED_SIMILARITY.angleDeg),
    edges: shape.edges,
    skyOriented: true,
  };

  return {
    sky: { date, number: 1, difficulty: 1, stars, shape: preview },
    solution,
    fact: shape.fact,
  };
};

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Rotates the figure, then fits it back into the unit square (aspect kept, centered). */
const orientPreview = (points: Point[], angleDeg: number): Point[] => {
  const rotated = points.map((p) =>
    applySimilarity(p, { angleDeg, scale: 1, center: { x: 0.5, y: 0.5 } })
  );
  const xs = rotated.map((p) => p.x);
  const ys = rotated.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const size = Math.max(w, h) || 1;
  return rotated.map((p) => ({
    x: round4((p.x - minX + (size - w) / 2) / size),
    y: round4((p.y - minY + (size - h) / 2) / size),
  }));
};

/**
 * The sky attached to a post. For now every post gets the same fixed sky
 * (Cassiopeia hidden among decoys); later this reads sky:post:{postId} and sky:{date}.
 */
export const getSkyForPost = async (
  _postId: string,
  now: Date = new Date()
): Promise<SkyRecord> => buildFixedSky(utcDay(now));
