/* eslint-disable no-param-reassign */
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { detailsapi, API_KEY } from '../../api/api';
import { getOpenMeteoDaily, mergeDaily } from '../../api/openMeteo';

// The next `count` hours from the current local hour, across today and tomorrow.
export const nextHours = (forecastdays, nowEpoch, count = 24) => {
  const hourStart = nowEpoch - (nowEpoch % 3600);
  return forecastdays
    .flatMap((day) => day.hour.map((hour) => ({
      ...hour, moonPhase: day.astro?.moon_phase ?? null,
    })))
    .filter((hour) => hour.time_epoch >= hourStart)
    .slice(0, count)
    .map((hour, index) => {
      const [date, time] = hour.time.split(' ');
      const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
      return {
        epoch: hour.time_epoch,
        time: index === 0 ? 'Now' : time,
        // a new day starts: label the column with the weekday
        day: index > 0 && time === '00:00' && weekday !== 'Invalid Date' ? weekday : null,
        temp: hour.temp_c,
        code: hour.condition.code,
        isDay: hour.is_day === 1,
        moonPhase: hour.moonPhase,
        rain: Math.max(hour.chance_of_rain || 0, hour.chance_of_snow || 0),
      };
    });
};

// "07:41 AM" → minutes after midnight, or NaN ("No sunrise" near the poles)
const clockMinutes = (text) => {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(text || '').trim());
  if (!m) return NaN;
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};

const hhmm = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// "07:41 AM" → "07:41"; null when there's no such event that day
// how many minutes the city's clock runs ahead of UTC, from its local time
// ("2026-12-12 21:30") and the same instant as a Unix time (to 15 minutes:
// the local time has no seconds)
export const utcOffsetOf = (localtime, epoch) => {
  const m = /(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})/.exec(localtime || '');
  if (!m || !Number.isFinite(epoch)) return 0;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return Math.round((asUtc - epoch * 1000) / 60000 / 15) * 15;
};

export const clock24 = (text) => {
  const minutes = clockMinutes(text);
  return Number.isNaN(minutes) ? null : hhmm(minutes);
};

// Sunrises and sunsets that fall between `from` and `to` (epochs), so the
// hourly strip can slot them in between the hours.
export const sunEvents = (forecastdays, from, to) => forecastdays.flatMap((day) => {
  const midnight = day.hour?.[0]?.time_epoch;
  if (midnight === undefined || !day.astro) return [];
  return [['sunrise', day.astro.sunrise], ['sunset', day.astro.sunset]]
    .map(([kind, text]) => ({ kind, minutes: clockMinutes(text) }))
    .filter(({ minutes }) => !Number.isNaN(minutes))
    .map(({ kind, minutes }) => ({
      kind,
      epoch: midnight + minutes * 60,
      time: hhmm(minutes),
    }))
    .filter((e) => e.epoch > from && e.epoch < to);
});

// Pressure change over the last 3 hours (or the next 3 when it's too early
// in the day for the forecast to cover the past), in hPa.
export const pressureTrend = (forecastdays, nowEpoch) => {
  const hours = forecastdays.flatMap((day) => day.hour || []);
  const at = (epoch) => hours.find((h) => h.time_epoch <= epoch && epoch < h.time_epoch + 3600);
  const now = at(nowEpoch);
  const before = at(nowEpoch - 3 * 3600);
  const after = at(nowEpoch + 3 * 3600);
  if (!now || (!before && !after)) return null;
  const change = before
    ? now.pressure_mb - before.pressure_mb
    : after.pressure_mb - now.pressure_mb;
  let direction = 'steady';
  if (change >= 1) direction = 'rising';
  else if (change <= -1) direction = 'falling';
  return { change: Math.round(change * 10) / 10, direction, ahead: !before };
};

// Rain (mm) that has fallen today up to the current hour.
export const precipSoFar = (today, nowEpoch) => (today.hour || [])
  .filter((h) => h.time_epoch <= nowEpoch)
  .reduce((sum, h) => sum + (h.precip_mm || 0), 0);

// The highest UV index still to come today, and the hour it's reached.
export const uvAhead = (today, nowEpoch) => {
  const hours = (today.hour || [])
    .filter((h) => h.time_epoch + 3600 > nowEpoch && h.uv !== undefined);
  if (!hours.length) return null;
  const peak = hours.reduce((best, h) => (h.uv > best.uv ? h : best));
  return { uv: peak.uv, time: peak.time.split(' ')[1] };
};

export const FORECAST_DAYS = 7;

// One row per forecast day. The free WeatherAPI plan returns 3 days even
// when more are asked for, so callers render however many come back.
const num = (v) => (Number.isFinite(v) ? v : null);

export const dailyForecast = (forecastdays) => forecastdays.map((day) => ({
  date: day.date,
  high: day.day.maxtemp_c,
  low: day.day.mintemp_c,
  code: day.day.condition.code,
  rain: Math.max(day.day.daily_chance_of_rain || 0, day.day.daily_chance_of_snow || 0),
  source: 'weatherapi',
  // shown when the day is opened
  details: {
    text: day.day.condition.text || null,
    precip: num(day.day.totalprecip_mm),
    wind: num(day.day.maxwind_kph),
    uv: num(day.day.uv),
    humidity: num(day.day.avghumidity),
    sunrise: clock24(day.astro?.sunrise),
    sunset: clock24(day.astro?.sunset),
    // every third hour, for a small strip
    hours: (day.hour || []).filter((_, h) => h % 3 === 0).map((hour) => ({
      time: hour.time.split(' ')[1],
      temp: hour.temp_c,
      code: hour.condition.code,
      isDay: hour.is_day === 1,
      moonPhase: day.astro?.moon_phase ?? null,
    })),
  },
}));

// Tops the forecast up to FORECAST_DAYS with Open-Meteo. If that fails,
// the WeatherAPI days still show on their own.
const fullForecast = async (days, location) => {
  if (days.length >= FORECAST_DAYS || location.lat === undefined) return days;
  try {
    const extra = await getOpenMeteoDaily(location.lat, location.lon, FORECAST_DAYS);
    return mergeDaily(days, extra, FORECAST_DAYS);
  } catch {
    return days;
  }
};

export const getWeatherDetails = createAsyncThunk('weatherDetails/getWeatherDetails',
  async (id) => {
    const response = await fetch(`${detailsapi}?key=${API_KEY}&q=id:${id}&days=${FORECAST_DAYS}`);
    const data = await response.json();
    if (!data.location) return {};

    const today = data.forecast.forecastday[0];
    return {
      name: data.location.name,
      temperature: data.current.temp_c,
      conditions: data.current.condition.text,
      code: data.current.condition.code,
      isDay: data.current.is_day === 1,
      lat: data.location.lat,
      lon: data.location.lon,
      wind: data.current.wind_kph,
      gusts: data.current.gust_kph,
      wind_deg: data.current.wind_degree,
      wind_dir: data.current.wind_dir,
      humidity: data.current.humidity,
      dewpoint: data.current.dewpoint_c,
      heatindex: data.current.feelslike_c,
      visibility: data.current.vis_km,
      precipitation: data.current.precip_mm,
      precipToday: precipSoFar(today, data.location.localtime_epoch),
      precipDayTotal: today.day.totalprecip_mm ?? null,
      pressure: data.current.pressure_mb,
      uv: data.current.uv,
      uvPeak: uvAhead(today, data.location.localtime_epoch),
      pressureTrend: pressureTrend(data.forecast.forecastday, data.location.localtime_epoch),
      is_sun_up: today.astro.is_sun_up,
      moonPhase: today.astro.moon_phase ?? null,
      localTime: data.location.localtime,
      utcOffset: utcOffsetOf(data.location.localtime, data.location.localtime_epoch),
      sunrise: today.astro.sunrise,
      sunset: today.astro.sunset,
      temp_high: today.day.maxtemp_c,
      temp_low: today.day.mintemp_c,
      daily: today.day.condition
        ? await fullForecast(dailyForecast(data.forecast.forecastday), data.location)
        : [],
      hourly: today.hour
        ? nextHours(data.forecast.forecastday, data.location.localtime_epoch)
        : [],
      sunEvents: today.hour
        ? sunEvents(
          data.forecast.forecastday,
          data.location.localtime_epoch,
          data.location.localtime_epoch + 24 * 3600,
        )
        : [],
      // the full screen's ruler spans a day; its panels show hours past it
      hoursAhead: today.hour
        ? nextHours(data.forecast.forecastday, data.location.localtime_epoch, 36)
        : [],
      sunEventsAhead: today.hour
        ? sunEvents(
          data.forecast.forecastday,
          data.location.localtime_epoch,
          data.location.localtime_epoch + 36 * 3600,
        )
        : [],
    };
  });

// `data` stays in place while a refresh for the same city runs, so the
// page updates in place instead of flashing a skeleton.
export const initialState = {
  id: null, data: null, status: 'idle', updatedAt: null,
};

export const detailsSlice = createSlice({
  name: 'details',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(getWeatherDetails.pending, (state, action) => {
        const id = String(action.meta.arg);
        if (state.id !== id) {
          state.id = id;
          state.data = null;
        }
        state.status = 'loading';
      })
      .addCase(getWeatherDetails.fulfilled, (state, action) => {
        if (state.id !== String(action.meta.arg)) return;
        state.data = action.payload.name ? action.payload : null;
        state.status = action.payload.name ? 'ready' : 'error';
        state.updatedAt = Date.now();
      })
      .addCase(getWeatherDetails.rejected, (state, action) => {
        if (state.id !== String(action.meta.arg)) return;
        state.status = 'error';
      });
  },
});

export default detailsSlice.reducer;
