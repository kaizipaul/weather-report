import { skyFor } from '../sky/skyParams';
import { illumination, moonPhase } from '../sky/celestial/moonPhase';

// What the scrubber's sky window draws over its band, worked out once per
// timeline. Positions run along the scale in minutes (0 to `length`) and
// down the window in percent (0 top, 100 bottom), so one drawing serves the
// window and the magnified copy in the loupe alike.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// the temperature line keeps between these heights; a flat day runs between
const LINE_TOP = 34;
const LINE_BOTTOM = 70;

// sun and moon arcs: from the horizon near the window's foot up to near its top
const HORIZON = 92;
const PEAK = 62;
// the moon is up about six and a half hours either side of its highest
const MOON_HALF = 390;
// under this share lit, a moon is drawn dark: a rim, no light
const DARK_MOON = 0.03;
// a dark moon never touches the sun (that would read as an eclipse)
const MOON_CLEAR = 45;

export const arcY = (from, to, at) => {
  const f = clamp((at - from) / (to - from), 0, 1);
  return HORIZON - PEAK * Math.sin(Math.PI * f);
};

export const arcPath = (from, to, steps = 32) => {
  let d = '';
  for (let k = 0; k <= steps; k += 1) {
    const at = from + ((to - from) * k) / steps;
    d += `${k ? ' L' : 'M'}${at.toFixed(1)} ${arcY(from, to, at).toFixed(2)}`;
  }
  return d;
};

// the hours' temperatures as a smooth curve (Catmull-Rom, ends mirrored so
// time runs evenly along every piece)
const tempOf = (temps, i) => {
  const n = temps.length;
  if (i < 0) return 2 * temps[0] - temps[Math.min(1, n - 1)];
  if (i >= n) return 2 * temps[n - 1] - temps[Math.max(n - 2, 0)];
  return temps[i];
};

export const curveAt = (temps, at) => {
  if (temps.length < 2) return temps[0] ?? 0;
  const i = clamp(Math.floor(at / 60), 0, temps.length - 2);
  const t = clamp((at - i * 60) / 60, 0, 1);
  const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((k) => tempOf(temps, i + k));
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
    + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
};

const curvePath = (temps, y) => {
  let d = `M0 ${y(temps[0]).toFixed(2)}`;
  for (let i = 0; i < temps.length - 1; i += 1) {
    const c1 = tempOf(temps, i) + (tempOf(temps, i + 1) - tempOf(temps, i - 1)) / 6;
    const c2 = tempOf(temps, i + 1) - (tempOf(temps, i + 2) - tempOf(temps, i)) / 6;
    d += ` C${i * 60 + 20} ${y(c1).toFixed(2)} ${i * 60 + 40} ${y(c2).toFixed(2)} ${(i + 1) * 60} ${y(temps[i + 1]).toFixed(2)}`;
  }
  return d;
};

const minuteOf = (clock) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(clock || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Each daylight span with the sunrise and sunset it really runs between,
// even where the scale cuts it: a day already under way began at today's
// sunrise; one still going at the end sets about when today's sun did.
export const sunArcs = (timeline, sunrise = '', sunset = '') => {
  const { daylight, length, start } = timeline;
  const rise = minuteOf(sunrise);
  const set = minuteOf(sunset);
  return daylight.map(({ from, to }) => {
    let f = from;
    let t = to;
    if (from <= 0 && rise !== null) f = Math.min(0, rise - start);
    if (to >= length && set !== null) {
      t = set - start;
      while (t < Math.max(to, f + 60)) t += 1440;
    }
    if (from <= 0 && rise === null) f = to - 720;
    if (to >= length && set === null) t = f + 720;
    const peak = clamp((f + t) / 2, 20, length - 20);
    return {
      from: f, to: t, at: peak, y: arcY(f, t, peak), path: arcPath(f, t),
    };
  });
};

// The moon of the window's middle hour, on the arc it really takes: highest
// at noon plus its phase of a day (a full moon at midnight, a new one with
// the sun), as the page's sky has it (moonUp).
export const moonFor = (timeline, suns, lat = 0) => {
  const { length, start, t0 } = timeline;
  if (!Number.isFinite(t0)) return null;
  const phase = moonPhase((t0 + length * 30) * 1000);
  const highest = (720 + phase * 1440) % 1440;
  const candidates = [-1, 0, 1].map((k) => highest - start + k * 1440);
  const peak = candidates.find((a) => a >= 0 && a <= length)
    ?? candidates.reduce((a, b) => (Math.abs(b - length / 2) < Math.abs(a - length / 2) ? b : a));
  const from = peak - MOON_HALF;
  const to = peak + MOON_HALF;
  if (to < 0 || from > length) return null;
  const lit = illumination(phase);
  let at = clamp(peak, 20, length - 20);
  if (lit < DARK_MOON) {
    suns.forEach((sun) => {
      if (Math.abs(at - sun.at) < MOON_CLEAR) {
        const side = at < sun.at ? -1 : 1;
        at = clamp(sun.at + side * MOON_CLEAR, from, to);
      }
    });
  }
  return {
    phase,
    lit,
    dark: lit < DARK_MOON,
    south: lat < 0,
    at,
    y: arcY(from, to, at),
    path: arcPath(from, to),
    day: suns.some((s) => at > s.from && at < s.to),
  };
};

// The lit part of a moon of radius r, centred on 0 0: the bright limb on
// the right while it waxes (seen from the north), the terminator an ellipse.
export const moonLitPath = (phase, r = 1) => {
  const k = Math.cos(phase * 2 * Math.PI); // 1 new, -1 full
  const rx = Math.abs(k) * r;
  return `M0 ${-r} A${r} ${r} 0 0 1 0 ${r} A${rx.toFixed(3)} ${r} 0 0 ${k > 0 ? 0 : 1} 0 ${-r}Z`;
};

// the lit side faces west of the sun: mirrored while waning, and again south
export const moonMirrored = (moon) => (moon.phase >= 0.5) !== moon.south;

// a fixed scatter of stars over the night, thinned by each hour's cloud
const random = (seed) => {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

export const starsFor = (timeline) => {
  const {
    hours, length, daylight, start,
  } = timeline;
  const rnd = random(start * 7919 + length);
  const stars = [];
  const count = Math.round(length / 24);
  for (let k = 0; k < count; k += 1) {
    const at = rnd() * length;
    const top = 6 + rnd() * 56;
    const twinkle = 0.5 + rnd() * 0.5;
    const lit = daylight.some((d) => at >= d.from - 25 && at <= d.to + 25);
    if (!lit) {
      const h = hours[clamp(Math.floor(at / 60), 0, hours.length - 1)];
      const cover = skyFor(h.code, false).cover ?? 0;
      const o = (1 - cover) * twinkle;
      if (o > 0.08) stars.push({ at, top, o: Number(o.toFixed(2)) });
    }
  }
  return stars;
};

// How much of a disc of radius 1 a circle of radius R, d away, covers (0 to 1)
export const coverOf = (d, R = 1) => {
  if (d >= 1 + R) return 0;
  if (d <= Math.abs(R - 1)) return R >= 1 ? 1 : R * R;
  const a = Math.acos((d * d + 1 - R * R) / (2 * d));
  const b = Math.acos((d * d + R * R - 1) / (2 * d * R));
  const k = Math.sqrt((-d + 1 + R) * (d + 1 - R) * (d - 1 + R) * (d + 1 + R));
  return (a + R * R * b - k / 2) / Math.PI;
};

// the distance that covers `cover` of the disc
export const gapFor = (cover, R = 1) => {
  let lo = Math.abs(R - 1);
  let hi = 1 + R;
  for (let k = 0; k < 40; k += 1) {
    const mid = (lo + hi) / 2;
    if (coverOf(mid, R) > cover) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
};

// Earth's shadow on a moon of radius r: the part of the disc inside a
// circle of radius R*r whose centre is d*r away along +x
export const umbraPath = (cover, r = 1, R = 2.7) => {
  const d = gapFor(cover, R);
  const x = (d * d + 1 - R * R) / (2 * d);
  const y = Math.sqrt(Math.max(0, 1 - x * x));
  const f = (v) => (v * r).toFixed(3);
  return `M${f(x)} ${f(-y)}A${r} ${r} 0 ${x < 0 ? 1 : 0} 1 ${f(x)} ${f(y)}`
    + `A${f(R)} ${f(R)} 0 ${x > d ? 1 : 0} 1 ${f(x)} ${f(-y)}Z`;
};

// the umbra's radius in moon radii, and a moon's size against the sun's at an annular
const UMBRA = 2.7;
const ANNULAR_MOON = 0.92;
// a partial sun is drawn at most this covered, so its crescent shows at this size
const MAX_BITE = 0.8;

// how dark the sky goes at an eclipse's peak; a total one is a short dusk
const dimOf = (e) => (e.kind === 'total' ? 0.8 : 0.62 * e.cover ** 1.6);

// The sky darkening through a solar eclipse: a band over the sky's own,
// deepest at the peak.
const dimBand = (e, length) => {
  const a = dimOf(e);
  if (a < 0.02) return '';
  const p = (m) => `${((m / length) * 100).toFixed(2)}%`;
  const c = (k) => `rgb(8 11 20 / ${(a * k).toFixed(3)})`;
  const sharp = e.kind === 'total' ? 12 : (e.at - e.from) / 3;
  return `linear-gradient(90deg, transparent ${p(e.from)}, ${c(0.3)} ${p((e.from + e.at - sharp) / 2)}, `
    + `${c(1)} ${p(e.at - sharp / 4)}, ${c(1)} ${p(e.at + sharp / 4)}, `
    + `${c(0.3)} ${p((e.to + e.at + sharp) / 2)}, transparent ${p(e.to)})`;
};

// The eclipses on the scale, and what they do to the sun, the moon and the
// sky: the eclipsed body moves to its peak, the sky dims under a solar one,
// and stars come out at totality.
export const withEclipses = (timeline, sky, eclipses = []) => {
  const { length, t0 } = timeline;
  const atOf = (t) => (t / 1000 - t0) / 60;
  const list = eclipses
    .map((e) => ({
      ...e, at: atOf(e.peak), from: atOf(e.begin), to: atOf(e.end),
    }))
    .filter((e) => e.at >= 0 && e.at <= length);
  if (!list.length) return { ...sky, eclipses: [] };

  let { suns, moon, stars } = sky;
  let dim = '';
  list.filter((e) => e.body === 'sun').forEach((e) => {
    const i = suns.findIndex((s) => e.at >= s.from && e.at <= s.to);
    const R = e.kind === 'annular' ? ANNULAR_MOON : 1;
    const eclipse = {
      kind: e.kind,
      gap: e.kind === 'partial' ? gapFor(Math.min(e.cover, MAX_BITE), R) : 0,
      size: R,
    };
    if (i >= 0) {
      suns = suns.map((s, k) => (k === i
        ? {
          ...s, at: e.at, y: arcY(s.from, s.to, e.at), eclipse,
        }
        : s));
    }
    // the moon is the dark disc in front of the sun
    moon = null;
    dim = [dim, dimBand(e, length)].filter(Boolean).join(', ');
    if (e.kind === 'total' || e.cover > 0.97) {
      const rnd = random(e.peak / 1000);
      stars = stars.concat(Array.from({ length: 6 }, () => ({
        at: e.at + (rnd() - 0.5) * 50, top: 6 + rnd() * 50, o: 0.55 + rnd() * 0.4,
      })));
    }
  });
  list.filter((e) => e.body === 'moon').forEach((e) => {
    if (!moon) return;
    const from = e.at - MOON_HALF;
    const to = e.at + MOON_HALF;
    moon = {
      ...moon,
      at: e.at,
      y: arcY(from, to, e.at),
      path: arcPath(from, to),
      eclipse: {
        kind: e.kind,
        umbra: e.kind === 'total' ? null : umbraPath(e.cover, 7, UMBRA),
      },
    };
  });
  return {
    ...sky, suns, moon, stars, dim, eclipses: list,
  };
};

const weekday = (date, days) => {
  if (!date) return '';
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
};

const scrubSky = (timeline, {
  sunrise = '', sunset = '', lat = 0, eclipses = [],
} = {}) => {
  if (!timeline) return null;
  const {
    hours, length, start, date,
  } = timeline;
  const temps = hours.map((h) => h.temp);
  const lo = Math.min(...temps);
  const hi = Math.max(...temps);
  const flat = hi - lo < 0.5;
  const y = (t) => (flat
    ? (LINE_TOP + LINE_BOTTOM) / 2
    : LINE_BOTTOM - ((t - lo) / (hi - lo)) * (LINE_BOTTOM - LINE_TOP));

  const lowAt = temps.indexOf(lo) * 60;
  const highAt = temps.indexOf(hi) * 60;
  const suns = sunArcs(timeline, sunrise, sunset);
  const midnight = 1440 - (start % 1440);

  return withEclipses(timeline, {
    y,
    line: curvePath(temps, y),
    // the stretch below freezing is drawn ice-blue, under a 0° line
    zero: lo < 0 && hi > 0 ? y(0) : null,
    frozen: hi <= 0,
    low: flat ? null : { at: lowAt, y: y(lo), temp: lo },
    high: flat ? null : { at: highAt, y: y(hi), temp: hi },
    suns,
    moon: moonFor(timeline, suns, lat),
    stars: starsFor(timeline),
    midnight: midnight > 0 && midnight < length
      ? { at: midnight, label: weekday(date, 1) }
      : null,
    tempAt: (at) => curveAt(temps, at),
    dim: '',
  }, eclipses);
};

export default scrubSky;
