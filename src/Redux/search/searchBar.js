/* eslint-disable no-param-reassign */
import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { searchapi, API_KEY } from '../../api/api';

export const getCityName = createAsyncThunk('search/getCityName', async (searchTerm) => {
  const response = await fetch(`${searchapi}?key=${API_KEY}&q=${encodeURIComponent(searchTerm)}`);
  const data = await response.json();
  if (!Array.isArray(data)) return [];
  return data.map((city) => ({
    id: city.id,
    name: city.name,
    region: city.region,
    country: city.country,
  }));
});

export const initialState = { results: [], status: 'idle', latest: null };

export const searchSlice = createSlice({
  name: 'search',
  initialState,
  reducers: {
    clearResults: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(getCityName.pending, (state, action) => {
        state.status = 'loading';
        state.latest = action.meta.requestId;
      })
      .addCase(getCityName.fulfilled, (state, action) => {
        // Ignore responses for older queries that resolve late.
        if (state.latest !== action.meta.requestId) return;
        state.results = action.payload;
        state.status = 'idle';
      })
      .addCase(getCityName.rejected, (state, action) => {
        if (state.latest !== action.meta.requestId) return;
        state.results = [];
        state.status = 'idle';
      });
  },
});

export const { clearResults } = searchSlice.actions;
export default searchSlice.reducer;
