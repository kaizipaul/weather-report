import React from 'react';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import store from '../../Redux/configureStore';
import CityPanel from './cityPanel';

const city = { id: 1, name: 'Oslo', country: 'Norway' };
const panel = () => render(
  <Provider store={store}>
    <CityPanel city={city} onFullScreen={() => {}} onExpand={() => {}} />
  </Provider>,
);

describe('CityPanel', () => {
  const { matchMedia } = window;
  afterEach(() => { window.matchMedia = matchMedia; });

  it('offers Expand beside Full screen', () => {
    panel();
    expect(screen.getByRole('button', { name: 'Expand' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument();
  });

  it('drops Expand while the browser already fills the screen', () => {
    window.matchMedia = (query) => ({
      matches: query === '(display-mode: fullscreen)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    panel();
    expect(screen.queryByRole('button', { name: 'Expand' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeInTheDocument();
  });
});
