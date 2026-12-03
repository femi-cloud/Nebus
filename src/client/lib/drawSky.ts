// Pure canvas renderer of the sky. Called on every animation frame by SkyCanvas.

import type { Edge, HintReveal, Point, Star, StarId } from '../../shared/types';
import { quadrantRect, skyToView, type Viewport } from './geometry';
import { COLORS, FINALE_STEP_MS, MISS_FADE_MS } from './theme';

export interface PendingSegment {
  key: string;
  edge: Edge;
  /** pending: sent or queued. failed: network gave up, waiting for a manual retry. */
  status: 'pending' | 'failed';
}

export interface MissFlash {
  id: number;
  edge: Edge;
  /** performance.now() when the miss came back from the server. */
  at: number;
}

export interface SkyScene {
  stars: readonly Star[];
  foundEdges: readonly Edge[];
  pending: readonly PendingSegment[];
  misses: readonly MissFlash[];
  hints: readonly HintReveal[];
  /** performance.now() when the finale started, null otherwise. */
  finaleAt: number | null;
  reducedMotion: boolean;
}

export interface TraceState {
  /** Star where the current drag started. */
  from: StarId | null;
  /** Star selected by a tap (tap-tap mode), waiting for the second star. */
  selected: StarId | null;
  /** Pointer position in CSS px, relative to the canvas. */
  pointer: Point | null;
}

const STAR_RADIUS: Record<Star['mag'], number> = { 1: 3.4, 2: 2.4, 3: 1.6 };
const APPEAR_MS = 500;

function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}

function line(ctx: CanvasRenderingContext2D, a: Point, b: Point): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

export function drawSky(
  ctx: CanvasRenderingContext2D,
  scene: SkyScene,
  trace: TraceState,
  vp: Viewport,
  now: number,
  mountedAt: number
): void {
  const { stars, reducedMotion } = scene;
  const byId = new Map(stars.map((s) => [s.id, s]));
  const pos = (id: StarId): Point | null => {
    const s = byId.get(id);
    return s ? skyToView(s, vp) : null;
  };
  // Lines and glows grow a little with the sky, never below the 320 px design.
  const unit = Math.max(1, vp.scale);

  ctx.clearRect(0, 0, vp.width, vp.height);
  ctx.lineCap = 'round';

  // Hint level 1: soft panel over the quadrant holding the figure center.
  for (const hint of scene.hints) {
    if (hint.level !== 1) continue;
    const r = quadrantRect(hint.quadrant);
    const tl = skyToView({ x: r.x, y: r.y }, vp);
    ctx.fillStyle = withAlpha(COLORS.night, 0.55);
    ctx.strokeStyle = COLORS.edge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(
      tl.x + 4,
      tl.y + 4,
      r.w * vp.scale - 8,
      r.h * vp.scale - 8,
      20
    );
    ctx.fill();
    ctx.stroke();
  }

  // Found edges, in gold. During the finale they light up one by one.
  scene.foundEdges.forEach((edge, i) => {
    const a = pos(edge[0]);
    const b = pos(edge[1]);
    if (!a || !b) return;
    let glow = 6;
    if (scene.finaleAt !== null && !reducedMotion) {
      const t = now - scene.finaleAt - i * FINALE_STEP_MS;
      glow = t < 0 ? 6 : 6 + 14 * Math.max(0, 1 - t / 600);
    }
    ctx.save();
    ctx.shadowColor = COLORS.gold;
    ctx.shadowBlur = glow * unit;
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 2 * unit;
    line(ctx, a, b);
    ctx.restore();
  });

  // Optimistic segments: faint gold until the server answers.
  for (const seg of scene.pending) {
    const a = pos(seg.edge[0]);
    const b = pos(seg.edge[1]);
    if (!a || !b) continue;
    ctx.save();
    ctx.strokeStyle = withAlpha(
      seg.status === 'failed' ? COLORS.miss : COLORS.gold,
      0.55
    );
    ctx.lineWidth = 2 * unit;
    if (seg.status === 'failed') ctx.setLineDash([2 * unit, 5 * unit]);
    line(ctx, a, b);
    ctx.restore();
  }

  // Misses: discreet dotted line that fades out. Never red.
  for (const miss of scene.misses) {
    const a = pos(miss.edge[0]);
    const b = pos(miss.edge[1]);
    if (!a || !b) continue;
    const t = (now - miss.at) / MISS_FADE_MS;
    if (t >= 1) continue;
    ctx.save();
    ctx.strokeStyle = withAlpha(COLORS.miss, 1 - t);
    ctx.lineWidth = 1.6 * unit;
    ctx.setLineDash([3 * unit, 5 * unit]);
    line(ctx, a, b);
    ctx.restore();
  }

  // Drag line: gold dashes from the start star to the finger.
  if (trace.from !== null && trace.pointer) {
    const a = pos(trace.from);
    if (a) {
      ctx.save();
      ctx.strokeStyle = withAlpha(COLORS.gold, 0.9);
      ctx.lineWidth = 1.6 * unit;
      ctx.setLineDash([5 * unit, 6 * unit]);
      line(ctx, a, trace.pointer);
      ctx.restore();
    }
  }

  // Stars.
  const linked = new Set(scene.foundEdges.flat());
  stars.forEach((star, i) => {
    const p = skyToView(star, vp);
    const r = STAR_RADIUS[star.mag] * unit;
    let alpha = 1;
    if (!reducedMotion) {
      alpha *= Math.max(
        0,
        Math.min(1, (now - mountedAt - (i % 16) * 35) / APPEAR_MS)
      );
      if (star.twinkle)
        alpha *= 0.72 + 0.28 * Math.sin(now / 900 + star.id * 1.7);
    }
    if (alpha <= 0) return;

    ctx.fillStyle = withAlpha(COLORS.starlight, 0.12 * alpha);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = withAlpha(
      linked.has(star.id) ? COLORS.gold : COLORS.starlight,
      alpha
    );
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // Rings: drag start, tap selection, hint level 2.
  const ring = (id: StarId, color: string, radius: number) => {
    const p = pos(id);
    if (!p) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };
  if (trace.from !== null) ring(trace.from, COLORS.gold, 11 * unit);
  if (trace.selected !== null && trace.selected !== trace.from) {
    ring(trace.selected, COLORS.gold, 11 * unit);
  }
  for (const hint of scene.hints) {
    if (hint.level !== 2) continue;
    const pulse = reducedMotion ? 0 : (Math.sin(now / 350) + 1) / 2;
    ring(
      hint.starId,
      withAlpha(COLORS.gold, 0.5 + 0.5 * pulse),
      (12 + 4 * pulse) * unit
    );
  }
}
