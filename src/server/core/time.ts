import type { DateKey } from '../../shared/types';

/** UTC calendar day of an epoch ms, "YYYY-MM-DD". */
export const utcDay = (ms: number): DateKey =>
  new Date(ms).toISOString().slice(0, 10);

/** Epoch ms of the next 00:00 UTC after `ms`. */
export const nextUtcMidnight = (ms: number): number => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};
