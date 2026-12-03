import { beaufort, directionWords } from './windInfo';

test('names the Beaufort force', () => {
  expect(beaufort(0)).toEqual({ force: 0, name: 'Calm' });
  expect(beaufort(19)).toEqual({ force: 3, name: 'Gentle breeze' });
  expect(beaufort(20)).toEqual({ force: 4, name: 'Moderate breeze' });
  expect(beaufort(130).force).toBe(12);
});

test('spells out compass points', () => {
  expect(directionWords('N')).toBe('north');
  expect(directionWords('SW')).toBe('southwest');
  expect(directionWords('WSW')).toBe('west-southwest');
  expect(directionWords('?')).toBe('?');
});
