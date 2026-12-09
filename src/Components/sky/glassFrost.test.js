import glassFrost, {
  easeFrost, frostPace, frostStyle, glassTemp,
} from './glassFrost';

describe('glassTemp', () => {
  it('runs colder than the air under a clear, still night sky', () => {
    expect(glassTemp({
      tempC: 2, windKph: 0, cover: 0, isDay: false,
    })).toBeCloseTo(-1.5);
  });

  it('keeps to the air in wind or under cloud', () => {
    expect(glassTemp({
      tempC: 2, windKph: 30, cover: 0, isDay: false,
    })).toBeCloseTo(2);
    expect(glassTemp({
      tempC: 2, windKph: 0, cover: 1, isDay: false,
    })).toBeCloseTo(2);
  });
});

describe('glassFrost', () => {
  it('leaves warm glass clear', () => {
    expect(glassFrost({ tempC: 8, dewC: 7 })).toBe(0);
  });

  it('frosts a clear, calm, damp night just above freezing', () => {
    const night = glassFrost({
      tempC: 1, dewC: 0, windKph: 2, cover: 0.05, isDay: false,
    });
    const cloudy = glassFrost({
      tempC: 1, dewC: 0, windKph: 2, cover: 1, isDay: false,
    });
    expect(night).toBeGreaterThan(0.4);
    expect(cloudy).toBeLessThan(night);
  });

  it('frosts heavily in a damp hard frost, and some even in dry deep cold', () => {
    expect(glassFrost({ tempC: -8, dewC: -9 })).toBeGreaterThan(0.9);
    expect(glassFrost({ tempC: -20, humidity: 30 })).toBeGreaterThan(0.6);
  });

  it('gives nothing without data', () => {
    expect(glassFrost({})).toBeNull();
    expect(glassFrost({ tempC: -3 })).toBeNull();
  });
});

describe('frostPace', () => {
  it('creeps in faster in a damp hard frost than a dry, marginal one', () => {
    const hard = frostPace({ tempC: -8, dewC: -9 });
    const marginal = frostPace({ tempC: 0.5, humidity: 60 });
    expect(hard).toBeLessThan(marginal);
    expect(hard).toBeGreaterThanOrEqual(8);
    expect(hard).toBeLessThanOrEqual(12);
    expect(marginal).toBeLessThanOrEqual(40);
  });
});

describe('frostStyle', () => {
  it('is lace on a mild snowy day and starbursts in extreme cold', () => {
    expect(frostStyle({ tempC: -2 })).toBe(0);
    expect(frostStyle({ tempC: -27 })).toBe(1);
    expect(frostStyle({ tempC: -14 })).toBeGreaterThan(0.3);
    expect(frostStyle({ tempC: -14 })).toBeLessThan(0.7);
  });
});

describe('easeFrost', () => {
  const run = (from, target, seconds, pace = 30) => {
    let v = from;
    for (let t = 0; t < seconds; t += 1 / 60) v = easeFrost(v, target, 1 / 60, pace);
    return v;
  };

  test('thaws off within seconds in warm air, to nothing', () => {
    expect(run(1, 0, 5)).toBeLessThan(0.2);
    expect(run(1, 0, 20)).toBe(0);
  });

  test('thins slowly under the sun, and creeps in at the air\'s pace', () => {
    expect(run(1, 0.5, 5)).toBeGreaterThan(0.75);
    expect(run(0, 1, 10, 10)).toBeGreaterThan(0.6);
    expect(run(0, 1, 10, 10)).toBeLessThan(0.7);
  });

  test('a settled sky shows it as it stands', () => {
    expect(easeFrost(1, 0, 0.016, 30, true)).toBe(0);
  });
});
