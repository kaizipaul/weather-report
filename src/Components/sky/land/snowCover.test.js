import { snowLook, snowStateFrom } from './snowCover';

const hours = (n, fall) => ({
  time: Array.from({ length: n }, (_, i) => `2026-01-0${1 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`),
  snowfall: Array.from({ length: n }, (_, i) => fall(i)),
});

test('reads depth, the last 24 hours of snowfall and the temperature', () => {
  const json = {
    current: { time: '2026-01-02T10:00', snow_depth: 0.12, temperature_2m: -3 },
    hourly: hours(48, (i) => (i >= 30 ? 0.5 : 0.2)),
  };
  const s = snowStateFrom(json);
  expect(s.depth).toBe(0.12);
  expect(s.tempC).toBe(-3);
  // hours 11..34 of the series: 19 at 0.2, 5 at 0.5
  expect(s.fresh).toBeCloseTo(6.3, 1);
});

test('no data, no snow', () => {
  expect(snowStateFrom(null)).toBeNull();
  expect(snowLook(null)).toEqual({
    cover: 0, trees: 0, thaw: 0, deep: 0, most: 0, cold: 0,
  });
});

test('a dusting, then white over', () => {
  const dust = snowLook({ depth: 0.01, fresh: 1, tempC: -2 });
  const deep = snowLook({ depth: 0.2, fresh: 0, tempC: -5 });
  expect(dust.cover).toBeGreaterThan(0.15);
  expect(dust.cover).toBeLessThan(0.6);
  expect(deep.cover).toBe(1);
  // old snow has gone from the trees
  expect(deep.trees).toBe(0);
});

test('fresh snow on the trees; a thaw takes it and breaks the cover', () => {
  const fresh = snowLook({ depth: 0.15, fresh: 8, tempC: -4 });
  const thaw = snowLook({ depth: 0.15, fresh: 8, tempC: 4 });
  expect(fresh.trees).toBeGreaterThan(0.9);
  expect(thaw.trees).toBeLessThan(0.1);
  expect(thaw.cover).toBeLessThan(fresh.cover);
  expect(thaw.thaw).toBeGreaterThan(0.8);
});

test('under a deep build-up the trees and hedgerows stay dark', () => {
  expect(snowLook({ depth: 0.1, fresh: 6, tempC: -5 }).trees).toBeGreaterThan(0.9);
  expect(snowLook({ depth: 0.5, fresh: 6, tempC: -5 }).trees).toBe(0);
});

test('drifts only where it has built up deep', () => {
  expect(snowLook({ depth: 0.08, fresh: 0, tempC: -5 }).deep).toBe(0);
  expect(snowLook({ depth: 0.6, fresh: 0, tempC: -5 }).deep).toBe(1);
});

test('the most packed: only past ~60 cm, full by 2 m', () => {
  expect(snowLook({ depth: 0.4, fresh: 0, tempC: -10 }).most).toBe(0);
  expect(snowLook({ depth: 2.5, fresh: 0, tempC: -10 }).most).toBe(1);
});

test('the deeper the cold, the bluer its shadows', () => {
  expect(snowLook({ depth: 0.3, fresh: 0, tempC: -2 }).cold).toBe(0);
  expect(snowLook({ depth: 0.3, fresh: 0, tempC: -30 }).cold).toBe(1);
});
