import { describe, expect, it } from 'vitest';
import { CLOUD_TIERS, cloudDefines } from './createClouds';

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
