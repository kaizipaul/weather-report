import {
  applyWeatherUi, clearWeatherUi, dewTile, weatherUiFor,
} from './skyWeatherUi';

describe('weatherUiFor', () => {
  it('sweeps slowly in a calm and quickly in a gale', () => {
    const calm = weatherUiFor({ windMean: 0.3 });
    const gale = weatherUiFor({ windMean: 20 });
    expect(calm.wind).toBe(0);
    expect(gale.wind).toBe(1);
    expect(calm.period).toBeGreaterThan(gale.period);
    expect(gale.period).toBeGreaterThanOrEqual(5);
  });

  it('follows the wind across the screen', () => {
    expect(weatherUiFor({ windMean: 5, windSide: 1 }).dir).toBe('right');
    expect(weatherUiFor({ windMean: 5, windSide: -1 }).dir).toBe('left');
  });

  it('beads the cards only on a humid day', () => {
    expect(weatherUiFor({ fog: null }).dew).toBe(0);
    expect(weatherUiFor({ fog: 0.1 }).dew).toBe(0);
    expect(weatherUiFor({ fog: 0.95 }).dew).toBe(1);
  });

  it('guesses a light breeze without wind data', () => {
    expect(weatherUiFor({}).wind).toBeCloseTo(0.15);
  });
});

describe('applyWeatherUi', () => {
  it('sets and clears the root properties', () => {
    const root = document.createElement('div');
    applyWeatherUi(weatherUiFor({ windMean: 8, windSide: 1, fog: 0.8 }), root);
    expect(root.style.getPropertyValue('--sky-wind-period')).toMatch(/s$/);
    expect(Number(root.style.getPropertyValue('--sky-dew'))).toBeGreaterThan(0.5);
    expect(root.dataset.skyWind).toBe('right');
    clearWeatherUi(root);
    expect(root.style.getPropertyValue('--sky-dew')).toBe('');
    expect(root.dataset.skyWind).toBeUndefined();
  });
});

describe('dewTile', () => {
  it('is nothing on a dry day and the same beads every time', () => {
    expect(dewTile(0)).toBe('none');
    expect(dewTile(0.3)).toBe(dewTile(0.3));
    expect(dewTile(0.3)).toMatch(/^url\("data:image\/svg\+xml,/);
  });
});
