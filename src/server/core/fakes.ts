// Test doubles for the core: an in-memory Redis (Store) and a fake submitCustomPost.
import assert from 'node:assert/strict';
import type { DateKey, Edge } from '../../shared/types.ts';
import type { SubmitPost } from './post.ts';
import { playSegment, type Player } from './run.ts';
import type { SkyRecord } from './sky.ts';
import type { Store, ZMember } from './store.ts';

/** In-memory Redis with the Store subset, plus call counters. */
export const fakeStore = () => {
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
    zRank: async (key, member) => {
      const zset = zsets.get(key);
      const score = zset?.get(member);
      if (!zset || score === undefined) return undefined;
      // Redis order: by score, then by member for equal scores.
      return [...zset].filter(
        ([m, s]) => s < score || (s === score && m < member)
      ).length;
    },
    zCard: async (key) => zsets.get(key)?.size ?? 0,
    zRem: async (key, members) => {
      const zset = zsets.get(key);
      return members.filter((member) => zset?.delete(member)).length;
    },
  };
  return { store, strings, hashes, zsets, calls };
};

/** Fake reddit.submitCustomPost: records every call. */
export const fakeSubmit = () => {
  const posts: { title: string; date: DateKey }[] = [];
  const submit: SubmitPost = async ({ title, postData }) => {
    posts.push({ title, date: 'date' in postData ? postData.date : 'demo' });
    return { id: `t3_${posts.length}` };
  };
  return { submit, posts };
};

/** A pair of stars that is not a segment of the solution. */
export const missPair = (record: SkyRecord): Edge => {
  const solution = new Set(record.solution.map(([a, b]) => `${a}-${b}`));
  const ids = record.sky.stars.map((star) => star.id).sort((a, b) => a - b);
  for (const a of ids) {
    for (const b of ids) {
      if (a < b && !solution.has(`${a}-${b}`)) return [a, b];
    }
  }
  throw new Error('no miss pair');
};

/** Plays the whole solution from seq `from`, one second per segment. */
export const playAll = async (
  store: Store,
  player: Player,
  from: number,
  t: number
) => {
  let last = null;
  for (const [i, [a, b]] of player.record.solution.entries()) {
    last = await playSegment(store, player, from + i, b, a, t + i * 1000);
    assert.ok(last.ok);
  }
  return last;
};
