import { vi } from 'vitest';
import {
  classify, landSeed, lookupLand, samplePoints,
} from './landKind';

const ring = (centre, around) => [centre, ...around];

test('a coast: two or more points round the city are sea (0 m)', () => {
  expect(classify(ring(12, [0, 0, 5, 8, 14, 20, 9, 3, 0, 0, 0, 30, 40, 22, 11, 6]))).toBe('sea');
});

test('one stray zero is not a coast', () => {
  expect(classify(ring(80, [0, 70, 75, 90, 85, 60, 72, 88, 95, 70, 66, 81, 93, 74, 79, 84]))).toBe('plain');
});

test('ground that rises and falls 120 m or more is hills', () => {
  expect(classify(ring(1650, [1600, 1820, 1710, 1580, 1900, 1670, 1640, 1750,
    1500, 2100, 1800, 1550, 1950, 1700, 1600, 1680]))).toBe('hills');
});

test('a high, flat plateau is a plain', () => {
  expect(classify(ring(1600, [1590, 1610, 1620, 1580, 1605, 1600, 1615, 1595,
    1570, 1630, 1640, 1585, 1600, 1610, 1625, 1590]))).toBe('plain');
});

test('polders below sea level are land, not sea', () => {
  expect(classify(ring(-3, [-4, -2, -5, 1, 2, -1, -3, 3, -6, 2, 4, -2, 1, -4, 3, 2]))).toBe('plain');
});

test('nothing to go on: unknown', () => {
  expect(classify(null)).toBeNull();
  expect(classify([5])).toBeNull();
});

test('the city and two rings of eight round it, 6 and 18 km out', () => {
  const pts = samplePoints(-6.8, 39.28);
  expect(pts).toHaveLength(17);
  expect(pts[0]).toEqual({ lat: -6.8, lon: 39.28 });
  // due north, 6 km: about 0.054° of latitude
  expect(pts[1].lat - -6.8).toBeCloseTo(6 / 111.2, 4);
  expect(pts[1].lon).toBeCloseTo(39.28, 6);
});

test('the same city always gets the same hills', () => {
  expect(landSeed(51.5, -0.12)).toBe(landSeed(51.5, -0.12));
  expect(landSeed(51.5, -0.12)).not.toBe(landSeed(-6.8, 39.28));
});

test('looked up once, then kept on the device', async () => {
  localStorage.clear();
  const elevation = [12, 0, 0, 5, 8, 14, 20, 9, 3, 0, 0, 0, 30, 40, 22, 11, 6];
  global.fetch = vi.fn(() => Promise.resolve({
    ok: true, json: () => Promise.resolve({ elevation }),
  }));
  await expect(lookupLand(-6.8, 39.28)).resolves.toBe('sea');
  await expect(lookupLand(-6.8, 39.28)).resolves.toBe('sea');
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch.mock.calls[0][0]).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\/elevation\?latitude=/);
});

test('a failed lookup is not kept', async () => {
  localStorage.clear();
  global.fetch = vi.fn(() => Promise.resolve({ ok: false }));
  await expect(lookupLand(10, 10)).resolves.toBeNull();
  expect(localStorage.getItem('weather-report-land')).toBeNull();
});
