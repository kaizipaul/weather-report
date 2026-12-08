import { lightFor, lightMoved, rimAngle } from './skyLight';

const base = { sunUv: [0.8, 0.3], moonUv: [0.78, 0.8] };

test('by day, the sun: where it is (y down), strong under a clear sky', () => {
  const l = lightFor({ ...base, day: 1 });
  expect(l).toMatchObject({ x: 0.8, y: 0.7, strength: 1 });
  expect(l.color).toEqual([255, 250, 240]);
});

test('golden hour warms it; cloud and a dark storm dim it', () => {
  expect(lightFor({ ...base, day: 0.6, glow: 1 }).color).toEqual([255, 186, 120]);
  expect(lightFor({
    ...base, day: 1, cover: 1, dark: 1,
  }).strength).toBeCloseTo(0.05);
});

test('at night, the moon (by its phase), cooler and fainter', () => {
  const l = lightFor({
    ...base, day: 0, moonLit: 1, moonUp: 1,
  });
  expect(l).toMatchObject({ x: 0.78, strength: 0.55 });
  expect(l.y).toBeCloseTo(0.2);
  expect(l.color).toEqual([196, 212, 255]);
  // a new moon gives nothing to catch
  expect(lightFor({
    ...base, day: 0, moonLit: 0, moonUp: 1,
  }).strength).toBe(0);
});

test('a sun far off screen is held near it', () => {
  expect(lightFor({ ...base, sunUv: [-10, -10] })).toMatchObject({ x: -2, y: 3 });
});

test('the rim faces the light', () => {
  const box = {
    left: 100, top: 100, width: 200, height: 100,
  };
  // light straight above the box's centre: 0°; to its right: 90°
  expect(rimAngle(box, { x: 0.2, y: 0 }, 1000, 1000)).toBe(0);
  expect(rimAngle(box, { x: 1, y: 0.15 }, 1000, 1000)).toBe(90);
  expect(rimAngle(box, { x: 0.2, y: 1 }, 1000, 1000)).toBe(180);
});

test('small changes are not sent again', () => {
  const a = lightFor({ ...base, day: 1 });
  expect(lightMoved(a, { ...a, x: a.x + 0.005 })).toBe(false);
  expect(lightMoved(a, { ...a, x: a.x + 0.05 })).toBe(true);
  expect(lightMoved(null, a)).toBe(true);
});
