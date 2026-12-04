// State of the tutorial sky. Same feedback as the real game (gold line, fading dotted miss).

import { useCallback, useState } from 'react';
import { toEdge } from '../../shared/api';
import type { Edge, HintReveal, StarId } from '../../shared/types';
import type { MissFlash } from '../lib/drawSky';
import { edgeKey } from '../lib/geometry';
import { MISS_FADE_MS } from '../lib/theme';
import { TUTORIAL_PATH, TUTORIAL_SOLUTION } from '../lib/tutorial';

let missIds = 0;

export function useTutorial() {
  const [found, setFound] = useState<Edge[]>([]);
  const [missFlashes, setMissFlashes] = useState<MissFlash[]>([]);
  const [lastWasMiss, setLastWasMiss] = useState(false);
  const [finaleAt, setFinaleAt] = useState<number | null>(null);

  const total = TUTORIAL_SOLUTION.length;
  const done = found.length === total;

  const submitSegment = useCallback(
    (a: StarId, b: StarId) => {
      if (done) return;
      const key = edgeKey(toEdge(a, b));
      if (found.some((e) => edgeKey(e) === key)) return;
      const hit = TUTORIAL_SOLUTION.find((e) => edgeKey(e) === key);
      if (hit) {
        try {
          navigator.vibrate?.(12);
        } catch {
          // Haptics are best effort.
        }
        setLastWasMiss(false);
        setFound([...found, hit]);
        if (found.length + 1 === total) setFinaleAt(performance.now());
        return;
      }
      const id = ++missIds;
      setLastWasMiss(true);
      setMissFlashes((list) => [
        ...list,
        { id, edge: toEdge(a, b), at: performance.now(), near: false },
      ]);
      window.setTimeout(
        () => setMissFlashes((list) => list.filter((m) => m.id !== id)),
        MISS_FADE_MS + 50
      );
    },
    [done, found, total]
  );

  // Guide: the next figure star not linked yet pulses (same ring as hint level 2).
  const linked = new Set(found.flat());
  const next = TUTORIAL_PATH.find((id) => !linked.has(id));
  const guide: HintReveal[] =
    !done && next !== undefined ? [{ level: 2, starId: next }] : [];

  return {
    found,
    total,
    done,
    missFlashes,
    lastWasMiss,
    finaleAt,
    guide,
    submitSegment,
  };
}

export type Tutorial = ReturnType<typeof useTutorial>;
