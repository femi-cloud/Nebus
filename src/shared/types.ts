// src/shared/types.ts
// Shared domain types for Nebus. Jointly owned by A (server) and B (client).
// Change policy: adding an optional field is allowed in a normal PR.
// Renaming, removing or changing the meaning of a field needs a PR approved by both.
// This file must stay free of runtime dependencies (no imports from @devvit/*).

/** UTC calendar day, format "YYYY-MM-DD". */
export type DateKey = string;

// ---------------------------------------------------------------------------
// Sky geometry
// ---------------------------------------------------------------------------

/**
 * Logical sky size. Every star coordinate is expressed in these units.
 * The client scales the sky uniformly (letterbox, ratio 2:3) with
 * scale = min(viewWidth / SKY_WIDTH, viewHeight / SKY_HEIGHT).
 * At 320 CSS px wide the scale is 1, so MIN_STAR_DISTANCE keeps 44 px touch targets.
 */
export const SKY_WIDTH = 320;
export const SKY_HEIGHT = 480;

/** Minimum distance between two stars, in sky units. */
export const MIN_STAR_DISTANCE = 44;

/** Margin between the figure and the sky border, in sky units. */
export const SKY_MARGIN = 24;

/** Touch radius around a star, in CSS pixels (client only, not sky units). */
export const TOUCH_RADIUS_PX = 22;

/** Position tolerance of the uniqueness verifier, in sky units. */
export const VERIFY_TOLERANCE = 6;

/** Day number 1 of the public numbering ("Nebus #1"). TODO: set to the first public post date. */
export const SKY_EPOCH: DateKey = '2026-12-08';

export interface Point {
  x: number;
  y: number;
}

/**
 * Public star id. The server shuffles star order before assigning ids,
 * so an id never hints at whether a star belongs to the figure.
 */
export type StarId = number;

/** 1 = brightest and largest, 3 = faintest. */
export type Magnitude = 1 | 2 | 3;

export interface Star {
  id: StarId;
  /** Sky units, 0..SKY_WIDTH */
  x: number;
  /** Sky units, 0..SKY_HEIGHT */
  y: number;
  mag: Magnitude;
  /** Slow twinkle (about 25% of stars). Ignored when prefers-reduced-motion is set. */
  twinkle: boolean;
}

/** Undirected segment between two stars. Invariant: edge[0] < edge[1]. */
export type Edge = readonly [StarId, StarId];

export type Difficulty = 1 | 2 | 3 | 4;

// ---------------------------------------------------------------------------
// Figure (shape) shown to the player
// ---------------------------------------------------------------------------

export type ShapeCredit =
  | { kind: 'real' }
  | { kind: 'invented' }
  | { kind: 'player'; username: string };

export interface ShapePreview {
  id: string;
  /** Display name, e.g. "Orion". Rendered in mono caps under the figure. */
  name: string;
  starCount: number;
  edgeCount: number;
  /** Figure stars normalized in the unit square (0..1). Not sky coordinates. */
  points: Point[];
  /** Pairs of indices into `points`. */
  edges: ReadonlyArray<readonly [number, number]>;
  /**
   * 'sky': preview drawn with the same rotation as in the sky (easy days).
   * 'canonical': preview drawn in its reference orientation.
   * The server already applied the rotation to `points`; the client draws as is.
   */
  orientation: 'sky' | 'canonical';
  credit: ShapeCredit;
  /**
   * Size of the figure in the sky: longest side of its bounding box, in sky units.
   * Lets the client show the figure at true scale. Optional: absent until the server
   * fills it (and may stay absent on hard days).
   */
  span?: number;
}

/** Everything the client may know about a sky before solving it. Never contains the solution. */
export interface SkyPublic {
  date: DateKey;
  /** Public number, days since SKY_EPOCH + 1. */
  number: number;
  difficulty: Difficulty;
  stars: Star[];
  shape: ShapePreview;
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

/**
 * 'ranked': the single scored run of the day (today's post only).
 * 'practice': free replay or archive post. No score, no streak, no stats.
 */
export type PlayMode = 'ranked' | 'practice';

export type RunStatus = 'not_started' | 'playing' | 'won';

export type Quadrant =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/**
 * Level 3 ("Reveal a line", after levels 1 and 2, as many times as needed): one edge of
 * the figure, already added to run.foundEdges by the server. Revealed one at a time,
 * on request only, so the client never holds the solution before the win.
 */
export type HintReveal =
  | { level: 1; quadrant: Quadrant }
  | { level: 2; starId: StarId }
  | { level: 3; edge: Edge };

export interface RunState {
  mode: PlayMode;
  status: RunStatus;
  foundEdges: Edge[];
  totalEdges: number;
  misses: number;
  /** Ordered: hints[0] is level 1, hints[1] is level 2, then one level 3 per revealed line. */
  hints: HintReveal[];
  /** Server epoch ms, set by POST /api/start (first touch on the sky). */
  startedAt: number | null;
  /** Server epoch ms, set when the last edge is found. */
  finishedAt: number | null;
  /** Highest segment `seq` processed. The client sends lastSeq + 1 on its next attempt. */
  lastSeq: number;
}

export interface UserPublic {
  username: string;
  /** Already reset to 0 by the server if the last solved day is older than yesterday (UTC). */
  streak: number;
  bestStreak: number;
  totalSolved: number;
  lastSolvedDate: DateKey | null;
  /** True after the first valid segment ever. Hides the "Drag to the next star" hint forever. */
  seenTutorial: boolean;
  /** True once the player used the Join button. Devvit cannot read real subscriptions. */
  joined: boolean;
}

export interface ResultStats {
  /** finishedAt - startedAt, computed server side. */
  timeMs: number;
  misses: number;
  hints: number;
  /** Lines revealed by level 3 hints, already counted in `hints`. Absent means 0. */
  reveals?: number;
}

export interface DayRank {
  /** Players who finished today's ranked run. */
  players: number;
  /** Share of other players ranked strictly below. Null when players < 2. */
  betterThanPct: number | null;
}

/** Where and when to find the real constellation. Static data, no player location involved. */
export interface ObserveInfo {
  /** Month (1-12) when the constellation is highest around 9 pm local time. */
  bestMonth: number;
  /** Visible from this latitude band, in degrees (north positive): [southern limit, northern limit]. */
  latitudes: readonly [number, number];
  /** One short sentence to find it from a well-known neighbor. English. */
  pointer: string;
  /** True when bestMonth is within 1 month of the current server month. */
  inSeasonNow: boolean;
  /**
   * Declination of the figure's center, in degrees (north positive): its "latitude" on the
   * sky. Lets the client tell where to look from a given latitude. Optional.
   */
  dec?: number;
}
