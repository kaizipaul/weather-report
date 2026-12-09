import scrubSky, {
  altY, arcY, coverOf, curveAt, gapFor, moonLitPath, moonMirrored, skyAt, sunArcs,
  trackPath, umbraPath,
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

test('until the real paths arrive, the sun rides an estimated arc between sunrise and sunset', () => {
  const sky = scrubSky(mild, { sunrise: '07:52', sunset: '15:51' });
  expect(sky.sunPath).toMatch(/^M/);
  expect(skyAt(sky, 60).sun).toBeNull();
  const noon = skyAt(sky, 14 * 60 + 52 + 240);
  expect(noon.sun.y).toBeLessThan(altY(0));
  expect(skyAt(sky, 14 * 60 + 52 + 60).sun.y).toBeGreaterThan(noon.sun.y);
});

test('a moon all but new is drawn dark', () => {
  expect(moonPhase((T0 + 1380 * 30) * 1000)).toBeGreaterThan(0.95);
  const sky = scrubSky(mild, { sunrise: '07:52', sunset: '15:51' });
  const up = [...Array(24).keys()].map((h) => skyAt(sky, h * 60).moon).find(Boolean);
  expect(up.dark).toBe(true);
});

describe('the real paths', () => {
  const n = 23 * 12 + 1;
  // the sun up from 07:00 to 16:00 (minutes 840 to 1380), peaking at 20°;
  // the moon up the first five hours at 40°
  const sun = Array.from({ length: n }, (_, k) => {
    const m = k * 5;
    return m >= 840 && m <= 1380 ? 20 * Math.sin((Math.PI * (m - 840)) / 540) : -20;
  });
  const moon = Array.from({ length: n }, (_, k) => (k * 5 <= 300 ? 40 : -30));
  const track = {
    step: 5, sun, moon, moonPhase: 0.3, moonLit: 0.4,
  };

  test("each body's day reaches near the top, a low one a little less near", () => {
    expect(altY(20, 20)).toBeGreaterThan(altY(60, 60));
    expect(altY(20, 20)).toBeLessThan(45);
    expect(altY(0, 20)).toBe(altY(0));
  });

  test('a path breaks where its body is down', () => {
    expect(trackPath([-10, 5, 10, 5, -10, -10, 5], 5).match(/M/g)).toHaveLength(2);
  });

  test('the sun and moon are where they are at the scrubbed minute', () => {
    const sky = scrubSky(mild, { track, lat: 51 });
    const night = skyAt(sky, 60, 51);
    expect(night.sun).toBeNull();
    expect(night.moon).toMatchObject({
      phase: 0.3, lit: 0.4, dark: false, day: false, south: false,
    });
    const midday = skyAt(sky, 1110, 51);
    expect(midday.moon).toBeNull();
    expect(midday.sun.y).toBeCloseTo(altY(20, 20));
    expect(skyAt(sky, 900, 51).sun.y).toBeGreaterThan(midday.sun.y);
    expect(skyAt(sky, 60, -33).moon.south).toBe(true);
  });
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

  // a track with the sun and moon both up, and the moon crossing the sun
  // from its west at 17:00 to its east at 19:00 (minutes 1020 to 1140)
  const n = 23 * 12 + 1;
  const track = {
    step: 5,
    sun: Array(n).fill(30),
    moon: Array(n).fill(30),
    beside: Array.from({ length: n }, (_, k) => [(k * 5 - 1080) / 30, 0]),
    moonPhase: 0.5,
    moonLit: 1,
  };
  const withTrack = { ...opts, track };

  test('a partial solar eclipse bites the sun as you scrub, and dims the sky a little', () => {
    const sky = scrubSky(mild, { ...withTrack, eclipses: [solar('partial', 0.5)] });
    expect(sky.eclipses).toHaveLength(1);
    expect(skyAt(sky, 1000).sun.eclipse).toBeNull();
    const coming = skyAt(sky, 1060).sun;
    expect(coming.eclipse).toMatchObject({ kind: 'partial', size: 1 });
    expect(coming.eclipse.dx).toBeLessThan(0);
    // scaled to the eclipse's own cover at the peak (where this track has none left)
    expect(coming.eclipse.cover).toBeCloseTo(coverOf(2 / 3) * 0.5, 3);
    expect(skyAt(sky, 1100).sun.eclipse.dx).toBeGreaterThan(0);
    // the moon in front of the sun is drawn as part of it
    expect(skyAt(sky, 1060).moon).toBeNull();
    expect(skyAt(sky, 900).moon).not.toBeNull();
    expect(sky.dim).toMatch(/^linear-gradient/);
    const darkest = Math.max(...[...sky.dim.matchAll(/\/ ([\d.]+)\)/g)].map((m) => Number(m[1])));
    expect(darkest).toBeGreaterThan(0.15);
    expect(darkest).toBeLessThan(0.3);
  });

  test('near its peak the crescent is drawn no thinner than one that still shows', () => {
    const sky = scrubSky(mild, { ...withTrack, eclipses: [solar('partial', 0.97)] });
    const { eclipse } = skyAt(sky, 1080).sun;
    expect(coverOf(Math.hypot(eclipse.dx, eclipse.dy))).toBeCloseTo(0.8, 3);
    expect(eclipse.cover).toBeCloseTo(0.97);
  });

  test('a total one is black in its corona only through totality, and a short dusk with stars', () => {
    const plain = scrubSky(mild, withTrack);
    const total = {
      ...solar('total', 1), centralBegin: at(1079), centralEnd: at(1081),
    };
    const sky = scrubSky(mild, { ...withTrack, eclipses: [total] });
    expect(skyAt(sky, 1080).sun.eclipse).toMatchObject({ kind: 'total', cover: 1 });
    expect(skyAt(sky, 1075).sun.eclipse.kind).toBe('partial');
    expect(sky.dim).toContain('/ 0.800)');
    expect(sky.stars.length).toBe(plain.stars.length + 6);
  });

  test('an annular one leaves a ring', () => {
    const annular = {
      ...solar('annular', 0.85), centralBegin: at(1078), centralEnd: at(1082),
    };
    const sky = scrubSky(mild, { ...withTrack, eclipses: [annular] });
    expect(skyAt(sky, 1080).sun.eclipse).toMatchObject({ kind: 'annular', cover: 0.85 });
    expect(skyAt(sky, 1080).sun.eclipse.size).toBeLessThan(1);
  });

  test("Earth's shadow crosses the moon, east side first, all copper at totality", () => {
    const partial = scrubSky(mild, { ...withTrack, eclipses: [lunar('partial', 0.6)] });
    expect(skyAt(partial, 400).moon.eclipse).toBeNull();
    const early = skyAt(partial, 450).moon.eclipse;
    const peak = skyAt(partial, 480).moon.eclipse;
    expect(early).toMatchObject({ kind: 'partial', turn: 180 });
    expect(early.cover).toBeLessThan(peak.cover);
    expect(peak.cover).toBeCloseTo(0.6, 3);
    expect(skyAt(partial, 510).moon.eclipse.turn).toBe(0);
    expect(partial.dim).toBe('');
    const total = scrubSky(mild, {
      ...withTrack,
      eclipses: [{ ...lunar('total', 1), centralBegin: at(460), centralEnd: at(500) }],
    });
    expect(skyAt(total, 480).moon.eclipse).toEqual({ kind: 'total', umbra: null, cover: 1 });
    expect(skyAt(total, 440).moon.eclipse.kind).toBe('partial');
  });

  test('eclipses outside the window are left out', () => {
    const late = { ...solar('total', 1), peak: at(30 * 60) };
    expect(scrubSky(mild, { ...opts, eclipses: [late] }).eclipses).toEqual([]);
  });
});
