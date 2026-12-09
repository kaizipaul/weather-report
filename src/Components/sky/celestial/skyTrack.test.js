import * as Astronomy from 'astronomy-engine';
import { trackSky } from './skyTrack';

// London, from 09:00 UTC on 9 December 2026, for a day
const track = trackSky(Astronomy, Date.UTC(2026, 11, 9, 9), 1440, 51.5, -0.13);
const minuteOf = (k) => k * track.step;

describe('trackSky', () => {
  it('samples every five minutes', () => {
    expect(track.step).toBe(5);
    expect(track.sun).toHaveLength(289);
    expect(track.moon).toHaveLength(289);
  });

  it('has the low winter sun: up until about 15:50, no higher than 16°', () => {
    expect(Math.max(...track.sun)).toBeCloseTo(15.7, 0);
    const set = track.sun.findIndex((a, k) => k > 0 && a < 0 && track.sun[k - 1] >= 0);
    expect(minuteOf(set)).toBeGreaterThanOrEqual(405);
    expect(minuteOf(set)).toBeLessThanOrEqual(415);
  });

  it('has the new moon beside the sun, all but unlit', () => {
    expect(track.moonLit).toBeLessThan(0.03);
    const noon = 36;
    expect(Math.hypot(...track.beside[noon])).toBeLessThan(40);
  });
});
