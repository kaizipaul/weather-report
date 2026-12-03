// Pure helpers for the instrument cards, kept apart so they can be tested.

// ---- Visibility (km) ----
const VISIBILITY = [
  [1, 'Fog', 'harsh'],
  [2, 'Mist', 'humid'],
  [5, 'Haze', 'humid'],
  [10, 'Fair', 'ok'],
  [Infinity, 'Clear', 'ok'],
];
export const visibilityOf = (km) => {
  const [, label, tone] = VISIBILITY.find(([below]) => km < below);
  return { label, tone };
};
// position on a log scale from 0.1 km to 10 km, 0..1
export const visibilityAt = (km) => {
  const f = (Math.log10(Math.max(km, 0.1)) + 1) / 2;
  return Math.min(1, Math.max(0, f));
};

// ---- Pressure (hPa) ----
export const PRESSURE_MIN = 960;
export const PRESSURE_MAX = 1060;
export const PRESSURE_STANDARD = 1013;
export const pressureAt = (hpa) => Math.min(1, Math.max(0,
  (hpa - PRESSURE_MIN) / (PRESSURE_MAX - PRESSURE_MIN)));

// ---- Rain gauge (mm) ----
const GAUGE_SCALES = [1, 2, 5, 10, 20, 50, 100, 200];
export const gaugeMax = (...mm) => {
  const most = Math.max(0, ...mm.filter((v) => Number.isFinite(v)));
  const fits = GAUGE_SCALES.find((top) => most <= top * 0.9);
  return fits || GAUGE_SCALES[GAUGE_SCALES.length - 1];
};

// ---- Thermometer (°C) ----
// A window around both readings, padded and snapped to 5°.
export const thermoRange = (actual, feels) => {
  const lo = Math.floor((Math.min(actual, feels) - 6) / 5) * 5;
  const hi = Math.ceil((Math.max(actual, feels) + 6) / 5) * 5;
  return [lo, hi];
};

export const feelsReason = (actual, feels) => {
  const diff = Math.round(feels) - Math.round(actual);
  if (diff === 0) return 'Same as the actual temperature.';
  const by = `${Math.abs(diff)}°`;
  return diff < 0
    ? `Wind makes it feel ${by} colder.`
    : `Humidity makes it feel ${by} warmer.`;
};
