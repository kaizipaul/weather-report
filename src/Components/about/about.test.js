import React from 'react';
import { render, screen } from '@testing-library/react';
import About from './about';

test('credits both data sources with links', () => {
  render(<About />);
  expect(screen.getByRole('link', { name: /WeatherAPI\.com/ })).toHaveAttribute('href', 'https://www.weatherapi.com/');
  expect(screen.getByRole('link', { name: /Open-Meteo/ })).toHaveAttribute('href', 'https://open-meteo.com/');
});
