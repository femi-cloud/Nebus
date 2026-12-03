import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_STAR_DISTANCE, SKY_HEIGHT, SKY_WIDTH } from './params.ts';
import { createRng } from './rng.ts';
import { getShape } from './shapes.ts';
import {
  countFull,
  findFullOccurrences,
  findOccurrences,
  fullOccurrences,
  isUnique,
  nearMatches,
  type Figure,
  type Occurrence,
  type SkyPoint,
} from './verify.ts';

/* Helpers ---------------------------------------------------------------- */

const figureOf = (id: string): Figure => getShape(id);

type Placement = {
  cx: number;
  cy: number;
  size: number;
  angleDeg: number;
  mirrored?: boolean;
};

/** Puts the figure in the sky: center (0.5, 0.5) of its square goes to (cx, cy). */
const place = (
  figure: Figure,
  at: Placement,
  firstId: number,
  only?: number[]
): SkyPoint[] => {
  const angle = (at.angleDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return figure.points
    .map((p, index) => ({ p, index }))
    .filter(({ index }) => !only || only.includes(index))
    .map(({ p }, n) => {
      const dx = p.x - 0.5;
      const dy = (at.mirrored ? -1 : 1) * (p.y - 0.5);
      return {
        id: firstId + n,
        x: at.cx + at.size * (dx * cos - dy * sin),
        y: at.cy + at.size * (dx * sin + dy * cos),
      };
    });
};

/** Adds seeded random decoys, each at least MIN_STAR_DISTANCE from every other star. */
const withDecoys = (
  stars: SkyPoint[],
  total: number,
  seed: number
): SkyPoint[] => {
  const rng = createRng(seed);
  const out = [...stars];
  let nextId = Math.max(...out.map((s) => s.id)) + 1;
  for (let attempt = 0; out.length < total; attempt++) {
    if (attempt > 100_000) throw new Error('could not place decoys');
    const x = rng.range(10, SKY_WIDTH - 10);
    const y = rng.range(10, SKY_HEIGHT - 10);
    if (out.every((s) => Math.hypot(s.x - x, s.y - y) >= MIN_STAR_DISTANCE)) {
      out.push({ id: nextId++, x, y });
    }
  }
  return out;
};

const onlyFull = (stars: SkyPoint[], figure: Figure): Occurrence => {
  const full = fullOccurrences(findOccurrences(stars, figure));
  assert.equal(full.length, 1);
  const [occurrence] = full;
  if (!occurrence) throw new Error('unreachable');
  return occurrence;
};

const cas = figureOf('cas');
const TOP: Placement = { cx: 160, cy: 120, size: 170, angleDeg: 20 };
const BOTTOM: Placement = { cx: 160, cy: 360, size: 170, angleDeg: 200 };

/* Tests ------------------------------------------------------------------- */

void test('a figure alone is found once, with its exact mapping', () => {
  const stars = place(cas, TOP, 0);
  const occurrences = findOccurrences(stars, cas);
  const occurrence = onlyFull(stars, cas);
  assert.deepEqual(occurrence.mapping, [0, 1, 2, 3, 4]);
  assert.equal(occurrence.mirrored, false);
  assert.ok(Math.abs(occurrence.size - 170) < 1e-6);
  assert.ok(Math.abs(occurrence.angleDeg - 20) < 1e-6);
  assert.equal(nearMatches(occurrences).length, 0);
  assert.ok(isUnique(stars, cas));
});

void test('a rotated and resized copy hidden among decoys is found', () => {
  const figure = place(cas, { cx: 170, cy: 250, size: 200, angleDeg: 137 }, 0);
  const stars = withDecoys(figure, 40, 1);
  const occurrence = onlyFull(stars, cas);
  assert.deepEqual(occurrence.starIds, [0, 1, 2, 3, 4]);
  assert.ok(Math.abs(occurrence.size - 200) < 1e-6);
  assert.ok(Math.abs(occurrence.angleDeg - 137) < 1e-6);
  assert.ok(isUnique(stars, cas));
});

void test('a mirrored copy is found and flagged as mirrored', () => {
  const stars = withDecoys(place(cas, { ...TOP, mirrored: true }, 0), 30, 2);
  const occurrence = onlyFull(stars, cas);
  assert.equal(occurrence.mirrored, true);
  assert.deepEqual(occurrence.starIds, [0, 1, 2, 3, 4]);
});

void test('a figure plus its mirror image is not unique', () => {
  const stars = [
    ...place(cas, TOP, 0),
    ...place(cas, { ...BOTTOM, mirrored: true }, 10),
  ];
  const full = fullOccurrences(findOccurrences(stars, cas));
  assert.equal(full.length, 2);
  assert.deepEqual(full.map((o) => o.mirrored).sort(), [false, true]);
  assert.equal(isUnique(stars, cas), false);
});

void test('two copies are not unique', () => {
  const stars = withDecoys(
    [...place(cas, TOP, 0), ...place(cas, BOTTOM, 10)],
    30,
    3
  );
  assert.equal(countFull(findOccurrences(stars, cas)), 2);
  assert.equal(isUnique(stars, cas), false);
});

void test('a symmetric figure counts once', () => {
  const square: Figure = {
    points: [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.8, y: 0.8 },
      { x: 0.2, y: 0.8 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ],
  };
  const kite: Figure = {
    points: [
      { x: 0.5, y: 0 },
      { x: 0, y: 0.6 },
      { x: 1, y: 0.6 },
      { x: 0.5, y: 1 },
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ],
  };
  // The square maps onto itself 8 ways (4 rotations, 4 reflections), the kite 2 ways.
  const squareStars = withDecoys(
    place(square, { cx: 160, cy: 240, size: 150, angleDeg: 33 }, 0),
    25,
    4
  );
  assert.equal(countFull(findOccurrences(squareStars, square)), 1);
  assert.equal(onlyFull(squareStars, square).mirrored, false);
  // No decoys here: with only 4 stars, random decoys easily form extra kites by chance
  // (see the next test). That is the generator's job to fix, not a dedup issue.
  const kiteStars = place(
    kite,
    { cx: 160, cy: 240, size: 150, angleDeg: 75 },
    0
  );
  assert.equal(countFull(findOccurrences(kiteStars, kite)), 1);
  assert.ok(isUnique(kiteStars, kite));
});

void test('random decoys can form an accidental copy of a 4-star figure', () => {
  const kite: Figure = {
    points: [
      { x: 0.5, y: 0 },
      { x: 0, y: 0.6 },
      { x: 1, y: 0.6 },
      { x: 0.5, y: 1 },
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ],
  };
  const stars = withDecoys(
    place(kite, { cx: 160, cy: 240, size: 150, angleDeg: 75 }, 0),
    25,
    5
  );
  const full = fullOccurrences(findOccurrences(stars, kite));
  assert.ok(full.length > 1);
  assert.ok(full.some((o) => o.starIds.join(',') === '0,1,2,3'));
  assert.equal(isUnique(stars, kite), false);
});

void test('a partial copy is a near match, not a second occurrence', () => {
  // 3 of the 5 Cassiopeia stars (two of its segments) copied elsewhere.
  const stars = [...place(cas, TOP, 0), ...place(cas, BOTTOM, 10, [0, 1, 2])];
  const occurrences = findOccurrences(stars, cas);
  assert.equal(countFull(occurrences), 1);
  const near = nearMatches(occurrences);
  assert.equal(near.length, 1);
  assert.deepEqual(near[0]?.starIds, [10, 11, 12]);
  assert.equal(near[0]?.coverage, 3 / 5);
  assert.ok(isUnique(stars, cas));
});

void test('tolerance: a star 5 units off still matches, 8 units off does not', () => {
  const nudge = (distance: number) =>
    place(cas, TOP, 0).map((s) =>
      s.id === 3 ? { ...s, x: s.x + distance } : s
    );
  assert.ok(isUnique(nudge(5), cas));
  const off = findOccurrences(nudge(8), cas);
  assert.equal(countFull(off), 0);
  assert.ok(off.some((o) => o.coverage === 4 / 5));
});

void test('copies smaller than the minimum size are ignored unless asked for', () => {
  const tiny = place(cas, { cx: 160, cy: 240, size: 60, angleDeg: 0 }, 0);
  assert.equal(countFull(findOccurrences(tiny, cas)), 0);
  assert.equal(countFull(findOccurrences(tiny, cas, { minSize: 0 })), 1);
});

void test('nearMatches drops partial readings made only of the real figure', () => {
  const occurrence = (starIds: number[], coverage: number): Occurrence => ({
    starIds,
    mapping: [],
    coverage,
    mirrored: false,
    size: 100,
    angleDeg: 0,
  });
  const near = nearMatches([
    occurrence([1, 2, 3, 4], 1),
    occurrence([1, 2, 3], 0.75), // inside the full figure: dropped
    occurrence([2, 3, 9], 0.75), // uses a decoy: kept
    occurrence([7, 8, 10], 0.6), // elsewhere: kept
    occurrence([7, 8], 0.5), // only 2 stars: dropped
    occurrence([7], 0.25), // below the threshold: dropped
  ]);
  assert.deepEqual(
    near.map((o) => o.starIds),
    [
      [2, 3, 9],
      [7, 8, 10],
    ]
  );
});

void test('Southern Cross: a near match needs 3 stars, not just the base pair', () => {
  const cru = figureOf('cru');
  assert.equal(cru.points.length, 4);
  const at: Placement = { cx: 160, cy: 130, size: 200, angleDeg: 40 };
  const stars = withDecoys(place(cru, at, 0), 40, 7);

  // Without the 3-star rule, any pair of stars is "half" of the cross.
  const loose = findOccurrences(stars, cru, { minStars: 2 });
  assert.ok(loose.filter((o) => o.starIds.length === 2).length > 100);

  // With it, no 2-star occurrence is reported, by findOccurrences or nearMatches.
  const occurrences = findOccurrences(stars, cru);
  assert.ok(occurrences.every((o) => o.starIds.length >= 3));
  assert.equal(countFull(occurrences), 1);
  assert.ok(nearMatches(loose).every((o) => o.starIds.length >= 3));

  // A real partial copy (3 of its 4 stars) is still a near match.
  const withCopy = [
    ...place(cru, at, 0),
    ...place(
      cru,
      { cx: 160, cy: 360, size: 200, angleDeg: 160 },
      10,
      [0, 1, 2]
    ),
  ];
  const near = nearMatches(findOccurrences(withCopy, cru));
  assert.equal(near.length, 1);
  assert.deepEqual(near[0]?.starIds, [10, 11, 12]);
  assert.equal(near[0]?.coverage, 3 / 4);
});

void test('performance: 54 stars and a 10-star figure', (t) => {
  const gem = figureOf('gem');
  assert.equal(gem.points.length, 10);
  const stars = withDecoys(
    place(gem, { cx: 160, cy: 240, size: 210, angleDeg: 64 }, 0),
    54,
    6
  );
  assert.equal(stars.length, 54);
  const time = (run: () => void) => {
    const start = performance.now();
    for (let i = 0; i < 10; i++) run();
    return ((performance.now() - start) / 10).toFixed(1);
  };
  const all = time(() => findOccurrences(stars, gem));
  const fast = time(() => assert.ok(isUnique(stars, gem)));
  t.diagnostic(
    `54 stars / 10-star figure: findOccurrences ${all} ms, isUnique ${fast} ms`
  );
});

void test('findFullOccurrences finds the same complete copies as findOccurrences', () => {
  const cases: { id: string; extra: (figure: Figure) => SkyPoint[] }[] = [
    { id: 'cas', extra: (f) => place(f, BOTTOM, 20) },
    { id: 'cas', extra: (f) => place(f, { ...BOTTOM, mirrored: true }, 20) },
    { id: 'cru', extra: () => [] },
    { id: 'sco', extra: (f) => place(f, BOTTOM, 20, [0, 1, 2, 3]) },
  ];
  for (const [n, { id, extra }] of cases.entries()) {
    const figure = figureOf(id);
    const stars = withDecoys(
      [...place(figure, { ...TOP, size: 200 }, 0), ...extra(figure)],
      40,
      100 + n
    );
    const key = (list: Occurrence[]) =>
      list.map((o) => o.starIds.join(',')).sort();
    assert.deepEqual(
      key(findFullOccurrences(stars, figure)),
      key(fullOccurrences(findOccurrences(stars, figure)))
    );
  }
});
