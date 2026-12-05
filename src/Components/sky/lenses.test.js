import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import {
  addLens, lensEngine, readLenses, resetLenses, setLensEngine, subscribeLensEngine,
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
  it('reads each panel relative to the canvas, radius capped at half its size', () => {
    addLens(box(10, 20, 300, 60));
    expect(readLenses({ ...frame, left: 5, top: 10 })).toEqual([
      {
        x: 5, y: 10, w: 300, h: 60, r: 30,
      },
    ]);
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
