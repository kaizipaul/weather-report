/* eslint-disable no-param-reassign */
import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { detailsapi, API_KEY } from '../../api/api';

const STORAGE_KEY = 'weather-report-cities';

export const loadSavedCities = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

export const persistCities = (items) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage can be blocked (private mode); the list still works for this visit.
  }
};

// Current conditions for one saved city, for its card on My Cities.
export const getCityWeather = createAsyncThunk('cities/getCityWeather', async (id) => {
  const response = await fetch(`${detailsapi}?key=${API_KEY}&q=id:${id}&days=1`);
  const data = await response.json();
  if (!data.location) throw new Error('No weather for this city');
  const today = data.forecast.forecastday[0];
  return {
    temperature: data.current.temp_c,
    conditions: data.current.condition.text,
    code: data.current.condition.code,
    isDay: data.current.is_day === 1,
    lat: data.location.lat,
    wind: data.current.wind_kph,
    gusts: data.current.gust_kph,
    windDeg: data.current.wind_degree,
    humidity: data.current.humidity,
    dewpoint: data.current.dewpoint_c,
    high: today.day.maxtemp_c,
    low: today.day.mintemp_c,
    localTime: data.location.localtime.split(' ')[1],
    sunrise: today.astro?.sunrise,
    sunset: today.astro?.sunset,
    moonPhase: today.astro?.moon_phase ?? null,
  };
});

export const initialState = { items: [], weather: {} };

export const citiesSlice = createSlice({
  name: 'cities',
  initialState,
  reducers: {
    reorderCities: (state, action) => {
      // action.payload: the new order, as string ids
      const byId = new Map(state.items.map((city) => [String(city.id), city]));
      const next = action.payload.map((id) => byId.get(id)).filter(Boolean);
      if (next.length === state.items.length) state.items = next;
    },
    addCity: (state, action) => {
      const {
        id, name, region, country,
      } = action.payload;
      if (!state.items.some((city) => city.id === id)) {
        state.items.push({
          id, name, region, country,
        });
      }
    },
    removeCity: (state, action) => {
      state.items = state.items.filter((city) => city.id !== action.payload);
      delete state.weather[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getCityWeather.pending, (state, action) => {
        const prev = state.weather[action.meta.arg];
        state.weather[action.meta.arg] = { ...prev, status: 'loading' };
      })
      .addCase(getCityWeather.fulfilled, (state, action) => {
        state.weather[action.meta.arg] = {
          ...action.payload, status: 'ready', updatedAt: Date.now(),
        };
      })
      .addCase(getCityWeather.rejected, (state, action) => {
        // keep the last good reading if a refresh fails
        const prev = state.weather[action.meta.arg];
        state.weather[action.meta.arg] = { ...prev, status: 'error' };
      });
  },
});

export const { addCity, removeCity, reorderCities } = citiesSlice.actions;
export default citiesSlice.reducer;
