import { sunEquatorial } from './skyOrientation';

// Which way up the moon hangs, seen from a city: its face turned as the
// sky turns it, its lit edge toward the sun. Near the equator an evening
// crescent lies on its back like a boat (the sun has set straight down
// below it); far north or south it stands upright, leaning; south of the
// equator the whole face is upside down. And through the night the face
// turns with the sky, as every star round the pole does.
//
// The moon is put on the ecliptic `phase` of a turn east of the sun (the
// phase is its age, the elongation near enough; its 5° off the ecliptic
// left out), at its hour angle from the sun's (`hour`, radians from solar
// noon), and both are seen against the zenith from latitude `lat`
// (degrees). Returns, on the screen (x right, y up, the zenith up):
//   north  the direction of the moon's north (the celestial pole's way)
//   lit    the direction of its lit edge, in the moon's own frame (x its
//          east limb, toward the sky's west; y its north)
const RAD = Math.PI / 180;
const OBLIQUITY = 23.44 * RAD;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return a.map((v) => v / l);
};
// v's part square to the line of sight m, normalised
const tangent = (v, m) => norm(v.map((x, i) => x - dot(v, m) * m[i]));

// east, north, up from latitude phi, for hour angle h, declination dec
const enu = (h, dec, phi) => [
  -Math.cos(dec) * Math.sin(h),
  Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * Math.cos(dec) * Math.cos(h),
  Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h),
];

export const moonOrientation = ({
  phase, hour, day, lat,
}) => {
  const fallback = { north: [0, lat < 0 ? -1 : 1], lit: [phase % 1 < 0.5 ? 1 : -1, 0] };
  if (![phase, hour, day, lat].every(Number.isFinite)) return fallback;
  const phi = lat * RAD;
  const sun = sunEquatorial(day);
  const lambdaSun = ((2 * Math.PI) / 365.2422) * (day - 80);
  const lambda = lambdaSun + phase * 2 * Math.PI;
  const ra = Math.atan2(Math.cos(OBLIQUITY) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(lambda));
  const m = enu(hour + sun.ra - ra, dec, phi);
  const s = enu(hour, sun.dec, phi);
  const pole = [0, Math.cos(phi), Math.sin(phi)];
  // the screen at the moon: the zenith's way up, right as seen facing it
  const up = tangent([0, 0, 1], m);
  if (!up.every(Number.isFinite) || Math.abs(dot(m, [0, 0, 1])) > 0.9999) return fallback;
  const right = cross(m, up);
  const onScreen = (v) => {
    const t = tangent(v, m);
    const x = dot(t, right);
    const y = dot(t, up);
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const north = onScreen(pole);
  const toSun = onScreen(s);
  // (the moon's x axis: its north turned a quarter clockwise)
  const west = [north[1], -north[0]];
  const lit = [
    toSun[0] * west[0] + toSun[1] * west[1],
    toSun[0] * north[0] + toSun[1] * north[1],
  ];
  return { north, lit };
};

export default moonOrientation;
