import grassWindFor from './grassWind';

describe('grassWindFor', () => {
  it('leaves a calm field still', () => {
    expect(grassWindFor({ mean: 0.3, gust: 0.5 }, 1).strength).toBe(0);
  });

  it('stirs it faintly in a light breeze, fully in a gale', () => {
    const breeze = grassWindFor({ mean: 2.5, gust: 3.5 }, 1).strength;
    expect(breeze).toBeGreaterThan(0.15);
    expect(breeze).toBeLessThan(0.4);
    expect(grassWindFor({ mean: 14, gust: 20 }, 1).strength).toBe(1);
  });

  it('sends more gusts across on a gusty day than a steady one', () => {
    const steady = grassWindFor({ mean: 8, gust: 8.5 }, 1).gust;
    const gusty = grassWindFor({ mean: 8, gust: 15 }, 1).gust;
    expect(gusty).toBeGreaterThan(steady);
  });

  it('has hardly any in a lull', () => {
    expect(grassWindFor({ mean: 8, gust: 15 }, 0).gust).toBe(0);
  });

  it('guesses the gusts when only the wind is known', () => {
    expect(grassWindFor({ mean: 5 }, 1).gust).toBeCloseTo(0.3 + 0.7 * 0.5);
  });
});
