import skyBand, { colourAt, sunShare, weathered } from './skyBand';

const luma = ([r, g, b]) => r * 0.2126 + g * 0.7152 + b * 0.0722;
const sat = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);

// 24 hours from 15:00: sunset at 18:00 (180), sunrise at 06:00 (900)
const timeline = (code = 1000) => ({
  length: 1380,
  hours: Array.from({ length: 24 }, (_, i) => ({ at: i * 60, code, isDay: i < 3 || i >= 15 })),
  daylight: [{ from: 0, to: 180 }, { from: 900, to: 1380 }],
});

describe('sunShare', () => {
  it('is deep night between sunset and sunrise, full day well away from them', () => {
    expect(sunShare(timeline(), 540)).toBe(-1);
    expect(sunShare(timeline(), 1300)).toBeGreaterThan(0.9);
  });

  it('crosses the horizon at sunset', () => {
    expect(sunShare(timeline(), 170)).toBeGreaterThan(0);
    expect(sunShare(timeline(), 190)).toBeLessThan(0);
  });
});

describe('colourAt', () => {
  it('is dark at night, warm on the horizon, blue at midday', () => {
    expect(luma(colourAt(-1))).toBeLessThan(30);
    const horizon = colourAt(0);
    expect(horizon[0]).toBeGreaterThan(horizon[2]);
    const noon = colourAt(1);
    expect(noon[2]).toBeGreaterThan(noon[0]);
  });
});

describe('weathered', () => {
  it('greys and darkens a heavy sky', () => {
    const clear = weathered(colourAt(1), 1000, true);
    const heavy = weathered(colourAt(1), 1195, true);
    expect(sat(heavy)).toBeLessThan(sat(clear));
    expect(luma(heavy)).toBeLessThan(luma(clear));
  });

  it('pales a foggy day', () => {
    const fog = weathered(colourAt(1), 1135, true);
    expect(luma(fog)).toBeGreaterThan(luma(weathered(colourAt(1), 1006, true)));
  });
});

describe('skyBand', () => {
  it('samples every half hour into a gradient', () => {
    const band = skyBand(timeline());
    expect(band.stops).toHaveLength(47);
    expect(band.css).toMatch(/^linear-gradient\(90deg, rgb\(/);
    expect(band.css).toMatch(/100\.00%\)$/);
  });

  it('is nothing without a timeline', () => {
    expect(skyBand(null)).toBeNull();
  });
});
