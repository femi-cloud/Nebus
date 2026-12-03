// Runtime checks for JSON read back from Redis: typed values without casts.
import type {
  Difficulty,
  Edge,
  Point,
  ShapeCredit,
  ShapePreview,
  SkyPublic,
  Star,
  StarId,
} from '../../shared/types.ts';

type Guard<T> = (value: unknown) => value is T;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

const arrayOf =
  <T>(guard: Guard<T>): Guard<T[]> =>
  (v: unknown): v is T[] =>
    Array.isArray(v) && v.every(guard);

export const isDifficulty = (v: unknown): v is Difficulty =>
  v === 1 || v === 2 || v === 3 || v === 4;

const isPoint = (v: unknown): v is Point =>
  isRecord(v) && isNumber(v.x) && isNumber(v.y);

const isPair = (v: unknown): v is readonly [number, number] =>
  Array.isArray(v) && v.length === 2 && isNumber(v[0]) && isNumber(v[1]);

export const isEdge: Guard<Edge> = isPair;

export const isStarId = (v: unknown): v is StarId =>
  isNumber(v) && Number.isInteger(v) && v >= 0;

const isStar = (v: unknown): v is Star =>
  isRecord(v) &&
  isStarId(v.id) &&
  isNumber(v.x) &&
  isNumber(v.y) &&
  (v.mag === 1 || v.mag === 2 || v.mag === 3) &&
  typeof v.twinkle === 'boolean';

const isCredit = (v: unknown): v is ShapeCredit =>
  isRecord(v) &&
  (v.kind === 'real' ||
    v.kind === 'invented' ||
    (v.kind === 'player' && typeof v.username === 'string'));

const isShapePreview = (v: unknown): v is ShapePreview =>
  isRecord(v) &&
  typeof v.id === 'string' &&
  typeof v.name === 'string' &&
  isNumber(v.starCount) &&
  isNumber(v.edgeCount) &&
  arrayOf(isPoint)(v.points) &&
  arrayOf(isPair)(v.edges) &&
  (v.orientation === 'sky' || v.orientation === 'canonical') &&
  isCredit(v.credit);

export const isSkyPublic = (v: unknown): v is SkyPublic =>
  isRecord(v) &&
  typeof v.date === 'string' &&
  isNumber(v.number) &&
  isDifficulty(v.difficulty) &&
  arrayOf(isStar)(v.stars) &&
  isShapePreview(v.shape);

export const isEdgeList = arrayOf(isEdge);
export const isStarIdList = arrayOf(isStarId);

/** Parses JSON and checks it; throws with the field name when the data is not what we stored. */
export const parseAs = <T>(
  raw: string | undefined,
  guard: Guard<T>,
  what: string
): T => {
  if (raw === undefined) throw new Error(`Missing ${what}`);
  const value: unknown = JSON.parse(raw);
  if (!guard(value)) throw new Error(`Corrupt ${what}`);
  return value;
};
