import { describe, expect, it } from 'vitest';
import {
  CLOUD_TIERS, COLUMN_MAP, INTERLEAVE, SUN_MAP, SUN_MAP_BANDS, cloudDefines,
} from './createClouds';

describe('cloud tiers', () => {
  it('gives lite lighter inner loops, and mid and high the shader\'s own', () => {
    const lite = cloudDefines(CLOUD_TIERS.lite);
    expect(lite.LIGHT_STEPS).toBeLessThan(6);
    expect(lite.FINE_STEPS).toBeLessThan(16);
    expect(lite.FOG_STEPS).toBeLessThan(16);
    expect(cloudDefines(CLOUD_TIERS.mid)).toEqual({});
    expect(cloudDefines(CLOUD_TIERS.high)).toEqual({});
  });

  it('keeps the light march reaching as far toward the sun (~4 km)', () => {
    const [n, first, grow] = CLOUD_TIERS.lite.light;
    const reach = (first * (grow ** n - 1)) / (grow - 1);
    expect(reach).toBeGreaterThan(3.6);
    expect(reach).toBeLessThan(4.4);
  });
});

describe('the clouds\' shadow map', () => {
  it('splits into whole bands of rows on every tier', () => {
    [SUN_MAP.bands, ...Object.values(SUN_MAP_BANDS)].forEach((bands) => {
      expect(Number.isInteger(SUN_MAP.n / bands)).toBe(true);
    });
  });

  it('covers the fog march (40 km) in texels under 100 m', () => {
    expect(SUN_MAP.r).toBeGreaterThanOrEqual(40);
    expect((2 * SUN_MAP.r * 1000) / SUN_MAP.n).toBeLessThan(100);
  });
});

describe('the weather map', () => {
  it('reaches as far as the march goes (150 km to the layer, 70 more through it)', () => {
    expect(COLUMN_MAP.r).toBeGreaterThanOrEqual(220);
  });

  it('splits into whole bands of rows', () => {
    expect(Number.isInteger(COLUMN_MAP.n / COLUMN_MAP.bands)).toBe(true);
  });
});

describe('the interleaved march', () => {
  it('visits each pixel of a 2 × 2 block once in four frames', () => {
    const seen = new Set(INTERLEAVE.map(([x, y]) => `${x},${y}`));
    expect(seen).toEqual(new Set(['0,0', '0,1', '1,0', '1,1']));
  });
});
