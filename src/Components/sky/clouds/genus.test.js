import { GENERA, genusFor, genusLook } from './genus';
import { skyFor } from '../skyParams';

test('ten genera, each with its own look', () => {
  expect(Object.keys(GENERA)).toHaveLength(10);
  expect(genusLook('cs')).toMatchObject({ cs: 1, ci: 0, cover: 0 });
  expect(genusLook('cb')).toMatchObject({ storm: 1, flat: 0 });
  expect(genusLook('nope')).toBeNull();
});

test('partly cloudy: a mackerel sky in the morning, cumulus later, cirrus by evening', () => {
  expect(genusFor(1003, 8.5).ac).toBeGreaterThan(0.5);
  expect(genusFor(1003, 14).ac).toBe(0);
  expect(genusFor(1003, 18).ci).toBeGreaterThan(genusFor(1003, 14).ci);
});

test('drizzle falls from stratus, rain from nimbostratus, a front brings a halo', () => {
  expect(genusFor(1153, 10).flat).toBeGreaterThan(0.9);
  expect(genusFor(1189, 10).flat).toBeCloseTo(0.85);
  expect(genusFor(1063, 10).cs).toBeGreaterThan(0.5);
});

test('the sky carries the moment\'s clouds', () => {
  expect(skyFor(1000, true, 12)).toMatchObject({ ci: 0.45, flat: 0 });
  expect(skyFor(1009, true, 8).flat).toBe(1);
});
