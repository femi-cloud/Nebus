import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guideFor, latitudeLabel } from '../../shared/guide.ts';

void test('guideFor: Orion from 10°N is almost overhead, facing south', () => {
  const g = guideFor(5, 10);
  assert.equal(g.visible, true);
  assert.equal(g.facing, 'south');
  assert.equal(g.altitude, 85);
  assert.match(g.lines[1] ?? '', /almost straight up/);
});

void test('guideFor: facing north when the figure is north of the observer', () => {
  const g = guideFor(0, -30); // Orion from Sydney
  assert.equal(g.facing, 'north');
  assert.equal(g.altitude, 60);
  assert.equal(g.fists, 6);
  assert.match(g.lines[1] ?? '', /about 6 fists/);
});

void test('guideFor: not visible when it never rises above 5°', () => {
  const g = guideFor(-60, 50); // Southern Cross from Paris
  assert.equal(g.visible, false);
  assert.match(g.lines[0] ?? '', /Not visible from around 50°N/);
  assert.equal(guideFor(-60, 25).visible, false); // altitude 5: still too low
  assert.equal(guideFor(-60, 24).visible, true); // altitude 6
});

void test('guideFor: low figures sit just above the horizon', () => {
  const g = guideFor(-32, 50); // Scorpius from 50°N: altitude 8
  assert.equal(g.visible, true);
  assert.match(g.lines[1] ?? '', /just above the horizon/);
});

void test('latitudeLabel', () => {
  assert.equal(latitudeLabel(50), '50°N');
  assert.equal(latitudeLabel(-10), '10°S');
  assert.equal(latitudeLabel(0), '0°');
});
