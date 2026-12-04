import { dewPoint, glassFog } from './glassFog';

describe('glassFog', () => {
  it('works out the dew point from humidity', () => {
    expect(dewPoint(20, 100)).toBeCloseTo(20, 1);
    expect(dewPoint(20, 50)).toBeCloseTo(9.3, 0);
  });

  it('a cold, saturated day fogs the glass heavily', () => {
    expect(glassFog({ tempC: 8, dewC: 7.5 })).toBeGreaterThan(0.9);
  });

  it('a warm, humid tropical day fogs it moderately', () => {
    const f = glassFog({ tempC: 30, dewC: 27 });
    expect(f).toBeGreaterThan(0.35);
    expect(f).toBeLessThan(0.6);
  });

  it('dry air leaves it nearly clear', () => {
    expect(glassFog({ tempC: 35, humidity: 20 })).toBeLessThan(0.15);
  });

  it('falls back to humidity, and gives nothing without data', () => {
    expect(glassFog({ tempC: 10, humidity: 98 })).toBeGreaterThan(0.85);
    expect(glassFog({})).toBeNull();
    expect(glassFog({ tempC: 10 })).toBeNull();
  });
});
