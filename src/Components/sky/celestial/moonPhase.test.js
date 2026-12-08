import {
  illumination, moonPhase, moonUp, phaseName,
} from './moonPhase';

const near = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));

test('matches known new and full moons', () => {
  expect(near(moonPhase(Date.UTC(2024, 3, 8, 18, 21)), 0)).toBeLessThan(0.02);
  expect(near(moonPhase(Date.UTC(2024, 3, 23, 23, 49)), 0.5)).toBeLessThan(0.02);
  expect(near(moonPhase(Date.UTC(2026, 0, 3, 10, 3)), 0.5)).toBeLessThan(0.02);
  expect(near(moonPhase(Date.UTC(1999, 11, 22, 17, 31)), 0.5)).toBeLessThan(0.02);
});

test('lit share and names follow the phase', () => {
  expect(illumination(0)).toBeCloseTo(0);
  expect(illumination(0.5)).toBeCloseTo(1);
  expect(illumination(0.25)).toBeCloseTo(0.5);
  expect(phaseName(0.01)).toBe('New moon');
  expect(phaseName(0.5)).toBe('Full moon');
  expect(phaseName(0.3)).toBe('First quarter');
  expect(phaseName(0.15)).toBe('Waxing crescent');
});

test('the moon keeps its own hours', () => {
  // a full moon is up all night and down at noon
  expect(moonUp(0.5, 0)).toBe(1);
  expect(moonUp(0.5, 12 * 60)).toBe(0);
  // a waxing crescent hangs in the evening, a waning one before dawn
  expect(moonUp(0.15, 19 * 60)).toBe(1);
  expect(moonUp(0.15, 4 * 60)).toBe(0);
  expect(moonUp(0.85, 5 * 60)).toBe(1);
  expect(moonUp(0.85, 21 * 60)).toBe(0);
  expect(moonUp(0.5, undefined)).toBe(1);
});

test('a quarter moon gives about a tenth of the full moon\'s light', () => {
  // eslint-disable-next-line global-require
  const { moonBrightness } = require('./moonPhase');
  expect(moonBrightness(0.5)).toBeCloseTo(1, 5);
  expect(moonBrightness(0.25)).toBeGreaterThan(0.07);
  expect(moonBrightness(0.25)).toBeLessThan(0.11);
  expect(moonBrightness(0.75)).toBeCloseTo(moonBrightness(0.25), 6);
  expect(moonBrightness(0)).toBeLessThan(1e-3);
});
