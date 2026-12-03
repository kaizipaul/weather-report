import { illumination, moonPhase, phaseName } from './moonPhase';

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
