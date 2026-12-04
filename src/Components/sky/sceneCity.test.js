import citiesReducer, {
  addCity, removeCity, reorderCities, selectCity, clearSelectedCity,
} from '../../Redux/cities/cities';
import { ambientWeather, sceneCity, showSceneChip } from './sceneCity';
import { sunPosition } from './celestial/sunPosition';

const city = (id, name) => ({
  id, name, region: '', country: '',
});
const withCities = (...cities) => cities
  .reduce((state, c) => citiesReducer(state, addCity(c)), undefined);

describe('the city the sky follows', () => {
  test('none without saved cities', () => {
    expect(sceneCity([], null)).toBeNull();
    expect(showSceneChip([], null)).toBe(false);
  });

  test('the first city until one is opened, following reorders', () => {
    let state = withCities(city(1, 'London'), city(2, 'Tokyo'));
    expect(sceneCity(state.items, state.selectedId).name).toBe('London');
    state = citiesReducer(state, reorderCities(['2', '1']));
    expect(sceneCity(state.items, state.selectedId).name).toBe('Tokyo');
    expect(showSceneChip(state.items, state.selectedId)).toBe(false);
  });

  test('an opened city sticks, and the chip shows while it is not first', () => {
    let state = withCities(city(1, 'London'), city(2, 'Tokyo'));
    state = citiesReducer(state, selectCity('2')); // ids from the url are strings
    expect(state.selectedId).toBe(2);
    expect(sceneCity(state.items, state.selectedId).name).toBe('Tokyo');
    expect(showSceneChip(state.items, state.selectedId)).toBe(true);
    state = citiesReducer(state, reorderCities(['2', '1']));
    expect(showSceneChip(state.items, state.selectedId)).toBe(false);
  });

  test('an unsaved city is not remembered', () => {
    let state = withCities(city(1, 'London'));
    state = citiesReducer(state, selectCity(99));
    expect(state.selectedId).toBeNull();
  });

  test('removing the opened city, or clearing, falls back to the first', () => {
    let state = withCities(city(1, 'London'), city(2, 'Tokyo'));
    state = citiesReducer(state, selectCity(2));
    state = citiesReducer(state, removeCity(2));
    expect(state.selectedId).toBeNull();
    expect(sceneCity(state.items, state.selectedId).name).toBe('London');
    state = citiesReducer(state, addCity(city(3, 'Lima')));
    state = citiesReducer(state, selectCity(3));
    state = citiesReducer(state, clearSelectedCity());
    expect(sceneCity(state.items, state.selectedId).name).toBe('London');
  });
});

describe('the ambient sky', () => {
  test('clear, at the viewer\'s own time', () => {
    const noon = ambientWeather(new Date(2026, 11, 4, 12, 30));
    expect(noon).toMatchObject({ code: 1000, isDay: true, localTime: '2026-12-04 12:30' });
    expect(sunPosition(noon.localTime, noon.sunrise, noon.sunset, noon.lat).elevation)
      .toBeGreaterThan(1);
    const night = ambientWeather(new Date(2026, 11, 4, 22, 5));
    expect(night.isDay).toBe(false);
    expect(sunPosition(night.localTime, night.sunrise, night.sunset, night.lat).elevation)
      .toBeLessThan(0);
  });
});
