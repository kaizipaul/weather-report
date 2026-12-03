import tempGradient from './tempScale';

test('pins colour stops to absolute temperatures on the track', () => {
  const g = tempGradient(0, 20);
  expect(g).toMatch(/^linear-gradient\(in oklch 90deg, /);
  expect(g).toContain('var(--wx-rain) 0.0%'); // 0° at the left edge
  expect(g).toContain('var(--fair) 75.0%'); // 15° three-quarters along
  expect(g).toContain('var(--accent) 150.0%'); // 30° beyond the right edge
});
