// Player tracing on the sky: drag from a star to another, or tap one star then another.
// Positions live in a ref (read by the canvas loop) to avoid a React render per pointer move.

import { useCallback, useRef, type PointerEvent, type RefObject } from 'react';
import type { Point, Star, StarId } from '../../shared/types';
import { findStarAt, type Viewport } from '../lib/geometry';
import type { TraceState } from '../lib/drawSky';

/** Movement (CSS px) above which a press counts as a drag, not a tap. */
const TAP_SLOP_PX = 8;

interface UseTraceOptions {
  stars: readonly Star[];
  viewportRef: RefObject<Viewport | null>;
  enabled: boolean;
  /** Every press on the sky (the game starts the run on the first one). */
  onTouch: () => void;
  onSegment: (a: StarId, b: StarId) => void;
}

export function useTrace({
  stars,
  viewportRef,
  enabled,
  onTouch,
  onSegment,
}: UseTraceOptions) {
  const traceRef = useRef<TraceState>({
    from: null,
    selected: null,
    pointer: null,
  });
  const downRef = useRef<{ at: Point; moved: boolean } | null>(null);

  const localPos = (e: PointerEvent<HTMLElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const reset = useCallback(() => {
    traceRef.current = { ...traceRef.current, from: null, pointer: null };
    downRef.current = null;
  }, []);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (!enabled || !e.isPrimary) return;
      const vp = viewportRef.current;
      if (!vp) return;
      onTouch();

      const at = localPos(e);
      const star = findStarAt(stars, at, vp);
      const { selected } = traceRef.current;

      // Tap-tap mode: a star was selected, this press picks the second one.
      if (selected !== null && star !== null && star !== selected) {
        traceRef.current = { from: null, selected: null, pointer: null };
        onSegment(selected, star);
        return;
      }
      if (star === null) {
        traceRef.current = { from: null, selected: null, pointer: null };
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      traceRef.current = { ...traceRef.current, from: star, pointer: at };
      downRef.current = { at, moved: false };
    },
    [enabled, onSegment, onTouch, stars, viewportRef]
  );

  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    const down = downRef.current;
    if (!down || traceRef.current.from === null) return;
    const at = localPos(e);
    if (
      !down.moved &&
      Math.hypot(at.x - down.at.x, at.y - down.at.y) > TAP_SLOP_PX
    ) {
      down.moved = true;
    }
    traceRef.current = { ...traceRef.current, pointer: at };
  }, []);

  const onPointerUp = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      const from = traceRef.current.from;
      const down = downRef.current;
      const vp = viewportRef.current;
      if (from === null || !down || !vp) {
        reset();
        return;
      }
      const target = findStarAt(stars, localPos(e), vp);
      if (target !== null && target !== from) {
        traceRef.current = { from: null, selected: null, pointer: null };
        downRef.current = null;
        onSegment(from, target);
        return;
      }
      // Released on the start star without moving: toggle tap selection.
      const selected =
        !down.moved && traceRef.current.selected !== from ? from : null;
      traceRef.current = { from: null, selected, pointer: null };
      downRef.current = null;
    },
    [onSegment, reset, stars, viewportRef]
  );

  return {
    traceRef,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: reset,
    },
  };
}
