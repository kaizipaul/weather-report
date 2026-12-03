import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import store from './Redux/configureStore';
import App from './App';

test('renders the home page', () => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </Provider>,
  );
  expect(screen.getByRole('heading', { name: /my cities/i })).toBeInTheDocument();
});
