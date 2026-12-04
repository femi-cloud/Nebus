import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  daysBetween,
  difficultyScore,
  levelForDate,
  paramsForDate,
  pickShape,
} from './difficulty.ts';
import { SHAPES, type ShapeDef } from './shapes.ts';

void test('levels follow the UTC weekday', () => {
  // 2026-12-07 is a Monday.
  const week = [
    '2026-12-07',
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
  ];
  assert.deepEqual(week.map(levelForDate), [1, 2, 2, 3, 3, 4, 4]);
  assert.deepEqual(paramsForDate('2026-12-07'), {
    level: 1,
    stars: 40,
    nearMatches: 0,
  });
  assert.deepEqual(paramsForDate('2026-12-13'), {
    level: 4,
    stars: 54,
    nearMatches: 3,
  });
});

void test('daysBetween counts whole UTC days and rejects bad dates', () => {
  assert.equal(daysBetween('2026-12-01', '2026-12-15'), 14);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-12-15', '2026-12-01'), -14);
  assert.throws(() => daysBetween('2026-13-01', '2026-12-01'));
});

void test('pickShape returns a shape of the level, deterministically', () => {
  const a = pickShape('2026-12-10', 3, new Map(), 'salt');
  assert.equal(a.difficulty, 3);
  assert.equal(pickShape('2026-12-10', 3, new Map(), 'salt').id, a.id);
});

void test('pickShape skips shapes used in the last 14 days, not older ones', () => {
  const level1 = SHAPES.filter((s) => s.difficulty === 1).map((s) => s.id);
  assert.ok(level1.length >= 2);
  const [first, ...others] = level1;
  if (!first) throw new Error('unreachable');
  // All level-1 shapes but `first` used 13 days ago: `first` is the only choice.
  const usage = new Map(others.map((id) => [id, '2026-11-24']));
  assert.equal(pickShape('2026-12-07', 1, usage).id, first);
  // Used exactly 14 days ago: available again.
  const old = new Map(level1.map((id) => [id, '2026-11-23']));
  assert.equal(pickShape('2026-12-07', 1, old).difficulty, 1);
});

void test('pickShape falls back to the closest level, the easier one on a tie', () => {
  const shape = (id: string, difficulty: 1 | 2 | 3 | 4): ShapeDef => ({
    id,
    name: id,
    credit: { kind: 'invented' },
    fact: null,
    observe: null,
    difficulty,
    points: [],
    mags: [],
    edges: [],
  });
  const shapes = [shape('one', 1), shape('three', 3), shape('four', 4)];
  const usedFour = new Map([['four', '2026-12-10']]);
  assert.equal(pickShape('2026-12-12', 4, usedFour, '', shapes).id, 'three');
  // Level 2 is at distance 1 from both 1 and 3: the easier one wins.
  assert.equal(pickShape('2026-12-12', 2, new Map(), '', shapes).id, 'one');
  const allUsed = new Map(shapes.map((s) => [s.id, '2026-12-11']));
  assert.throws(() => pickShape('2026-12-12', 2, allUsed, '', shapes));
});

void test('difficultyScore grows with stars, planted copies and crowding', () => {
  const base = { starCount: 40, plantedCopies: 0, localDensity: 0 };
  assert.equal(difficultyScore(base), 40);
  assert.ok(
    difficultyScore({ ...base, starCount: 54 }) > difficultyScore(base)
  );
  assert.ok(
    difficultyScore({ ...base, plantedCopies: 3 }) > difficultyScore(base)
  );
  assert.ok(
    difficultyScore({ ...base, localDensity: 1.5 }) > difficultyScore(base)
  );
});
