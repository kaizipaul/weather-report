import { skyFor } from '../sky/skyParams';

// The scrubber's band: the sky's colour through the day ahead, so the rail
// reads as the hours do: night's deep blue, the violet and orange either
// side of sunrise and sunset, the golden hour, the day's blue; each hour
// greyed by its own cloud, cooled by its rain, paled by its fog or snow,
// as the sky behind the page will show it.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// the sky's colour by how far the sun is above (+) or below (-) the
// horizon, as a share of the way to full day or full night
const STOPS = [
  [-1, [13, 20, 44]], // night
  [-0.45, [30, 42, 92]], // blue hour
  [-0.12, [96, 76, 128]], // dusk's violet
  [0, [228, 124, 88]], // the sun on the horizon
  [0.14, [244, 182, 108]], // golden hour
  [0.4, [138, 184, 226]], // morning blue
  [1, [94, 152, 214]], // midday
];

export const colourAt = (e) => {
  const x = Math.max(-1, Math.min(1, e));
  for (let i = 1; i < STOPS.length; i += 1) {
    const [e1, c1] = STOPS[i];
    if (x <= e1) {
      const [e0, c0] = STOPS[i - 1];
      return mix(c0, c1, (x - e0) / (e1 - e0));
    }
  }
  return STOPS[STOPS.length - 1][1];
};

// the hour's weather over the clear sky's colour
export const weathered = (rgb, code, isDay) => {
  const s = skyFor(code, isDay);
  const luma = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  const grey = clamp01(s.cover * 0.55 + s.dark * 0.5);
  let c = mix(rgb, [luma, luma, luma * 1.04], grey * 0.8);
  c = c.map((v) => v * (1 - s.dark * 0.45));
  c = mix(c, [c[0] * 0.85, c[1] * 0.92, c[2] * 1.05], s.rain);
  const pale = clamp01(s.fog * 0.7 + s.snow * 0.5);
  const mist = [Math.max(luma, 170), Math.max(luma, 172), Math.max(luma, 178)];
  c = mix(c, mist, pale * (isDay ? 0.6 : 0.25));
  return c.map((v) => Math.round(Math.max(0, Math.min(255, v))));
};

// how far the sun is up at `at`, from the nearest sunrise or sunset on the
// scale: +1 well into the day, -1 deep night (a band that starts or ends
// mid-day has no edge there)
export const sunShare = (timeline, at) => {
  const { daylight, length } = timeline;
  const edges = daylight.flatMap((d) => [d.from, d.to]).filter((x) => x > 0 && x < length);
  const inDay = daylight.some((d) => at >= d.from && at <= d.to);
  if (!edges.length) return inDay ? 0.85 : -1;
  const d = Math.min(...edges.map((x) => Math.abs(at - x)));
  return inDay ? clamp01(d / 240) ** 0.8 : -clamp01(d / 80);
};

// every half hour: { at (minutes along), rgb }, and the CSS gradient
const skyBand = (timeline) => {
  if (!timeline) return null;
  const { hours, length } = timeline;
  const stops = [];
  for (let at = 0; at <= length; at += 30) {
    const h = hours[Math.min(hours.length - 1, Math.floor(at / 60))];
    const e = sunShare(timeline, at);
    stops.push({ at, rgb: weathered(colourAt(e), h.code, e > -0.05) });
  }
  const css = `linear-gradient(90deg, ${stops
    .map((s) => `rgb(${s.rgb.join(' ')}) ${((s.at / length) * 100).toFixed(2)}%`)
    .join(', ')})`;
  return { stops, css };
};

export default skyBand;
