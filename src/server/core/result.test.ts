import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShareText, compositeScore } from '../../shared/api.ts';
import type { PlayMode } from '../../shared/types.ts';
import { fakeStore, missPair, playAll } from './fakes.ts';
import { nextDay } from './post.ts';
import { getResult } from './result.ts';
import { playSegment, startRun, type Player } from './run.ts';
import { ensureSky, type SkyRecord } from './sky.ts';
import {
  dayPulse,
  dayRank,
  histogramOf,
  medianOf,
  timeOfScore,
} from './stats.ts';
import { KEYS } from './store.ts';
import { readUser } from './user.ts';

const DAY = '2026-12-10';
const T0 = Date.parse(`${DAY}T10:00:00Z`);

const as = (record: SkyRecord, userId: string, mode: PlayMode): Player => ({
  record,
  userId,
  mode,
});

const score = (misses: number) =>
  compositeScore({ timeMs: 60_000, misses, hints: 0 });

void test('histogramOf: % per misses bucket [0, 1, 2, 3+]', () => {
  assert.deepEqual(histogramOf([]), [0, 0, 0, 0]);
  assert.deepEqual(
    histogramOf([score(0), score(0), score(1), score(5)]),
    [50, 25, 0, 25]
  );
  assert.deepEqual(histogramOf([score(2), score(3), score(3)]), [0, 0, 33, 67]);
});

void test('dayRank: 0-based rank among finishers, null if absent', async () => {
  const { store } = fakeStore();
  await store.zAdd(
    KEYS.stats(DAY),
    { member: 'a', score: score(0) },
    { member: 'b', score: score(1) },
    { member: 'c', score: score(2) }
  );
  assert.deepEqual(await dayRank(store, DAY, 'a'), {
    players: 3,
    betterThanPct: 100,
  });
  assert.deepEqual(await dayRank(store, DAY, 'c'), {
    players: 3,
    betterThanPct: 0,
  });
  assert.equal(await dayRank(store, DAY, 'z'), null);
});

void test('result: NOT_FINISHED, then ranked and practice results', async () => {
  const { store } = fakeStore();
  const record = await ensureSky(store, DAY);
  const alice = as(record, 't2_alice', 'ranked');
  const bob = as(record, 't2_bob', 'ranked');

  const before = await getResult(store, alice, T0);
  assert.equal(before.ok ? null : before.error, 'NOT_FINISHED');
  await startRun(store, alice, true, T0);
  const playing = await getResult(store, alice, T0);
  assert.equal(playing.ok ? null : playing.error, 'NOT_FINISHED');

  const [m, n] = missPair(record);
  await playSegment(store, alice, 1, m, n, T0 + 500);
  await playAll(store, alice, 2, T0 + 1000);
  await startRun(store, bob, true, T0);
  await playAll(store, bob, 1, T0 + 1000);

  const result = await getResult(store, alice, T0 + 99_000);
  assert.ok(result.ok);
  const r = result.value;
  const stats = {
    timeMs: record.solution.length * 1000,
    misses: 1,
    hints: 0,
    reveals: 0,
  };
  assert.deepEqual(r.stats, stats);
  assert.equal(r.mode, 'ranked');
  assert.equal(r.number, record.sky.number);
  assert.equal(r.shapeName, record.sky.shape.name);
  assert.deepEqual(r.solution, record.solution);
  assert.deepEqual(r.rank, { players: 2, betterThanPct: 0 });
  assert.equal(
    r.shareText,
    buildShareText(record.sky.number, r.shapeName, record.sky.difficulty, stats)
  );
  assert.deepEqual(r.missHistogram, [50, 50, 0, 0]);
  assert.deepEqual([r.streak, r.bestStreak], [1, 1]);
  assert.deepEqual([r.shared, r.showJoin, r.flair], [false, true, null]);
  assert.equal(r.nextSkyAt, Date.parse('2026-12-11T00:00:00Z'));
  assert.equal(r.tomorrow, null);

  const next = await ensureSky(store, nextDay(DAY));
  const withTeaser = await getResult(store, alice, T0 + 99_000);
  assert.deepEqual(withTeaser.ok && withTeaser.value.tomorrow, {
    starCount: next.sky.shape.starCount,
    difficulty: next.sky.difficulty,
  });

  // Practice after the ranked win: no rank, no share, no histogram, streak unchanged.
  const practice = as(record, 't2_alice', 'practice');
  await startRun(store, practice, true, T0 + 100_000);
  await playAll(store, practice, 1, T0 + 101_000);
  const p = await getResult(store, practice, T0 + 200_000);
  assert.ok(p.ok);
  assert.deepEqual(
    [p.value.mode, p.value.rank, p.value.shareText, p.value.missHistogram],
    ['practice', null, null, null]
  );
  assert.equal(p.value.streak, 1);
  assert.equal(
    (await readUser(store, 't2_alice', 'alice', DAY)).totalSolved,
    1
  );
});

void test('streak: two ranked wins on consecutive days, shown as 0 after a gap', async () => {
  const { store } = fakeStore();
  let date = DAY;
  for (let day = 0; day < 2; day++) {
    const record = await ensureSky(store, date);
    const t = Date.parse(`${date}T08:00:00Z`);
    const player = as(record, 't2_alice', 'ranked');
    await startRun(store, player, true, t);
    await playAll(store, player, 1, t + 1000);
    date = nextDay(date);
  }
  const user = await readUser(store, 't2_alice', 'alice', '2026-12-11');
  assert.deepEqual(
    [user.streak, user.bestStreak, user.totalSolved, user.lastSolvedDate],
    [2, 2, 2, '2026-12-11']
  );
  const later = await readUser(store, 't2_alice', 'alice', '2026-12-13');
  assert.deepEqual([later.streak, later.bestStreak], [0, 2]);
});

void test('today: players and median time read back from stats:{date}', async () => {
  const at = (timeMs: number, misses: number, hints: number) =>
    compositeScore({ timeMs, misses, hints });
  assert.equal(timeOfScore(at(161_000, 2, 1)), 161_000);
  assert.equal(medianOf([]), null);
  assert.equal(medianOf([30, 10, 20]), 20);
  assert.equal(medianOf([40, 10, 30, 20]), 25);

  const { store } = fakeStore();
  assert.deepEqual(await dayPulse(store, DAY), { players: 0, medianMs: null });
  await store.zAdd(
    KEYS.stats(DAY),
    { member: 'a', score: at(60_000, 0, 0) },
    { member: 'b', score: at(120_000, 3, 2) },
    { member: 'c', score: at(90_000, 1, 0) }
  );
  assert.deepEqual(await dayPulse(store, DAY), {
    players: 3,
    medianMs: 90_000,
  });
  await store.zAdd(KEYS.stats(DAY), { member: 'd', score: at(100_000, 0, 1) });
  assert.deepEqual(await dayPulse(store, DAY), {
    players: 4,
    medianMs: 95_000,
  });
  // Another day has its own numbers.
  assert.deepEqual(await dayPulse(store, '2026-12-11'), {
    players: 0,
    medianMs: null,
  });
});
