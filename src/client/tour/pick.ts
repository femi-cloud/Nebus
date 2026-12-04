// Demo Tour: which stars to point at, from the demo solution (pure functions).

import { SKY_HEIGHT, SKY_WIDTH } from '../../shared/types';
import type { Edge, Quadrant, Star, StarId } from '../../shared/types';
import { quadrantRect } from '../lib/geometry';

const dist = (a: Star, b: Star) => Math.hypot(a.x - b.x, a.y - b.y);

function solutionStars(solution: readonly Edge[]): Set<StarId> {
  return new Set(solution.flat());
}

/**
 * Step 4: two stars outside the figure, close enough to trace comfortably
 * (50 to 110 sky units apart), as near the middle of the sky as possible.
 */
export function pickMissPair(
  stars: readonly Star[],
  solution: readonly Edge[]
): Edge | null {
  const inFigure = solutionStars(solution);
  const decoys = stars.filter((s) => !inFigure.has(s.id));
  let best: Edge | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < decoys.length; i++) {
    for (let j = i + 1; j < decoys.length; j++) {
      const a = decoys[i] as Star;
      const b = decoys[j] as Star;
      const d = dist(a, b);
      if (d < 50 || d > 110) continue;
      const mx = (a.x + b.x) / 2 - SKY_WIDTH / 2;
      const my = (a.y + b.y) / 2 - SKY_HEIGHT / 2;
      const score = Math.hypot(mx, my);
      if (score < bestScore) {
        bestScore = score;
        best = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
      }
    }
  }
  return best;
}

/**
 * Step 5 (near miss): one figure star and the closest star outside the figure that is
 * still far enough (30 units) to tell apart. Never a solution edge.
 */
export function pickNearPair(
  stars: readonly Star[],
  solution: readonly Edge[],
  avoid: Edge | null
): Edge | null {
  const inFigure = solutionStars(solution);
  const used = new Set(avoid ?? []);
  let best: Edge | null = null;
  let bestD = Infinity;
  for (const a of stars) {
    if (!inFigure.has(a.id)) continue;
    for (const b of stars) {
      if (inFigure.has(b.id) || used.has(b.id)) continue;
      const d = dist(a, b);
      if (d < 30 || d >= bestD) continue;
      bestD = d;
      best = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
    }
  }
  return best;
}

function inQuadrant(star: Star | undefined, q: Quadrant): boolean {
  if (!star) return false;
  const r = quadrantRect(q);
  return (
    star.x >= r.x && star.x < r.x + r.w && star.y >= r.y && star.y < r.y + r.h
  );
}

/**
 * Steps 7 and 8: the next line to trace. Prefers a line touching what is already found
 * (the figure grows from one place), then a line inside the hinted quadrant.
 */
export function pickNextEdge(
  stars: readonly Star[],
  solution: readonly Edge[],
  found: readonly Edge[],
  quadrant: Quadrant | null
): Edge | null {
  const key = (e: Edge) => `${e[0]}-${e[1]}`;
  const done = new Set(found.map(key));
  const left = solution.filter((e) => !done.has(key(e)));
  if (left.length === 0) return null;
  const linked = new Set(found.flat());
  const touching = left.find((e) => linked.has(e[0]) || linked.has(e[1]));
  if (touching) return touching;
  if (quadrant) {
    const byId = new Map(stars.map((s) => [s.id, s]));
    const inside = left.find(
      (e) =>
        inQuadrant(byId.get(e[0]), quadrant) &&
        inQuadrant(byId.get(e[1]), quadrant)
    );
    if (inside) return inside;
  }
  return left[0] ?? null;
}
