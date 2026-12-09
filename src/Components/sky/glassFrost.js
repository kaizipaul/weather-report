import { dewPoint } from './glassFog';

// How frosted the window is (0 clear to 1 heavily iced), from the air.
// Glass frosts when its surface falls below freezing with moisture in the
// air to freeze onto it. The glass runs colder than the air on a clear,
// calm night, losing its heat to the open sky (as a windscreen frosts
// when the air is still a degree or two above zero); wind and cloud keep
// it at the air's temperature, and by day the sky warms it. In deep cold
// the room's own moisture freezes on the inside of the pane, however dry
// the air outside.
//   tempC     air temperature (°C)
//   humidity  relative humidity (%), used when the dew point is missing
//   dewC      dew point (°C)
//   windKph   wind speed (km/h)
//   cover     how much of the sky is cloud (0..1)
//   isDay     daylight
// Returns null when there is nothing to go on.
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const glassTemp = ({
  tempC, windKph = 10, cover = 0.5, isDay = true,
}) => {
  const calm = 1 - smooth(4, 20, Number.isFinite(windKph) ? windKph : 10);
  const open = 1 - Math.min(1, Math.max(0, cover));
  // (up to ~3.5 °C under a clear, still night sky; a little by day)
  return tempC - 3.5 * open * calm * (isDay ? 0.25 : 1);
};

const glassFrost = ({
  tempC, humidity, dewC, windKph, cover, isDay,
} = {}) => {
  if (!Number.isFinite(tempC)) return null;
  let dew = dewC;
  if (!Number.isFinite(dew)) {
    if (!Number.isFinite(humidity)) return null;
    dew = dewPoint(tempC, humidity);
  }
  const glass = glassTemp({
    tempC, windKph, cover, isDay,
  });
  const freeze = smooth(1, -4, glass);
  const humid = smooth(8, 1, Math.max(0, tempC - dew));
  // the inside of the pane, in a hard frost
  const deep = smooth(-6, -18, tempC);
  return Math.round(Math.min(1, freeze * (0.3 + 0.7 * humid) + deep * 0.6) * 100) / 100;
};

// How fast it grows (seconds to grow about two thirds of the way): ice
// grows faster the further the glass is below freezing and the more
// moisture there is to feed it. Paced to be watched: a damp hard frost
// is mostly in within 20 s, a frosty morning within about half a minute,
// and only a dry or marginal one takes a minute and more.
export const frostPace = ({
  tempC, humidity, dewC, windKph, cover, isDay,
} = {}) => {
  if (!Number.isFinite(tempC)) return 30;
  let dew = dewC;
  if (!Number.isFinite(dew)) {
    dew = Number.isFinite(humidity) ? dewPoint(tempC, humidity) : tempC - 5;
  }
  const glass = glassTemp({
    tempC, windKph, cover, isDay,
  });
  const below = Math.min(1, Math.max(0, -glass / 5));
  const humid = smooth(8, 1, Math.max(0, tempC - dew));
  const drive = below * (0.35 + 0.65 * humid);
  return Math.round(40 - 32 * drive);
};

// Which way it grows (0 lace, 1 starbursts): the colder the glass, the
// faster vapour freezes onto the few places it first takes hold (a frozen
// droplet, a scratch), and long fern-like feathers race out from them;
// in milder frost, as on a day of light snow, crystals start everywhere
// at once and stay small, six-armed stars packed into a lace.
export const frostStyle = ({ tempC } = {}) => (
  Number.isFinite(tempC) ? Math.round(smooth(-8, -20, tempC) * 100) / 100 : 0.5
);

export default glassFrost;

// One step of the frost on the glass toward `target`, `dt` seconds on: it
// creeps in at the air's pace, thins slowly where the sun gets at it, and
// thaws briskly when the air turns warm (a new city, a warmer hour), as
// a pane brought in from the cold clears in a few seconds. A settled sky
// (a still frame, reduced motion) shows it as it stands.
const THIN = 15; // seconds: thinning under the sun
const THAW = 3; // seconds: thawing off in warm air
export const easeFrost = (now, target, dt, pace = 30, settled = false) => {
  if (settled) return target;
  let tau = pace;
  if (target < now) tau = target <= 0.005 ? THAW : THIN;
  const next = now + (target - now) * (1 - Math.exp(-Math.max(0, dt) / tau));
  // (the last wisp gone, not halving for ever)
  return Math.abs(next - target) < 0.004 ? target : next;
};
