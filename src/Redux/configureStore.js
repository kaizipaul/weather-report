import { configureStore } from '@reduxjs/toolkit';
import searchReducer from './search/searchBar';
import detailsReducer from './weatherdetails/detailsPage';
import citiesReducer, {
  initialState as citiesInitial, loadSavedCities, persistCities,
} from './cities/cities';

const store = configureStore({
  reducer: {
    search: searchReducer,
    details: detailsReducer,
    cities: citiesReducer,
  },
  preloadedState: {
    cities: { ...citiesInitial, items: loadSavedCities() },
  },
});

// Save the list (not the fetched weather) whenever it changes.
let savedItems = store.getState().cities.items;
store.subscribe(() => {
  const { items } = store.getState().cities;
  if (items !== savedItems) {
    savedItems = items;
    persistCities(items);
  }
});

export default store;
