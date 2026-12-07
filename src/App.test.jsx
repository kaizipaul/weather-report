import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import store from './Redux/configureStore';
import citiesReducer, { addCity, removeCity } from './Redux/cities/cities';
import App from './App';

test('renders the home page', () => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </Provider>,
  );
  expect(screen.getByRole('heading', { name: /my locations/i })).toBeInTheDocument();
  expect(screen.getByText(/your cities will live here/i)).toBeInTheDocument();
});

test('adds a city once and removes it', () => {
  const london = {
    id: 1, name: 'London', region: 'Greater London', country: 'UK',
  };
  let state = citiesReducer(undefined, addCity(london));
  state = citiesReducer(state, addCity(london));
  expect(state.items).toHaveLength(1);
  state = citiesReducer(state, removeCity(1));
  expect(state.items).toHaveLength(0);
});
