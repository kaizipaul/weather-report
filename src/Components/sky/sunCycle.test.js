import { sunCycle } from './sunCycle';

const at = (time) => sunCycle(time, '06:12 AM', '06:41 PM');

test('noon is bright and high, midnight dark', () => {
  expect(at('12:26')).toMatchObject({ day: 1, glow: 0 });
  expect(at('12:26').height).toBeGreaterThan(0.99);
  expect(at('2026-12-03 00:10')).toMatchObject({ day: 0, glow: 0, height: 0 });
});

test('sunset glows, low and fading into dusk', () => {
  const s = at('18:30');
  expect(s.glow).toBeGreaterThan(0.8);
  expect(s.height).toBeLessThan(0.1);
  expect(s.rising).toBe(0);
  expect(s.day).toBeGreaterThan(0.5);
  const dusk = at('19:10');
  expect(dusk.day).toBeLessThan(0.1);
  expect(dusk.glow).toBeGreaterThan(0.1);
  expect(at('16:30').glow).toBe(0);
});

test('sunrise glows and is marked as rising', () => {
  const s = at('06:20');
  expect(s.glow).toBeGreaterThan(0.6);
  expect(s.rising).toBe(1);
  expect(at('05:20').day).toBe(0);
});

test('missing or broken times give nothing', () => {
  expect(sunCycle(undefined, '06:00 AM', '06:00 PM')).toBeNull();
  expect(sunCycle('12:00', 'n/a', '06:00 PM')).toBeNull();
  expect(sunCycle('12:00 PM', '12:00 AM', '12:30 PM').day).toBe(1);
});
