import citiesReducer, { addCity, reorderCities } from './cities/cities';
import {
  clock24, dailyForecast, nextHours, sunEvents,
} from './weatherdetails/detailsPage';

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
  expect(hours.filter((h) => h.day)).toEqual([]); // the fake dates have no weekday
});

test('labels midnight with the weekday and finds sun events in range', () => {
  const start = 1_800_000_000 - (1_800_000_000 % 86400);
  const mk = (d, date) => ({
    astro: { sunrise: '07:41 AM', sunset: '03:52 PM' },
    hour: Array.from({ length: 24 }, (_, h) => ({
      time_epoch: start + d * 86400 + h * 3600,
      time: `${date} ${String(h).padStart(2, '0')}:00`,
      temp_c: 5,
      condition: { code: 1000 },
      is_day: 1,
    })),
  });
  const days = [mk(0, '2026-12-03'), mk(1, '2026-12-04')];
  const now = start + 15 * 3600 + 20 * 60;
  const hours = nextHours(days, now);
  expect(hours.find((h) => h.time === '00:00').day).toBe('Fri');
  expect(sunEvents(days, now, now + 24 * 3600)).toEqual([
    { kind: 'sunset', epoch: start + (15 * 60 + 52) * 60, time: '15:52' },
    { kind: 'sunrise', epoch: start + 86400 + (7 * 60 + 41) * 60, time: '07:41' },
  ]);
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
  expect(days).toMatchObject([{
    date: '2026-12-03', high: 8, low: 2, code: 1213, rain: 70, source: 'weatherapi',
  }]);
  expect(days[0].details).toMatchObject({ precip: null, sunrise: null, hours: [] });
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

test('reads 12-hour clock times as 24-hour', () => {
  expect(clock24('07:41 AM')).toBe('07:41');
  expect(clock24('03:52 PM')).toBe('15:52');
  expect(clock24('12:05 AM')).toBe('00:05');
  expect(clock24('No sunset')).toBe(null);
});
