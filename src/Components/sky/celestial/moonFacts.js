import { moonEphemeris, moonSky } from './moonPosition';
import { moonOrientation } from './moonTilt';
import { illumination, phaseName } from './moonPhase';

// What the Moon card and its drawer tell: tonight's moon for a city, from
// the date alone (the same low-precision almanac series moonPosition.js
// uses, good to a few minutes for rising and setting).
const RAD = Math.PI / 180;
const DAY = 86400000;
const HOUR = 3600000;
const J2000 = Date.UTC(2000, 0, 1, 12);
const SYNODIC = 29.530588853;
// the moon's centre when its top edge touches the horizon, the air's
// bending included (moonSky's altitude is already seen from the ground)
const RISE_ALT = -0.825 * RAD;
// a full moon this close is called a supermoon (within about 90% of its
// closest approach)
export const SUPERMOON_KM = 361000;

const centuries = (ms) => (ms - J2000) / DAY / 36525;
const cosd = (deg) => Math.cos(deg * RAD);

/** How far the moon is from the Earth's centre (km), from its parallax. */
export const moonDistance = (ms = Date.now()) => {
  const T = centuries(ms);
  const parallax = 0.9508 + 0.0518 * cosd(134.9 + 477198.85 * T)
    + 0.0095 * cosd(259.2 - 413335.38 * T) + 0.0078 * cosd(235.7 + 890534.23 * T)
    + 0.0028 * cosd(269.9 + 954397.7 * T);
  return 6378.14 / Math.sin(parallax * RAD);
};

/**
 * The moon's wobble (optical libration, Meeus ch. 53): the point of its
 * face turned toward us, as selenographic longitude `l` and latitude `b`
 * (radians). Over a month it nods some 6.7° north and south and turns some
 * 7.9° east and west, so a little more of each limb comes into view.
 */
export const moonLibration = (ms = Date.now()) => {
  const T = centuries(ms);
  const { lambda, beta } = moonEphemeris(ms);
  const node = (125.0445479 - 1934.1362891 * T) * RAD;
  const F = (93.272095 + 483202.0175233 * T) * RAD;
  const I = 1.54242 * RAD;
  const W = lambda - node;
  const A = Math.atan2(
    Math.sin(W) * Math.cos(beta) * Math.cos(I) - Math.sin(beta) * Math.sin(I),
    Math.cos(W) * Math.cos(beta),
  );
  const l = A - F;
  return {
    l: Math.atan2(Math.sin(l), Math.cos(l)),
    b: Math.asin(-Math.sin(W) * Math.cos(beta) * Math.sin(I) - Math.sin(beta) * Math.cos(I)),
  };
};

// the sun's hour angle (radians from solar noon, by the longitude) and the
// day of the year at an instant, as moonSky and moonOrientation take them
const sunClock = (ms, lon) => {
  const solar = ms + (lon / 15) * HOUR;
  const d = new Date(solar);
  const day = Math.floor((solar - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY) + 1;
  const hours = (((solar / HOUR) % 24) + 24) % 24;
  return { hour: (hours - 12) * 15 * RAD, day };
};

/** Where the moon is in a city's sky at an instant, and how it hangs. */
export const moonAt = (ms, lat, lon) => {
  const { phase, beta } = moonEphemeris(ms);
  const where = {
    phase, beta, ...sunClock(ms, lon), lat,
  };
  return { ...where, sky: moonSky(where), orientation: moonOrientation(where) };
};

const altAt = (ms, lat, lon) => moonAt(ms, lat, lon).sky.alt - RISE_ALT;

// the instant between a and b where f changes sign, to the minute
const bisect = (f, a, b) => {
  let lo = a;
  let hi = b;
  const up = f(lo) < 0;
  while (hi - lo > 30000) {
    const mid = (lo + hi) / 2;
    if ((f(mid) < 0) === up) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
};

/**
 * When the moon rises and sets in the 24 hours from `from` (ms; a city's
 * midnight). Either is null on a day without one: the moon rises some 50
 * minutes later each day, so about once a month a day misses each.
 */
export const moonRiseSet = ({ from, lat, lon }) => {
  if (![from, lat, lon].every(Number.isFinite)) return { rise: null, set: null };
  const step = 10 * 60000;
  const f = (ms) => altAt(ms, lat, lon);
  let rise = null;
  let set = null;
  let prev = f(from);
  for (let t = from + step; t <= from + DAY; t += step) {
    const now = f(t);
    if (rise === null && prev < 0 && now >= 0) rise = bisect(f, t - step, t);
    if (set === null && prev >= 0 && now < 0) set = bisect(f, t - step, t);
    prev = now;
  }
  return { rise, set };
};

/**
 * The next instant after `ms` the moon reaches `phase` (0 new, 0.25 first
 * quarter, 0.5 full, 0.75 last quarter).
 */
export const nextPhase = (ms, phase) => {
  const gap = (t) => {
    const d = moonEphemeris(t).phase - phase;
    return d - Math.round(d);
  };
  const step = 6 * HOUR;
  let t = ms;
  let prev = gap(t);
  for (let i = 0; i < 130; i += 1) {
    const next = gap(t + step);
    // (rising through zero; the jump from +½ to -½ is the far side)
    if (prev < 0 && next >= 0 && next - prev < 0.25) return bisect(gap, t, t + step);
    t += step;
    prev = next;
  }
  return null;
};

/**
 * Everything the Moon card and drawer show for an instant `ms` in a city
 * (`lat`, `lon` in degrees; `utcOffset` its clock's minutes ahead of UTC,
 * for its own midnight): the phase (0 new, 0.5 full) and its name, how much
 * is lit (0-1), its age (days since new), today's rising and setting, the
 * next full and new moons (ms), the distance (km), whether it is a
 * supermoon (and whether the next full moon is one), the wobble
 * (moonLibration) and how it hangs (moonTilt.js: { north, lit }).
 */
export const moonFacts = ({
  ms = Date.now(), lat = 0, lon = 0, utcOffset = 0,
}) => {
  const at = moonAt(ms, lat, lon);
  const lit = illumination(at.phase);
  const shift = utcOffset * 60000;
  const midnight = Math.floor((ms + shift) / DAY) * DAY - shift;
  const nextFull = nextPhase(ms, 0.5);
  const km = moonDistance(ms);
  return {
    phase: at.phase,
    name: phaseName(at.phase),
    lit,
    age: at.phase * SYNODIC,
    ...moonRiseSet({ from: midnight, lat, lon }),
    nextFull,
    nextNew: nextPhase(ms, 0),
    km,
    supermoon: lit > 0.97 && km < SUPERMOON_KM,
    superFull: nextFull !== null && moonDistance(nextFull) < SUPERMOON_KM,
    libration: moonLibration(ms),
    orientation: at.orientation,
    alt: at.sky?.alt ?? null,
  };
};

export default moonFacts;
