import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyWin, displayStreak, type StreakState } from './streak.ts';

const NEW: StreakState = {
  streak: 0,
  bestStreak: 0,
  totalSolved: 0,
  lastSolvedDate: null,
};

void test('applyWin: first win, next day +1, same day unchanged, gap resets to 1', () => {
  const d1 = applyWin(NEW, '2026-12-10');
  assert.deepEqual(d1, {
    streak: 1,
    bestStreak: 1,
    totalSolved: 1,
    lastSolvedDate: '2026-12-10',
  });
  const d2 = applyWin(d1, '2026-12-11');
  assert.equal(d2.streak, 2);
  assert.equal(applyWin(d2, '2026-12-11'), d2); // idempotent
  const d3 = applyWin(d2, '2026-12-12');
  assert.deepEqual([d3.streak, d3.bestStreak, d3.totalSolved], [3, 3, 3]);

  const gap = applyWin(d3, '2026-12-14');
  assert.deepEqual([gap.streak, gap.bestStreak, gap.totalSolved], [1, 3, 4]);
  // Across a month end.
  const monthEnd = applyWin(applyWin(NEW, '2026-12-31'), '2027-01-01');
  assert.equal(monthEnd.streak, 2);
});

void test('applyWin: a late win of an older day only counts as solved', () => {
  const today = applyWin(applyWin(NEW, '2026-12-10'), '2026-12-12');
  const late = applyWin(today, '2026-12-11');
  assert.deepEqual(late, { ...today, totalSolved: today.totalSolved + 1 });
});

void test('displayStreak: kept until the end of the next day, then 0', () => {
  const state = applyWin(applyWin(NEW, '2026-12-10'), '2026-12-11');
  assert.equal(displayStreak(state, '2026-12-11'), 2);
  assert.equal(displayStreak(state, '2026-12-12'), 2);
  assert.equal(displayStreak(state, '2026-12-13'), 0);
  assert.equal(displayStreak(NEW, '2026-12-13'), 0);
});
