// Dew point from temperature (°C) and relative humidity (%), using the
// Magnus formula; only needed when the API doesn't send one.
export const dewPointOf = (tempC, humidity) => {
  const a = 17.62;
  const b = 243.12;
  const g = Math.log(Math.max(humidity, 1) / 100) + (a * tempC) / (b + tempC);
  return (b * g) / (a - g);
};

// How the air feels at a given dew point (°C). Dew point, unlike relative
// humidity, doesn't depend on temperature, so it tracks comfort well.
// [below °C, label, tone (shared text colours), level (this card's own colour)]
const LEVELS = [
  [10, 'Dry', 'dry', 'dry'],
  [16, 'Comfortable', 'ok', 'comfortable'],
  [18, 'Sticky', 'humid', 'sticky'],
  [21, 'Muggy', 'humid', 'muggy'],
  [24, 'Oppressive', 'harsh', 'oppressive'],
  [Infinity, 'Miserable', 'harsh', 'miserable'],
];

export const comfortOf = (dewPoint) => {
  const [, label, tone, level] = LEVELS.find(([below]) => Math.round(dewPoint) < below);
  return { label, tone, level };
};
