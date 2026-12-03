// Test doubles for the core: an in-memory Redis (Store) and a fake submitCustomPost.
import type { DateKey } from '../../shared/types.ts';
import type { SubmitPost } from './post.ts';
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
  };
  return { store, strings, hashes, zsets, calls };
};

/** Fake reddit.submitCustomPost: records every call. */
export const fakeSubmit = () => {
  const posts: { title: string; date: DateKey }[] = [];
  const submit: SubmitPost = async ({ title, postData }) => {
    posts.push({ title, date: postData.date });
    return { id: `t3_${posts.length}` };
  };
  return { submit, posts };
};
