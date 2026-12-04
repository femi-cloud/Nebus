import type { DateKey } from '../../shared/types';

/** "DEC 2" style date of a sky (UTC). */
export function formatSkyDate(date: DateKey): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** "05:12:33" countdown, clamped at zero. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((v) => v.toString().padStart(2, '0')).join(':');
}

const MONTHS = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

/** "JANUARY EVENINGS" for bestMonth 1. */
export function formatBestSeen(month: number): string {
  return `${MONTHS[month - 1] ?? 'ANY'} EVENINGS`;
}

function formatLatitude(deg: number): string {
  if (deg === 0) return '0°';
  return deg > 0 ? `${deg}°N` : `${-deg}°S`;
}

/**
 * Latitude band [south, north]: "85°N TO 75°S", or "EVERYWHERE SOUTH OF 20°N" when the
 * band reaches the south pole, "EVERYWHERE NORTH OF 40°S" when it reaches the north pole.
 */
export function formatLatitudes([south, north]: readonly [
  number,
  number,
]): string {
  if (south <= -90 && north >= 90) return 'EVERYWHERE ON EARTH';
  if (south <= -90) return `EVERYWHERE SOUTH OF ${formatLatitude(north)}`;
  if (north >= 90) return `EVERYWHERE NORTH OF ${formatLatitude(south)}`;
  return `${formatLatitude(north)} TO ${formatLatitude(south)}`;
}
