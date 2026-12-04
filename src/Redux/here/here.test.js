import hereReducer, {
  forgetHere, getHereWeather, initialState, locate, roundCoords,
} from './here';

test('coordinates are kept to about a kilometre', () => {
  expect(roundCoords({ lat: 51.507351, lon: -0.127758 })).toEqual({ lat: 51.51, lon: -0.13 });
});

test('locating, then on with the weather; stopping forgets it all', () => {
  let state = hereReducer(undefined, locate.pending());
  expect(state.status).toBe('locating');
  state = hereReducer(state, locate.fulfilled({ lat: 1.5, lon: 2.5 }));
  expect(state).toMatchObject({ status: 'on', coords: { lat: 1.5, lon: 2.5 } });
  state = hereReducer(state, getHereWeather.fulfilled({ name: 'Here', code: 1000 }));
  expect(state.weather.name).toBe('Here');
  expect(hereReducer(state, forgetHere())).toEqual(initialState);
});

test('a refused ask says so, unless a location is already known', () => {
  const denied = hereReducer(undefined, locate.rejected(new Error('denied')));
  expect(denied.status).toBe('denied');
  const known = { ...initialState, coords: { lat: 1, lon: 2 }, status: 'on' };
  expect(hereReducer(known, locate.rejected(new Error('unavailable'))).status).toBe('on');
});
