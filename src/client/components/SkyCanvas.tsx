// The sky: one 2D canvas, letterboxed 320 x 480 logical units, redrawn every frame.

import { useEffect, useRef } from 'react';
import type { Edge, HintReveal, Star, StarId } from '../../shared/types';
import {
  drawSky,
  type FigureGhost,
  type MissFlash,
  type TourMarks,
  type PendingSegment,
  type SkyScene,
} from '../lib/drawSky';
import { computeViewport, type Viewport } from '../lib/geometry';
import { useTrace } from '../hooks/useTrace';

interface SkyCanvasProps {
  stars: readonly Star[];
  foundEdges: readonly Edge[];
  pending: readonly PendingSegment[];
  misses: readonly MissFlash[];
  hints: readonly HintReveal[];
  finaleAt: number | null;
  ghost: FigureGhost | null;
  /** Demo Tour rings and gesture, null outside the tour. */
  tour?: TourMarks | null;
  reducedMotion: boolean;
  interactive: boolean;
  onTouch: () => void;
  onSegment: (a: StarId, b: StarId) => void;
}

export function SkyCanvas(props: SkyCanvasProps) {
  const { stars, interactive, onTouch, onSegment } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<Viewport | null>(null);
  const sceneRef = useRef<SkyScene | null>(null);

  const { traceRef, handlers } = useTrace({
    stars,
    viewportRef,
    enabled: interactive,
    onTouch,
    onSegment,
  });

  // Latest scene for the animation loop, without restarting it.
  useEffect(() => {
    sceneRef.current = {
      stars: props.stars,
      foundEdges: props.foundEdges,
      pending: props.pending,
      misses: props.misses,
      hints: props.hints,
      finaleAt: props.finaleAt,
      ghost: props.ghost,
      tour: props.tour ?? null,
      reducedMotion: props.reducedMotion,
    };
  });

  // Canvas size follows the container, at device pixel ratio.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const resize = () => {
      const { width, height } = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      viewportRef.current = computeViewport(width, height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Animation loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const mountedAt = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const vp = viewportRef.current;
      const scene = sceneRef.current;
      if (vp && scene) {
        const dpr = canvas.width / Math.max(vp.width, 1);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawSky(ctx, scene, traceRef.current, vp, now, mountedAt);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [traceRef]);

  return (
    <div
      ref={containerRef}
      data-tour="sky"
      className="relative h-full w-full touch-none select-none"
      role="application"
      aria-label="Night sky. Drag from one star to another to trace a line of the figure."
      {...handlers}
    >
      <canvas ref={canvasRef} className="absolute inset-0" />
    </div>
  );
}
