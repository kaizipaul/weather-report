import { describe, expect, it } from 'vitest';
import { drawMoon } from './drawMoon';

const N = 32;
const draw = (opts) => drawMoon(new Uint8ClampedArray(N * N * 4), N, opts);
// brightness at a point (-1..1 across, -1..1 up)
const at = (img, x, y) => {
  const px = Math.round(((x + 1) / 2) * (N - 1));
  const py = Math.round(((1 - y) / 2) * (N - 1));
  return img[(py * N + px) * 4];
};
const alpha = (img, x, y) => img[(Math.round(((1 - y) / 2) * (N - 1)) * N
  + Math.round(((x + 1) / 2) * (N - 1))) * 4 + 3];

// a map of stripes: dark west of longitude 0, bright east of it
const stripes = () => {
  const width = 64;
  const height = 32;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const v = (i % width) >= width / 2 ? 230 : 40;
    data.set([v, v, v, 255], i * 4);
  }
  return { data, width, height };
};

describe('drawMoon', () => {
  it('is a disc: clear outside, opaque inside', () => {
    const img = draw({ phase: 0.5 });
    expect(alpha(img, 0, 0)).toBe(255);
    expect(alpha(img, 0.98, 0.98)).toBe(0);
  });

  it('lights the full moon and leaves the new moon to earthshine', () => {
    const full = draw({ phase: 0.5 });
    const dark = draw({ phase: 0 });
    expect(at(full, 0, 0)).toBeGreaterThan(100);
    expect(at(dark, 0, 0)).toBeLessThan(at(full, 0, 0) * 0.6);
    expect(at(dark, 0, 0)).toBeGreaterThan(0);
  });

  it('lights a waxing crescent on its east limb, turned with its north', () => {
    const up = draw({ phase: 0.12 });
    expect(at(up, 0.93, 0)).toBeGreaterThan(at(up, -0.93, 0) * 1.5);
    // upside down (south of the equator): the lit limb swaps sides
    const down = draw({ phase: 0.12, north: Math.PI });
    expect(at(down, -0.93, 0)).toBeGreaterThan(at(down, 0.93, 0) * 1.5);
    // waning: the west limb
    const waning = draw({ phase: 0.88 });
    expect(at(waning, -0.93, 0)).toBeGreaterThan(at(waning, 0.93, 0) * 1.5);
  });

  it('wobbles the face with the libration', () => {
    const tex = stripes();
    const still = draw({ phase: 0.5, tex });
    const turned = draw({ phase: 0.5, tex, l: -0.14 });
    // the boundary at longitude 0 sits at the centre, then moves east
    expect(at(still, 0.12, 0)).toBeGreaterThan(at(still, -0.12, 0));
    expect(at(turned, 0.08, 0)).toBeLessThan(at(still, 0.08, 0));
  });
});
