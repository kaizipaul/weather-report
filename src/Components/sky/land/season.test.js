import grassSeason from './season';

test('Tuscany: green and flowering in spring, gold in late summer', () => {
  const spring = grassSeason({ lat: 43.3, day: 110, humidity: 65 });
  const august = grassSeason({ lat: 43.3, day: 225, humidity: 45 });
  expect(spring.green).toBeGreaterThan(0.75);
  expect(spring.bloom).toBeGreaterThan(0.6);
  expect(august.green).toBeLessThan(0.4);
  expect(august.bloom).toBeLessThan(0.1);
});

test('the south has its seasons half a year on', () => {
  const north = grassSeason({ lat: 52, day: 175 });
  const south = grassSeason({ lat: -52, day: 175 });
  expect(north.green).toBeGreaterThan(south.green + 0.5);
});

test('temperate winter is dull, summer green', () => {
  expect(grassSeason({ lat: 55, day: 15 }).green).toBeLessThan(0.35);
  expect(grassSeason({ lat: 55, day: 190 }).green).toBeGreaterThan(0.9);
});

test('tropics follow the rains: green in them, gold in the dry season', () => {
  // (Dar es Salaam: the long rains in March-May, dry June-September)
  expect(grassSeason({ lat: -6.8, day: 80, humidity: 85 }).green).toBeGreaterThan(0.9);
  expect(grassSeason({ lat: -6.8, day: 225, humidity: 35 }).green).toBeLessThan(0.15);
  // (and without the day's humidity, by the calendar alone)
  expect(grassSeason({ lat: -3, day: 115 }).green).toBeGreaterThan(0.55);
  expect(grassSeason({ lat: -3, day: 225 }).green).toBeLessThan(0.25);
});

test('the Sahel greens once, in its summer', () => {
  expect(grassSeason({ lat: 13, day: 220 }).green).toBeGreaterThan(0.6);
  expect(grassSeason({ lat: 13, day: 40 }).green).toBeLessThan(0.2);
});

test('without data: a middling year', () => {
  const g = grassSeason();
  expect(g.green).toBeGreaterThanOrEqual(0);
  expect(g.green).toBeLessThanOrEqual(1);
});
