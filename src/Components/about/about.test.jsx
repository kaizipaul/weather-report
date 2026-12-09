import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import About from './about';
import { version } from '../../../package.json';

test('credits both data sources with links', () => {
  render(<About />);
  expect(screen.getByRole('link', { name: /WeatherAPI\.com/ })).toHaveAttribute('href', 'https://www.weatherapi.com/');
  expect(screen.getByRole('link', { name: /Open-Meteo/ })).toHaveAttribute('href', 'https://open-meteo.com/');
});

test('shows the version and a changelog whose areas fold open', async () => {
  render(<About />);
  expect(screen.getByText(`v${version}`)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: `Version ${version}` })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Version 1.0.0' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 4, name: /^The sky/ })).toBeInTheDocument();
  const sky = screen.getByRole('button', { name: /^The sky/ });
  expect(sky).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(sky);
  expect(sky).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('A living sky behind the app.')).toBeVisible();
});
