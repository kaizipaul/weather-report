import { skyStyle } from './skyStyle';

test('clean by default; film when chosen, and kept', () => {
  expect(skyStyle.get()).toBe('clean');
  const heard = jest.fn();
  const stop = skyStyle.subscribe(heard);
  skyStyle.set('film');
  expect(skyStyle.get()).toBe('film');
  expect(localStorage.getItem('weather-report-sky-style')).toBe('film');
  skyStyle.set('sepia');
  expect(skyStyle.get()).toBe('film');
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
});
