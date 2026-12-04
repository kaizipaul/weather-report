/* eslint-disable no-param-reassign */
import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { detailsapi, API_KEY } from '../../api/api';
import { currentFrom } from '../cities/cities';

// The viewer's own location, only once they ask for it: its rounded
// coordinates stay on this device (localStorage) and are sent only to the
// weather API, for the sky to show their real weather before any city is
// saved.
const STORAGE_KEY = 'weather-report-here';

// two decimals: about a kilometre, plenty for weather
export const roundCoords = ({ lat, lon }) => ({
  lat: Math.round(lat * 100) / 100,
  lon: Math.round(lon * 100) / 100,
});

export const loadHere = () => {
  try {
    const c = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return c && Number.isFinite(c.lat) && Number.isFinite(c.lon) ? roundCoords(c) : null;
  } catch {
    return null;
  }
};

export const persistHere = (coords) => {
  try {
    if (coords) localStorage.setItem(STORAGE_KEY, JSON.stringify(coords));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // blocked storage: it still works for this visit
  }
};

// Ask the browser where we are (it asks the viewer the first time).
export const locate = createAsyncThunk('here/locate', () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) {
    reject(new Error('unsupported'));
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => resolve(roundCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude })),
    // 1: denied, 2: unavailable, 3: timed out
    (err) => reject(new Error(err.code === 1 ? 'denied' : 'unavailable')),
    { enableHighAccuracy: false, maximumAge: 30 * 60 * 1000, timeout: 15000 },
  );
}));

export const getHereWeather = createAsyncThunk('here/getWeather', async ({ lat, lon }) => {
  const response = await fetch(`${detailsapi}?key=${API_KEY}&q=${lat},${lon}&days=1`);
  const data = await response.json();
  if (!data.location) throw new Error('No weather here');
  return currentFrom(data);
});

// status: 'off' | 'locating' | 'denied' | 'unavailable' | 'on'
export const initialState = {
  coords: null, status: 'off', weather: null, updatedAt: 0,
};

const hereSlice = createSlice({
  name: 'here',
  initialState,
  reducers: {
    // stop using the location, and forget it
    forgetHere: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(locate.pending, (state) => {
        state.status = 'locating';
      })
      .addCase(locate.fulfilled, (state, action) => {
        state.coords = action.payload;
        state.status = 'on';
      })
      .addCase(locate.rejected, (state, action) => {
        // a refused or failed ask keeps a location we already had
        if (state.coords) state.status = 'on';
        else state.status = action.error.message === 'denied' ? 'denied' : 'unavailable';
      })
      .addCase(getHereWeather.fulfilled, (state, action) => {
        state.weather = action.payload;
        state.updatedAt = Date.now();
      });
  },
});

export const { forgetHere } = hereSlice.actions;
export default hereSlice.reducer;
