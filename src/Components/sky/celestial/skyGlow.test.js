import { describe, expect, it } from 'vitest';
import { milkyWayThrough, skyGlow } from './skyGlow';

const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('skyGlow', () => {
  it('keeps the city default the sky was tuned with', () => {
    expect(skyGlow().rgb).toEqual([0.8, 0.79, 0.8]);
    expect(skyGlow('city', 'mixed').amount).toBe(1);
  });

  it('changes the colour, not the brightness, with the lamps', () => {
    const base = lum(skyGlow('city', 'mixed').rgb);
    expect(lum(skyGlow('city', 'sodium').rgb)).toBeCloseTo(base, 6);
    expect(lum(skyGlow('city', 'led').rgb)).toBeCloseTo(base, 6);
    const [r, , b] = skyGlow('city', 'sodium').rgb;
    expect(r).toBeGreaterThan(b * 2);
  });

  it('dims with the setting, darkest at a dark-sky site', () => {
    const amounts = ['dark', 'rural', 'suburb', 'city'].map((l) => skyGlow(l).amount);
    expect([...amounts].sort((a, b) => a - b)).toEqual(amounts);
    expect(amounts[0]).toBeLessThan(0.05);
  });

  it('falls back to a city for an unknown setting', () => {
    expect(skyGlow('nowhere', 'gas')).toEqual(skyGlow());
  });

  it('shows the Milky Way from a dark site and little of it from a city', () => {
    expect(milkyWayThrough(skyGlow('dark').amount)).toBeGreaterThan(0.9);
    expect(milkyWayThrough(1)).toBeCloseTo(0.3, 6);
  });
});
