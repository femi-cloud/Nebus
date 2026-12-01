/**
 * Every coordinate lives in the unit square [0, 1]², x to the right, y down.
 * The server never thinks in pixels; the client multiplies by its canvas size.
 */
export type Point = { x: number; y: number };

/** A star of the sky. `id` is its index in Sky.stars. */
export type Star = Point & {
  id: number;
  /** Apparent magnitude: smaller is brighter. The client maps it to 3 sizes. */
  mag: number;
};

/** An undirected segment between two star ids. [a, b] and [b, a] are the same. */
export type Edge = [number, number];

export type Difficulty = 1 | 2 | 3 | 4;

export type ShapeSource = 'real' | 'invented' | 'player';

/**
 * The figure shown on the target card. It has its own unit square and its own
 * indices: they are NOT sky star ids, so the preview never leaks the solution.
 */
export type ShapePreview = {
  name: string;
  source: ShapeSource;
  /** "Figure by u/name" for player shapes, null otherwise. */
  credit: string | null;
  stars: Point[];
  edges: Edge[];
  /** True on easy days: the preview is drawn in the same orientation as in the sky. */
  skyOriented: boolean;
};

export type Sky = {
  /** UTC day, 'YYYY-MM-DD'. */
  date: string;
  /** Sky #14 */
  number: number;
  difficulty: Difficulty;
  stars: Star[];
  shape: ShapePreview;
};

/** ranked: the one counted game of the day. free: replay or logged out. archive: a past day's post. */
export type RunMode = 'ranked' | 'free' | 'archive';

export type RunStatus = 'new' | 'playing' | 'solved';

/** A rectangle of the sky, in unit-square coordinates. */
export type Zone = { x: number; y: number; w: number; h: number };

export type Hint =
  | { level: 1; zone: Zone }
  | { level: 2; starId: number };

export type RunState = {
  mode: RunMode;
  status: RunStatus;
  /** Validated segments, as sky star ids. */
  found: Edge[];
  /** Total number of segments in the figure. */
  edgeCount: number;
  misses: number;
  hints: Hint[];
  /**
   * Milliseconds since the first segment was received by the server, measured
   * when the response was built. null before the first segment.
   * While playing, the client counts up from this value.
   * Once status is 'solved', this is the final time and never changes.
   */
  elapsedMs: number | null;
  /**
   * Highest segment seq the server has accepted for this run, 0 if none.
   * The client sends lastSeq + 1 next. /api/replay resets it to 0.
   */
  lastSeq: number;
};