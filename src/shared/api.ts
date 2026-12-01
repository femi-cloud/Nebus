import type { Edge, Hint, RunState, ShapePreview, Sky } from './types';

export type ApiErrorCode =
  /** Only for /api/share and /api/replay: logged-out players can still play. */
  | 'NOT_LOGGED_IN'
  | 'INVALID_STAR'
  | 'NO_SKY'
  | 'ALREADY_SOLVED'
  | 'BAD_REQUEST'
  | 'INTERNAL';

/** Every endpoint answers this shape with a 4xx/5xx status when it fails. */
export type ApiError = {
  type: 'error';
  code: ApiErrorCode;
  message: string;
};

/* GET /api/sky ------------------------------------------------------------ */

export type SkyResponse = {
  type: 'sky';
  sky: Sky;
  run: RunState;
  streak: number;
  /** Show "Drag to the next star of the figure" until the first valid segment ever. */
  showTutorial: boolean;
  /** false → free run, no score or streak, the client keeps the progress. */
  loggedIn: boolean;
};

/* POST /api/segment ------------------------------------------------------- */

export type SegmentRequest = {
  a: number;
  b: number;
  /**
   * RunState.lastSeq + 1. If a retry reaches the server twice, the server
   * answers the same thing and does not count it again.
   * Ignored when logged out: send any value.
   */
  seq: number;
};

/**
 * already: the segment was found before, no penalty.
 * Never returned when logged out (the server has no memory of the run):
 * the client must skip segments already in its local `found`.
 */
export type SegmentResult = 'valid' | 'miss' | 'already';

export type SegmentResponse = {
  type: 'segment';
  result: SegmentResult;
  edge: Edge;
  /**
   * null when logged out: the server only judges the segment, and the client
   * updates its local RunState (found, misses, status) itself.
   */
  run: RunState | null;
};

/* POST /api/hint ---------------------------------------------------------- */

export type HintRequest = { level: 1 | 2 };

export type HintResponse = {
  type: 'hint';
  hint: Hint;
  /** null when logged out: the client adds the hint to its local RunState. */
  run: RunState | null;
};

/* GET /api/result --------------------------------------------------------- */

export type ResultResponse = {
  type: 'result';
  date: string;
  number: number;
  shape: ShapePreview;
  /** One educational line for real constellations, null otherwise. */
  fact: string | null;
  /** null when logged out: the client shows its local run and time instead. */
  run: RunState | null;
  timeMs: number | null;
  /** "Faster than 71% of today's stargazers". null outside ranked mode. */
  percentile: number | null;
  /** Players who solved today's sky so far. */
  solvers: number;
  streak: number;
  bestStreak: number;
  /** Epoch ms of the next sky (next 00:00 UTC), for the countdown. */
  nextSkyAt: number;
  /** false → show the "join the subreddit" invite. */
  subscribed: boolean;
};

/* POST /api/share (no body) ---------------------------------------------- */

export type ShareResponse = {
  type: 'share';
  commentId: string;
  /** The text posted, e.g. "Sky #14 · Orion · 1:42 · 0 misses · 0 hints". */
  text: string;
};

/* POST /api/replay (no body) --------------------------------------------- */

/** Starts a free run on the same sky. Only allowed once the ranked run is solved. */
export type ReplayResponse = {
  type: 'replay';
  run: RunState;
};