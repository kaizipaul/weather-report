import { describe, expect, it } from 'vitest';
import {
  moonDistance, moonFacts, moonLibration, moonRiseSet, nextPhase,
} from './moonFacts';

const DEG = 180 / Math.PI;
const HOUR = 3600000;
const DAY = 24 * HOUR;
const DAR = { lat: -6.7745, lon: 39.284, utcOffset: 180 };
const days = (from, n) => Array.from({ length: n }, (_, i) => from + i * DAY);

describe('moonDistance', () => {
  it('stays between perigee and apogee over a year', () => {
    const kms = days(Date.UTC(2026, 0, 1), 365).map(moonDistance);
    expect(Math.min(...kms)).toBeGreaterThan(355000);
    expect(Math.min(...kms)).toBeLessThan(359000);
    expect(Math.max(...kms)).toBeGreaterThan(404000);
    expect(Math.max(...kms)).toBeLessThan(408000);
  });
});

describe('moonLibration', () => {
  it('wobbles about ±7.9° east-west and ±6.7° north-south', () => {
    const lib = days(Date.UTC(2026, 0, 1), 365).map(moonLibration);
    const ls = lib.map((x) => Math.abs(x.l * DEG));
    const bs = lib.map((x) => Math.abs(x.b * DEG));
    expect(Math.max(...ls)).toBeGreaterThan(7);
    expect(Math.max(...ls)).toBeLessThan(8.3);
    expect(Math.max(...bs)).toBeGreaterThan(6);
    expect(Math.max(...bs)).toBeLessThan(7);
  });
});

describe('nextPhase', () => {
  it('finds the full moon of the March 2025 eclipse', () => {
    const at = nextPhase(Date.UTC(2025, 2, 10), 0.5);
    expect(Math.abs(at - Date.UTC(2025, 2, 14, 6, 55))).toBeLessThan(2 * HOUR);
  });

  it('finds the new moon of the April 2024 eclipse', () => {
    const at = nextPhase(Date.UTC(2024, 3, 1), 0);
    expect(Math.abs(at - Date.UTC(2024, 3, 8, 18, 21))).toBeLessThan(2 * HOUR);
  });

  it('looks forward only', () => {
    const from = Date.UTC(2025, 2, 15);
    expect(nextPhase(from, 0.5) - from).toBeGreaterThan(25 * DAY);
  });
});

describe('moonRiseSet', () => {
  it('raises the full moon at about sunset', () => {
    // Dar es Salaam, 14 March 2025: full moon, sunset about 18:30
    const from = Date.UTC(2025, 2, 14) - 3 * HOUR;
    const { rise } = moonRiseSet({ from, ...DAR });
    const local = (rise - from) / HOUR;
    expect(local).toBeGreaterThan(17.5);
    expect(local).toBeLessThan(19.5);
  });

  it('misses a rising about once a month', () => {
    const from = Date.UTC(2026, 11, 1) - 3 * HOUR;
    const missed = days(from, 30).filter((d) => moonRiseSet({ from: d, ...DAR }).rise === null);
    expect(missed.length).toBeGreaterThanOrEqual(1);
    expect(missed.length).toBeLessThanOrEqual(2);
  });
});

describe('moonFacts', () => {
  it('tells tonight in Dar es Salaam, 12 December 2026', () => {
    const f = moonFacts({ ms: Date.UTC(2026, 11, 12, 18), ...DAR });
    expect(f.name).toBe('Waxing crescent');
    expect(f.lit).toBeGreaterThan(0.05);
    expect(f.lit).toBeLessThan(0.15);
    expect(f.rise).toBeLessThan(f.set);
    // the Christmas Eve full moon is the year's closest
    expect(new Date(f.nextFull + 3 * HOUR).getUTCDate()).toBe(24);
    expect(f.superFull).toBe(true);
    expect(f.supermoon).toBe(false);
    expect(f.orientation.north).toHaveLength(2);
  });
});
