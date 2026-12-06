// src/shared/api.ts
// HTTP contract between the client (B) and the Devvit Web server (A).
// Same change policy as types.ts. All bodies are JSON. All routes need a logged-in user
// except GET /api/sky, which returns `user: null` for logged-out viewers.

import type {
  DateKey,
  DayRank,
  Difficulty,
  Edge,
  HintReveal,
  ObserveInfo,
  PlayMode,
  ResultStats,
  RunState,
  ShapeCredit,
  SkyPublic,
  StarId,
  UserPublic,
} from './types';

export const API = {
  sky: '/api/sky',
  start: '/api/start',
  segment: '/api/segment',
  hint: '/api/hint',
  result: '/api/result',
  share: '/api/share',
  join: '/api/join',
} as const;

/** Internal routes, called by Devvit only (scheduler, menu). Never called by the client. */
export const INTERNAL = {
  dailySky: '/internal/scheduler/daily-sky',
  createPostMenu: '/internal/menu/create-post',
} as const;

// ---------------------------------------------------------------------------
// GET /api/sky
// Sky of the current post (resolved through context.postId) + player state.
// ---------------------------------------------------------------------------

export interface SkyResponse {
  sky: SkyPublic;
  /** True if the post date is today (UTC). False means archive: practice only. */
  isToday: boolean;
  /** Ranked run of this post for this user, null if never started. */
  rankedRun: RunState | null;
  /** Current practice run, null if none. */
  practiceRun: RunState | null;
  user: UserPublic | null;
  /** Epoch ms of the next 00:00 UTC, for the countdown. */
  nextSkyAt: number;
  /** Server epoch ms, lets the client correct its clock for the timer. */
  serverNow: number;
  /**
   * Today's ranked finishers so far, for the feed ("143 stargazers · median 2:41").
   * Optional: absent until the server fills it.
   */
  today?: DayPulse | null;
  /** Present only on demo posts, in practice mode. Lets the client run the guided Demo Tour. */
  demo?: { solution: Edge[] };
}

/** Live numbers of today's sky. */
export interface DayPulse {
  /** Players who solved today's ranked sky. */
  players: number;
  /** Median official time in ms, null when no one finished yet. */
  medianMs: number | null;
}

// ---------------------------------------------------------------------------
// POST /api/start
// Called on the first touch on the sky. Sets startedAt server side.
// Ranked: idempotent, returns the existing run if already playing.
// Practice: always starts a fresh practice run (overwrites the previous one).
// Errors: NOT_LOGGED_IN, NOT_TODAY (ranked on an archive post), ALREADY_PLAYED (ranked already won).
// ---------------------------------------------------------------------------

export interface StartRequest {
  mode: PlayMode;
}

export interface StartResponse {
  run: RunState;
  serverNow: number;
}

// ---------------------------------------------------------------------------
// POST /api/segment
// One drag from star a to star b. Order of a and b does not matter.
// `seq` must be run.lastSeq + 1. If seq <= lastSeq the server returns the stored
// response of that seq without counting anything again (safe automatic retry).
// valid: edge of the solution, newly found.
// duplicate: edge of the solution already found, no penalty.
// miss: any other pair of existing stars (including near-match decoys), misses + 1.
// Errors: NOT_LOGGED_IN, RUN_NOT_STARTED, RUN_FINISHED, INVALID_STARS (a == b or unknown id), BAD_SEQ (seq > lastSeq + 1).
// ---------------------------------------------------------------------------

export interface SegmentRequest {
  mode: PlayMode;
  seq: number;
  a: StarId;
  b: StarId;
}

export type SegmentResult = 'valid' | 'duplicate' | 'miss';

export interface SegmentResponse {
  result: SegmentResult;
  /** Normalized pair (smaller id first). */
  edge: Edge;
  /** Run after this segment. status === 'won' ends the game: client plays the finale then calls /api/result. */
  run: RunState;
  /**
   * Miss only: true when one of the two stars belongs to the figure (never says which).
   * Stored with the seq answer like the rest. Optional: absent until the server fills it.
   */
  nearMiss?: boolean;
}

// ---------------------------------------------------------------------------
// POST /api/hint
// level 1: quadrant holding the figure centroid. level 2: one figure star not yet linked.
// Level 2 requires level 1. Asking again for a level already used returns it without cost.
// level 3: reveals one more line of the figure (added to run.foundEdges, may win the
// run). Needs levels 1 and 2, repeatable, each reveal is a new hint. `index` makes it
// idempotent like `seq`: a reveal already given at that index is returned again.
// Errors: NOT_LOGGED_IN, RUN_NOT_STARTED, RUN_FINISHED, HINT_ORDER.
// ---------------------------------------------------------------------------

export interface HintRequest {
  mode: PlayMode;
  level: 1 | 2 | 3;
  /** Level 3 only (required): run.hints.length as the client knows it. */
  index?: number;
}

export interface HintResponse {
  hint: HintReveal;
  run: RunState;
}

// ---------------------------------------------------------------------------
// GET /api/result?mode=ranked|practice
// Only once the run is won. Reveals the solution (safe at that point).
// Practice: rank, shareText and flair are null, streak unchanged.
// Errors: NOT_LOGGED_IN, NOT_FINISHED.
// ---------------------------------------------------------------------------

export interface ResultResponse {
  date: DateKey;
  number: number;
  mode: PlayMode;
  difficulty: Difficulty;
  shapeName: string;
  credit: ShapeCredit;
  /** One educational line for real constellations, null otherwise. */
  fact: string | null;
  /** Real-sky observation info for real constellations, absent otherwise. */
  observe?: ObserveInfo;
  solution: Edge[];
  stats: ResultStats;
  rank: DayRank | null;
  streak: number;
  bestStreak: number;
  /** Flair text granted by this win ("Observer", "Astronomer", "Sky Cartographer"), null if none. */
  flair: string | null;
  /** Spoiler-free comment text, null in practice. */
  shareText: string | null;
  /** True if the result was already shared today. */
  shared: boolean;
  /** Show the Join invitation (false once the player used Join). */
  showJoin: boolean;
  nextSkyAt: number;
  /**
   * Share of today's ranked finishers (player included), in %, per number of misses:
   * [0, 1, 2, 3 or more]. Null in practice. Optional: absent until the server fills it.
   */
  missHistogram?: number[] | null;
  /**
   * Teaser of the next daily sky (UTC today + 1), read from the pre-generated sky.
   * Figure size and difficulty only, never the shape. Null if not generated yet.
   * Optional: absent until the server fills it.
   */
  tomorrow?: SkyTeaser | null;
}

/** Spoiler-free preview of an upcoming sky. */
export interface SkyTeaser {
  /** Number of stars in the figure. */
  starCount: number;
  difficulty: Difficulty;
}

// ---------------------------------------------------------------------------
// POST /api/share   (no body)
// Posts shareText as a comment under the current post, as the user (runAs: 'USER').
// Ranked run only, once per day.
// Errors: NOT_LOGGED_IN, NOT_FINISHED, ALREADY_SHARED, REDDIT_ERROR.
// ---------------------------------------------------------------------------

export interface ShareResponse {
  commentId: string;
}

// ---------------------------------------------------------------------------
// POST /api/join   (no body)
// Subscribes the user to the current subreddit and stores joined = true.
// Errors: NOT_LOGGED_IN, REDDIT_ERROR.
// ---------------------------------------------------------------------------

export interface JoinResponse {
  joined: true;
}

// ---------------------------------------------------------------------------
// Errors
// Every non-2xx response has this body.
// ---------------------------------------------------------------------------

export type ErrorCode =
  | 'NOT_LOGGED_IN'
  | 'NO_SKY_FOR_POST'
  | 'NOT_TODAY'
  | 'ALREADY_PLAYED'
  | 'RUN_NOT_STARTED'
  | 'RUN_FINISHED'
  | 'INVALID_STARS'
  | 'BAD_SEQ'
  | 'HINT_ORDER'
  | 'NOT_FINISHED'
  | 'ALREADY_SHARED'
  | 'REDDIT_ERROR'
  | 'INTERNAL';

export interface ApiError {
  error: ErrorCode;
  message: string;
}

export const ERROR_STATUS: Record<ErrorCode, number> = {
  NOT_LOGGED_IN: 401,
  NO_SKY_FOR_POST: 404,
  NOT_TODAY: 409,
  ALREADY_PLAYED: 409,
  RUN_NOT_STARTED: 409,
  RUN_FINISHED: 409,
  INVALID_STARS: 400,
  BAD_SEQ: 400,
  HINT_ORDER: 409,
  NOT_FINISHED: 409,
  ALREADY_SHARED: 409,
  REDDIT_ERROR: 502,
  INTERNAL: 500,
};

/** Client retries automatically (3 attempts) only on these: network failure, 5xx. Never on 4xx. */
export const RETRYABLE_STATUS = [500, 502, 503, 504] as const;

// ---------------------------------------------------------------------------
// Shared helpers (pure, used by both sides)
// ---------------------------------------------------------------------------

/** Normalizes a pair so that edge[0] < edge[1]. */
export function toEdge(a: StarId, b: StarId): Edge {
  return a < b ? [a, b] : [b, a];
}

/**
 * Ranking score, lower is better: misses, then hints, then time (tenths of a second, capped).
 * A revealed line (level 3 hint) weighs like a miss: revealing the figure never beats finding it.
 */
export function compositeScore(stats: ResultStats): number {
  const tenths = Math.min(Math.round(stats.timeMs / 100), 99_999);
  const reveals = stats.reveals ?? 0;
  return (
    (stats.misses + reveals) * 1_000_000 +
    (stats.hints - reveals) * 100_000 +
    tenths
  );
}

/** "1:42" style duration. */
export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Spoiler-free share line, e.g. "Nebus #14 · Orion · ★★★☆ · 1:42 · 0 misses · 0 hints · Flawless".
 * "Flawless" is appended when the run had no miss and no hint.
 * The four star glyphs show the difficulty (filled = level). Never includes a position or a quadrant.
 */
export function buildShareText(
  number: number,
  shapeName: string,
  difficulty: Difficulty,
  stats: ResultStats
): string {
  const diff = '★'.repeat(difficulty) + '☆'.repeat(4 - difficulty);
  const misses = `${stats.misses} ${stats.misses === 1 ? 'miss' : 'misses'}`;
  const hints = `${stats.hints} ${stats.hints === 1 ? 'hint' : 'hints'}`;
  const line = `Nebus #${number} · ${shapeName} · ${diff} · ${formatDuration(stats.timeMs)} · ${misses} · ${hints}`;
  return stats.misses === 0 && stats.hints === 0 ? `${line} · Flawless` : line;
}

/** betterThanPct from a 0-based ascending rank (0 = best) and the number of players. */
export function betterThanPct(rank: number, players: number): number | null {
  if (players < 2) return null;
  return Math.round((100 * (players - 1 - rank)) / (players - 1));
}
