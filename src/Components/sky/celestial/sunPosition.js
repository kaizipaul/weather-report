import { minutes } from '../sunCycle';
import { sunEquatorial } from './skyOrientation';

// The sun's true elevation above a city's horizon, for the physical sky.
//
// WeatherAPI gives each city's local time and today's sunrise and sunset, but
// not where the sun is. Solar noon falls halfway between sunrise and sunset;
// the hour angle runs 15° an hour from it, and with the city's latitude and
// the sun's declination for the date, the standard formula
//   sin(elevation) = sin φ sin δ + cos φ cos δ cos H
// gives the elevation, below the horizon too, so twilight and night follow.
const RAD = Math.PI / 180;

// day of the year (1-366) from "2026-12-03 15:20", else today's
export const dayOfYear = (localTime, today = new Date()) => {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(localTime || '');
  const date = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
    : new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((date - start) / 86400000) + 1;
};

// the sun's declination in radians (within ~1°; the same the stars use)
export const declination = (day) => sunEquatorial(day).dec;

// { elevation (radians), morning (before solar noon), hour (its hour angle,
// radians, 0 at solar noon), day (of the year) } or null without data
export const sunPosition = (localTime, sunrise, sunset, lat = 0) => {
  const now = minutes(localTime);
  const rise = minutes(sunrise);
  const set = minutes(sunset);
  if (now === null || rise === null || set === null || set <= rise) return null;
  const noon = (rise + set) / 2;
  let fromNoon = now - noon;
  // wrap round midnight, so 23:50 and 00:10 sit either side of it
  if (fromNoon > 720) fromNoon -= 1440;
  if (fromNoon < -720) fromNoon += 1440;
  const hour = fromNoon * 0.25 * RAD;
  const phi = lat * RAD;
  const day = dayOfYear(localTime);
  const delta = declination(day);
  const s = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(hour);
  return {
    elevation: Math.asin(Math.max(-1, Math.min(1, s))), morning: fromNoon < 0, hour, day,
  };
};

export default sunPosition;
