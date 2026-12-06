// Color tokens for canvas drawing. Same values as the @theme block in index.css.

export const COLORS = {
  ink: '#0A0F24',
  night: '#131A36',
  edge: '#232C52',
  starlight: '#EEF0F7',
  haze: '#A3ABC8',
  gold: '#F2C46D',
  miss: '#6B7398',
} as const;

/** Duration of the dashed miss segment before it disappears. */
export const MISS_FADE_MS = 600;

/** Near miss (one star belongs to the figure): pale gold, stays a little longer. */
export const NEAR_MISS_FADE_MS = 1200;

/** No line found for this long: the hint button starts to pulse. */
export const STUCK_AFTER_MS = 30_000;

/** ...or this many misses since the last line or hint. */
export const STUCK_AFTER_MISSES = 8;

/** Anti-spam veil: this many misses within SPAM_WINDOW_MS cloud the sky for VEIL_MS. */
export const SPAM_MISSES = 3;
export const SPAM_WINDOW_MS = 4000;
export const VEIL_MS = 1500;

/** How long the true-scale outline of the figure stays on the sky. */
export const GHOST_MS = 2600;

/** Delay between two lines lighting up in the finale. */
export const FINALE_STEP_MS = 80;
