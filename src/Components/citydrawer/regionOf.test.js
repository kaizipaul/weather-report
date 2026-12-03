import { regionOf } from './cityDrawer';

test('names the broadest region and the country', () => {
  expect(regionOf({ name: 'London', region: 'City of London, Greater London', country: 'United Kingdom' }))
    .toBe('Greater London · United Kingdom');
  expect(regionOf({ name: 'Buenos Aires', region: 'Distrito Federal', country: 'Argentina' }))
    .toBe('Distrito Federal · Argentina');
});

test('skips empty or repeated parts, falling back to the city name', () => {
  expect(regionOf({ name: 'Singapore', region: '', country: 'Singapore' })).toBe('Singapore');
  expect(regionOf({ name: 'Monaco', region: 'Monaco', country: 'Monaco' })).toBe('Monaco');
  expect(regionOf({ name: 'Nairobi', region: 'Nairobi Area', country: 'Kenya' })).toBe('Nairobi Area · Kenya');
});
