import {
  toMinutes, formatMinutes, formatSpan, sunPath,
} from './sunPath';

test('reads WeatherAPI and 24h times', () => {
  expect(toMinutes('07:41 AM')).toBe(461);
  expect(toMinutes('12:05 AM')).toBe(5);
  expect(toMinutes('12:30 PM')).toBe(750);
  expect(toMinutes('03:52 PM')).toBe(952);
  expect(toMinutes('9:05')).toBe(545);
  expect(Number.isNaN(toMinutes('No sunrise'))).toBe(true);
  expect(formatMinutes(952)).toBe('15:52');
  expect(formatSpan(491)).toBe('8h 11m');
});

test('puts the horizon through sunrise and sunset, peaking at solar noon', () => {
  const sun = sunPath({ sunrise: '07:41 AM', sunset: '03:52 PM', now: '15:20' });
  expect(sun.height(sun.rise)).toBeCloseTo(sun.horizon);
  expect(sun.height(sun.set)).toBeCloseTo(sun.horizon);
  expect(sun.height((sun.rise + sun.set) / 2)).toBeCloseTo(1);
  expect(sun.up).toBe(true);
  expect(sun.next).toEqual({ event: 'sunset', time: 952, in: 32 });
  expect(sun.daylight).toBe(491);
});

test('after sunset the next event is tomorrow’s sunrise', () => {
  const sun = sunPath({ sunrise: '07:41 AM', sunset: '03:52 PM', now: '22:00' });
  expect(sun.up).toBe(false);
  expect(sun.next).toEqual({ event: 'sunrise', time: 461, in: 120 + 461 });
});

test('polar day keeps the whole curve above the horizon', () => {
  const sun = sunPath({
    sunrise: 'No sunrise', sunset: 'No sunset', now: '03:00', sunUp: true,
  });
  expect(sun.polar).toBe(true);
  expect(sun.next).toBe(null);
  expect(sun.up).toBe(true);
});
