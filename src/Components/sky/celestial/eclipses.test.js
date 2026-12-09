import * as Astronomy from 'astronomy-engine';
import { eclipseName, eclipseShare, findEclipses } from './eclipses';

const day = (iso) => Date.parse(iso);
const H = 3600000;

describe('findEclipses', () => {
  it('finds the August 2026 solar eclipse as 91% partial in London', () => {
    const [e] = findEclipses(Astronomy, day('2026-08-12T09:00Z'), day('2026-08-13T09:00Z'), 51.5, -0.13);
    expect(e).toMatchObject({ body: 'sun', kind: 'partial' });
    expect(e.cover).toBeCloseTo(0.91, 2);
    expect(new Date(e.peak).toISOString().slice(0, 16)).toBe('2026-08-12T18:13');
    expect(eclipseName(e)).toBe('Partial solar eclipse');
    expect(eclipseShare(e)).toBe('91%');
  });

  it('and as total in Oviedo', () => {
    const [e] = findEclipses(Astronomy, day('2026-08-12T09:00Z'), day('2026-08-13T09:00Z'), 43.37, -5.83);
    expect(e).toMatchObject({ body: 'sun', kind: 'total' });
    expect(eclipseName(e)).toBe('Total solar eclipse');
  });

  it('leaves out a solar eclipse where the sun is down', () => {
    expect(findEclipses(Astronomy, day('2026-08-12T09:00Z'), day('2026-08-13T09:00Z'), -33.9, 151.2)).toEqual([]);
  });

  it('finds the partial lunar eclipse of 28 August 2026 where the moon is up', () => {
    const [e] = findEclipses(Astronomy, day('2026-08-27T20:00Z'), day('2026-08-28T20:00Z'), 51.5, -0.13);
    expect(e).toMatchObject({ body: 'moon', kind: 'partial' });
    expect(e.cover).toBeGreaterThan(0.9);
    expect(e.end - e.begin).toBeGreaterThan(3 * H);
    expect(eclipseName(e)).toBe('Partial lunar eclipse');
  });

  it('and not from the other side of the world, where it is day', () => {
    expect(findEclipses(Astronomy, day('2026-08-27T20:00Z'), day('2026-08-28T20:00Z'), 25, 120)).toEqual([]);
  });

  it('names a total lunar eclipse a blood moon', () => {
    const [e] = findEclipses(Astronomy, day('2026-03-03T00:00Z'), day('2026-03-04T00:00Z'), 40.7, -74);
    expect(e).toMatchObject({ body: 'moon', kind: 'total' });
    expect(eclipseName(e)).toBe('Blood moon');
    expect(eclipseShare(e)).toBe('total');
  });

  it('finds nothing on an ordinary day', () => {
    expect(findEclipses(Astronomy, day('2026-12-09T00:00Z'), day('2026-12-10T00:00Z'), 51.5, -0.13)).toEqual([]);
  });
});
