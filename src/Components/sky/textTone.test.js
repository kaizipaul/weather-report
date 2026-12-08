import { contrast, nextTone, toneContrast } from './textTone';

describe('textTone', () => {
  it('uses dark text on a bright sky and light text on a dark one', () => {
    expect(nextTone(0.5)).toBe('light');
    expect(nextTone(0.02)).toBe('dark');
  });

  it('holds its tone near the crossover', () => {
    expect(nextTone(0.19, 'dark')).toBe('dark');
    expect(nextTone(0.17, 'light')).toBe('light');
    expect(nextTone(0.25, 'dark')).toBe('light');
  });

  it('never picks the worse of the two colours by much', () => {
    [0.01, 0.1, 0.18, 0.3, 0.8].forEach((lum) => {
      const tone = nextTone(lum);
      const other = tone === 'light' ? 'dark' : 'light';
      expect(toneContrast(lum, tone)).toBeGreaterThanOrEqual(toneContrast(lum, other) * 0.95);
    });
  });

  it('computes WCAG contrast', () => {
    expect(contrast(1, 0)).toBeCloseTo(21);
  });
});

describe('the glass tint', () => {
  // eslint-disable-next-line global-require
  const { tintFor, tintMoved, tintCss } = require('./textTone');

  test('keeps the sky\'s hue at a fixed lightness, with a capped saturation', () => {
    const blue = tintFor([70, 110, 180]);
    expect(blue.h).toBeGreaterThan(200);
    expect(blue.h).toBeLessThan(230);
    expect(blue.l).toBe(55);
    const sunset = tintFor([255, 120, 20]);
    expect(sunset.s).toBe(55);
    expect(tintFor([128, 128, 128])).toEqual({ h: 0, s: 0, l: 55 });
    expect(tintCss(blue)).toMatch(/^hsl\(\d+ \d+% 55%\)$/);
  });

  test('small drifts are skipped', () => {
    const a = tintFor([70, 110, 180]);
    expect(tintMoved(null, a)).toBe(true);
    expect(tintMoved(a, tintFor([72, 111, 181]))).toBe(false);
    expect(tintMoved(a, tintFor([230, 150, 90]))).toBe(true);
    // a grey sky has no hue worth following
    expect(tintMoved(tintFor([120, 120, 121]), tintFor([121, 120, 120]))).toBe(false);
  });
});

test('the glass frosts less over a bright sky, more over a dark one', () => {
  // eslint-disable-next-line global-require
  const { frostFor } = require('./textTone');
  expect(frostFor(0.6)).toBe(16);
  expect(frostFor(0.01)).toBe(26);
  const mid = frostFor(0.08);
  expect(mid).toBeGreaterThan(16);
  expect(mid).toBeLessThan(26);
});
