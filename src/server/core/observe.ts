// ResultResponse.observe: where and when to see the real constellation. No @devvit import.
import type { ObserveInfo } from '../../shared/types.ts';
import { SHAPES } from '../generator/shapes.ts';

/** Months between two months (1-12), going around the year: December and January are 1 apart. */
export const monthGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 12;
  return Math.min(d, 12 - d);
};

/** True when bestMonth is within 1 month of the given month (1-12). */
export const isInSeason = (bestMonth: number, month: number): boolean =>
  monthGap(bestMonth, month) <= 1;

/**
 * Observation info of a shape, with inSeasonNow from the server date (UTC month).
 * Undefined for shapes without real-sky data (invented, player).
 */
export const observeFor = (
  shapeId: string,
  now: number
): ObserveInfo | undefined => {
  const o = SHAPES.find((s) => s.id === shapeId)?.observe;
  if (!o) return undefined;
  const month = new Date(now).getUTCMonth() + 1;
  return {
    bestMonth: o.bestMonth,
    latitudes: o.latitudes,
    pointer: o.pointer,
    dec: o.dec,
    inSeasonNow: isInSeason(o.bestMonth, month),
  };
};
