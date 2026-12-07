import floraFor, { leafYear } from './flora';

describe('floraFor', () => {
  it('dresses the north in conifers, the Mediterranean in maquis, the tropics in savanna', () => {
    expect(floraFor({ lat: 64, day: 180 }).conifer).toBeGreaterThan(0.7);
    expect(floraFor({ lat: 52, day: 180 }).conifer).toBeLessThan(0.3);
    expect(floraFor({ lat: 40, day: 180 }).med).toBeGreaterThan(0.9);
    expect(floraFor({ lat: -2, day: 180 }).savanna).toBe(1);
  });

  it('turns the broadleaves in autumn and leaves them bare in winter', () => {
    expect(leafYear(180)).toEqual({ turn: 0, bare: 0 });
    expect(leafYear(285).turn).toBeGreaterThan(0.8);
    expect(leafYear(285).bare).toBe(0);
    expect(leafYear(20).bare).toBe(1);
    expect(leafYear(140).bare).toBe(0);
  });

  it('keeps the south half a year on', () => {
    expect(floraFor({ lat: -50, day: 105 }).turn).toBeGreaterThan(0.8);
  });

  it('has no autumn in the tropics', () => {
    const f = floraFor({ lat: 5, day: 285 });
    expect(f.turn).toBe(0);
    expect(f.bare).toBe(0);
  });

  it('follows a debug look whatever the latitude', () => {
    const f = floraFor({ lat: 5, day: 180, look: 'boreal' });
    expect(f.conifer).toBe(0.75);
    expect(f.savanna).toBe(0);
  });
  it('brings autumn earlier and spring later in the north', () => {
    const n = floraFor({ lat: 62, day: 300 });
    const s = floraFor({ lat: 50, day: 300 });
    expect(n.bare).toBeGreaterThan(0.8);
    expect(s.bare).toBeLessThan(0.1);
    expect(floraFor({ lat: 62, day: 130 }).bare).toBeGreaterThan(0.5);
  });
  it('turns the larches gold after the birches', () => {
    const f = floraFor({ lat: 62, day: 262 });
    expect(f.larchTurn).toBeLessThan(f.turn);
    expect(floraFor({ lat: 62, day: 308 }).larchBare).toBeGreaterThan(0.5);
    expect(floraFor({ lat: 62, day: 200 }).larchTurn).toBe(0);
  });
});
