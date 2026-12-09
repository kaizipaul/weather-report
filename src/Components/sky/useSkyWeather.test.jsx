import React from 'react';
import { renderHook } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import {
  describe, expect, it, vi,
} from 'vitest';
import useSkyWeather from './useSkyWeather';

vi.mock('./land/landKind', () => ({ useLand: () => null }));
vi.mock('./land/snowCover', () => ({ useSnowCover: () => null }));

const items = [{ id: 1, name: 'Lima' }, { id: 2, name: 'Tokyo' }];
const weather = {
  1: { code: 1000, isDay: true, localTime: '2026-12-09 10:00' },
  2: { code: 1183, isDay: false, localTime: '2026-12-10 03:00' },
};

const skyAt = (url, selectedId = 1) => {
  const store = configureStore({
    reducer: {
      cities: () => ({ items, weather, selectedId }),
      details: () => ({ id: null, data: null }),
      here: () => ({ weather: null }),
    },
  });
  // eslint-disable-next-line react/prop-types
  const wrapper = ({ children }) => (
    <Provider store={store}>
      <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
    </Provider>
  );
  return renderHook(() => useSkyWeather(), { wrapper }).result.current;
};

describe('useSkyWeather', () => {
  it('follows the scene city on the cities page', () => {
    expect(skyAt('/?city=2').code).toBe(1000);
  });

  it('follows the city shown in full screen, the slideshow too', () => {
    expect(skyAt('/?city=2&full=1').code).toBe(1183);
    expect(skyAt('/?city=2&full=show').code).toBe(1183);
  });
});
