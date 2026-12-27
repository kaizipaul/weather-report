import { horizontal, sunEquatorial } from './skyOrientation';

// Where the moon is. Its place among the stars from the date (the
// Astronomical Almanac's low-precision series: within about a third of a
// degree, its ~5° swing above and below the sun's path included), then
// seen from a city as the sky renderer sees the sun: from the sun's hour
// angle and the day of the year, so the moon keeps its true place beside
// the sun however the sky is set (?time=, a scrubbed day).
const RAD = Math.PI / 180;
const OBLIQUITY = 23.44 * RAD;
const J2000 = Date.UTC(2000, 0, 1, 12);

const wrap = (deg) => ((deg % 360) + 360) % 360;

/**
 * The moon at an instant (ms): its ecliptic latitude `beta` (radians, +
 * north of the sun's path), its `phase` (0 new, 0.5 full: its
 * elongation from the sun, a share of a turn, as moonPhase.js gives it)
 * and its ecliptic longitude `lambda` (radians).
 */
export const moonEphemeris = (ms = Date.now()) => {
  const d = (ms - J2000) / 86400000;
  const T = d / 36525;
  const s = (deg) => Math.sin(deg * RAD);
  const lon = 218.32 + 481267.881 * T
    + 6.29 * s(135.0 + 477198.87 * T) - 1.27 * s(259.3 - 413335.36 * T)
    + 0.66 * s(235.7 + 890534.22 * T) + 0.21 * s(269.9 + 954397.74 * T)
    - 0.19 * s(357.5 + 35999.05 * T) - 0.11 * s(186.5 + 966404.03 * T);
  const lat = 5.13 * s(93.3 + 483202.02 * T) + 0.28 * s(228.2 + 960400.89 * T)
    - 0.28 * s(318.3 + 6003.15 * T) - 0.17 * s(217.6 - 407332.21 * T);
  // (the sun's, as the same almanac gives it)
  const g = 357.529 + 0.98560028 * d;
  const sunLon = 280.459 + 0.98564736 * d + 1.915 * s(g) + 0.02 * s(2 * g);
  return { beta: lat * RAD, phase: wrap(lon - sunLon) / 360, lambda: wrap(lon) * RAD };
};

/**
 * Where the moon stands in a city's sky: `phase` (its elongation east of
 * the sun) and `beta` (above or below the sun's path), at the sun's hour
 * angle `hour` (radians from solar noon), on day of the year `day`, from
 * latitude `lat` (degrees). Returns its altitude (radians, seen from the
 * ground: the moon is near enough that it sits up to a degree lower than
 * from the Earth's centre), its azimuth (from north through east), `rel`
 * its azimuth from the sun's (+ further round through east: the sky
 * renderer's world is turned to face the sun), and its hour angle and
 * declination.
 */
export const moonSky = ({
  phase, beta = 0, hour, day, lat,
}) => {
  if (![phase, beta, hour, day, lat].every(Number.isFinite)) return null;
  const phi = lat * RAD;
  const sun = sunEquatorial(day);
  const lambda = ((2 * Math.PI) / 365.2422) * (day - 80) + phase * 2 * Math.PI;
  const dec = Math.asin(Math.sin(beta) * Math.cos(OBLIQUITY)
    + Math.cos(beta) * Math.sin(OBLIQUITY) * Math.sin(lambda));
  const ra = Math.atan2(
    Math.sin(lambda) * Math.cos(OBLIQUITY) - Math.tan(beta) * Math.sin(OBLIQUITY),
    Math.cos(lambda),
  );
  const ha = hour + sun.ra - ra;
  const { alt: geo, az } = horizontal(ha, dec, phi);
  const alt = geo - 0.95 * RAD * Math.cos(geo);
  const sunAz = horizontal(hour, sun.dec, phi).az;
  const rel = Math.atan2(Math.sin(az - sunAz), Math.cos(az - sunAz));
  return {
    alt, az, rel, ha, dec,
  };
};

export default moonSky;
