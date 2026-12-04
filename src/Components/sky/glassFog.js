// How fogged the window is (0 clear to 1 heavy), from the air outside.
// Glass mists over when it is near the air's dew point: the closer the
// air is to saturation (temperature − dew point, the "spread"), and the
// colder it is (cold glass), the heavier the condensation.
//   tempC     air temperature (°C)
//   humidity  relative humidity (%), used when the dew point is missing
//   dewC      dew point (°C)
// Returns null when there is nothing to go on.
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// dew point from temperature and relative humidity (Magnus formula)
export const dewPoint = (tempC, humidity) => {
  const a = 17.62;
  const b = 243.12;
  const g = Math.log(Math.max(1, humidity) / 100) + (a * tempC) / (b + tempC);
  return (b * g) / (a - g);
};

export const glassFog = ({ tempC, humidity, dewC } = {}) => {
  if (!Number.isFinite(tempC)) return null;
  let dew = dewC;
  if (!Number.isFinite(dew)) {
    if (!Number.isFinite(humidity)) return null;
    dew = dewPoint(tempC, humidity);
  }
  const spread = Math.max(0, tempC - dew);
  const humid = smooth(7, 0.5, spread); // ~60% to ~100% humidity
  const chill = smooth(20, 4, tempC); // colder air, colder glass
  return Math.min(1, 0.1 + 0.6 * humid + 0.3 * chill * humid + 0.1 * chill);
};

export default glassFog;
