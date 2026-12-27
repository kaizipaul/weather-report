// Times and days in a city's own clock (`utcOffset`: its minutes ahead of
// UTC), for the Moon card and drawer.
const DAY = 86400000;

const local = (ms, utcOffset) => new Date(ms + utcOffset * 60000);

// "21:30", or a dash on a day without one
export const timeOf = (ms, utcOffset = 0) => {
  if (ms === null || ms === undefined) return '—';
  const d = local(ms, utcOffset);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

// "Sat 12 Dec" (one formatter, made once: making one is slow, and a drag
// asks on every move)
let dateFormat = null;
export const dateOf = (ms, utcOffset = 0) => {
  dateFormat ??= new Intl.DateTimeFormat(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  });
  return dateFormat.format(local(ms, utcOffset));
};

// whole days from the city's day at `from` to its day at `ms`
export const daysBetween = (from, ms, utcOffset = 0) => {
  const shift = utcOffset * 60000;
  return Math.floor((ms + shift) / DAY) - Math.floor((from + shift) / DAY);
};

// "Today", "Tomorrow", else "Thu 24 Dec"
export const dayOf = (ms, from, utcOffset = 0) => {
  if (ms === null || ms === undefined) return '—';
  const n = daysBetween(from, ms, utcOffset);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return dateOf(ms, utcOffset);
};
