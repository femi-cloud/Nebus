import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compositeScore } from '../../shared/api.ts';
import { DIGEST_FIELD, digestText, type PostDigest } from './digest.ts';
import { fakeStore, fakeSubmit } from './fakes.ts';
import { previousDay, publishDaily } from './post.ts';
import { skyNumber } from './sky.ts';
import { KEYS, type Store } from './store.ts';

const DAY = '2026-12-10';
const YESTERDAY = '2026-12-09';
const NOW = Date.parse(`${DAY}T00:00:05Z`);

/** Fake reddit.submitComment + distinguish: records comments and pins. */
const fakeDigest = (
  options: { failPost?: boolean; failPin?: boolean } = {}
) => {
  const comments: { postId: string; text: string; pinned: boolean }[] = [];
  const post: PostDigest = async (postId, text) => {
    if (options.failPost) throw new Error('Reddit is down');
    const comment = { postId, text, pinned: false };
    comments.push(comment);
    return {
      id: `t1_${comments.length}`,
      pin: async () => {
        if (options.failPin) throw new Error('not a moderator');
        comment.pinned = true;
      },
    };
  };
  return { post, comments };
};

const finishers = async (store: Store, misses: number[]) => {
  await store.zAdd(
    KEYS.stats(YESTERDAY),
    ...misses.map((m, i) => ({
      member: `t2_${i}`,
      score: compositeScore({ timeMs: 60_000 * (i + 1), misses: m, hints: 0 }),
    }))
  );
};

void test('digestText: numbers only, no shape, singular forms, no 0%', () => {
  assert.equal(previousDay(DAY), YESTERDAY);
  assert.equal(previousDay('2027-01-01'), '2026-12-31');
  assert.equal(
    digestText(14, 143, 161_000, 38),
    'Yesterday on Nebus #14: 143 stargazers · median 2:41 · 38% without a miss'
  );
  assert.equal(
    digestText(2, 1, 5_000, 100),
    'Yesterday on Nebus #2: 1 stargazer · median 0:05 · 100% without a miss'
  );
  // Nobody without a miss: that part is left out, never "0%".
  assert.equal(
    digestText(3, 12, 95_000, 0),
    'Yesterday on Nebus #3: 12 stargazers · median 1:35'
  );
});

void test('digest: posted and pinned once under today post, hourly reruns change nothing', async () => {
  const { store, hashes } = fakeStore();
  const { submit } = fakeSubmit();
  const { post, comments } = fakeDigest();
  await finishers(store, [0, 2, 0, 1]); // medians 2:00 and 3:00
  const daily = await publishDaily(store, submit, NOW, post);
  await publishDaily(store, submit, NOW + 3_600_000, post);
  await publishDaily(store, submit, NOW + 7_200_000, post);

  assert.deepEqual(comments, [
    {
      postId: daily.postId,
      text: digestText(skyNumber(YESTERDAY), 4, 150_000, 50),
      pinned: true,
    },
  ]);
  assert.equal(hashes.get(KEYS.sky(DAY))?.get(DIGEST_FIELD), 't1_1');
});

void test('digest: nothing when nobody played yesterday', async () => {
  const { store } = fakeStore();
  const { submit, posts } = fakeSubmit();
  const { post, comments } = fakeDigest();
  await publishDaily(store, submit, NOW, post);
  // A late finisher of yesterday does not bring a digest at the next hour.
  await finishers(store, [0]);
  await publishDaily(store, submit, NOW + 3_600_000, post);
  assert.equal(posts.length, 1);
  assert.equal(comments.length, 0);
});

void test('digest: a Reddit failure never blocks the post and is retried next hour', async () => {
  const { store, hashes } = fakeStore();
  const { submit, posts } = fakeSubmit();
  await finishers(store, [0]);
  const down = fakeDigest({ failPost: true });
  const daily = await publishDaily(store, submit, NOW, down.post);
  assert.equal(daily.created, true);
  assert.equal(posts.length, 1);
  assert.equal(hashes.get(KEYS.sky(DAY))?.has(DIGEST_FIELD), false);

  const up = fakeDigest();
  await publishDaily(store, submit, NOW + 3_600_000, up.post);
  assert.equal(up.comments.length, 1);
});

void test('digest: a failed pin keeps the comment and never posts it twice', async () => {
  const { store } = fakeStore();
  const { submit } = fakeSubmit();
  await finishers(store, [1]);
  const { post, comments } = fakeDigest({ failPin: true });
  await publishDaily(store, submit, NOW, post);
  await publishDaily(store, submit, NOW + 3_600_000, post);
  assert.equal(comments.length, 1);
  assert.equal(comments[0]?.pinned, false);
  // Its only finisher missed once: 0% without a miss, so not shown.
  assert.equal(
    comments[0]?.text,
    `Yesterday on Nebus #${skyNumber(YESTERDAY)}: 1 stargazer · median 1:00`
  );
});
