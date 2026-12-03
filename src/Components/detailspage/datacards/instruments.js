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
// The focused window: today's low to high, widened to take in the actual
// and felt temperatures, with a degree of room either side.
export const focusRange = ({
  actual, feels, low = actual, high = actual,
}) => [
  Math.floor(Math.min(low, actual, feels)) - 1,
  Math.ceil(Math.max(high, actual, feels)) + 1,
];

// The whole tube: at least -20° to 40°, widened past the window if needed.
export const tubeRange = ([wLo, wHi]) => [
  Math.min(-20, Math.floor((wLo - 5) / 5) * 5),
  Math.max(40, Math.ceil((wHi + 5) / 5) * 5),
];

// A piecewise scale from temperature to 0 (bottom) .. 1 (top). The window
// is magnified to take `focus` of the tube; the rest share what's left.
export const loupeScale = ([lo, hi], [wLo, wHi], focus = 0.55) => {
  const outside = (hi - lo) - (wHi - wLo) || 1;
  const below = ((wLo - lo) / outside) * (1 - focus);
  return (t) => {
    if (t <= wLo) return ((t - lo) / outside) * (1 - focus);
    if (t >= wHi) return below + focus + ((t - wHi) / outside) * (1 - focus);
    return below + ((t - wLo) / (wHi - wLo)) * focus;
  };
};

// Spread label positions so none sit closer than `gap`, keeping their order.
export const spreadLabels = (ys, gap) => {
  const order = ys.map((y, i) => [y, i]).sort((a, b) => a[0] - b[0]);
  const out = [...ys];
  order.forEach(([y, i], k) => {
    out[i] = k === 0 ? y : Math.max(y, out[order[k - 1][1]] + gap);
  });
  // re-centre the group on the original positions
  const shift = (order.reduce((s, [y]) => s + y, 0) - out.reduce((s, y) => s + y, 0)) / ys.length;
  return out.map((y) => y + shift);
};

export const feelsReason = (actual, feels) => {
  const diff = Math.round(feels) - Math.round(actual);
  if (diff === 0) return 'Same as the actual temperature.';
  const by = `${Math.abs(diff)}°`;
  return diff < 0
    ? `Wind makes it feel ${by} colder.`
    : `Humidity makes it feel ${by} warmer.`;
};

// ---- UV index ----
const UV = [
  [3, 'Low'], [6, 'Moderate'], [8, 'High'], [11, 'Very high'], [Infinity, 'Extreme'],
];
export const uvLevel = (uv) => UV.find(([below]) => Math.round(uv) < below)[1];
// position on a 0-11+ bar
export const uvAt = (uv) => Math.min(1, Math.max(0, uv / 11));
