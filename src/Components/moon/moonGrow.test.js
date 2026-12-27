import { describe, expect, it } from 'vitest';
import { atRest, over } from './moonGrow';

describe('over', () => {
  it('lays the box over the place, at its size', () => {
    expect(over({ left: 20, top: 40, width: 96 }, 192)).toBe('translate(20px, 40px) scale(0.5)');
  });
});

describe('atRest', () => {
  const disc = { left: 113, top: 900, width: 164 };

  it('looks ahead to where a sheet from the bottom stops', () => {
    // 700 tall on an 844 screen: at rest its top is at 144, not 800
    const sheet = {
      left: 0, top: 800, width: 390, height: 700,
    };
    expect(atRest(disc, sheet, 'bottom', 390, 844)).toEqual({ left: 113, top: 244, width: 164 });
  });

  it('and one from the right', () => {
    const sheet = {
      left: 1440, top: 0, width: 400, height: 900,
    };
    expect(atRest({ left: 1540, top: 100, width: 196 }, sheet, 'right', 1440, 900))
      .toEqual({ left: 1140, top: 100, width: 196 });
  });
});
