import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShareText } from '../../shared/api.ts';
import type { PlayMode } from '../../shared/types.ts';
import { fakeStore, playAll } from './fakes.ts';
import { flairFor, flairOfWin, grantFlair } from './flair.ts';
import { getResult } from './result.ts';
import {
  hintFor,
  playSegment,
  quadrantOf,
  readRun,
  runStats,
  startRun,
  takeHint,
  type Player,
} from './run.ts';
import { joinSubreddit, shareResult, type PostComment } from './share.ts';
import { ensureSky } from './sky.ts';
import { KEYS } from './store.ts';
import { readUser } from './user.ts';

const DAY = '2026-12-10';
const T0 = Date.parse(`${DAY}T10:00:00Z`);
const USER = 't2_alice';

const setup = async () => {
  const fake = fakeStore();
  const record = await ensureSky(fake.store, DAY);
  const player = (mode: PlayMode): Player => ({ record, userId: USER, mode });
  return { ...fake, record, player };
};

const errorOf = (outcome: { ok: true } | { ok: false; error: string }) =>
  outcome.ok ? null : outcome.error;

void test('quadrantOf splits the 320 x 480 sky in four', () => {
  assert.equal(quadrantOf(10, 10), 'top-left');
  assert.equal(quadrantOf(300, 10), 'top-right');
  assert.equal(quadrantOf(10, 470), 'bottom-left');
  assert.equal(quadrantOf(160, 240), 'bottom-right');
});

void test('hints: order, no double cost, level 2 is an unlinked figure star', async () => {
  const { store, record, player } = await setup();
  const ranked = player('ranked');
  assert.equal(errorOf(await takeHint(store, ranked, 1)), 'RUN_NOT_STARTED');
  await startRun(store, ranked, true, T0);
  assert.equal(errorOf(await takeHint(store, ranked, 2)), 'HINT_ORDER');

  const one = await takeHint(store, ranked, 1);
  assert.ok(one.ok);
  const ids = new Set(record.figureStarIds);
  const figure = record.sky.stars.filter((star) => ids.has(star.id));
  const cx = figure.reduce((sum, star) => sum + star.x, 0) / figure.length;
  const cy = figure.reduce((sum, star) => sum + star.y, 0) / figure.length;
  assert.deepEqual(one.value.hint, { level: 1, quadrant: quadrantOf(cx, cy) });
  assert.deepEqual(await takeHint(store, ranked, 1), one);

  // Link the first solution edge: level 2 must point at another figure star.
  const [x, y] = record.solution[0] ?? [0, 0];
  await playSegment(store, ranked, 1, x, y, T0 + 1000);
  const two = await takeHint(store, ranked, 2);
  assert.ok(two.ok);
  const hint = two.value.hint;
  assert.equal(hint.level, 2);
  if (hint.level === 2) {
    assert.ok(ids.has(hint.starId));
    assert.ok(hint.starId !== x && hint.starId !== y);
  }
  assert.equal(two.value.run.hints.length, 2);
  assert.deepEqual((await takeHint(store, ranked, 2)).ok, true);
  assert.equal((await readRun(store, ranked))?.hints.length, 2);
});

void test('hintFor level 2 falls back to a missing edge when every star is linked', async () => {
  const { record, player } = await setup();
  const run = await (async () => {
    const { store } = fakeStore();
    await startRun(store, player('practice'), false, T0);
    return readRun(store, player('practice'));
  })();
  assert.ok(run);
  // Every edge found but the last one: all stars may be linked already.
  const allButLast = { ...run, foundEdges: record.solution.slice(0, -1) };
  const hint = hintFor(2, allButLast, record);
  assert.equal(hint.level, 2);
  assert.ok(record.figureStarIds.includes(hint.level === 2 ? hint.starId : -1));
});

void test('hints count in the score and stop at the win', async () => {
  const { store, player } = await setup();
  const ranked = player('ranked');
  await startRun(store, ranked, true, T0);
  await takeHint(store, ranked, 1);
  const last = await playAll(store, ranked, 1, T0 + 1000);
  assert.ok(last?.ok);
  assert.equal(runStats(last.value.run).hints, 1);
  // A taken hint is still returned, a new one is refused.
  assert.equal((await takeHint(store, ranked, 1)).ok, true);
  assert.equal(errorOf(await takeHint(store, ranked, 2)), 'RUN_FINISHED');
});

void test('hint level 3: order, index, one line at a time, never twice', async () => {
  const { store, record, player } = await setup();
  const ranked = player('ranked');
  await startRun(store, ranked, true, T0);
  assert.equal(errorOf(await takeHint(store, ranked, 3, 0)), 'HINT_ORDER');
  await takeHint(store, ranked, 1);
  assert.equal(errorOf(await takeHint(store, ranked, 3, 1)), 'HINT_ORDER');
  const two = await takeHint(store, ranked, 2);
  assert.ok(two.ok);
  // Wrong index: neither a past one nor a future one.
  assert.equal(errorOf(await takeHint(store, ranked, 3, 1)), 'HINT_ORDER');
  assert.equal(errorOf(await takeHint(store, ranked, 3, 3)), 'HINT_ORDER');

  const first = await takeHint(store, ranked, 3, 2, T0 + 1000);
  assert.ok(first.ok);
  const hint = first.value.hint;
  assert.equal(hint.level, 3);
  const edge = hint.level === 3 ? hint.edge : null;
  assert.ok(edge);
  const key = (e: readonly number[]) => `${e[0]}-${e[1]}`;
  assert.ok(record.solution.some((e) => key(e) === key(edge)));
  // With nothing found yet, the first line starts from the pulsing star.
  const pulsing = two.value.hint.level === 2 ? two.value.hint.starId : -1;
  assert.ok(edge.includes(pulsing));
  assert.deepEqual(first.value.run.foundEdges, [edge]);

  // A retry of the same index returns the same line at no cost.
  assert.deepEqual(await takeHint(store, ranked, 3, 2, T0 + 2000), first);
  assert.equal((await readRun(store, ranked))?.hints.length, 3);

  // The next line grows the figure from what is already linked.
  const second = await takeHint(store, ranked, 3, 3, T0 + 3000);
  assert.ok(second.ok);
  const next = second.value.hint.level === 3 ? second.value.hint.edge : null;
  assert.ok(next);
  assert.notEqual(key(next), key(edge));
  const linked = new Set(edge);
  assert.ok(next.some((id) => linked.has(id)));

  // A revealed line traced by hand is a duplicate, never a miss.
  const dup = await playSegment(store, ranked, 1, edge[1], edge[0], T0 + 4000);
  assert.ok(dup.ok);
  assert.equal(dup.value.result, 'duplicate');
});

void test('hint level 3 can win the run, and weighs like a miss in the score', async () => {
  const { store, record, player } = await setup();
  const ranked = player('ranked');
  await startRun(store, ranked, true, T0);
  await takeHint(store, ranked, 1);
  await takeHint(store, ranked, 2);
  let last = null;
  for (let i = 0; i < record.solution.length; i++) {
    last = await takeHint(store, ranked, 3, 2 + i, T0 + 1000 * (i + 1));
    assert.ok(last.ok);
  }
  assert.ok(last?.ok);
  const run = last.value.run;
  assert.equal(run.status, 'won');
  assert.equal(run.finishedAt, T0 + 1000 * record.solution.length);
  const stats = runStats(run);
  assert.equal(stats.reveals, record.solution.length);
  assert.equal(stats.hints, record.solution.length + 2);
  // In the day's stats: one revealed line ranks below one miss and no hint.
  const members = await store.zRange(KEYS.stats(DAY), 0, -1);
  const score = members.find((m) => m.member === USER)?.score;
  assert.ok(score !== undefined);
  assert.ok(score >= record.solution.length * 1_000_000);
  assert.equal(
    errorOf(await takeHint(store, ranked, 3, 2 + record.solution.length)),
    'RUN_FINISHED'
  );
  const result = await getResult(store, ranked, T0 + 60_000);
  assert.ok(result.ok);
});

void test('share: won ranked only, once, REDDIT_ERROR can be retried', async () => {
  const { store, record, player } = await setup();
  const texts: string[] = [];
  const post: PostComment = async (text) => {
    texts.push(text);
    return {
      id: `t1_${texts.length}`,
      authorName: 'alice',
      edit: async () => {
        throw new Error('the player wrote it: never edited');
      },
    };
  };
  const ranked = player('ranked');
  assert.equal(
    errorOf(await shareResult(store, ranked, 'alice', post)),
    'NOT_FINISHED'
  );
  await startRun(store, ranked, true, T0);
  const last = await playAll(store, ranked, 1, T0 + 1000);
  assert.ok(last?.ok);

  const broken: PostComment = async () => {
    throw new Error('rate limited');
  };
  assert.equal(
    errorOf(await shareResult(store, ranked, 'alice', broken)),
    'REDDIT_ERROR'
  );

  const [first, second] = await Promise.all([
    shareResult(store, ranked, 'alice', post),
    shareResult(store, ranked, 'alice', post),
  ]);
  assert.deepEqual(
    [first, second].map((o) => (o.ok ? o.value.commentId : o.error)).sort(),
    ['ALREADY_SHARED', 't1_1']
  );
  assert.deepEqual(texts, [
    buildShareText(
      record.sky.number,
      record.sky.shape.name,
      record.sky.difficulty,
      runStats(last.value.run)
    ),
  ]);
  const result = await getResult(store, ranked, T0 + 99_000);
  assert.equal(result.ok && result.value.shared, true);
  // A practice request shares the ranked run, never a practice run.
  assert.equal(
    errorOf(await shareResult(store, player('practice'), 'alice', post)),
    'ALREADY_SHARED'
  );
});

void test('share: an app-authored comment gets the player name, a failed edit still succeeds', async () => {
  const sign = async (
    authorName: string,
    username: string | undefined,
    failEdit: boolean
  ) => {
    const { store, player } = await setup();
    const ranked = player('ranked');
    await startRun(store, ranked, true, T0);
    await playAll(store, ranked, 1, T0 + 1000);
    const edits: string[] = [];
    let posted = '';
    const outcome = await shareResult(store, ranked, username, async (text) => {
      posted = text;
      return {
        id: 't1_x',
        authorName,
        edit: async (signed) => {
          if (failEdit) throw new Error('edit refused');
          edits.push(signed);
        },
      };
    });
    const stored = await store.hGet(KEYS.ranked(DAY, USER), 'sharedCommentId');
    return { outcome, edits, posted, stored };
  };

  // Posted as the player (case aside): untouched.
  const own = await sign('Alice', 'alice', false);
  assert.deepEqual(own.outcome, { ok: true, value: { commentId: 't1_x' } });
  assert.deepEqual(own.edits, []);

  // Posted as the app: the name goes in front, without "u/".
  const app = await sign('nebus-sky', 'alice', false);
  assert.deepEqual(app.outcome, { ok: true, value: { commentId: 't1_x' } });
  assert.deepEqual(app.edits, [`alice · ${app.posted}`]);
  assert.ok(!app.edits.join().includes('u/'));
  assert.equal(app.stored, 't1_x');

  // The edit fails: the comment stays, the share still succeeds and is stored.
  const broken = await sign('nebus-sky', 'alice', true);
  assert.deepEqual(broken.outcome, { ok: true, value: { commentId: 't1_x' } });
  assert.equal(broken.stored, 't1_x');

  // Player name unknown: no edit.
  const unknown = await sign('nebus-sky', undefined, false);
  assert.equal(unknown.outcome.ok, true);
  assert.deepEqual(unknown.edits, []);
});

void test('join: stores joined, REDDIT_ERROR leaves it unset', async () => {
  const { store } = fakeStore();
  const refused = await joinSubreddit(store, USER, async () => {
    throw new Error('nope');
  });
  assert.equal(errorOf(refused), 'REDDIT_ERROR');
  assert.equal((await readUser(store, USER, 'alice', DAY)).joined, false);

  const joined = await joinSubreddit(store, USER, async () => {});
  assert.deepEqual(joined, { ok: true, value: { joined: true } });
  assert.equal((await readUser(store, USER, 'alice', DAY)).joined, true);
});

void test('flair: tiers at 3, 7, 30, granted once, never downgraded', async () => {
  assert.deepEqual([1, 2, 3, 6, 7, 29, 30, 100].map(flairFor), [
    null,
    null,
    'Observer',
    'Observer',
    'Astronomer',
    'Astronomer',
    'Sky Cartographer',
    'Sky Cartographer',
  ]);
  const { store } = fakeStore();
  const set: string[] = [];
  const setFlair = async (text: string) => {
    set.push(text);
  };
  const win = async (streak: number, date: string) => {
    await store.hSet(KEYS.user(USER), {
      streak: String(streak),
      lastSolvedDate: date,
    });
    return grantFlair(store, USER, date, setFlair);
  };
  assert.equal(await win(2, '2026-12-10'), null);
  assert.equal(await win(3, '2026-12-11'), 'Observer');
  assert.equal(await grantFlair(store, USER, '2026-12-11', setFlair), null);
  assert.equal(await flairOfWin(store, USER, '2026-12-11'), 'Observer');
  assert.equal(await win(4, '2026-12-12'), null);
  assert.equal(await flairOfWin(store, USER, '2026-12-12'), null);
  assert.equal(await win(7, '2026-12-15'), 'Astronomer');
  assert.equal(await win(3, '2026-12-20'), null); // streak broken and rebuilt
  // Not the win that moved the streak (a late win of an older day).
  assert.equal(await grantFlair(store, USER, '2026-12-01', setFlair), null);
  assert.deepEqual(set, ['Observer', 'Astronomer']);

  // A failing Reddit call grants nothing, so the next win tries again.
  const { store: other } = fakeStore();
  await other.hSet(KEYS.user(USER), { streak: '3', lastSolvedDate: DAY });
  await assert.rejects(
    grantFlair(other, USER, DAY, async () => {
      throw new Error('no flair permission');
    })
  );
  assert.equal(await flairOfWin(other, USER, DAY), null);
});

void test('share text: "Flawless" only with no miss and no hint', () => {
  const at = (misses: number, hints: number) =>
    buildShareText(14, 'Orion', 3, { timeMs: 102_000, misses, hints });
  assert.equal(
    at(0, 0),
    'Nebus #14 · Orion · ★★★☆ · 1:42 · 0 misses · 0 hints · Flawless'
  );
  assert.equal(at(1, 0), 'Nebus #14 · Orion · ★★★☆ · 1:42 · 1 miss · 0 hints');
  assert.equal(at(0, 1), 'Nebus #14 · Orion · ★★★☆ · 1:42 · 0 misses · 1 hint');
  assert.ok(!at(2, 2).includes('Flawless'));
});
