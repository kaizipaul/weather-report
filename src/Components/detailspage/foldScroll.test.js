import { describe, expect, it } from 'vitest';
import { cutAt, outlineAt } from './usePinnedTitles';
import { settleTo } from './useFoldSnap';

describe('cutAt', () => {
  const CARD = {
    height: 200, titleEnd: 34, titleHeight: 20, foot: 14,
  };

  it('leaves a card alone until it reaches the header, and once it has gone', () => {
    expect(cutAt({ ...CARD, past: 0 })).toBe(0);
    expect(cutAt({ ...CARD, past: -50 })).toBe(0);
    expect(cutAt({ ...CARD, past: 200 })).toBe(0);
  });

  it('cuts just below the pinned title', () => {
    expect(cutAt({ ...CARD, past: 60 })).toBe(34 + 60 + 4);
  });

  it('stops with the title at the end of the card', () => {
    // the title can go 200 - 14 - 20 - 14 = 152 px down, no further
    expect(cutAt({ ...CARD, past: 190 })).toBe(34 + 152 + 4);
  });
});

describe('outlineAt', () => {
  const CARD = { width: 100, height: 200, radius: 16 };

  it('leaves a whole card whole', () => {
    expect(outlineAt({ ...CARD, past: 0 })).toBe('');
    expect(outlineAt({ ...CARD, past: 200 })).toBe('');
  });

  it('starts round at the cut, and never rounder than what is left', () => {
    expect(outlineAt({ ...CARD, past: 50 })).toMatch(/^path\("M0 66A16 16 0 0 1 16 50H84A16 16/);
    expect(outlineAt({ ...CARD, past: 195 })).toMatch(/^path\("M0 200A5 5/);
  });
});

describe('settleTo', () => {
  it('opens or shuts, whichever is nearer', () => {
    expect(settleTo(60, 250, 2000)).toBe(0);
    expect(settleTo(190, 250, 2000)).toBe(250);
  });

  it('stays put at either end and past the fold', () => {
    expect(settleTo(0, 250, 2000)).toBeNull();
    expect(settleTo(249, 250, 2000)).toBeNull();
    expect(settleTo(700, 250, 2000)).toBeNull();
  });

  it('stays put when the page is too short to fold', () => {
    expect(settleTo(60, 250, 100)).toBeNull();
  });
});
