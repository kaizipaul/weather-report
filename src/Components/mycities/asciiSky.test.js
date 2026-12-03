import { sceneFor, skyFor, stormLevel } from './asciiSky';

const frame = (piece, t = 0.05) => piece.default()(t).split('\n');

test('conditions map to scenes and storms to strengths', () => {
  expect(sceneFor(1000)).toBe('clear');
  expect(sceneFor(1195)).toBe('rain');
  expect(sceneFor(1225)).toBe('snow');
  expect(sceneFor(9999)).toBe('cloudy');
  expect(stormLevel(1087)).toBe('possible');
  expect(stormLevel(1273)).toBe('patchy');
  expect(stormLevel(1276)).toBe('heavy');
});

test.each([1000, 1003, 1009, 1135, 1153, 1195, 1207, 1225, 1087, 1273, 1276])(
  'the sky for %i fills the card and keeps off the name and bottom row',
  (code) => {
    [true, false].forEach((isDay) => {
      const lines = frame(skyFor({
        code, isDay, seed: 3, cols: 56, rows: 11, bottom: 9,
      }));
      expect(lines).toHaveLength(11);
      lines.forEach((line) => expect(line.length).toBe(56));
      expect(lines.slice(9).join('').trim()).toBe('');
      // the city name's and the temperature's corners
      expect(lines.slice(0, 5).map((l) => l.slice(0, 18)).join('').trim()).toBe('');
      expect(lines.slice(0, 6).map((l) => l.slice(48)).join('').trim()).toBe('');
      expect(lines.join('').trim().length).toBeGreaterThan(10);
    });
  },
);
