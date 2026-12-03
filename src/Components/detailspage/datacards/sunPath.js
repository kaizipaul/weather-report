// Geometry for the sun-path card. The day runs left to right from local
// midnight to midnight; the sun follows a cosine that peaks at solar noon
// (halfway between sunrise and sunset), and the horizon sits where that
// curve crosses sunrise and sunset.

export const DAY = 1440; // minutes

// "07:41", "7:41" or "07:41 AM" → minutes after midnight; NaN if unusable
// (WeatherAPI sends "No sunrise" / "No sunset" near the poles).
export const toMinutes = (text) => {
  const match = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i.exec(String(text || '').trim());
  if (!match) return NaN;
  let hours = Number(match[1]) % (match[3] ? 12 : 24);
  if (match[3]?.toUpperCase() === 'PM') hours += 12;
  return hours * 60 + Number(match[2]);
};

export const formatMinutes = (mins) => {
  const m = ((Math.round(mins) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const formatSpan = (mins) => {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m % 60}m`;
};

// `sunUp` decides polar day vs polar night when there's no sunrise/sunset.
export const sunPath = ({
  sunrise, sunset, now, sunUp,
}) => {
  const rise = toMinutes(sunrise);
  const set = toMinutes(sunset);
  // `now` is a clock string or minutes after midnight (possibly fractional)
  const at = typeof now === 'number' ? ((now % DAY) + DAY) % DAY : toMinutes(now);
  const polar = Number.isNaN(rise) || Number.isNaN(set) || set <= rise;
  const noon = polar ? DAY / 2 : (rise + set) / 2;
  // height of the curve at time t, from -1 (midnight) to 1 (solar noon)
  const height = (t) => Math.cos((2 * Math.PI * (t - noon)) / DAY);
  let horizon;
  if (!polar) horizon = height(rise);
  else horizon = sunUp ? -1.15 : 1.15;

  let next = null;
  if (!polar && !Number.isNaN(at)) {
    if (at < rise) next = { event: 'sunrise', time: rise, in: rise - at };
    else if (at < set) next = { event: 'sunset', time: set, in: set - at };
    else next = { event: 'sunrise', time: rise, in: DAY - at + rise };
  }

  return {
    rise,
    set,
    now: at,
    polar,
    height,
    horizon,
    daylight: polar ? (sunUp && DAY) || 0 : set - rise,
    up: Number.isNaN(at) ? Boolean(sunUp) : height(at) >= horizon,
    next,
  };
};
