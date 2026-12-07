import { describe, expect, it } from 'vitest';
import {
  SLOT, flashAt, flashInSlot, flashNow,
} from './lightning';

describe('lightning schedule', () => {
  it('is the same storm for the same seed', () => {
    for (let k = 0; k < 40; k += 1) {
      expect(flashInSlot(k, 42, 0.8)).toEqual(flashInSlot(k, 42, 0.8));
    }
  });

  it('flashes more often in a stronger storm', () => {
    const count = (storm) => Array.from({ length: 400 }, (_, k) => flashInSlot(k, 7, storm))
      .filter(Boolean).length;
    expect(count(1)).toBeGreaterThan(count(0.2));
    // (every ~2.5 s at the strongest)
    expect((400 * SLOT) / count(1)).toBeLessThan(3.2);
  });

  it('finds the flash showing at a moment', () => {
    const f = Array.from({ length: 50 }, (_, k) => flashInSlot(k, 3, 1)).find(Boolean);
    expect(flashNow(f.start + 0.05, 3, 1)).toEqual(f);
  });

  it('runs leader, return stroke, then dies away', () => {
    const f = {
      k: 0,
      start: 0,
      ground: true,
      glowUp: 0.1,
      leader: 0.06,
      strokes: [0, 0.07],
      a: 0,
      b: 0,
      c: 0,
      shape: 1,
    };
    const lead = flashAt(f, 0.13);
    expect(lead.leader).toBeGreaterThan(0);
    expect(lead.leader).toBeLessThan(1);
    expect(lead.main).toBeLessThan(0.3);
    const stroke = flashAt(f, 0.161);
    expect(stroke.leader).toBe(1);
    expect(stroke.main).toBeGreaterThan(0.9);
    expect(flashAt(f, 1.5).sky).toBeLessThan(0.01);
  });

  it('keeps cloud flashes boltless, and never strobes the sky with reduced motion', () => {
    const f = {
      k: 0,
      start: 0,
      ground: false,
      glowUp: 0.1,
      leader: 0.06,
      strokes: [0, 0.05, 0.1],
      a: 0,
      b: 0,
      c: 0,
      shape: 1,
    };
    expect(flashAt(f, 0.15).main).toBe(0);
    // with reduced motion the swell only falls after its peak
    let prev = Infinity;
    for (let s = 0.12; s < 1; s += 0.01) {
      const v = flashAt(f, s, true).sky;
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
  });
});
