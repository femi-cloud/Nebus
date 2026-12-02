// First-visit tutorial sky: a 3-star figure among a few decoys, judged locally.
// No server call and no score, so logged-out viewers can play it too.

import type { Edge, Point, Star, StarId } from '../../shared/types';
import { toEdge } from '../../shared/api';
import { normalizeToUnit } from './geometry';

export const TUTORIAL_SEEN_KEY = 'nebus:tutorial-seen';

/** Figure stars, in the order the player is guided through. */
export const TUTORIAL_PATH: readonly StarId[] = [3, 6, 1];

export const TUTORIAL_STARS: readonly Star[] = [
  { id: 0, x: 150, y: 110, mag: 2, twinkle: true },
  { id: 1, x: 245, y: 180, mag: 1, twinkle: false },
  { id: 2, x: 60, y: 340, mag: 3, twinkle: false },
  { id: 3, x: 80, y: 200, mag: 1, twinkle: false },
  { id: 4, x: 250, y: 360, mag: 2, twinkle: false },
  { id: 5, x: 130, y: 410, mag: 3, twinkle: true },
  { id: 6, x: 165, y: 270, mag: 2, twinkle: false },
  { id: 7, x: 275, y: 280, mag: 3, twinkle: false },
];

export const TUTORIAL_SOLUTION: readonly Edge[] = TUTORIAL_PATH.slice(1).map(
  (id, i) => toEdge(TUTORIAL_PATH[i] as StarId, id)
);

/** Thumbnail of the figure, for the target card. */
export const TUTORIAL_SHAPE: {
  name: string;
  points: Point[];
  edges: Array<[number, number]>;
} = {
  name: 'First light',
  points: normalizeToUnit(
    TUTORIAL_PATH.map((id) => {
      const s = TUTORIAL_STARS.find((star) => star.id === id) as Star;
      return { x: s.x, y: s.y };
    })
  ),
  edges: TUTORIAL_PATH.slice(1).map((_, i) => [i, i + 1]),
};

export function hasSeenTutorialLocally(): boolean {
  try {
    return window.localStorage.getItem(TUTORIAL_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTutorialSeenLocally(): void {
  try {
    window.localStorage.setItem(TUTORIAL_SEEN_KEY, '1');
  } catch {
    // Storage unavailable: the tutorial may show again, which is harmless.
  }
}
