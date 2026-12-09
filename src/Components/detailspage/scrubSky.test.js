import scrubSky, {
  arcY, coverOf, curveAt, gapFor, moonLitPath, moonMirrored, sunArcs, umbraPath,
} from './scrubSky';
import { buildTimeline } from './timeline';
import { moonPhase } from '../sky/celestial/moonPhase';

// 24 hours from 17:00 on 8 Dec (epochs in seconds); the sun rises 07:52
// and sets 15:51 the next day
const T0 = Date.UTC(2026, 11, 8, 17) / 1000;
const day = (temps) => buildTimeline(
  temps.map((temp, i) => ({
    epoch: T0 + i * 3600, temp, code: 1000, isDay: i >= 15 && i <= 22,
  })),
  [
    { kind: 'sunrise', epoch: T0 + (14 * 60 + 52) * 60 },
    { kind: 'sunset', epoch: T0 + (22 * 60 + 51) * 60 },
  ],
  '2026-12-08 17:10',
);
const mild = day([7, 7, 8, 8, 8, 9, 9, 9, 9, 9, 9, 9, 9, 9, 10, 10, 10,
  11, 11, 11, 11, 11, 11, 10]);

test('the temperature line runs through every hour, smoothly between', () => {
  const temps = [3, 5, 4, 8];
  [0, 60, 120, 180].forEach((at, i) => expect(curveAt(temps, at)).toBeCloseTo(temps[i]));
  const half = curveAt(temps, 30);
  expect(half).toBeGreaterThan(3);
  expect(half).toBeLessThan(5.5);
});

test("the line fills the window between the day's own low and high", () => {
  const sky = scrubSky(mild, { sunrise: '07:52', sunset: '15:51' });
  expect(sky.y(7)).toBe(70);
  expect(sky.y(11)).toBe(34);
  expect(sky.low).toMatchObject({ at: 0, temp: 7 });
  expect(sky.high).toMatchObject({ at: 17 * 60, temp: 11 });
  expect(sky.zero).toBeNull();
  expect(sky.frozen).toBe(false);
});

test('a day that crosses zero gets a 0° line; one below it all day is ice', () => {
  const crossing = scrubSky(day([1, 0, -1, -3, -5, -6, -6, -5, -4, -2, 0, 1, 2, 2, 1,
    1, 1, 1, 1, 1, 1, 1, 1, 1]));
  expect(crossing.zero).toBeCloseTo(70 - (6 / 8) * 36);
  const frozen = scrubSky(day(Array.from({ length: 24 }, (_, i) => -20 - (i % 5))));
  expect(frozen.zero).toBeNull();
  expect(frozen.frozen).toBe(true);
});

test('a flat day runs through the middle, with no low or high to label', () => {
  const sky = scrubSky(day(Array(24).fill(9)));
  expect(sky.y(9)).toBe(52);
  expect(sky.low).toBeNull();
});

test('midnight is marked with the new day', () => {
  const sky = scrubSky(mild);
  expect(sky.midnight.at).toBe(7 * 60);
  expect(sky.midnight.label).toBe(new Date('2026-12-09T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }));
});

test("the sun's arc runs from its real sunrise to sunset, peaking between", () => {
  const [sun] = sunArcs(mild, '07:52', '15:51');
  expect(sun.from).toBe(14 * 60 + 52);
  expect(sun.to).toBe(22 * 60 + 51);
  expect(sun.y).toBeCloseTo(arcY(sun.from, sun.to, (sun.from + sun.to) / 2));
});

test('a day under way when the scale starts began at its sunrise', () => {
  const noon = buildTimeline(
    Array.from({ length: 24 }, (_, i) => ({
      epoch: T0 + i * 3600, temp: 10, code: 1000, isDay: i < 4,
    })),
    [{ kind: 'sunset', epoch: T0 + (3 * 60 + 51) * 60 }],
    '2026-12-08 12:05',
  );
  const [sun] = sunArcs(noon, '07:52', '15:51');
  expect(sun.from).toBe(7 * 60 + 52 - 12 * 60);
  expect(sun.to).toBe(3 * 60 + 51);
});

test('a moon all but new is drawn dark, and never touches the sun', () => {
  const sky = scrubSky(mild, { sunrise: '07:52', sunset: '15:51' });
  expect(moonPhase((T0 + 1380 * 30) * 1000)).toBeGreaterThan(0.95);
  expect(sky.moon.dark).toBe(true);
  sky.suns.forEach((s) => expect(Math.abs(sky.moon.at - s.at)).toBeGreaterThanOrEqual(45));
});

test("the moon's lit side: right while it waxes in the north, mirrored south and waning", () => {
  expect(moonMirrored({ phase: 0.2, south: false })).toBe(false);
  expect(moonMirrored({ phase: 0.8, south: false })).toBe(true);
  expect(moonMirrored({ phase: 0.2, south: true })).toBe(true);
  // a crescent's terminator bows toward its lit limb; a gibbous one away
  expect(moonLitPath(0.1, 7)).toMatch(/0 0 0 0 -7Z$/);
  expect(moonLitPath(0.4, 7)).toMatch(/0 0 1 0 -7Z$/);
});

test('stars only shine where it is night', () => {
  const sky = scrubSky(mild);
  expect(sky.stars.length).toBeGreaterThan(10);
  sky.stars.forEach((s) => expect(s.at < 14 * 60 + 27 || s.at > 22 * 60 + 76).toBe(true));
});

describe('eclipses', () => {
  const at = (minutes) => (T0 + minutes * 60) * 1000;
  const solar = (kind, cover) => ({
    body: 'sun', kind, cover, peak: at(18 * 60), begin: at(17 * 60), end: at(19 * 60),
  });
  const lunar = (kind, cover) => ({
    body: 'moon', kind, cover, peak: at(8 * 60), begin: at(7 * 60), end: at(9 * 60),
  });
  const opts = { sunrise: '07:52', sunset: '15:51' };

  test('the cover of two discs, and the distance that gives one', () => {
    expect(coverOf(0)).toBe(1);
    expect(coverOf(2)).toBe(0);
    expect(coverOf(1)).toBeCloseTo(0.391, 3);
    [0.1, 0.5, 0.91].forEach((c) => expect(coverOf(gapFor(c))).toBeCloseTo(c, 4));
    [0.3, 0.97].forEach((c) => expect(coverOf(gapFor(c, 2.7), 2.7)).toBeCloseTo(c, 4));
  });

  test("Earth's shadow is a closed shape of two arcs", () => {
    expect(umbraPath(0.5, 7)).toMatch(/^M[-\d.]+ [-\d.]+A7 7 0 [01] 1 [-\d.]+ [-\d.]+A18\.900 18\.900 0 [01] 1 [-\d.]+ [-\d.]+Z$/);
  });

  test('a partial solar eclipse puts the sun at its peak, bitten, and dims the sky a little', () => {
    const sky = scrubSky(mild, { ...opts, eclipses: [solar('partial', 0.5)] });
    expect(sky.eclipses).toHaveLength(1);
    expect(sky.suns[0]).toMatchObject({ at: 18 * 60, eclipse: { kind: 'partial', size: 1 } });
    expect(coverOf(sky.suns[0].eclipse.gap)).toBeCloseTo(0.5, 3);
    expect(sky.moon).toBeNull();
    expect(sky.dim).toMatch(/^linear-gradient/);
    const darkest = Math.max(...[...sky.dim.matchAll(/\/ ([\d.]+)\)/g)].map((m) => Number(m[1])));
    expect(darkest).toBeGreaterThan(0.15);
    expect(darkest).toBeLessThan(0.3);
  });

  test('a deep partial is drawn with a crescent that still shows', () => {
    const sky = scrubSky(mild, { ...opts, eclipses: [solar('partial', 0.97)] });
    expect(coverOf(sky.suns[0].eclipse.gap)).toBeCloseTo(0.8, 3);
  });

  test('a total one is a short dusk with stars', () => {
    const plain = scrubSky(mild, opts);
    const sky = scrubSky(mild, { ...opts, eclipses: [solar('total', 1)] });
    expect(sky.suns[0].eclipse).toMatchObject({ kind: 'total', gap: 0 });
    expect(sky.dim).toContain('/ 0.800)');
    expect(sky.stars.length).toBe(plain.stars.length + 6);
  });

  test('an annular one leaves a ring', () => {
    const sky = scrubSky(mild, { ...opts, eclipses: [solar('annular', 0.85)] });
    expect(sky.suns[0].eclipse).toMatchObject({ kind: 'annular', gap: 0 });
    expect(sky.suns[0].eclipse.size).toBeLessThan(1);
  });

  test('a lunar eclipse moves the moon to its peak, in shadow or all copper', () => {
    const partial = scrubSky(mild, { ...opts, eclipses: [lunar('partial', 0.6)] });
    expect(partial.moon).toMatchObject({ at: 8 * 60, eclipse: { kind: 'partial' } });
    expect(partial.moon.eclipse.umbra).toMatch(/^M/);
    expect(partial.dim).toBe('');
    const total = scrubSky(mild, { ...opts, eclipses: [lunar('total', 1)] });
    expect(total.moon.eclipse).toEqual({ kind: 'total', umbra: null });
  });

  test('eclipses outside the window are left out', () => {
    const late = { ...solar('total', 1), peak: at(30 * 60) };
    expect(scrubSky(mild, { ...opts, eclipses: [late] }).eclipses).toEqual([]);
  });
});
