import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getShape } from '../generator/shapes.ts';
import { findFullOccurrences } from '../generator/verify.ts';
import { fakeStore, fakeSubmit, missPair, playAll } from './fakes.ts';
import {
  createDemoPost,
  DEMO_POST_TITLE,
  nextDay,
  publishDaily,
} from './post.ts';
import { getResult } from './result.ts';
import { playSegment, readRun, startRun, type Player } from './run.ts';
import {
  DEMO_MAX_STARS,
  DEMO_MIN_STARS,
  DEMO_SKY_ID,
  ensureDemoSky,
  getSkyForPost,
  isTodaySky,
  readSky,
  regenerateSky,
} from './sky.ts';
import { buildSkyResponse } from './skyResponse.ts';
import { KEYS } from './store.ts';

const DAY = '2026-12-10';
const NOW = Date.parse(`${DAY}T10:00:00Z`);
const USER = 't2_alice';

void test('demo sky: own key and seed, 5 to 7 stars, level 1, "#0", made once', async () => {
  const { store, hashes, zsets, calls } = fakeStore();
  const [demo, again] = await Promise.all([
    ensureDemoSky(store, NOW),
    ensureDemoSky(store, NOW),
  ]);
  assert.deepEqual(demo, again);
  assert.deepEqual(await ensureDemoSky(store, NOW + 86_400_000), demo);
  assert.equal(calls.hSet.get(KEYS.sky(DEMO_SKY_ID)), 1);

  assert.deepEqual([demo.id, demo.demo, demo.level], [DEMO_SKY_ID, true, 1]);
  assert.deepEqual([demo.sky.number, demo.sky.date], [0, DAY]);
  const k = demo.sky.shape.starCount;
  assert.ok(k >= DEMO_MIN_STARS && k <= DEMO_MAX_STARS, `${k} stars`);
  assert.ok(hashes.has(KEYS.sky(DEMO_SKY_ID)));
  assert.equal(zsets.get(KEYS.shapesUsed), undefined); // never in shapes:used
  // A real, unique figure: the stored solution is the only copy in the sky.
  const full = findFullOccurrences(demo.sky.stars, getShape(demo.shapeId));
  assert.equal(full.length, 1);
  assert.deepEqual(full[0]?.mapping, demo.figureStarIds);

  // Same salt, same demo sky.
  const other = fakeStore();
  await other.store.set(KEYS.salt, (await store.get(KEYS.salt)) ?? '');
  const twin = await ensureDemoSky(other.store, NOW);
  assert.deepEqual(twin.sky.stars, demo.sky.stars);
});

void test('the demo sky is never a daily sky, and daily tools never touch it', async () => {
  const { store, zsets } = fakeStore();
  const { submit } = fakeSubmit();
  const demo = await ensureDemoSky(store, NOW);
  await publishDaily(store, submit, NOW);
  const today = await readSky(store, DAY);
  assert.ok(today);
  assert.equal(today.demo, false);
  assert.notDeepEqual(today.sky.stars, demo.sky.stars);
  assert.equal(zsets.get(KEYS.shapesUsed)?.has(DEMO_SKY_ID), false);
  assert.equal(
    [...(zsets.get(KEYS.shapesUsed)?.values() ?? [])].length,
    2 // today and tomorrow only
  );
  await regenerateSky(store, nextDay(DAY));
  assert.deepEqual(await readSky(store, DEMO_SKY_ID), demo);
  // Even generated today, the demo sky is never "today" (no ranked play).
  assert.equal(isTodaySky(demo, NOW), false);
  assert.equal(isTodaySky(today, NOW), true);
});

void test('createDemoPost: a new post each time, linked to the demo sky', async () => {
  const { store, strings } = fakeStore();
  const { submit, posts } = fakeSubmit();
  const a = await createDemoPost(store, submit, NOW);
  const b = await createDemoPost(store, submit, NOW);
  assert.notEqual(a.postId, b.postId);
  assert.deepEqual(
    posts.map((p) => p.title),
    [DEMO_POST_TITLE, DEMO_POST_TITLE]
  );
  for (const { postId } of [a, b]) {
    assert.equal(strings.get(KEYS.skyOfPost(postId)), DEMO_SKY_ID);
    assert.equal(strings.get(KEYS.demoPost(postId)), '1');
    assert.equal((await getSkyForPost(store, postId))?.demo, true);
  }
});

void test('GET /api/sky: only a demo post carries demo, and it is never today', async () => {
  const { store } = fakeStore();
  const { submit } = fakeSubmit();
  const daily = await publishDaily(store, submit, NOW);
  const { postId } = await createDemoPost(store, submit, NOW);
  const dailySky = await getSkyForPost(store, daily.postId);
  const demoSky = await getSkyForPost(store, postId);
  assert.ok(dailySky && demoSky);

  for (const [userId, name] of [
    [USER, 'alice'],
    [undefined, undefined],
  ]) {
    const normal = await buildSkyResponse(store, dailySky, userId, name, NOW);
    assert.equal('demo' in normal, false);
    assert.equal(normal.isToday, true);
    assert.ok(!JSON.stringify(normal).includes('"solution"'));

    const demo = await buildSkyResponse(store, demoSky, userId, name, NOW);
    assert.equal(demo.isToday, false);
    assert.deepEqual(demo.demo, { solution: demoSky.solution });
    assert.equal(demo.sky.number, 0);
  }
});

void test('demo play: ranked is NOT_TODAY, practice writes no stats and shows no standings', async () => {
  const { store, zsets, hashes } = fakeStore();
  const { submit } = fakeSubmit();
  // Alice already has a streak from today's ranked sky.
  const daily = await publishDaily(store, submit, NOW);
  const dailySky = await getSkyForPost(store, daily.postId);
  assert.ok(dailySky);
  const dailyRanked: Player = {
    record: dailySky,
    userId: USER,
    mode: 'ranked',
  };
  await startRun(store, dailyRanked, true, NOW);
  await playAll(store, dailyRanked, 1, NOW + 1000);
  const userBefore = Object.fromEntries(hashes.get(KEYS.user(USER)) ?? []);
  const statsBefore = [...zsets.keys()].filter((k) => k.startsWith('stats:'));

  const { postId } = await createDemoPost(store, submit, NOW);
  const demoSky = await getSkyForPost(store, postId);
  assert.ok(demoSky);
  const ranked: Player = { record: demoSky, userId: USER, mode: 'ranked' };
  const practice: Player = { record: demoSky, userId: USER, mode: 'practice' };

  const start = await startRun(store, ranked, isTodaySky(demoSky, NOW), NOW);
  assert.equal(start.ok ? null : start.error, 'NOT_TODAY');
  const free = await startRun(store, practice, isTodaySky(demoSky, NOW), NOW);
  assert.ok(free.ok);
  const [m, n] = missPair(demoSky);
  await playSegment(store, practice, 1, m, n, NOW + 500);
  const last = await playAll(store, practice, 2, NOW + 1000);
  assert.equal(last?.ok && last.value.run.status, 'won');

  // Nothing ranked, no stats, no streak change.
  assert.deepEqual(
    [...zsets.keys()].filter((k) => k.startsWith('stats:')),
    statsBefore
  );
  assert.equal(zsets.get(KEYS.stats(DAY))?.size, 1); // Alice's daily win only
  const userAfter = Object.fromEntries(hashes.get(KEYS.user(USER)) ?? []);
  assert.deepEqual(userAfter, userBefore);

  const result = await getResult(store, practice, NOW + 99_000);
  assert.ok(result.ok);
  const r = result.value;
  assert.deepEqual(
    [r.rank, r.missHistogram, r.shareText, r.flair, r.tomorrow],
    [null, null, null, null, null]
  );
  assert.deepEqual([r.streak, r.bestStreak, r.number], [0, 0, 0]);
  assert.equal(r.stats.misses, 1);
  assert.equal((await getResult(store, ranked, NOW)).ok, false);
});

void test('demo and daily practice runs of the same day never share a key', async () => {
  const { store } = fakeStore();
  const { submit } = fakeSubmit();
  const daily = await publishDaily(store, submit, NOW);
  const dailySky = await getSkyForPost(store, daily.postId);
  const demoSky = await ensureDemoSky(store, NOW);
  assert.ok(dailySky);
  assert.equal(demoSky.date, dailySky.date);

  const dailyRanked: Player = {
    record: dailySky,
    userId: USER,
    mode: 'ranked',
  };
  await startRun(store, dailyRanked, true, NOW);
  await playAll(store, dailyRanked, 1, NOW + 1000);
  const dailyPractice: Player = { ...dailyRanked, mode: 'practice' };
  await startRun(store, dailyPractice, true, NOW + 50_000);
  const [m, n] = missPair(dailySky);
  await playSegment(store, dailyPractice, 1, m, n, NOW + 51_000);

  const demoPractice: Player = {
    record: demoSky,
    userId: USER,
    mode: 'practice',
  };
  const fresh = await startRun(store, demoPractice, false, NOW + 60_000);
  assert.ok(fresh.ok);
  assert.equal(fresh.value.misses, 0);
  assert.equal((await readRun(store, dailyPractice))?.misses, 1);
});
