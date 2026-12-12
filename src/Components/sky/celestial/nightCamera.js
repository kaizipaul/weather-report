import { horizontal, sunEquatorial } from './skyOrientation';

// Where the camera looks at night. By day it faces the sun (view.js); the
// night chooses its moments, as a person on a beach would turn round for
// the moonrise:
//
// - twilight: with the moon up near where the sun has gone (an evening
//   crescent in the west, a waning one in the east before dawn), the
//   camera frames the two together, the afterglow and the moon
// - a bright moon (half lit or more), once it is dark: the camera turns
//   to it, already up in the east at dusk before full, or a few minutes
//   before it rises after full (the sky brightens over the horizon first)
// - a long night (14 hours or more, a northern or southern winter): any
//   moon but the new, from when it is dark and up
//
// It follows the moon some three hours, tilting up as it climbs (but not
// past ~60°: overhead, no frame holds both it and the horizon), then lets
// it go, the tilt easing back level, still facing its way; and about 45
// minutes before sunrise it turns back east for the dawn.
//
// All of it from the clock (the sun's hour angle `hour`, radians from solar
// noon; the day of the year; the latitude, degrees) and the moon (`moon`:
// moonPosition.js moonSky, and its phase), never from what it did before,
// so a scrubbed or jumped clock finds the same view at once. Returns:
//   look  { az, x, w }: the azimuth (radians from the sun's, + through
//         east) to put at x across the screen (NDC), and how much (0 the
//         sun's usual view, 1 this)
//   lift  { alt, w }: the altitude (radians) to bring into the frame by
//         tilting up, and how much
const RAD = Math.PI / 180;
const TURN = 2 * Math.PI;
const HOUR = Math.PI / 12;
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// the hour angle at which a body of declination dec rises or sets, its
// centre at altitude h0 (radians) from the Earth's centre
const halfArc = (dec, phi, h0 = 0) => Math.acos(clamp(
  (Math.sin(h0) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)),
  -1,
  1,
));

const NONE = { look: { az: 0, x: 0, w: 0 }, lift: { alt: 0, w: 0 } };

export const nightCamera = ({
  hour, day, lat, moon, phase,
}) => {
  if (!moon || ![hour, day, lat, phase].every(Number.isFinite)) return NONE;
  const phi = clamp(lat, -89, 89) * RAD;
  const sunDec = sunEquatorial(day).dec;
  const sunAlt = horizontal(hour, sunDec, phi).alt;
  const sunArc = halfArc(sunDec, phi);
  const nightHours = 24 - (2 * sunArc) / HOUR;
  const toSunrise = mod(-sunArc - hour, TURN) / HOUR;
  const sinceSunset = mod(hour - sunArc, TURN) / HOUR;
  const lit = (1 - Math.cos(phase * TURN)) / 2;

  // the moon: up (as its disk clears the horizon), how long since it rose
  // and till it rises (hours; it keeps ~15° an hour, as the sky turns)
  // (it shows a degree late: near as it is, from the ground it sits a
  // degree lower than from the Earth's centre)
  const moonArc = halfArc(moon.dec, phi, 0.95 * RAD);
  const up = smooth(-0.015, 0.005, moon.alt);
  const sinceRise = mod(moon.ha + moonArc, TURN) / HOUR;
  const toRise = mod(-moonArc - moon.ha, TURN) / HOUR;

  // a moment: dark enough (the sun 2-6° down), a moon worth turning for
  const dark = smooth(-2 * RAD, -6 * RAD, sunAlt);
  const worth = Math.max(
    smooth(0.45, 0.55, lit),
    smooth(13.5, 14.5, nightHours) * smooth(0.03, 0.07, lit),
  );
  // (it begins when both it is dark, some 25 minutes after sunset, and
  // the moon is up; or a few minutes before a moon rising in the dark)
  const since = Math.min(sinceRise, sinceSunset - 0.4);
  const rising = (1 - up) * smooth(0.25, 0.08, toRise);
  // (and ends some 45 minutes before sunrise, the camera back on the dawn)
  const dawn = smooth(0.6, 0.9, toSunrise);
  const moment = worth * dark * Math.max(up, rising) * dawn;
  const follow = 1 - smooth(2.75, 3.25, since);
  const notTooHigh = 1 - smooth(57 * RAD, 63 * RAD, moon.alt);

  // twilight: the moon up within ~70° of the sun's way, the sun between a
  // little above the horizon and the end of twilight
  const twilight = smooth(3 * RAD, 0, sunAlt) * (1 - smooth(-10 * RAD, -16 * RAD, sunAlt))
    * up * (1 - smooth(60 * RAD, 80 * RAD, Math.abs(moon.rel)));

  if (moment >= twilight) {
    return {
      look: { az: moon.rel, x: 0.3, w: moment },
      lift: { alt: moon.alt, w: moment * follow * notTooHigh },
    };
  }
  // (between the sun and the moon, both in the frame)
  return {
    look: { az: moon.rel / 2, x: 0, w: twilight },
    lift: { alt: moon.alt, w: twilight * notTooHigh },
  };
};

export default nightCamera;
