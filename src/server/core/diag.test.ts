import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Edge, PlayMode } from '../../shared/types.ts';
import {
  DIAG_FIELDS,
  STARTED,
  dayDifficulty,
  difficultyLine,
  difficultyOf,
} from './diag.ts';
import { fakeStore } from './fakes.ts';
import { playSegment, runKey, startRun, type Player } from './run.ts';
import { ensureSky, type SkyRecord } from './sky.ts';
import { KEYS } from './store.ts';

const DAY = '2026-12-10';
const T0 = Date.parse(`${DAY}T10:00:00Z`);
const USER = 't2_alice';

/** A miss far from the figure (no figure star) and one touching it (nearMiss). */
const misses = (record: SkyRecord): { far: Edge; near: Edge } => {
  const figure = new Set(record.figureStarIds);
  const outside = record.sky.stars
    .map((star) => star.id)
    .filter((id) => !figure.has(id));
  const [o1 = 0, o2 = 0] = outside;
  const [f = 0] = record.figureStarIds;
  return { far: [o1, o2], near: [f, o1] };
};

const setup = async () => {
  const fake = fakeStore();
  const record = await ensureSky(fake.store, DAY);
  const player = (mode: PlayMode): Player => ({ record, userId: USER, mode });
  return { ...fake, record, player, ...misses(record) };
};

void test('diag: misses and near misses before the first valid segment, frozen after it', async () => {
  const { store, hashes, record, player, far, near } = await setup();
  const ranked = player('ranked');
  await startRun(store, ranked, true, T0);
  assert.deepEqual(Object.fromEntries(hashes.get(KEYS.diag(DAY)) ?? []), {
    [USER]: STARTED,
  });

  const r1 = await playSegment(store, ranked, 1, ...far, T0 + 1000);
  const r2 = await playSegment(store, ranked, 2, ...near, T0 + 2000);
  assert.equal(r1.ok && r1.value.nearMiss, false);
  assert.equal(r2.ok && r2.value.nearMiss, true);
  // A retried seq counts nothing (invariant 4).
  await playSegment(store, ranked, 2, ...near, T0 + 2500);
  await playSegment(store, ranked, 3, ...near, T0 + 3000);
  const [a, b] = record.solution[0] ?? [0, 0];
  await playSegment(store, ranked, 4, a, b, T0 + 42_000);
  await playSegment(store, ranked, 4, a, b, T0 + 43_000); // retry of the first valid
  // After the first valid segment, nothing moves any more.
  await playSegment(store, ranked, 5, ...near, T0 + 50_000);

  const run = hashes.get(runKey(ranked));
  assert.equal(run?.get(DIAG_FIELDS.misses), '3');
  assert.equal(run?.get(DIAG_FIELDS.nearMissesBefore), '2');
  assert.equal(run?.get(DIAG_FIELDS.ms), '42000');
  assert.equal(run?.get(DIAG_FIELDS.nearMisses), '2');
  assert.deepEqual(
    JSON.parse(hashes.get(KEYS.diag(DAY))?.get(USER) ?? 'null'),
    { misses: 3, nearMisses: 2, ms: 42_000 }
  );
  // Starting again (idempotent while playing) never resets the day entry.
  await startRun(store, ranked, true, T0 + 60_000);
  assert.equal((await dayDifficulty(store, DAY)).reached, 1);
});

void test('diag: practice keeps its own counters but never enters diag:{date}', async () => {
  const { store, hashes, record, player, near } = await setup();
  const practice = player('practice');
  await startRun(store, practice, false, T0);
  await playSegment(store, practice, 1, ...near, T0 + 1000);
  const [a, b] = record.solution[0] ?? [0, 0];
  await playSegment(store, practice, 2, a, b, T0 + 9000);
  assert.equal(hashes.get(runKey(practice))?.get(DIAG_FIELDS.misses), '1');
  assert.equal(hashes.has(KEYS.diag(DAY)), false);

  // A new practice run starts from zero.
  await startRun(store, practice, false, T0 + 20_000);
  assert.equal(
    hashes.get(runKey(practice))?.get(DIAG_FIELDS.misses),
    undefined
  );
});

void test('difficultyOf: medians to the tenth over the runs that reached a first valid segment', () => {
  const entry = (misses: number, nearMisses: number, ms: number) =>
    JSON.stringify({ misses, nearMisses, ms });
  const day = difficultyOf(DAY, {
    t2_a: entry(0, 0, 10_000),
    t2_b: entry(1, 1, 20_000),
    t2_c: entry(2, 0, 40_000),
    t2_d: entry(5, 3, 90_000),
    t2_e: STARTED, // still playing or gave up
    t2_f: 'garbage',
  });
  assert.deepEqual(day, {
    date: DAY,
    started: 6,
    reached: 4,
    medianMisses: 1.5,
    medianNearMisses: 0.5,
    medianMsToFirst: 30_000,
  });
  assert.equal(
    difficultyLine(day),
    `${DAY}: 4/6 ranked runs reached a first valid segment · median 1.5 misses before it (0.5 near) · 0:30`
  );

  const nobody = difficultyOf(DAY, {});
  assert.equal(nobody.medianMisses, null);
  assert.equal(difficultyLine(nobody), `${DAY}: no ranked run`);
  assert.equal(
    difficultyLine(difficultyOf(DAY, { t2_a: STARTED })),
    `${DAY}: 0/1 ranked runs reached a first valid segment`
  );
});
