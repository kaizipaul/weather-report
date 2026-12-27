import { describe, expect, it } from 'vitest';
import { foldAt } from './useHeroFold';

const SIZE = { restY: 56, nameWidth: 80, room: 358 };

describe('foldAt', () => {
  it('leaves the hero whole at the top', () => {
    expect(foldAt(0, SIZE)).toMatchObject({
      nameY: 56, nameScale: 1, hiLo: 1, words: 1, temp: 1, tempY: 0, tempScale: 1, line: 0,
    });
  });

  it('carries the name up with the page, then holds it in the header', () => {
    expect(foldAt(20, SIZE).nameY).toBe(36);
    expect(foldAt(200, SIZE).nameY).toBe(foldAt(2000, SIZE).nameY);
  });

  it('ends with only the name and the small line', () => {
    expect(foldAt(400, SIZE)).toMatchObject({
      hiLo: 0, words: 0, temp: 0, line: 1,
    });
  });

  it('never shows the condition in both places at once', () => {
    for (let y = 0; y < 300; y += 1) {
      const at = foldAt(y, SIZE);
      expect(Math.min(at.words, at.line)).toBe(0);
    }
  });

  it('only fades the temperature with reduced motion, before the header cuts it', () => {
    expect(foldAt(20, { ...SIZE, still: true })).toMatchObject({ tempY: 0, tempScale: 1 });
    expect(foldAt(40, { ...SIZE, still: true }).temp).toBe(0);
  });

  it('follows the page when pulled down past the top', () => {
    expect(foldAt(-30, SIZE)).toMatchObject({ nameY: 86, tempY: 0, nameScale: 1 });
  });

  it('shrinks a long name clear of the buttons', () => {
    const long = { ...SIZE, nameWidth: 420 };
    expect(420 * foldAt(0, long).nameScale).toBeLessThanOrEqual(358);
    expect(420 * foldAt(300, long).nameScale).toBeLessThanOrEqual(358 - 90);
  });
});
