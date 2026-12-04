import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compositeScore, toEdge } from '../../shared/api.ts';
import type { PlayMode } from '../../shared/types.ts';
import { fakeStore, missPair, playAll } from './fakes.ts';
import {
  playSegment,
  readRun,
  runStats,
  startRun,
  type Player,
} from './run.ts';
import { ensureSky } from './sky.ts';
import { KEYS } from './store.ts';
import { readUser } from './user.ts';

const DAY = '2026-12-10';
const T0 = Date.parse(`${DAY}T10:00:00Z`);
const USER = 't2_alice';

const setup = async () => {
  const fake = fakeStore();
  const record = await ensureSky(fake.store, DAY);
  const player = (mode: PlayMode, userId = USER): Player => ({
    record,
    userId,
    mode,
  });
  return { ...fake, record, player };
};

void test('ranked start: today only, sets startedAt once, idempotent while playing', async () => {
  const { store, record, player } = await setup();
  const archive = await startRun(store, player('ranked'), false, T0);
  assert.deepEqual(archive.ok ? null : archive.error, 'NOT_TODAY');

  const first = await startRun(store, player('ranked'), true, T0);
  assert.ok(first.ok);
  assert.deepEqual(first.value, {
    mode: 'ranked',
    status: 'playing',
    foundEdges: [],
    totalEdges: record.solution.length,
    misses: 0,
    hints: [],
    startedAt: T0,
    finishedAt: null,
    lastSeq: 0,
  });
  const again = await startRun(store, player('ranked'), true, T0 + 60_000);
  assert.ok(again.ok);
  assert.equal(again.value.startedAt, T0);
});

void test('segment: valid, duplicate, miss, normalized edge, errors', async () => {
  const { store, record, player } = await setup();
  const ranked = player('ranked');
  const early = await playSegment(store, ranked, 1, 0, 1, T0);
  assert.equal(early.ok ? null : early.error, 'RUN_NOT_STARTED');
  await startRun(store, ranked, true, T0);

  const [x, y] = record.solution[0] ?? [0, 0];
  const valid = await playSegment(store, ranked, 1, y, x, T0 + 1000);
  assert.ok(valid.ok);
  assert.equal(valid.value.result, 'valid');
  assert.deepEqual(valid.value.edge, toEdge(x, y));
  assert.deepEqual(valid.value.run.foundEdges, [toEdge(x, y)]);

  const dup = await playSegment(store, ranked, 2, x, y, T0 + 2000);
  assert.ok(dup.ok);
  assert.equal(dup.value.result, 'duplicate');
  assert.equal(dup.value.run.misses, 0);

  const [m, n] = missPair(record);
  const miss = await playSegment(store, ranked, 3, m, n, T0 + 3000);
  assert.ok(miss.ok);
  assert.equal(miss.value.result, 'miss');
  assert.equal(miss.value.run.misses, 1);
  assert.equal(miss.value.run.lastSeq, 3);

  const errorOf = async (seq: number, a: number, b: number) => {
    const out = await playSegment(store, ranked, seq, a, b, T0 + 4000);
    return out.ok ? null : out.error;
  };
  assert.equal(await errorOf(5, m, n), 'BAD_SEQ');
  assert.equal(await errorOf(4, m, m), 'INVALID_STARS');
  assert.equal(await errorOf(4, m, 9999), 'INVALID_STARS');
  assert.equal((await readRun(store, ranked))?.lastSeq, 3);
});

void test('a seq already processed returns the stored answer and counts nothing', async () => {
  const { store, record, player } = await setup();
  const ranked = player('ranked');
  await startRun(store, ranked, true, T0);
  const [m, n] = missPair(record);
  const first = await playSegment(store, ranked, 1, m, n, T0 + 1000);
  // Retried, even with other stars and concurrently: same answer, one miss.
  const [x, y] = record.solution[0] ?? [0, 0];
  const retries = await Promise.all([
    playSegment(store, ranked, 1, m, n, T0 + 5000),
    playSegment(store, ranked, 1, x, y, T0 + 6000),
  ]);
  for (const retry of retries) assert.deepEqual(retry, first);
  assert.equal((await readRun(store, ranked))?.misses, 1);

  // Concurrent new seq: processed once, the other gets the stored answer.
  const pair = await Promise.all([
    playSegment(store, ranked, 2, m, n, T0 + 7000),
    playSegment(store, ranked, 2, m, n, T0 + 7000),
  ]);
  assert.deepEqual(pair[0], pair[1]);
  assert.equal((await readRun(store, ranked))?.misses, 2);
});

void test('ranked win: finishedAt, stats:{date}, then RUN_FINISHED and ALREADY_PLAYED', async () => {
  const { store, zsets, record, player } = await setup();
  const ranked = player('ranked');
  await startRun(store, ranked, true, T0);
  const [m, n] = missPair(record);
  await playSegment(store, ranked, 1, m, n, T0 + 500);
  const last = await playAll(store, ranked, 2, T0 + 1000);
  assert.ok(last?.ok);
  const won = last.value.run;
  const lastSeq = record.solution.length + 1;
  assert.equal(won.status, 'won');
  assert.equal(won.finishedAt, T0 + 1000 + (record.solution.length - 1) * 1000);
  assert.equal(won.lastSeq, lastSeq);

  const stats = runStats(won);
  assert.equal(stats.timeMs, won.finishedAt - T0);
  assert.equal(stats.misses, 1);
  assert.equal(zsets.get(KEYS.stats(DAY))?.get(USER), compositeScore(stats));

  // The winning seq retried returns the stored win, a new seq is refused.
  const retry = await playSegment(store, ranked, lastSeq, m, n, T0 + 99_000);
  assert.deepEqual(retry, last);
  const after = await playSegment(
    store,
    ranked,
    lastSeq + 1,
    m,
    n,
    T0 + 99_000
  );
  assert.equal(after.ok ? null : after.error, 'RUN_FINISHED');
  const restart = await startRun(store, ranked, true, T0 + 99_000);
  assert.equal(restart.ok ? null : restart.error, 'ALREADY_PLAYED');

  assert.equal((await readUser(store, USER, 'alice', DAY)).seenTutorial, true);
  assert.equal(
    (await readUser(store, 't2_bob', 'bob', DAY)).seenTutorial,
    false
  );
});

void test('practice: archive allowed, fresh on every start, never in stats', async () => {
  const { store, zsets, record, player } = await setup();
  const practice = player('practice');
  const started = await startRun(store, practice, false, T0);
  assert.ok(started.ok);
  assert.equal(started.value.mode, 'practice');
  const [m, n] = missPair(record);
  await playSegment(store, practice, 1, m, n, T0 + 1000);

  const fresh = await startRun(store, practice, false, T0 + 5000);
  assert.ok(fresh.ok);
  assert.equal(fresh.value.startedAt, T0 + 5000);
  assert.equal(fresh.value.lastSeq, 0);
  assert.equal(fresh.value.misses, 0);
  // The previous run's answers are gone: seq 1 is played again, not replayed.
  const replay = await playSegment(store, practice, 1, m, n, T0 + 6000);
  assert.ok(replay.ok);
  assert.equal(replay.value.run.startedAt, T0 + 5000);

  const last = await playAll(store, practice, 2, T0 + 7000);
  assert.equal(last?.ok && last.value.run.status, 'won');
  assert.equal(zsets.get(KEYS.stats(DAY)), undefined);
  // Ranked and practice runs are separate.
  assert.equal(await readRun(store, player('ranked')), null);
});

void test("practice on today's sky opens only after the ranked win", async () => {
  const { store, player } = await setup();
  const early = await startRun(store, player('practice'), true, T0);
  assert.equal(early.ok ? null : early.error, 'NOT_FINISHED');
  await startRun(store, player('ranked'), true, T0);
  const playing = await startRun(store, player('practice'), true, T0);
  assert.equal(playing.ok ? null : playing.error, 'NOT_FINISHED');

  await playAll(store, player('ranked'), 1, T0 + 1000);
  const after = await startRun(store, player('practice'), true, T0 + 99_000);
  assert.ok(after.ok);
  assert.equal(after.value.mode, 'practice');
  // Another player's win does not open it for Alice.
  const bob = await startRun(store, player('practice', 't2_bob'), true, T0);
  assert.equal(bob.ok ? null : bob.error, 'NOT_FINISHED');
});

void test('nearMiss: a miss touching the figure says so, stored with the seq answer', async () => {
  const { store, record, player } = await setup();
  const ranked = player('ranked');
  await startRun(store, ranked, true, T0);
  const figure = new Set(record.figureStarIds);
  const solution = new Set(record.solution.map(([a, b]) => `${a}-${b}`));
  const ids = record.sky.stars.map((star) => star.id);
  const decoys = ids.filter((id) => !figure.has(id));
  const [f0 = 0] = record.figureStarIds;
  const [d0 = 0, d1 = 0] = decoys;
  // Two figure stars that are not a segment of the figure.
  const pair = record.figureStarIds
    .flatMap((a) => record.figureStarIds.map((b) => toEdge(a, b)))
    .find(([a, b]) => a !== b && !solution.has(`${a}-${b}`));

  const near = await playSegment(store, ranked, 1, d0, f0, T0 + 1000);
  assert.ok(near.ok);
  assert.deepEqual([near.value.result, near.value.nearMiss], ['miss', true]);
  const far = await playSegment(store, ranked, 2, d0, d1, T0 + 2000);
  assert.ok(far.ok);
  assert.deepEqual([far.value.result, far.value.nearMiss], ['miss', false]);
  if (pair) {
    const inside = await playSegment(
      store,
      ranked,
      3,
      pair[0],
      pair[1],
      T0 + 3000
    );
    assert.equal(inside.ok && inside.value.nearMiss, true);
  }
  // Retried: same answer, nearMiss included.
  assert.deepEqual(
    await playSegment(store, ranked, 1, d0, d1, T0 + 9000),
    near
  );

  const [x = 0, y = 0] = record.solution[0] ?? [];
  const seq = pair ? 4 : 3;
  const valid = await playSegment(store, ranked, seq, x, y, T0 + 4000);
  assert.ok(valid.ok);
  assert.equal(valid.value.result, 'valid');
  assert.equal('nearMiss' in valid.value, false);
});
