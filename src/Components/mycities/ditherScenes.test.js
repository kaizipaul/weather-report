import { drawScene, sceneFor, seeded } from './ditherScenes';

const lowestHard = (c) => {
  let lowest = -1;
  c.hard.forEach((on, i) => { if (on) lowest = Math.max(lowest, Math.floor(i / c.w)); });
  return lowest;
};

describe('dither scenes', () => {
  it('picks a scene for each kind of condition', () => {
    expect(sceneFor(1000)).toBe('clear');
    expect(sceneFor(1195)).toBe('rain');
    expect(sceneFor(1213)).toBe('snow');
    expect(sceneFor(1087)).toBe('thunder');
    expect(sceneFor(9999)).toBe('cloudy');
  });

  it('keeps rain and stars above the bottom row', () => {
    const rainy = drawScene(110, 45, { code: 1195, bottom: 30 });
    const night = drawScene(110, 45, { code: 1000, isDay: false, bottom: 30 });
    expect(lowestHard(rainy)).toBeGreaterThan(10);
    expect(lowestHard(rainy)).toBeLessThan(30);
    expect(lowestHard(night)).toBeLessThan(30);
  });

  it('draws the same stars for the same city', () => {
    const a = drawScene(110, 45, { code: 1000, isDay: false, seed: 7 });
    const b = drawScene(110, 45, { code: 1000, isDay: false, seed: 7 });
    expect(Array.from(a.hard)).toEqual(Array.from(b.hard));
    expect(seeded(1)()).not.toBe(seeded(2)());
  });
});
