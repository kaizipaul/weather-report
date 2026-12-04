import { render } from '@testing-library/react';
import WeatherIcon, { moonPhaseKey, weatherLook } from './weatherIcon';

test('reads WeatherAPI moon phases', () => {
  expect(moonPhaseKey('Waxing Crescent')).toBe('waxing-crescent');
  expect(moonPhaseKey('First Quarter')).toBe('first-quarter');
  expect(moonPhaseKey('New Moon')).toBe('new');
  expect(moonPhaseKey('Full Moon')).toBe('full');
  expect(moonPhaseKey(null)).toBe('full');
  expect(moonPhaseKey('Blue')).toBe('full');
});

test('clear nights show the moon in its phase, or sparkles at new moon', () => {
  expect(weatherLook(1000, true)).toEqual({ name: 'sun', tone: 'sun' });
  expect(weatherLook(1000, false, 'Waning Gibbous')).toEqual({ name: 'moon-waning-gibbous', tone: 'moon' });
  expect(weatherLook(1000, false, 'New Moon')).toEqual({ name: 'sparkles', tone: 'moon' });
  expect(weatherLook(1003, false, 'Last Quarter').name).toBe('cloud-moon-last-quarter');
  expect(weatherLook(1063, false, 'New Moon')).toEqual({ name: 'cloud-sparkles-rain', tone: 'rain' });
  expect(weatherLook(1189, false, 'Full Moon')).toEqual({ name: 'rain', tone: 'rain' });
  expect(weatherLook(9999).name).toBe('cloud');
});

test('every condition has a drawing', () => {
  const codes = [1000, 1003, 1006, 1030, 1072, 1063, 1189, 1069, 1213, 1117, 1087, 9999];
  const phases = [null, 'New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];
  codes.forEach((code) => [true, false].forEach((isDay) => phases.forEach((phase) => {
    const { container } = render(<WeatherIcon code={code} isDay={isDay} moonPhase={phase} />);
    const svg = container.querySelector('svg.wx-icon');
    expect(svg).not.toBeNull();
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(0);
  })));
});
