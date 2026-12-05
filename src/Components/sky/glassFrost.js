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

export default glassFrost;
