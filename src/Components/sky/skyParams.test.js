import { skyFor } from './skyParams';

test('clear days are open, storms are dark and wet', () => {
  expect(skyFor(1000, true)).toMatchObject({ cover: 0.05, rain: 0, day: 1 });
  expect(skyFor(1000, false).day).toBe(0);
  const storm = skyFor(1276, true);
  expect(storm.storm).toBe(1);
  expect(storm.rain).toBe(1);
  expect(storm.cover).toBeGreaterThan(0.9);
  expect(skyFor(1225).snow).toBe(1);
  expect(skyFor(1135).fog).toBeGreaterThan(0.5);
});

test('every value stays between 0 and 1, unknown codes get grey skies', () => {
  [1000, 1003, 1009, 1135, 1195, 1207, 1225, 1282, 4242].forEach((code) => {
    Object.values(skyFor(code)).forEach((v) => {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    });
  });
  expect(skyFor(4242).cover).toBe(0.7);
});
