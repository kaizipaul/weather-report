/* eslint-disable no-param-reassign */
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { detailsapi, API_KEY } from '../../api/api';
import { getOpenMeteoDaily, mergeDaily } from '../../api/openMeteo';

// The next `count` hours from the current local hour, across today and tomorrow.
export const nextHours = (forecastdays, nowEpoch, count = 24) => {
  const hourStart = nowEpoch - (nowEpoch % 3600);
  return forecastdays
    .flatMap((day) => day.hour)
    .filter((hour) => hour.time_epoch >= hourStart)
    .slice(0, count)
    .map((hour, index) => ({
      epoch: hour.time_epoch,
      time: index === 0 ? 'Now' : hour.time.split(' ')[1],
      temp: hour.temp_c,
      code: hour.condition.code,
      isDay: hour.is_day === 1,
      rain: Math.max(hour.chance_of_rain || 0, hour.chance_of_snow || 0),
    }));
};

export const FORECAST_DAYS = 7;

// One row per forecast day. The free WeatherAPI plan returns 3 days even
// when more are asked for, so callers render however many come back.
export const dailyForecast = (forecastdays) => forecastdays.map((day) => ({
  date: day.date,
  high: day.day.maxtemp_c,
  low: day.day.mintemp_c,
  code: day.day.condition.code,
  rain: Math.max(day.day.daily_chance_of_rain || 0, day.day.daily_chance_of_snow || 0),
  source: 'weatherapi',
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
      wind: data.current.wind_kph,
      gusts: data.current.gust_kph,
      wind_deg: data.current.wind_degree,
      wind_dir: data.current.wind_dir,
      humidity: data.current.humidity,
      dewpoint: data.current.dewpoint_c,
      heatindex: data.current.feelslike_c,
      visibility: data.current.vis_km,
      precipitation: data.current.precip_mm,
      is_sun_up: today.astro.is_sun_up,
      localTime: data.location.localtime,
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
