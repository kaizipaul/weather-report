// The next 24 hours as one scale of minutes, for the time scrubber: 0 is the
// start of the current hour (the first hourly entry), and each later hour
// is 60 further on. Clocks are the city's own.

const pad = (n) => String(n).padStart(2, '0');
export const clockOf = (minuteOfDay) => {
  const m = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

// "2026-12-04 16:20" → { date: '2026-12-04', minutes: 980 }
const parseLocal = (text) => {
  const m = /(\d{4}-\d{2}-\d{2})?\s*(\d{1,2}):(\d{2})/.exec(text || '');
  if (!m) return null;
  return { date: m[1] || null, minutes: Number(m[2]) * 60 + Number(m[3]) };
};

const nextDate = (date, days) => {
  if (!date || !days) return date;
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * hours:     the details' hourly entries ({ epoch, temp, code, isDay })
 * events:    its sunrises and sunsets ({ kind, epoch })
 * localTime: the city's clock now ("YYYY-MM-DD HH:MM")
 * Returns null without data, else
 *   { length, now, hours: [{ at, temp, code, isDay, clock }],
 *     daylight: [{ from, to }], events: [{ kind, at, clock }], date, start, t0 }
 * with every position in minutes along the scale.
 */
export const buildTimeline = (hours, events = [], localTime = '') => {
  const local = parseLocal(localTime);
  if (!hours?.length || !local) return null;
  const start = Math.floor(local.minutes / 60) * 60;
  const t0 = hours[0].epoch;
  const length = (hours.length - 1) * 60;
  const list = hours.map((h, i) => ({
    at: i * 60, temp: h.temp, code: h.code, isDay: h.isDay, clock: clockOf(start + i * 60),
  }));

  const now = Math.min(length, local.minutes - start);
  const marks = events
    .map((e) => ({ kind: e.kind, at: (e.epoch - t0) / 60 }))
    .filter((e) => e.at > 0 && e.at < length)
    .sort((a, b) => a.at - b.at);

  // the daylight between sunrises and sunsets. The first event says whether
  // the scale opens in day or night: the events start at now, so a sunset
  // earlier in the first hour is missing, and that hour still reads as day.
  const daylight = [];
  const opensInDay = marks.length ? marks[0].kind === 'sunset' : hours[0].isDay;
  if (!opensInDay && hours[0].isDay && now > 0) daylight.push({ from: 0, to: now });
  let from = opensInDay ? 0 : null;
  marks.forEach((e) => {
    if (e.kind === 'sunrise' && from === null) from = e.at;
    if (e.kind === 'sunset' && from !== null) {
      daylight.push({ from, to: e.at });
      from = null;
    }
  });
  if (from !== null) daylight.push({ from, to: length });

  return {
    length,
    now,
    hours: list,
    daylight,
    events: marks.map((e) => ({ ...e, clock: clockOf(start + e.at) })),
    date: local.date,
    start,
    t0,
  };
};

/**
 * The weather at `at` minutes along: the temperature eased between the hours
 * either side, the sky of the hour it falls in, and the city's clock (with
 * the date moving on past midnight).
 */
export const sampleAt = (timeline, at) => {
  const { hours, start, date } = timeline;
  const i = Math.max(0, Math.min(hours.length - 1, Math.floor(at / 60)));
  const a = hours[i];
  const b = hours[Math.min(hours.length - 1, i + 1)];
  const f = b === a ? 0 : (at - a.at) / 60;
  const minute = start + at;
  const days = Math.floor(minute / 1440);
  return {
    temp: a.temp + (b.temp - a.temp) * f,
    code: a.code,
    isDay: a.isDay,
    clock: clockOf(minute),
    localTime: `${nextDate(date, days) ? `${nextDate(date, days)} ` : ''}${clockOf(minute)}`,
  };
};
