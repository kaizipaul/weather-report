import { lakeIce } from './lakeIce';

describe('lakeIce', () => {
  it('freezes in a cold winter, not in a cold snap in summer', () => {
    expect(lakeIce({ tempC: -10, lat: 62, day: 25 })).toBeGreaterThan(0.9);
    expect(lakeIce({ tempC: -2, lat: 62, day: 200 })).toBe(0);
  });
  it('stays open above freezing, and with no temperature', () => {
    expect(lakeIce({ tempC: 4, lat: 62, day: 25 })).toBe(0);
    expect(lakeIce({ tempC: undefined, lat: 62, day: 25 })).toBe(0);
  });
  it('turns the seasons round in the south', () => {
    expect(lakeIce({ tempC: -10, lat: -50, day: 200 })).toBeGreaterThan(0.9);
    expect(lakeIce({ tempC: -6, lat: -50, day: 20 })).toBe(0);
  });
  it('freezes in a hard frost whatever the season', () => {
    expect(lakeIce({ tempC: -25, lat: 62, day: 120 })).toBe(1);
  });
});
