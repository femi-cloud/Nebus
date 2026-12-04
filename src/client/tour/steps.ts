// Demo Tour: the 13 steps of the filmed walkthrough (pure data).
// Each step has a target, a bubble (8 words max) and how it is passed.

export type StepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

/** What the step points at. */
export type StepTarget =
  /** An interface element carrying data-tour="<anchor>". */
  | { kind: 'ui'; anchor: string }
  /** One or two stars of the sky, ringed by the canvas itself. */
  | { kind: 'stars' }
  | { kind: 'none' };

export interface TourStep {
  id: StepId;
  target: StepTarget;
  /** English, 8 words max. Null: no bubble. */
  bubble: string | null;
  /** tap: any tap passes the step. action: the real game action passes it. */
  advance: 'tap' | 'action';
  /** Dim the rest of the screen (Ink at 35 %) around a UI target. */
  veil: boolean;
}

export const STEPS: Record<StepId, TourStep> = {
  1: {
    id: 1,
    target: { kind: 'ui', anchor: 'card' },
    bubble: 'Today’s constellation. Find it in the sky.',
    advance: 'tap',
    veil: true,
  },
  2: {
    id: 2,
    target: { kind: 'ui', anchor: 'start' },
    bubble: 'Tap to start observing.',
    advance: 'action',
    veil: true,
  },
  3: {
    id: 3,
    target: { kind: 'ui', anchor: 'figure' },
    bubble: 'This is the shape you’re hunting.',
    advance: 'tap',
    veil: true,
  },
  4: {
    id: 4,
    target: { kind: 'stars' },
    bubble: 'Try a line here.',
    advance: 'action',
    veil: false,
  },
  5: {
    id: 5,
    target: { kind: 'stars' },
    bubble: 'Closer. One of these is right.',
    advance: 'action',
    veil: false,
  },
  6: {
    id: 6,
    target: { kind: 'ui', anchor: 'hint' },
    bubble: 'Stuck? Ask the sky for a hint.',
    advance: 'action',
    veil: true,
  },
  7: {
    id: 7,
    target: { kind: 'stars' },
    bubble: 'Drag from star to star.',
    advance: 'action',
    veil: false,
  },
  8: {
    id: 8,
    target: { kind: 'stars' },
    bubble: 'Keep going. Listen to the scale.',
    advance: 'action',
    veil: false,
  },
  9: {
    id: 9,
    target: { kind: 'none' },
    bubble: null,
    advance: 'action',
    veil: false,
  },
  10: {
    id: 10,
    target: { kind: 'ui', anchor: 'standing' },
    bubble: 'Everyone gets the same sky.',
    advance: 'tap',
    veil: true,
  },
  11: {
    id: 11,
    target: { kind: 'ui', anchor: 'observe' },
    bubble: 'Now find it in the real sky.',
    advance: 'tap',
    veil: true,
  },
  12: {
    id: 12,
    target: { kind: 'ui', anchor: 'share' },
    bubble: 'Share your result, spoiler-free.',
    advance: 'tap',
    veil: true,
  },
  13: {
    id: 13,
    target: { kind: 'ui', anchor: 'next' },
    bubble: 'New sky tomorrow.',
    advance: 'tap',
    veil: true,
  },
};

/** The tour is over (finished or skipped) for this sky, in this browser. */
const doneKey = (date: string) => `nebus:tour-done:${date}`;

export function isTourDone(date: string): boolean {
  try {
    return window.localStorage.getItem(doneKey(date)) === '1';
  } catch {
    return false;
  }
}

export function markTourDone(date: string): void {
  try {
    window.localStorage.setItem(doneKey(date), '1');
  } catch {
    // Not saved: the tour may show again after a reload, which is harmless.
  }
}
