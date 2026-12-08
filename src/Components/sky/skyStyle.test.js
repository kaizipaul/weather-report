import { vi } from 'vitest';
import { skyStyle } from './skyStyle';

test('clean by default; film when chosen, and kept', () => {
  expect(skyStyle.get()).toBe('clean');
  const heard = vi.fn();
  const stop = skyStyle.subscribe(heard);
  skyStyle.set('film');
  expect(skyStyle.get()).toBe('film');
  expect(localStorage.getItem('weather-report-sky-style')).toBe('film');
  skyStyle.set('sepia');
  expect(skyStyle.get()).toBe('film');
  skyStyle.set('halftone');
  expect(skyStyle.get()).toBe('halftone');
  expect(heard).toHaveBeenCalledTimes(2);
  stop();
});
