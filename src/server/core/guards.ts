// Runtime checks for JSON read back from Redis: typed values without casts.
import type { SegmentResponse } from '../../shared/api.ts';
import type {
  Difficulty,
  Edge,
  HintReveal,
  PlayMode,
  Point,
  RunState,
  ShapeCredit,
  ShapePreview,
  SkyPublic,
  Star,
  StarId,
} from '../../shared/types.ts';

type Guard<T> = (value: unknown) => value is T;

export const isRecord = (v: unknown): v is Record<string, unknown> =>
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
  isCredit(v.credit) &&
  (v.span === undefined || isNumber(v.span));

export const isSkyPublic = (v: unknown): v is SkyPublic =>
  isRecord(v) &&
  typeof v.date === 'string' &&
  isNumber(v.number) &&
  isDifficulty(v.difficulty) &&
  arrayOf(isStar)(v.stars) &&
  isShapePreview(v.shape);

export const isEdgeList = arrayOf(isEdge);
export const isStarIdList = arrayOf(isStarId);

export const isPlayMode = (v: unknown): v is PlayMode =>
  v === 'ranked' || v === 'practice';

const isQuadrant = (v: unknown): boolean =>
  v === 'top-left' ||
  v === 'top-right' ||
  v === 'bottom-left' ||
  v === 'bottom-right';

const isHintReveal = (v: unknown): v is HintReveal =>
  isRecord(v) &&
  ((v.level === 1 && isQuadrant(v.quadrant)) ||
    (v.level === 2 && isStarId(v.starId)) ||
    (v.level === 3 && isEdge(v.edge)));

const isTimestamp = (v: unknown): v is number | null =>
  v === null || isNumber(v);

export const isRunState = (v: unknown): v is RunState =>
  isRecord(v) &&
  isPlayMode(v.mode) &&
  (v.status === 'not_started' ||
    v.status === 'playing' ||
    v.status === 'won') &&
  arrayOf(isEdge)(v.foundEdges) &&
  isNumber(v.totalEdges) &&
  isNumber(v.misses) &&
  arrayOf(isHintReveal)(v.hints) &&
  isTimestamp(v.startedAt) &&
  isTimestamp(v.finishedAt) &&
  isNumber(v.lastSeq);

export const isSegmentResponse = (v: unknown): v is SegmentResponse =>
  isRecord(v) &&
  (v.result === 'valid' || v.result === 'duplicate' || v.result === 'miss') &&
  isEdge(v.edge) &&
  isRunState(v.run) &&
  (v.nearMiss === undefined || typeof v.nearMiss === 'boolean');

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
