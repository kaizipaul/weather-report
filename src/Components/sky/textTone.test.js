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
