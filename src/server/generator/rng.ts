// Seeded random numbers for the daily sky. Pure module: no @devvit imports.

export type Rng = {
  /** Float in [0, 1). */
  next: () => number;
  /** Float in [a, b). */
  range: (a: number, b: number) => number;
  /** Integer in [a, b], both ends included. */
  int: (a: number, b: number) => number;
  /** Random element of a non-empty array. */
  pick: <T>(items: readonly T[]) => T;
  /** New array with the same elements in random order (Fisher-Yates). */
  shuffle: <T>(items: readonly T[]) => T[];
};

/** mulberry32: small, fast, good enough for level generation. */
export const createRng = (seed: number): Rng => {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (a: number, b: number): number => a + next() * (b - a);

  const int = (a: number, b: number): number =>
    a + Math.floor(next() * (b - a + 1));

  const pick = <T>(items: readonly T[]): T => {
    const item = items[int(0, items.length - 1)];
    if (item === undefined) throw new Error('pick() needs a non-empty array');
    return item;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(0, i);
      const a = out[i];
      const b = out[j];
      if (a !== undefined && b !== undefined) {
        out[i] = b;
        out[j] = a;
      }
    }
    return out;
  };

  return { next, range, int, pick, shuffle };
};

/** 32-bit FNV-1a hash of a string, used to turn "date + salt" into a seed. */
export const seedFrom = (text: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};
