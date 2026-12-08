import { describe, expect, it } from 'vitest';
import { thunderDelay, thunderFor } from './thunder';

describe('thunder', () => {
  it('arrives about three seconds per kilometre after the flash', () => {
    expect(thunderDelay(3)).toBeCloseTo(8.75, 1);
  });

  it('cracks close by, rumbles low and soft far off, and is not heard past ~22 km', () => {
    const near = thunderFor(1);
    const far = thunderFor(15);
    expect(near.crack).toBeGreaterThan(0.5);
    expect(far.crack).toBe(0);
    expect(far.cutoff).toBeLessThan(near.cutoff);
    expect(far.gain).toBeLessThan(near.gain);
    expect(far.length).toBeGreaterThan(near.length);
    expect(thunderFor(30)).toBeNull();
  });

  it('is softer and later from inside the cloud', () => {
    expect(thunderFor(4, true).gain).toBeLessThan(thunderFor(4).gain);
    expect(thunderFor(4, true).delay).toBeGreaterThan(thunderFor(4).delay);
  });
});
