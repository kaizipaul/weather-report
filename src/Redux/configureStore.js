import { configureStore } from '@reduxjs/toolkit';
import searchReducer from './search/searchBar';
import detailsReducer from './weatherdetails/detailsPage';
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
  },
  preloadedState: {
    cities: {
      ...citiesInitial, items: savedCities, selectedId: loadSelectedCity(savedCities),
    },
  },
});

// Save the list (not the fetched weather) and the sky's city whenever they change.
let savedItems = store.getState().cities.items;
let savedSelected = store.getState().cities.selectedId;
store.subscribe(() => {
  const { items, selectedId } = store.getState().cities;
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
