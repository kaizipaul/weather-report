// Where the sun is in a city's day, from its local time and today's sunrise
// and sunset (as WeatherAPI gives them: "15:20" or "2026-12-03 15:20", and
// "07:41 AM"). All values run 0 to 1:
//   day     daylight, easing through dawn and dusk rather than switching
//   glow    how strong the sunrise or sunset colours are
//   height  how high the sun is: 0 on the horizon, 1 at noon
//   rising  1 around sunrise, 0 around sunset
export const minutes = (text) => {
  const m = /(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(text || '');
  if (!m) return null;
  let h = Number(m[1]) % (m[3] ? 12 : 24);
  if (m[3] && m[3].toUpperCase() === 'PM') h += 12;
  return h * 60 + Number(m[2]);
};

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// golden hour: builds through the hour before the sun crosses the horizon
// (or after it rises) and lingers as afterglow for a while on the other side
const bell = (offset, before, after) => {
  if (offset < -before || offset > after) return 0;
  const t = offset < 0 ? 1 + offset / before : 1 - offset / after;
  return t * t * (3 - 2 * t);
};

export const sunCycle = (localTime, sunrise, sunset) => {
  const now = minutes(localTime);
  const rise = minutes(sunrise);
  const set = minutes(sunset);
  if (now === null || rise === null || set === null || set <= rise) return null;

  const day = smooth(-35, 15, now - rise) * (1 - smooth(-15, 35, now - set));
  // around sunrise the glow leads into the morning; around sunset it builds
  // before the sun touches the sea and fades into dusk
  const dawn = bell(now - rise, 40, 60);
  const dusk = bell(now - set, 70, 40);
  const glow = Math.max(dawn, dusk);
  const arc = clamp((now - rise) / (set - rise));
  const height = now > rise && now < set ? Math.sin(arc * Math.PI) : 0;
  return {
    day, glow, height, rising: dawn > dusk ? 1 : 0,
  };
};

export default sunCycle;
