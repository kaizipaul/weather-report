import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import DailyForecast from './dailyForecast';

const day = (date, extra = {}) => ({
  date,
  high: 10,
  low: 2,
  code: 1000,
  rain: 0,
  source: 'weatherapi',
  details: {
    text: 'Sunny', precip: 0, wind: 12, uv: 3, humidity: 60, sunrise: '07:40', sunset: '15:50', hours: [],
  },
  ...extra,
});

test('opens one day at a time and closes it again', () => {
  render(<DailyForecast days={[day('2026-12-03'), day('2026-12-04')]} />);
  // the day rows (each opened day also has its own Play button)
  const [today, fri] = screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-expanded'));
  expect(today).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(today);
  expect(today).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getAllByText('12 km/h')[0]).toBeInTheDocument();

  fireEvent.click(fri);
  expect(today).toHaveAttribute('aria-expanded', 'false');
  expect(fri).toHaveAttribute('aria-expanded', 'true');

  fireEvent.click(fri);
  expect(fri).toHaveAttribute('aria-expanded', 'false');
});

test('each day can be played on the sky', () => {
  render(<DailyForecast days={[day('2026-12-03'), day('2026-12-04')]} />);
  expect(screen.getByRole('button', { name: /play today on the sky/i })).toBeInTheDocument();
});
