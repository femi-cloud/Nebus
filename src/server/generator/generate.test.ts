import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DateKey, Difficulty, Star } from '../../shared/types.ts';
import { daysBetween, levelForDate, pickShape } from './difficulty.ts';
import {
  generateSky,
  type GeneratedSky,
  type GenerateInput,
} from './generate.ts';
import {
  DECOY_MARGIN,
  LEVELS,
  MIN_STAR_DISTANCE,
  SHAPE_COOLDOWN_DAYS,
  SKY_HEIGHT,
  SKY_MARGIN,
  SKY_ORIENTED_MAX_LEVEL,
  SPAN_MAX_LEVEL,
  SKY_WIDTH,
} from './params.ts';
import { getShape, SHAPES, type ShapeDef } from './shapes.ts';
import { findFullOccurrences, isUnique } from './verify.ts';

const SALT = 'test-salt';
const LEVEL_LIST: Difficulty[] = [1, 2, 3, 4];

const addDays = (date: DateKey, n: number): DateKey =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

type Day = {
  date: DateKey;
  level: Difficulty;
  shape: ShapeDef;
  sky: GeneratedSky;
  ms: number;
};

/** 30 consecutive days, each with its level and its shape picked like the scheduler will. */
const days: Day[] = (() => {
  const usage = new Map<string, DateKey>();
  const out: Day[] = [];
  for (let n = 0; n < 30; n++) {
    const date = addDays('2026-12-08', n);
    const level = levelForDate(date);
    const shape = pickShape(date, level, usage, SALT);
    usage.set(shape.id, date);
    const start = performance.now();
    const sky = generateSky({ date, shape, level, salt: SALT });
    out.push({ date, level, shape, sky, ms: performance.now() - start });
  }
  return out;
})();

const figureStars = (sky: GeneratedSky): Star[] =>
  sky.figureStarIds.map((id) => {
    const star = sky.stars[id];
    if (!star) throw new Error(`no star ${id}`);
    return star;
  });

void test('same date, shape, level and salt give the same sky', () => {
  const input: GenerateInput = {
    date: '2026-12-12',
    shape: getShape('ori'),
    level: 4,
    salt: SALT,
  };
  assert.deepEqual(generateSky(input), generateSky(input));
});

void test('different dates or salts give different skies', () => {
  const shape = getShape('cas');
  const a = generateSky({ date: '2026-12-07', shape, level: 1, salt: SALT });
  const b = generateSky({ date: '2026-12-14', shape, level: 1, salt: SALT });
  const c = generateSky({ date: '2026-12-07', shape, level: 1, salt: 'other' });
  assert.notDeepEqual(a.stars, b.stars);
  assert.notDeepEqual(a.stars, c.stars);
});

void test('30 consecutive days: star count, bounds and spacing', () => {
  for (const { date, level, sky } of days) {
    assert.equal(sky.stars.length, LEVELS[level].stars, date);
    sky.stars.forEach((star, i) => {
      assert.equal(star.id, i, date);
      assert.ok(
        star.x >= DECOY_MARGIN && star.x <= SKY_WIDTH - DECOY_MARGIN,
        date
      );
      assert.ok(
        star.y >= DECOY_MARGIN && star.y <= SKY_HEIGHT - DECOY_MARGIN,
        date
      );
    });
    for (const star of figureStars(sky)) {
      assert.ok(star.x >= SKY_MARGIN && star.x <= SKY_WIDTH - SKY_MARGIN, date);
      assert.ok(
        star.y >= SKY_MARGIN && star.y <= SKY_HEIGHT - SKY_MARGIN,
        date
      );
    }
    for (const a of sky.stars) {
      for (const b of sky.stars) {
        if (a.id < b.id) {
          assert.ok(
            Math.hypot(a.x - b.x, a.y - b.y) >= MIN_STAR_DISTANCE,
            `${date} ${a.id}-${b.id}`
          );
        }
      }
    }
  }
});

void test('span: bounding box side of the figure in the sky, levels 1 to 3 only', () => {
  const seen = new Set<number>();
  for (const { date, level, sky } of days) {
    seen.add(level);
    if (level > SPAN_MAX_LEVEL) {
      assert.equal(sky.preview.span, undefined, date);
      assert.equal('span' in sky.preview, false, date);
      continue;
    }
    const stars = figureStars(sky);
    const xs = stars.map((s) => s.x);
    const ys = stars.map((s) => s.y);
    const side = Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys)
    );
    assert.ok(Math.abs((sky.preview.span ?? -1) - side) <= 0.1, date);
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4]);
});

void test('no border band holds decoys only (invariant 1)', () => {
  // A star closer to the border than the figure's margin would be a sure decoy.
  assert.ok(DECOY_MARGIN >= SKY_MARGIN);
  for (const { date, sky } of days) {
    for (const star of sky.stars) {
      const border = Math.min(
        star.x,
        star.y,
        SKY_WIDTH - star.x,
        SKY_HEIGHT - star.y
      );
      assert.ok(border >= SKY_MARGIN, `${date} star ${star.id}`);
    }
  }
});

void test('30 consecutive days: exactly one copy of the figure, and the planted near matches', () => {
  for (const { date, level, shape, sky } of days) {
    assert.ok(isUnique(sky.stars, shape), date);
    const [full] = findFullOccurrences(sky.stars, shape);
    // The verifier's mapping is the figure: the solution links the figure's own stars.
    assert.deepEqual(full?.mapping, sky.figureStarIds, date);
    assert.equal(sky.nearMatches, LEVELS[level].nearMatches, date);
  }
});

void test('30 consecutive days: the solution, ids and preview do not leak and are consistent', () => {
  for (const { date, level, shape, sky } of days) {
    const k = shape.points.length;
    const ids = new Set(sky.figureStarIds);
    assert.equal(ids.size, k, date);
    assert.notDeepEqual(
      [...ids].sort((a, b) => a - b),
      [...Array(k).keys()],
      date
    );

    assert.equal(sky.solution.length, shape.edges.length, date);
    for (const [a, b] of sky.solution) {
      assert.ok(a < b && ids.has(a) && ids.has(b), date);
    }
    const expected = shape.edges
      .map(([a, b]) =>
        [sky.figureStarIds[a] ?? -1, sky.figureStarIds[b] ?? -1]
          .sort((x, y) => x - y)
          .join('-')
      )
      .sort();
    assert.deepEqual(
      sky.solution.map(([a, b]) => `${a}-${b}`).sort(),
      expected,
      date
    );

    const { preview } = sky;
    assert.equal(preview.id, shape.id);
    assert.equal(preview.starCount, k);
    assert.equal(preview.edgeCount, shape.edges.length);
    assert.ok(
      preview.points.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
    );
    if (level <= SKY_ORIENTED_MAX_LEVEL) {
      assert.equal(preview.orientation, 'sky', date);
      // Same edge directions as in the sky.
      const stars = figureStars(sky);
      for (const [a, b] of shape.edges) {
        const pa = preview.points[a];
        const pb = preview.points[b];
        const sa = stars[a];
        const sb = stars[b];
        if (!pa || !pb || !sa || !sb) throw new Error('unreachable');
        const inPreview = Math.atan2(pb.y - pa.y, pb.x - pa.x);
        const inSky = Math.atan2(sb.y - sa.y, sb.x - sa.x);
        const diff = Math.abs(
          Math.atan2(Math.sin(inPreview - inSky), Math.cos(inPreview - inSky))
        );
        assert.ok(diff < 0.01, `${date} edge ${a}-${b}`);
      }
    } else {
      assert.equal(preview.orientation, 'canonical', date);
      assert.deepEqual(preview.points, shape.points, date);
    }
  }
});

void test('30 consecutive days: decoys look like figure stars (invariant 1)', () => {
  const twinkle = { figure: [0, 0], decoy: [0, 0] };
  for (const { date, sky } of days) {
    const ids = new Set(sky.figureStarIds);
    const figureMags = new Set(figureStars(sky).map((s) => s.mag));
    for (const star of sky.stars) {
      assert.ok([1, 2, 3].includes(star.mag), date);
      const side = ids.has(star.id) ? twinkle.figure : twinkle.decoy;
      side[0] = (side[0] ?? 0) + (star.twinkle ? 1 : 0);
      side[1] = (side[1] ?? 0) + 1;
      if (!ids.has(star.id))
        assert.ok(figureMags.has(star.mag), `${date}: decoy mag`);
    }
  }
  const rate = ([on, all]: number[]) => (on ?? 0) / (all ?? 1);
  assert.ok(
    Math.abs(rate(twinkle.decoy) - 0.25) < 0.05,
    `decoy twinkle ${rate(twinkle.decoy)}`
  );
  assert.ok(
    Math.abs(rate(twinkle.figure) - 0.25) < 0.1,
    `figure twinkle ${rate(twinkle.figure)}`
  );
});

void test('30 consecutive days: no shape comes back within 14 days', () => {
  for (const [i, day] of days.entries()) {
    for (const earlier of days.slice(0, i)) {
      if (earlier.shape.id === day.shape.id) {
        assert.ok(
          daysBetween(earlier.date, day.date) >= SHAPE_COOLDOWN_DAYS,
          day.date
        );
      }
    }
  }
});

void test('every shape generates at every level', (t) => {
  let slowest = 0;
  for (const shape of SHAPES) {
    for (const level of LEVEL_LIST) {
      const start = performance.now();
      const sky = generateSky({ date: '2026-12-08', shape, level, salt: SALT });
      slowest = Math.max(slowest, performance.now() - start);
      assert.equal(sky.stars.length, LEVELS[level].stars);
    }
  }
  t.diagnostic(
    `slowest generation over 15 shapes x 4 levels: ${slowest.toFixed(0)} ms`
  );
});

void test('timing of the 30 days', (t) => {
  const ms = days.map((d) => d.ms).sort((a, b) => a - b);
  const retries = days.reduce((n, d) => n + d.sky.seedRetries, 0);
  const repairs = days.reduce((n, d) => n + d.sky.repairs, 0);
  t.diagnostic(
    `generateSky: median ${ms[15]?.toFixed(0)} ms, max ${ms[29]?.toFixed(0)} ms, ` +
      `${retries} seed retries, ${repairs} repairs over 30 days`
  );
});
