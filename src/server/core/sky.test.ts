import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DateKey } from '../../shared/types.ts';
import { daysBetween } from '../generator/difficulty.ts';
import { findFullOccurrences } from '../generator/verify.ts';
import { getShape } from '../generator/shapes.ts';
import { createDailyPost, nextDay, postTitle, publishDaily } from './post.ts';
import {
  ensureSalt,
  ensureSky,
  getSkyForPost,
  readSky,
  regenerateSky,
  skyNumber,
} from './sky.ts';
import { fakeStore, fakeSubmit } from './fakes.ts';
import { KEYS, withLock } from './store.ts';

const DAY = '2026-12-10';

void test('ensureSalt creates the salt once and never overwrites it', async () => {
  const { store, strings } = fakeStore();
  const salt = await ensureSalt(store);
  assert.ok(salt.length > 8);
  assert.equal(await ensureSalt(store), salt);
  strings.set(KEYS.salt, 'existing');
  assert.equal(await ensureSalt(store), 'existing');
});

void test('ensureSky generates, stores and reads back the same record', async () => {
  const { store, hashes } = fakeStore();
  const made = await ensureSky(store, DAY);
  assert.equal(made.date, DAY);
  assert.equal(made.sky.number, skyNumber(DAY));
  assert.equal(made.level, 3); // a Thursday
  assert.equal(made.sky.stars.length, 42);
  assert.equal(made.postId, null);
  assert.ok(hashes.get(KEYS.sky(DAY))?.has('sky'));
  // Nothing secret in the public part.
  const publicJson = hashes.get(KEYS.sky(DAY))?.get('sky') ?? '';
  assert.ok(
    !publicJson.includes('solution') && !publicJson.includes('figureStarIds')
  );

  assert.deepEqual(await readSky(store, DAY), made);
  // The stored solution is the figure of the stored stars.
  const [full] = findFullOccurrences(made.sky.stars, getShape(made.shapeId));
  assert.deepEqual(full?.mapping, made.figureStarIds);
});

void test('ensureSky is idempotent and generates once under concurrent calls', async () => {
  const { store, calls } = fakeStore();
  const [a, b, c] = await Promise.all([
    ensureSky(store, DAY),
    ensureSky(store, DAY),
    ensureSky(store, DAY),
  ]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.deepEqual(await ensureSky(store, DAY), a);
  assert.equal(calls.hSet.get(KEYS.sky(DAY)), 1);
});

void test('the 14-day shape cooldown holds through shapes:used', async () => {
  const { store } = fakeStore();
  const seen: { date: DateKey; shapeId: string }[] = [];
  let date: DateKey = '2026-12-07';
  for (let i = 0; i < 21; i++) {
    const record = await ensureSky(store, date);
    for (const earlier of seen) {
      if (earlier.shapeId === record.shapeId) {
        assert.ok(
          daysBetween(earlier.date, date) >= 14,
          `${record.shapeId} on ${date}`
        );
      }
    }
    seen.push({ date, shapeId: record.shapeId });
    date = nextDay(date);
  }
});

void test('createDailyPost posts once and links the post and the sky both ways', async () => {
  const { store, strings } = fakeStore();
  const { submit, posts } = fakeSubmit();
  const first = await createDailyPost(store, submit, DAY);
  assert.deepEqual(first, { date: DAY, postId: 't3_1', created: true });
  assert.deepEqual(posts, [{ title: postTitle(skyNumber(DAY)), date: DAY }]);
  assert.equal(postTitle(14), 'Nebus #14');
  assert.equal(strings.get(KEYS.skyOfPost('t3_1')), DAY);

  const again = await createDailyPost(store, submit, DAY);
  assert.deepEqual(again, { date: DAY, postId: 't3_1', created: false });
  assert.equal(posts.length, 1);

  const record = await getSkyForPost(store, 't3_1');
  assert.equal(record?.date, DAY);
  assert.equal(record?.postId, 't3_1');
  assert.equal(await getSkyForPost(store, 't3_unknown'), null);
});

void test('concurrent post creation posts once', async () => {
  const { store } = fakeStore();
  const { submit, posts } = fakeSubmit();
  const [a, b] = await Promise.all([
    createDailyPost(store, submit, DAY),
    createDailyPost(store, submit, DAY),
  ]);
  assert.equal(posts.length, 1);
  assert.equal(a.postId, b.postId);
  assert.deepEqual([a.created, b.created].sort(), [false, true]);
});

void test('publishDaily: today posted, tomorrow generated without a post, idempotent', async () => {
  const { store } = fakeStore();
  const { submit, posts } = fakeSubmit();
  const now = Date.parse(`${DAY}T00:00:05Z`);
  const post = await publishDaily(store, submit, now);
  assert.equal(post.date, DAY);
  assert.equal(post.created, true);
  const tomorrow = await readSky(store, nextDay(DAY));
  assert.ok(tomorrow);
  assert.equal(tomorrow.postId, null);
  assert.notEqual(tomorrow.shapeId, (await readSky(store, DAY))?.shapeId);

  const again = await publishDaily(store, submit, now + 3_600_000);
  assert.equal(again.created, false);
  assert.equal(posts.length, 1);
});

void test('readSky rejects corrupt data instead of returning it', async () => {
  const { store, hashes } = fakeStore();
  await ensureSky(store, DAY);
  hashes
    .get(KEYS.sky(DAY))
    ?.set('sky', JSON.stringify({ date: DAY, stars: 'nope' }));
  await assert.rejects(readSky(store, DAY), /Corrupt sky:2026-12-10 sky/);
  assert.equal(await readSky(store, '2026-01-01'), null);
});

void test('withLock: a lock held by someone else is not taken', async () => {
  const { store, strings } = fakeStore();
  strings.set(KEYS.lock('x'), 'someone-else');
  assert.equal(await withLock(store, 'x', async () => 'ran'), null);
  strings.delete(KEYS.lock('x'));
  assert.equal(await withLock(store, 'x', async () => 'ran'), 'ran');
  assert.equal(strings.has(KEYS.lock('x')), false);
});

void test('regenerateSky: tomorrow without a post only, shapes:used follows, today untouched', async () => {
  const { store, hashes, zsets } = fakeStore();
  const { submit } = fakeSubmit();
  await publishDaily(store, submit, Date.parse(`${DAY}T00:00:05Z`));
  const today = await readSky(store, DAY);
  const tomorrow = nextDay(DAY);
  const usedOn = Date.parse(`${tomorrow}T00:00:00Z`);

  // Pretend tomorrow was generated with old settings and an old shape.
  hashes.get(KEYS.sky(tomorrow))?.set('shapeId', 'old-shape');
  hashes.get(KEYS.sky(tomorrow))?.set('stale', '1');
  await store.zAdd(KEYS.shapesUsed, { member: 'old-shape', score: usedOn });

  const made = await regenerateSky(store, tomorrow);
  assert.ok(made.ok);
  assert.equal(made.record.postId, null);
  assert.equal(hashes.get(KEYS.sky(tomorrow))?.has('stale'), false);
  assert.deepEqual(await readSky(store, tomorrow), made.record);
  const used = zsets.get(KEYS.shapesUsed);
  assert.equal(used?.has('old-shape'), false);
  assert.equal(used?.get(made.record.shapeId), usedOn);
  // Today's sky, post and shape are untouched.
  assert.deepEqual(await readSky(store, DAY), today);
  assert.equal(used?.get(today?.shapeId ?? ''), Date.parse(`${DAY}T00:00:00Z`));

  // A posted sky is refused and stays as it is.
  const posted = await regenerateSky(store, DAY);
  assert.deepEqual(posted, { ok: false, reason: 'HAS_POST' });
  assert.deepEqual(await readSky(store, DAY), today);

  // Someone else generating that day: refused, nothing changes.
  await store.set(KEYS.lock(`sky:${tomorrow}`), 'someone-else');
  assert.deepEqual(await regenerateSky(store, tomorrow), {
    ok: false,
    reason: 'BUSY',
  });
  assert.deepEqual(await readSky(store, tomorrow), made.record);
});
