import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../generator/shapes.ts';
import { isInSeason, monthGap, observeFor } from './observe.ts';

void test('every real constellation has complete, valid observation data', () => {
  const real = SHAPES.filter((s) => s.credit.kind === 'real');
  assert.equal(real.length, 15);
  for (const shape of real) {
    const o = shape.observe;
    assert.ok(o, `${shape.id}: observe missing`);
    assert.ok(
      Number.isInteger(o.bestMonth) && o.bestMonth >= 1 && o.bestMonth <= 12,
      `${shape.id}: bestMonth ${o.bestMonth}`
    );
    const [south, north] = o.latitudes;
    assert.ok(south >= -90 && south <= 90, `${shape.id}: south ${south}`);
    assert.ok(north >= -90 && north <= 90, `${shape.id}: north ${north}`);
    assert.ok(south < north, `${shape.id}: band ${south}..${north}`);
    assert.ok(o.dec >= -90 && o.dec <= 90, `${shape.id}: dec ${o.dec}`);
    // The figure is visible from somewhere in its own latitude band.
    assert.ok(
      o.dec - 90 < north && o.dec + 90 > south,
      `${shape.id}: dec ${o.dec} vs band ${south}..${north}`
    );
    assert.ok(
      o.pointer.length > 10 && o.pointer.length <= 100,
      `${shape.id}: pointer length ${o.pointer.length}`
    );
  }
});

void test('monthGap wraps around the year', () => {
  assert.equal(monthGap(12, 1), 1);
  assert.equal(monthGap(1, 12), 1);
  assert.equal(monthGap(3, 9), 6);
  assert.equal(monthGap(5, 5), 0);
  assert.equal(monthGap(11, 2), 3);
});

void test('isInSeason: within one month, December and January included', () => {
  assert.equal(isInSeason(1, 12), true);
  assert.equal(isInSeason(12, 1), true);
  assert.equal(isInSeason(1, 2), true);
  assert.equal(isInSeason(1, 3), false);
  assert.equal(isInSeason(8, 1), false);
});

void test('observeFor: inSeasonNow from the UTC month of the server date', () => {
  const december = Date.parse('2026-12-10T10:00:00Z');
  const orion = observeFor('ori', december); // best in January
  assert.ok(orion);
  assert.equal(orion.inSeasonNow, true);
  assert.deepEqual(orion.latitudes, [-75, 85]);
  const scorpius = observeFor('sco', december); // best in July
  assert.equal(scorpius?.inSeasonNow, false);
  assert.equal(observeFor('unknown-shape', december), undefined);
});
