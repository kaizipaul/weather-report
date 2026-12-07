/* eslint-disable no-param-reassign */
import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { detailsapi, API_KEY } from '../../api/api';

const STORAGE_KEY = 'weather-report-cities';
const SELECTED_KEY = 'weather-report-selected-city';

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

// The city the sky follows once one has been opened (see sceneCity.js).
export const loadSelectedCity = (items) => {
  try {
    const id = JSON.parse(localStorage.getItem(SELECTED_KEY));
    return items.some((city) => String(city.id) === String(id)) ? id : null;
  } catch {
    return null;
  }
};

export const persistSelectedCity = (id) => {
  try {
    if (id === null) localStorage.removeItem(SELECTED_KEY);
    else localStorage.setItem(SELECTED_KEY, JSON.stringify(id));
  } catch {
    // as above: blocked storage only costs the choice on reload
  }
};

// Current conditions for one saved city, for its card on My Cities.
// (the reading, from a one-day forecast response; also used for the
// viewer's own location, see here.js)
export const currentFrom = (data) => {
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
};

export const getCityWeather = createAsyncThunk('cities/getCityWeather', async (id) => {
  const response = await fetch(`${detailsapi}?key=${API_KEY}&q=id:${id}&days=1`);
  const data = await response.json();
  if (!data.location) throw new Error('No weather for this city');
  return currentFrom(data);
});

export const initialState = { items: [], weather: {}, selectedId: null };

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
      // the sky falls back to the first city
      if (String(state.selectedId) === String(action.payload)) state.selectedId = null;
    },
    // opening a saved city (its details, or its card) makes the sky follow it;
    // a city that isn't saved is shown while open but not remembered
    selectCity: (state, action) => {
      const city = state.items.find((c) => String(c.id) === String(action.payload));
      if (city) state.selectedId = city.id;
    },
    // back to following the first city in the list
    clearSelectedCity: (state) => {
      state.selectedId = null;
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

export const {
  addCity, removeCity, reorderCities, selectCity, clearSelectedCity,
} = citiesSlice.actions;
export default citiesSlice.reducer;
