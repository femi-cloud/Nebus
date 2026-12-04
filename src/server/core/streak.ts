// Streak rules, pure. Only a ranked win moves the streak (practice never does).
import type { DateKey } from '../../shared/types.ts';
import { daysBetween } from '../generator/difficulty.ts';

export type StreakState = {
  streak: number;
  bestStreak: number;
  totalSolved: number;
  lastSolvedDate: DateKey | null;
};

/**
 * State after a ranked win on the sky of `date` (the post date, which can be
 * yesterday for a run finished after midnight). Idempotent for the same date.
 */
export const applyWin = (state: StreakState, date: DateKey): StreakState => {
  const last = state.lastSolvedDate;
  if (last === date) return state;
  if (last !== null && last > date) {
    // A ranked run of yesterday finished after today's win: counted as solved,
    // but the streak and the last solved day already moved past it.
    return { ...state, totalSolved: state.totalSolved + 1 };
  }
  const streak =
    last !== null && daysBetween(last, date) === 1 ? state.streak + 1 : 1;
  return {
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
    totalSolved: state.totalSolved + 1,
    lastSolvedDate: date,
  };
};

/** Streak as shown on `today` (UTC): 0 once a day was skipped. */
export const displayStreak = (state: StreakState, today: DateKey): number =>
  state.lastSolvedDate !== null && daysBetween(state.lastSolvedDate, today) <= 1
    ? state.streak
    : 0;
