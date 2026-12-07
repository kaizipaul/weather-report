import { createView, SKY_ONLY_NDC } from './view';

describe('the camera', () => {
  it('puts the horizon a fifth of the way up the screen', () => {
    const v = createView();
    v.resize(1600, 900);
    const [, y] = v.toP(v.dirAtP(0.5, 0.2));
    expect(y).toBeCloseTo(0.2, 5);
    // a level direction lands a fifth of the way up
    const level = v.dirAtP(0.5, 0.2);
    expect(Math.abs(level.y)).toBeLessThan(1e-6);
  });

  it('raises the horizon just under the screen for the sky alone', () => {
    const v = createView();
    v.setHorizon(SKY_ONLY_NDC);
    v.resize(1600, 900);
    // the bottom edge of the screen looks a little above level
    expect(v.dirAtP(0.5, 0).y).toBeGreaterThan(0);
    v.setHorizon();
    v.resize(1600, 900);
    expect(v.dirAtP(0.5, 0).y).toBeLessThan(0);
  });
});
