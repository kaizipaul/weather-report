import scrubSky, {
  arcY, curveAt, moonLitPath, moonMirrored, sunArcs,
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
