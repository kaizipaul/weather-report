import { openMeteoApi } from './api';

// Open-Meteo uses WMO weather codes; translate them to the WeatherAPI codes
// the rest of the app (icons included) already understands.
const WMO_TO_WEATHERAPI = {
  0: 1000,
  1: 1000,
  2: 1003,
  3: 1009,
  45: 1135,
  48: 1147,
  51: 1150,
  53: 1153,
  55: 1153,
  56: 1168,
  57: 1171,
  61: 1183,
  63: 1189,
  65: 1195,
  66: 1198,
  67: 1201,
  71: 1213,
  73: 1219,
  75: 1225,
  77: 1237,
  80: 1240,
  81: 1243,
  82: 1246,
  85: 1255,
  86: 1258,
  95: 1273,
  96: 1276,
  99: 1276,
};

export const fromWmo = (code) => WMO_TO_WEATHERAPI[code] ?? 1006;

// Plain words for the WMO codes, for a day's details
const WMO_TEXT = [
  [[0, 1], 'Clear'], [[2], 'Partly cloudy'], [[3], 'Overcast'], [[45, 48], 'Fog'],
  [[51, 53, 55, 56, 57], 'Drizzle'], [[61, 63, 66, 80, 81], 'Rain'], [[65, 67, 82], 'Heavy rain'],
  [[71, 73, 77, 85], 'Snow'], [[75, 86], 'Heavy snow'], [[95, 96, 99], 'Thunderstorms'],
];
export const wmoText = (code) => {
  const match = WMO_TEXT.find(([codes]) => codes.includes(code));
  return match ? match[1] : null;
};

const at = (list, i) => (list && Number.isFinite(list[i]) ? list[i] : null);
// "2026-12-06T07:43" → "07:43"
const timeOf = (iso) => (typeof iso === 'string' && iso.includes('T') ? iso.split('T')[1].slice(0, 5) : null);

export const parseOpenMeteoDaily = (json) => {
  const d = json && json.daily;
  if (!d || !Array.isArray(d.time)) return [];
  return d.time.map((date, i) => ({
    date,
    high: d.temperature_2m_max[i],
    low: d.temperature_2m_min[i],
    code: fromWmo(d.weather_code[i]),
    rain: d.precipitation_probability_max ? (d.precipitation_probability_max[i] ?? 0) : 0,
    source: 'open-meteo',
    details: {
      text: wmoText(d.weather_code[i]),
      precip: at(d.precipitation_sum, i),
      wind: at(d.wind_speed_10m_max, i),
      uv: at(d.uv_index_max, i),
      humidity: null,
      sunrise: timeOf(d.sunrise?.[i]),
      sunset: timeOf(d.sunset?.[i]),
      hours: [],
    },
  })).filter((day) => Number.isFinite(day.high) && Number.isFinite(day.low));
};

// daily forecasts change slowly; reuse one for 30 minutes per place
const CACHE_MS = 30 * 60 * 1000;
// Open-Meteo's free tier turns busy moments away (429), e.g. a slideshow
// loading city after city: try once more after a beat, and if it still
// says no, the last good forecast for that place stands in for half a day.
const STALE_MS = 12 * 60 * 60 * 1000;
const RETRY_MS = 1200;
const cache = new Map();
// two parts of the app asking for the same place at once share one request
const inFlight = new Map();
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const busy = (response) => response.status === 429 || response.status >= 500;

const fetchWithRetry = async (url) => {
  const response = await fetch(url);
  if (!busy(response)) return response;
  await wait(RETRY_MS);
  return fetch(url);
};

export async function getOpenMeteoDaily(lat, lon, days = 7) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.days;
  if (inFlight.has(key)) return inFlight.get(key);

  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    daily: [
      'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max',
      'precipitation_sum', 'wind_speed_10m_max', 'uv_index_max', 'sunrise', 'sunset',
    ].join(','),
    timezone: 'auto',
    forecast_days: String(days),
  });
  const request = (async () => {
    try {
      const response = await fetchWithRetry(`${openMeteoApi}?${params}`);
      if (!response.ok) throw new Error(`Open-Meteo ${response.status}`);
      const parsed = parseOpenMeteoDaily(await response.json());
      cache.set(key, { at: Date.now(), days: parsed });
      return parsed;
    } catch (error) {
      if (hit && Date.now() - hit.at < STALE_MS) return hit.days;
      throw error;
    }
  })();
  inFlight.set(key, request);
  try {
    return await request;
  } finally {
    inFlight.delete(key);
  }
}

// WeatherAPI days come first; Open-Meteo fills the days after its last one.
export const mergeDaily = (primary, extra, total = 7) => {
  const last = primary.length ? primary[primary.length - 1].date : '';
  return [...primary, ...extra.filter((day) => day.date > last)].slice(0, total);
};
