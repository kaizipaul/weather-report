import { configureStore } from '@reduxjs/toolkit';
import searchReducer from './search/searchBar';
import detailsReducer from './weatherdetails/detailsPage';
import hereReducer, { initialState as hereInitial, loadHere, persistHere } from './here/here';
import citiesReducer, {
  initialState as citiesInitial, loadSavedCities, persistCities,
  loadSelectedCity, persistSelectedCity,
} from './cities/cities';

const savedCities = loadSavedCities();

const store = configureStore({
  reducer: {
    search: searchReducer,
    details: detailsReducer,
    cities: citiesReducer,
    here: hereReducer,
  },
  preloadedState: {
    cities: {
      ...citiesInitial, items: savedCities, selectedId: loadSelectedCity(savedCities),
    },
    here: { ...hereInitial, ...(loadHere() ? { coords: loadHere(), status: 'on' } : {}) },
  },
});

// Save the list (not the fetched weather) and the sky's city whenever they change.
let savedItems = store.getState().cities.items;
let savedSelected = store.getState().cities.selectedId;
let savedHere = store.getState().here.coords;
store.subscribe(() => {
  const { items, selectedId } = store.getState().cities;
  const { coords } = store.getState().here;
  if (coords !== savedHere) {
    savedHere = coords;
    persistHere(coords);
  }
  if (items !== savedItems) {
    savedItems = items;
    persistCities(items);
  }
  if (selectedId !== savedSelected) {
    savedSelected = selectedId;
    persistSelectedCity(selectedId);
  }
});

export default store;
