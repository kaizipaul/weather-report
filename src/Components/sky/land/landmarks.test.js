import { describe, expect, it } from 'vitest';
import {
  landmarkById, landmarkFor, skylineData, snowLine,
} from './landmarks';

describe('landmarks', () => {
  it('finds Kilimanjaro from Moshi, Dar es Salaam\'s beach, and nothing elsewhere', () => {
    expect(landmarkFor(-3.35, 37.34)?.id).toBe('kilimanjaro');
    expect(landmarkFor(-6.8, 39.28)?.id).toBe('dar-es-salaam');
    expect(landmarkFor(-1.29, 36.82)).toBeNull();
  });

  it('unpacks the baked skyline, Kibo highest near due north', () => {
    const s = skylineData(landmarkById('kilimanjaro'));
    let best = 0;
    for (let i = 1; i < s.n; i += 1) if (s.data[i * 4] > s.data[best * 4]) best = i;
    const bearing = s.first + best * s.step;
    expect(bearing).toBeGreaterThan(-5);
    expect(bearing).toBeLessThan(12);
    expect(s.data[best * 4 + 2]).toBeGreaterThan(5.7);
  });

  it('puts the snow line between the moorland and the summit', () => {
    expect(snowLine(25, 900)).toBeGreaterThanOrEqual(4700);
    expect(snowLine(25, 900)).toBeLessThanOrEqual(5700);
    expect(snowLine(10, 900)).toBe(4700);
    expect(snowLine(NaN, 900)).toBe(5000);
  });
});
