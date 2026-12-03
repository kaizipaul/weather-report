import { dewPointOf, comfortOf } from './dewPoint';

test('works out dew point from temperature and humidity', () => {
  expect(dewPointOf(10.5, 95)).toBeCloseTo(9.7, 0);
  expect(dewPointOf(30, 50)).toBeCloseTo(18.4, 0);
  expect(dewPointOf(20, 100)).toBeCloseTo(20, 5);
});

test('labels comfort by dew point', () => {
  expect(comfortOf(-3).label).toBe('Dry');
  expect(comfortOf(9.6).label).toBe('Comfortable');
  expect(comfortOf(19).label).toBe('Muggy');
  expect(comfortOf(26)).toEqual({ label: 'Miserable', tone: 'harsh', level: 'miserable' });
  expect(comfortOf(17).level).toBe('sticky');
});
