import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import {
  addLens, hasLenses, lensEngine, parseTint, readLenses, resetLenses, setLensEngine,
  subscribeLensEngine,
} from './lenses';

const box = (left, top, width, height) => {
  const el = document.createElement('div');
  el.style.borderTopLeftRadius = '40px';
  el.getBoundingClientRect = () => ({
    left, top, width, height, right: left + width, bottom: top + height,
  });
  document.body.append(el);
  return el;
};
const frame = {
  left: 0, top: 0, right: 1000, bottom: 800,
};

afterEach(() => {
  resetLenses();
  document.body.innerHTML = '';
});

describe('lenses', () => {
  it('says whether any panel wants a lens (the sky skips reading the page without)', () => {
    expect(hasLenses()).toBe(false);
    const remove = addLens(box(0, 0, 10, 10));
    expect(hasLenses()).toBe(true);
    remove();
    expect(hasLenses()).toBe(false);
  });

  it('reads each panel relative to the canvas, radius capped at half its size', () => {
    addLens(box(10, 20, 300, 60));
    const [lens] = readLenses({ ...frame, left: 5, top: 10 });
    expect(lens).toMatchObject({
      x: 5, y: 10, w: 300, h: 60, r: 30,
    });
    expect(lens.tint).toHaveLength(4);
    expect(lens.alpha).toBe(1);
  });

  it('fades with its panel, and leaves out a transparent one', () => {
    const half = box(0, 0, 100, 100);
    half.style.opacity = '0.5';
    addLens(half);
    const none = box(0, 0, 100, 100);
    none.style.opacity = '0';
    addLens(none);
    expect(readLenses(frame).map((l) => l.alpha)).toEqual([0.5]);
  });

  it('fades with a fading box it sits in, and leaves it out once that is gone', () => {
    const half = box(0, 0, 100, 100);
    const row = document.createElement('div');
    row.style.opacity = '0.4';
    half.style.opacity = '0.5';
    row.append(half);
    document.body.append(row);
    addLens(half);
    expect(readLenses(frame)[0].alpha).toBeCloseTo(0.2);
    row.style.opacity = '0';
    expect(readLenses(frame)).toEqual([]);
  });

  it('leaves out removed, detached and off-screen panels', () => {
    const remove = addLens(box(0, 0, 100, 100));
    const gone = box(0, 0, 100, 100);
    addLens(gone);
    gone.remove();
    addLens(box(2000, 0, 100, 100));
    remove();
    expect(readLenses(frame)).toEqual([]);
  });

  it('tells subscribers when a sky that draws lenses starts or stops', () => {
    const seen = vi.fn();
    subscribeLensEngine(seen);
    setLensEngine(true);
    setLensEngine(true);
    expect(lensEngine()).toBe(true);
    setLensEngine(false);
    expect(seen).toHaveBeenCalledTimes(2);
  });
});

describe('parseTint', () => {
  it('reads rgb() and rgba() in either syntax, alpha 1 when missing', () => {
    expect(parseTint('rgba(110, 110, 110, 0.28)')).toEqual([110 / 255, 110 / 255, 110 / 255, 0.28]);
    expect(parseTint('rgb(255 255 255 / 0.45)')).toEqual([1, 1, 1, 0.45]);
    expect(parseTint('rgb(0, 0, 0)')).toEqual([0, 0, 0, 1]);
  });

  it('falls back to clear grey glass for anything else', () => {
    expect(parseTint('')).toHaveLength(4);
    expect(parseTint('color(srgb 1 1 1)')[3]).toBe(0.28);
  });
});
