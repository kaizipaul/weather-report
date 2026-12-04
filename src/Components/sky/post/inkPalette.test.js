import { inkFor } from './inkPalette';

const sky = (over) => ({
  day: 1, glow: 0, cover: 0, dark: 0, storm: 0, rain: 0, snow: 0, fog: 0, ...over,
});

test('a clear day: navy on cream', () => {
  const { ink, paper } = inkFor(sky());
  expect(ink[2]).toBeGreaterThan(ink[0]);
  expect(paper[0]).toBeGreaterThan(paper[2]);
});

test('sunset: a warm, sepia ink', () => {
  const { ink } = inkFor(sky({ glow: 1 }));
  expect(ink[0]).toBeGreaterThan(ink[2]);
});

test('a storm: graphite, nearly colourless', () => {
  const { ink } = inkFor(sky({ cover: 1, dark: 0.9, storm: 1 }));
  expect(Math.max(...ink) - Math.min(...ink)).toBeLessThan(0.05);
});

test('night: a dark indigo ink, a cool paper', () => {
  const { ink, paper } = inkFor(sky({ day: 0 }));
  expect(Math.max(...ink)).toBeLessThan(0.12);
  expect(paper[2]).toBeGreaterThan(paper[0]);
});

test('snow: the whitest paper', () => {
  const { paper } = inkFor(sky({ snow: 1, cover: 0.9, dark: 0.3 }));
  expect(Math.min(...paper)).toBeGreaterThan(0.9);
});
