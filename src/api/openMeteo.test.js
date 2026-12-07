import { vi } from 'vitest';
import {
  fromWmo, parseOpenMeteoDaily, mergeDaily, getOpenMeteoDaily,
} from './openMeteo';
import { getWeatherDetails } from '../Redux/weatherdetails/detailsPage';

const omJson = (dates) => ({
  daily: {
    time: dates,
    weather_code: dates.map((_, i) => [0, 61, 71, 95, 3, 45, 80][i]),
    temperature_2m_max: dates.map((_, i) => 10 + i),
    temperature_2m_min: dates.map((_, i) => 2 + i),
    precipitation_probability_max: dates.map((_, i) => i * 10),
  },
});
const week = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'];

test('reads extra daily fields for a day\'s details', () => {
  const json = omJson(week);
  Object.assign(json.daily, {
    precipitation_sum: week.map(() => 2.4),
    wind_speed_10m_max: week.map(() => 31),
    uv_index_max: week.map(() => 1.5),
    sunrise: week.map((d) => `${d}T07:43`),
    sunset: week.map((d) => `${d}T15:51`),
  });
  expect(parseOpenMeteoDaily(json)[0].details).toEqual({
    text: 'Clear', precip: 2.4, wind: 31, uv: 1.5, humidity: null, sunrise: '07:43', sunset: '15:51', hours: [],
  });
});

test('translates WMO codes to WeatherAPI codes', () => {
  expect(fromWmo(0)).toBe(1000);
  expect(fromWmo(61)).toBe(1183);
  expect(fromWmo(95)).toBe(1273);
  expect(fromWmo(12345)).toBe(1006);
});

test('parses daily data and merges only the days after the primary forecast', () => {
  const extra = parseOpenMeteoDaily(omJson(week));
  expect(extra[1]).toMatchObject({
    date: '2026-12-04', high: 11, low: 3, code: 1183, rain: 10, source: 'open-meteo',
  });
  expect(extra[1].details).toMatchObject({ text: 'Rain', wind: null, hours: [] });
  const primary = week.slice(0, 3).map((date) => ({ date, source: 'weatherapi' }));
  const merged = mergeDaily(primary, extra, 7);
  expect(merged.map((d) => d.source)).toEqual([
    'weatherapi', 'weatherapi', 'weatherapi', 'open-meteo', 'open-meteo', 'open-meteo', 'open-meteo',
  ]);
  expect(merged[3].date).toBe('2026-12-06');
});

const weatherApiJson = {
  location: {
    name: 'London', lat: 51.52, lon: -0.11, localtime_epoch: 1_800_000_000,
  },
  current: {
    temp_c: 10, condition: { text: 'Clear', code: 1000 }, is_day: 1,
  },
  forecast: {
    forecastday: week.slice(0, 3).map((date) => ({
      date,
      astro: { is_sun_up: 1, sunrise: '07:00 AM', sunset: '04:00 PM' },
      day: {
        maxtemp_c: 12, mintemp_c: 4, condition: { code: 1000 }, daily_chance_of_rain: 0,
      },
      hour: [],
    })),
  },
};

const run = async (id) => {
  const action = await getWeatherDetails(id)(() => {}, () => ({}), undefined);
  return action.payload.daily;
};

afterEach(() => { delete global.fetch; });

test('tops a 3-day WeatherAPI forecast up to 7 days with Open-Meteo', async () => {
  global.fetch = vi.fn((url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.includes('open-meteo') ? omJson(week) : weatherApiJson),
  }));
  const daily = await run(1);
  expect(daily).toHaveLength(7);
  expect(daily.filter((d) => d.source === 'open-meteo')).toHaveLength(4);
});

test('falls back to the WeatherAPI days when Open-Meteo fails', async () => {
  weatherApiJson.location.lat = 40.1; // new place, so the cache can't answer
  global.fetch = vi.fn((url) => (url.includes('open-meteo')
    ? Promise.resolve({ ok: false, status: 429, json: () => Promise.resolve({}) })
    : Promise.resolve({ ok: true, json: () => Promise.resolve(weatherApiJson) })));
  const daily = await run(2);
  expect(daily).toHaveLength(3);
});

test('caches Open-Meteo per place for a while', async () => {
  const json = () => Promise.resolve(omJson(week));
  global.fetch = vi.fn(() => Promise.resolve({ ok: true, json }));
  await getOpenMeteoDaily(10, 20);
  await getOpenMeteoDaily(10, 20);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('tries once more when Open-Meteo is busy', async () => {
  const json = () => Promise.resolve(omJson(week));
  global.fetch = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 429, json: () => Promise.resolve({}) })
    .mockResolvedValueOnce({ ok: true, status: 200, json });
  const days = await getOpenMeteoDaily(11, 21);
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(days).toHaveLength(7);
});

test('keeps the last good forecast when Open-Meteo keeps saying no', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const json = () => Promise.resolve(omJson(week));
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json });
  await getOpenMeteoDaily(12, 22);
  vi.setSystemTime(Date.now() + 60 * 60 * 1000); // past the 30 minute cache
  const down = { ok: false, status: 503, json: () => Promise.resolve({}) };
  global.fetch = vi.fn().mockResolvedValue(down);
  const days = await getOpenMeteoDaily(12, 22);
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(days).toHaveLength(7);
  vi.useRealTimers();
});

test('shares one request when the same place is asked for twice at once', async () => {
  const json = () => Promise.resolve(omJson(week));
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json });
  const [a, b] = await Promise.all([getOpenMeteoDaily(13, 23), getOpenMeteoDaily(13, 23)]);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(a).toBe(b);
});
