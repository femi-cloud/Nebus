// Sky geometry helpers: logical sky (320 x 480 units) <-> CSS pixels, hit testing.

import {
  SKY_HEIGHT,
  SKY_WIDTH,
  TOUCH_RADIUS_PX,
  type Edge,
  type Point,
  type Quadrant,
  type Star,
  type StarId,
} from '../../shared/types';

/** Uniform letterbox transform of the logical sky into a container of w x h CSS px. */
export interface Viewport {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function computeViewport(width: number, height: number): Viewport {
  const scale = Math.max(
    0.01,
    Math.min(width / SKY_WIDTH, height / SKY_HEIGHT)
  );
  return {
    width,
    height,
    scale,
    offsetX: (width - SKY_WIDTH * scale) / 2,
    offsetY: (height - SKY_HEIGHT * scale) / 2,
  };
}

export function skyToView(p: Point, vp: Viewport): Point {
  return { x: vp.offsetX + p.x * vp.scale, y: vp.offsetY + p.y * vp.scale };
}

/**
 * Nearest star within TOUCH_RADIUS_PX of a CSS px position, or null.
 * The distance is measured in CSS pixels so the touch target stays 44 px wide at any scale.
 */
export function findStarAt(
  stars: readonly Star[],
  pos: Point,
  vp: Viewport
): StarId | null {
  let best: StarId | null = null;
  let bestDist = TOUCH_RADIUS_PX;
  for (const star of stars) {
    const v = skyToView(star, vp);
    const d = Math.hypot(v.x - pos.x, v.y - pos.y);
    if (d <= bestDist) {
      bestDist = d;
      best = star.id;
    }
  }
  return best;
}

/** Stable string key of an edge, for sets and React keys. */
export function edgeKey(edge: Edge): string {
  return `${edge[0]}-${edge[1]}`;
}

/** Quadrant rectangle in sky units. */
export function quadrantRect(q: Quadrant): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const w = SKY_WIDTH / 2;
  const h = SKY_HEIGHT / 2;
  return {
    x: q.endsWith('right') ? w : 0,
    y: q.startsWith('bottom') ? h : 0,
    w,
    h,
  };
}

/**
 * Fits points into the unit square, keeping the aspect ratio and centering the shorter axis.
 * Used to draw the solved figure from sky coordinates.
 */
export function normalizeToUnit(points: readonly Point[]): Point[] {
  if (points.length === 0) return [];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const size = Math.max(w, h, 1e-6);
  const padX = (1 - w / size) / 2;
  const padY = (1 - h / size) / 2;
  return points.map((p) => ({
    x: (p.x - minX) / size + padX,
    y: (p.y - minY) / size + padY,
  }));
}

/** Converts edges of star ids into a points + index-pairs figure (for ShapeGlyph). */
export function figureFromEdges(
  stars: readonly Star[],
  edges: readonly Edge[]
): { points: Point[]; edges: Array<[number, number]> } {
  const byId = new Map(stars.map((s) => [s.id, s]));
  const index = new Map<StarId, number>();
  const raw: Point[] = [];
  const pairs: Array<[number, number]> = [];
  const indexOf = (id: StarId): number | null => {
    const known = index.get(id);
    if (known !== undefined) return known;
    const star = byId.get(id);
    if (!star) return null;
    index.set(id, raw.length);
    raw.push({ x: star.x, y: star.y });
    return raw.length - 1;
  };
  for (const [a, b] of edges) {
    const ia = indexOf(a);
    const ib = indexOf(b);
    if (ia !== null && ib !== null) pairs.push([ia, ib]);
  }
  return { points: normalizeToUnit(raw), edges: pairs };
}
