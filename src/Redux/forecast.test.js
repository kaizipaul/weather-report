import citiesReducer, { addCity, reorderCities } from './cities/cities';
import { dailyForecast, nextHours } from './weatherdetails/detailsPage';

test('reorders saved cities and ignores unknown or partial orders', () => {
  let state;
  [1, 2, 3].forEach((id) => {
    state = citiesReducer(state, addCity({ id, name: `C${id}` }));
  });
  state = citiesReducer(state, reorderCities(['3', '1', '2']));
  expect(state.items.map((c) => c.id)).toEqual([3, 1, 2]);
  state = citiesReducer(state, reorderCities(['2', '9']));
  expect(state.items.map((c) => c.id)).toEqual([3, 1, 2]);
});

test('takes 24 hours from the current hour across two days', () => {
  const day = (start) => ({
    hour: Array.from({ length: 24 }, (_, h) => ({
      time_epoch: start + h * 3600,
      time: `2026-12-0x ${String(h).padStart(2, '0')}:00`,
      temp_c: h,
      condition: { code: 1000 },
      is_day: 1,
      chance_of_rain: 10,
      chance_of_snow: 0,
    })),
  });
  const start = 1_800_000_000 - (1_800_000_000 % 86400);
  const now = start + 15 * 3600 + 25 * 60; // 15:25 local
  const hours = nextHours([day(start), day(start + 86400)], now);
  expect(hours).toHaveLength(24);
  expect(hours[0].time).toBe('Now');
  expect(hours[0].temp).toBe(15);
  expect(hours[1].time).toBe('16:00');
  expect(hours[23].time).toBe('14:00');
});

test('maps each forecast day, using the higher of rain and snow chance', () => {
  const days = dailyForecast([{
    date: '2026-12-03',
    day: {
      maxtemp_c: 8,
      mintemp_c: 2,
      condition: { code: 1213 },
      daily_chance_of_rain: 10,
      daily_chance_of_snow: 70,
    },
  }]);
  expect(days).toEqual([{
    date: '2026-12-03', high: 8, low: 2, code: 1213, rain: 70, source: 'weatherapi',
  }]);
});

describe('pressure and rain', () => {
  // eslint-disable-next-line global-require
  const { pressureTrend, precipSoFar, uvAhead } = require('./weatherdetails/detailsPage');
  const day = {
    hour: [1000, 1001, 1003, 1005, 1004].map((p, i) => ({
      time_epoch: i * 3600, pressure_mb: p, precip_mm: i * 0.5,
    })),
  };

  test('reads the 3-hour pressure trend', () => {
    expect(pressureTrend([day], 3 * 3600 + 60)).toEqual({ change: 5, direction: 'rising', ahead: false });
    expect(pressureTrend([day], 4 * 3600)).toEqual({ change: 3, direction: 'rising', ahead: false });
    // too early for 3 hours back: look ahead instead
    expect(pressureTrend([day], 1800)).toEqual({ change: 5, direction: 'rising', ahead: true });
    expect(pressureTrend([], 0)).toBe(null);
  });

  test('finds the UV peak still to come', () => {
    const uvDay = {
      hour: [1, 5, 7, 3].map((uv, i) => ({ time_epoch: i * 3600, time: `d 0${i}:00`, uv })),
    };
    expect(uvAhead(uvDay, 1.5 * 3600)).toEqual({ uv: 7, time: '02:00' });
    expect(uvAhead(uvDay, 9 * 3600)).toBe(null);
  });

  test('adds up rain so far today', () => {
    expect(precipSoFar(day, 2 * 3600 + 10)).toBeCloseTo(1.5);
  });
});
