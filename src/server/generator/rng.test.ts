import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng, seedFrom } from './rng.ts';

const draw = (seed: number, n: number) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

void test('same seed gives the same sequence', () => {
  assert.deepEqual(draw(42, 20), draw(42, 20));
});

void test('different seeds give different sequences', () => {
  assert.notDeepEqual(draw(1, 20), draw(2, 20));
});

void test('next and range stay in their half-open interval', () => {
  const rng = createRng(7);
  for (let i = 0; i < 10_000; i++) {
    const x = rng.next();
    assert.ok(x >= 0 && x < 1);
    const y = rng.range(-3, 5);
    assert.ok(y >= -3 && y < 5);
  }
});

void test('int includes both ends and nothing outside', () => {
  const rng = createRng(11);
  const seen = new Set<number>();
  for (let i = 0; i < 5_000; i++) {
    const v = rng.int(2, 6);
    assert.ok(Number.isInteger(v) && v >= 2 && v <= 6);
    seen.add(v);
  }
  assert.deepEqual([...seen].sort(), [2, 3, 4, 5, 6]);
});

void test('pick returns an element and throws on an empty array', () => {
  const rng = createRng(3);
  const items = ['a', 'b', 'c'];
  for (let i = 0; i < 100; i++) assert.ok(items.includes(rng.pick(items)));
  assert.throws(() => rng.pick([]));
});

void test('shuffle is a permutation and leaves its input untouched', () => {
  const rng = createRng(5);
  const input = Array.from({ length: 50 }, (_, i) => i);
  const copy = [...input];
  const out = rng.shuffle(input);
  assert.deepEqual(input, copy);
  assert.deepEqual(
    [...out].sort((a, b) => a - b),
    input
  );
  assert.notDeepEqual(out, input);
});

void test('seedFrom is a stable 32-bit FNV-1a hash', () => {
  assert.equal(seedFrom(''), 0x811c9dc5);
  assert.equal(seedFrom('a'), 0xe40c292c);
  assert.equal(seedFrom('2026-12-08salt'), seedFrom('2026-12-08salt'));
  assert.notEqual(seedFrom('2026-12-08salt'), seedFrom('2026-12-09salt'));
  const s = seedFrom('anything');
  assert.ok(Number.isInteger(s) && s >= 0 && s <= 0xffffffff);
});
