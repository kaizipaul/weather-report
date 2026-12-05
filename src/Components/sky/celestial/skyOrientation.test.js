import {
  equatorialVector, horizontal, skyOrientation, sunEquatorial,
} from './skyOrientation';

const RAD = Math.PI / 180;
const apply = (m, [x, y, z]) => [
  m[0] * x + m[3] * y + m[6] * z,
  m[1] * x + m[4] * y + m[7] * z,
  m[2] * x + m[5] * y + m[8] * z,
];

test('the sun sits at the equinox point in March and +23° in June', () => {
  const march = sunEquatorial(80);
  expect(Math.abs(march.ra)).toBeLessThan(0.02);
  expect(Math.abs(march.dec)).toBeLessThan(0.01);
  expect(sunEquatorial(172).dec / RAD).toBeGreaterThan(23);
});

test('a body on the meridian at the equator crosses the zenith', () => {
  const { alt } = horizontal(0, 0, 0);
  expect(alt / RAD).toBeCloseTo(90, 5);
});

test('the north celestial pole stands at the latitude, due north', () => {
  const m = skyOrientation({ hour: 0, day: 172, lat: 51.5 });
  const [x, y, z] = apply(m, [0, 0, 1]);
  expect(Math.asin(y) / RAD).toBeCloseTo(51.5, 3);
  // at noon the camera faces the sun, due south, so north is behind it
  expect(z).toBeGreaterThan(0);
  expect(Math.abs(x)).toBeLessThan(1e-6);
});

test('the rotation keeps vectors unit length', () => {
  const m = skyOrientation({ hour: 1.3, day: 340, lat: -6.8 });
  const v = apply(m, equatorialVector(1.2, 0.4));
  expect(Math.hypot(...v)).toBeCloseTo(1, 6);
});

test('the sun itself lands straight ahead (-z), at its elevation', () => {
  const day = 340;
  const hour = -0.7;
  const lat = 51.5;
  const sun = sunEquatorial(day);
  const m = skyOrientation({ hour, day, lat });
  const [x, y, z] = apply(m, equatorialVector(sun.ra, sun.dec));
  expect(Math.abs(x)).toBeLessThan(1e-6);
  expect(z).toBeLessThan(0);
  expect(Math.asin(y)).toBeCloseTo(horizontal(hour, sun.dec, lat * RAD).alt, 6);
});
