// Demo Tour state machine (game view). The step is derived from the real run state
// (found lines, misses, hints, status), so a different action or a reload simply lands
// on the step that matches the game. The tour never plays: it waits for real actions.

import { useMemo, useState } from 'react';
import type { Edge, StarId } from '../../shared/types';
import type { SkyGame } from '../hooks/useSky';
import type { TourMarks } from '../lib/drawSky';
import { pickMissPair, pickNearPair, pickNextEdge } from './pick';
import {
  STEPS,
  isTourDone,
  markTourDone,
  type StepId,
  type TourStep,
} from './steps';

export interface ActiveTour {
  step: TourStep;
  /** Bubble of this moment (step 8 only speaks for the first line). */
  bubble: string | null;
  /** Rings and gesture drawn by the sky canvas. */
  marks: TourMarks | null;
  advance: () => void;
  skip: () => void;
}

/** Orders an edge so the gesture starts from a star already linked, if any. */
function fromLinked(edge: Edge, found: readonly Edge[]): Edge {
  const linked = new Set(found.flat());
  return linked.has(edge[1]) && !linked.has(edge[0])
    ? [edge[1], edge[0]]
    : edge;
}

const marksFor = (edge: Edge | null, gesture: boolean): TourMarks | null =>
  edge ? { stars: [edge[0], edge[1]], gesture: gesture ? edge : null } : null;

export function useTour(game: SkyGame): ActiveTour | null {
  const demo = game.demo;
  const sky = game.sky;
  const [skipped, setSkipped] = useState(false);
  /** Step 3 (the figure thumbnail) was acknowledged. */
  const [sawFigure, setSawFigure] = useState(false);
  /** Position in the Result steps (10 to 13). */
  const [resultPos, setResultPos] = useState(0);

  const solution = demo?.solution;
  const stars = sky?.stars;
  const missPair = useMemo(
    () => (stars && solution ? pickMissPair(stars, solution) : null),
    [stars, solution]
  );
  const nearPair = useMemo(
    () => (stars && solution ? pickNearPair(stars, solution, missPair) : null),
    [stars, solution, missPair]
  );

  if (!demo || !sky || !stars || !solution) return null;
  if (skipped || isTourDone(sky.date)) return null;

  const finish = () => {
    markTourDone(sky.date);
    setSkipped(true);
  };

  const resultSteps: StepId[] = [
    10,
    ...(game.result?.observe ? ([11] as const) : []),
    12,
    13,
  ];

  let id: StepId | null = null;
  let marks: TourMarks | null = null;
  const found = game.foundEdges;

  switch (game.phase) {
    case 'result':
      id = resultSteps[Math.min(resultPos, resultSteps.length - 1)] ?? null;
      break;
    case 'finale':
      id = 9;
      break;
    case 'play': {
      const quadrant =
        game.hints.find((h) => h.level === 1 && 'quadrant' in h) ?? null;
      const q = quadrant && 'quadrant' in quadrant ? quadrant.quadrant : null;
      if (found.length >= 1) {
        id = 8;
        const next = pickNextEdge(stars, solution, found, q);
        marks = marksFor(next && fromLinked(next, found), true);
      } else if (game.hints.length >= 1) {
        id = 7;
        marks = marksFor(pickNextEdge(stars, solution, found, q), true);
      } else if (game.misses >= 2) {
        id = 6;
      } else if (game.misses === 1) {
        id = 5;
        marks = marksFor(nearPair, false);
      } else if (sawFigure) {
        id = 4;
        marks = marksFor(missPair, false);
      } else {
        id = 3;
      }
      break;
    }
    default:
      id = null;
  }
  if (id === null) return null;

  const step = STEPS[id];
  const bubble = id === 8 && found.length !== 1 ? null : step.bubble;

  const advance = () => {
    if (id === 3) setSawFigure(true);
    else if (game.phase === 'result') {
      if (resultPos >= resultSteps.length - 1) finish();
      else setResultPos((p) => p + 1);
    }
  };

  return { step, bubble, marks, advance, skip: finish };
}

/** Star ids of the marks, for placing the bubble next to them. */
export function markedStars(marks: TourMarks | null): readonly StarId[] {
  return marks?.stars ?? [];
}
