// Demo Tour overlay: light veil around the target, pulsing gold outline, one bubble,
// and a Skip button. Stars are ringed by the canvas; this layer only places the bubble
// next to them. Taps on the target itself always reach the real interface.

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Star, StarId } from '../../shared/types';
import { computeViewport, skyToView } from '../lib/geometry';
import type { TourStep } from './steps';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
}

interface TourOverlayProps {
  step: TourStep;
  bubble: string | null;
  /** Stars ringed on the canvas (stars steps), to place the bubble. */
  starIds?: readonly StarId[];
  stars?: readonly Star[];
  onAdvance: () => void;
  onSkip: () => void;
}

const RING_PX = 28;
const MARGIN = 8;
/** Tap-anywhere steps ignore taps for this long, so the tap that opened a step does not pass it. */
const ARM_MS = 350;

function sameBox(a: Box | null, b: Box | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    Math.round(a.x) === Math.round(b.x) &&
    Math.round(a.y) === Math.round(b.y) &&
    Math.round(a.w) === Math.round(b.w) &&
    Math.round(a.h) === Math.round(b.h)
  );
}

/** Viewport box of the step target, or null when it is not on screen. */
function measure(
  step: TourStep,
  starIds: readonly StarId[],
  stars: readonly Star[]
): Box | null {
  if (step.target.kind === 'ui') {
    const el = document.querySelector<HTMLElement>(
      `[data-tour="${step.target.anchor}"]`
    );
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12;
    return { x: r.left, y: r.top, w: r.width, h: r.height, radius };
  }
  if (step.target.kind === 'stars' && starIds.length > 0) {
    const sky = document.querySelector<HTMLElement>('[data-tour="sky"]');
    if (!sky) return null;
    const r = sky.getBoundingClientRect();
    const vp = computeViewport(r.width, r.height);
    const pts = starIds
      .map((id) => stars.find((s) => s.id === id))
      .filter((s): s is Star => s !== undefined)
      .map((s) => skyToView(s, vp));
    if (pts.length === 0) return null;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const x = r.left + Math.min(...xs) - RING_PX;
    const y = r.top + Math.min(...ys) - RING_PX;
    return {
      x,
      y,
      w: Math.max(...xs) - Math.min(...xs) + 2 * RING_PX,
      h: Math.max(...ys) - Math.min(...ys) + 2 * RING_PX,
      radius: RING_PX,
    };
  }
  return null;
}

export function TourOverlay(props: TourOverlayProps) {
  const { step, bubble, onAdvance, onSkip } = props;
  const starIds = props.starIds ?? [];
  const stars = props.stars ?? [];
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [bubbleSize, setBubbleSize] = useState({ w: 0, h: 0 });

  // Follow the target every frame: layouts move (fade-ins, resize, scroll).
  const latest = useRef({ step, starIds, stars });
  useEffect(() => {
    latest.current = { step, starIds, stars };
  });
  useEffect(() => {
    let raf = 0;
    let last: Box | null = null;
    let scrolledFor: number | null = null;
    const tick = () => {
      const { step: s, starIds: ids, stars: all } = latest.current;
      // Once per step: bring a UI target into view, with room for the bubble.
      if (s.target.kind === 'ui' && scrolledFor !== s.id) {
        const el = document.querySelector<HTMLElement>(
          `[data-tour="${s.target.anchor}"]`
        );
        if (el) {
          scrolledFor = s.id;
          const r = el.getBoundingClientRect();
          const room = 96;
          if (r.top < room || r.bottom > window.innerHeight - room) {
            const reduce = window.matchMedia?.(
              '(prefers-reduced-motion: reduce)'
            ).matches;
            el.scrollIntoView({
              block: 'center',
              behavior: reduce ? 'auto' : 'smooth',
            });
          }
        }
      }
      const next = measure(s, ids, all);
      if (!sameBox(next, last)) {
        last = next;
        setBox(next);
      }
      setView((v) =>
        v.w === window.innerWidth && v.h === window.innerHeight
          ? v
          : { w: window.innerWidth, h: window.innerHeight }
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Bubble size, to place it above or below the target without leaving the screen.
  useEffect(() => {
    const el = bubbleRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setBubbleSize((sz) => (sz.w === w && sz.h === h ? sz : { w, h }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [bubble, step.id]);

  // Tap anywhere: any tap passes the step (after a short arming delay).
  useEffect(() => {
    if (step.advance !== 'tap') return;
    let armed = false;
    const arm = window.setTimeout(() => {
      armed = true;
    }, ARM_MS);
    const onUp = (e: PointerEvent) => {
      if (!armed) return;
      if ((e.target as Element | null)?.closest('[data-tour-skip]')) return;
      onAdvance();
    };
    window.addEventListener('pointerup', onUp);
    return () => {
      window.clearTimeout(arm);
      window.removeEventListener('pointerup', onUp);
    };
  }, [step.id, step.advance, onAdvance]);

  // Bubble position: below the target if it fits, else above; clamped horizontally.
  let bubbleStyle: CSSProperties = { visibility: 'hidden' };
  if (box && bubble && bubbleSize.w > 0 && view.w > 0) {
    const below = box.y + box.h + 12;
    const above = box.y - 12 - bubbleSize.h;
    const top =
      below + bubbleSize.h <= view.h - MARGIN || above < MARGIN
        ? Math.min(below, view.h - MARGIN - bubbleSize.h)
        : above;
    const left = Math.min(
      Math.max(MARGIN, box.x + box.w / 2 - bubbleSize.w / 2),
      view.w - MARGIN - bubbleSize.w
    );
    bubbleStyle = { top, left };
  }

  const showVeil = step.veil && box !== null && step.target.kind === 'ui';
  const veilEvents = step.advance === 'tap' ? 'auto' : 'none';
  const pad = 4;
  const hole = box
    ? {
        x: box.x - pad,
        y: box.y - pad,
        w: box.w + 2 * pad,
        h: box.h + 2 * pad,
      }
    : null;

  return (
    <div className="fixed inset-0 z-40" style={{ pointerEvents: 'none' }}>
      {showVeil && hole && (
        <>
          {/* Four panels around the target: taps outside are caught, the target stays live. */}
          <div
            className="fixed left-0 right-0 top-0 bg-ink/35"
            style={{ height: Math.max(0, hole.y), pointerEvents: veilEvents }}
          />
          <div
            className="fixed bottom-0 left-0 right-0 bg-ink/35"
            style={{
              top: hole.y + hole.h,
              pointerEvents: veilEvents,
            }}
          />
          <div
            className="fixed left-0 bg-ink/35"
            style={{
              top: hole.y,
              height: hole.h,
              width: Math.max(0, hole.x),
              pointerEvents: veilEvents,
            }}
          />
          <div
            className="fixed right-0 bg-ink/35"
            style={{
              top: hole.y,
              height: hole.h,
              left: hole.x + hole.w,
              pointerEvents: veilEvents,
            }}
          />
        </>
      )}

      {step.target.kind === 'ui' && hole && box && (
        <div
          className="animate-tour-pulse fixed rounded-[var(--r)] border-2 border-gold"
          style={
            {
              top: hole.y,
              left: hole.x,
              width: hole.w,
              height: hole.h,
              '--r': `${box.radius + pad}px`,
            } as CSSProperties
          }
          aria-hidden="true"
        />
      )}

      {bubble && (
        <div
          key={`${step.id}-${bubble}`}
          ref={bubbleRef}
          role="status"
          className="animate-tour-bubble fixed max-w-[min(280px,calc(100vw-16px))] rounded-button border border-edge bg-night px-4 py-2.5 text-[15px] font-medium leading-snug text-starlight"
          style={bubbleStyle}
        >
          {bubble}
        </div>
      )}

      <button
        type="button"
        data-tour-skip
        onClick={onSkip}
        aria-label="Skip the demo tour"
        className="label fixed right-2 top-2 h-11 rounded-full border border-edge bg-night/90 px-4 text-[13px] text-haze hover:text-starlight"
        style={{ pointerEvents: 'auto' }}
      >
        Skip tour
      </button>
    </div>
  );
}
