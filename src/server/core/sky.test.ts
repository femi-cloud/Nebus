import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DateKey } from '../../shared/types.ts';
import { daysBetween } from '../generator/difficulty.ts';
import { findFullOccurrences } from '../generator/verify.ts';
import { getShape } from '../generator/shapes.ts';
import {
  createDailyPost,
  nextDay,
  postTitle,
  publishDaily,
  type SubmitPost,
} from './post.ts';
import {
  ensureSalt,
  ensureSky,
  getSkyForPost,
  readSky,
  skyNumber,
} from './sky.ts';
import { KEYS, withLock, type Store, type ZMember } from './store.ts';

/** In-memory Redis with the Store subset, plus call counters. */
const fakeStore = () => {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();
  const calls = { hSet: new Map<string, number>() };
  const store: Store = {
    get: async (key) => strings.get(key),
    set: async (key, value, options) => {
      if (options?.nx && strings.has(key)) return '';
      strings.set(key, value);
      return 'OK';
    },
    del: async (...keys) => {
      for (const key of keys) {
        strings.delete(key);
        hashes.delete(key);
        zsets.delete(key);
      }
    },
    hGet: async (key, field) => hashes.get(key)?.get(field),
    hGetAll: async (key) => Object.fromEntries(hashes.get(key) ?? []),
    hSet: async (key, fieldValues) => {
      calls.hSet.set(key, (calls.hSet.get(key) ?? 0) + 1);
      const hash = hashes.get(key) ?? new Map<string, string>();
      let added = 0;
      for (const [field, value] of Object.entries(fieldValues)) {
        if (!hash.has(field)) added++;
        hash.set(field, value);
      }
      hashes.set(key, hash);
      return added;
    },
    zAdd: async (key, ...members) => {
      const zset = zsets.get(key) ?? new Map<string, number>();
      let added = 0;
      for (const { member, score } of members) {
        if (!zset.has(member)) added++;
        zset.set(member, score);
      }
      zsets.set(key, zset);
      return added;
    },
    zRange: async (key, start, stop) => {
      const sorted: ZMember[] = [...(zsets.get(key) ?? [])]
        .map(([member, score]) => ({ member, score }))
        .sort((a, b) => a.score - b.score);
      return sorted.slice(start, stop === -1 ? undefined : stop + 1);
    },
  };
  return { store, strings, hashes, calls };
};

/** Fake reddit.submitCustomPost: records every call. */
const fakeSubmit = () => {
  const posts: { title: string; date: DateKey }[] = [];
  const submit: SubmitPost = async ({ title, postData }) => {
    posts.push({ title, date: postData.date });
    return { id: `t3_${posts.length}` };
  };
  return { submit, posts };
};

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
  assert.equal(made.sky.stars.length, 50);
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
  assert.equal(postTitle(14), 'Nebus · Sky #14');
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
