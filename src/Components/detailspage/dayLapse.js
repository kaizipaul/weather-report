// A day of the forecast as a time-lapse for the sky: from an hour before
// sunrise to an hour after sunset (05:00–21:00 without sun times), with the
// day's conditions along the way.
//
// Days from WeatherAPI carry every third hour ({ time, temp, code, isDay });
// those set the sky as it goes. Days without hours (Open-Meteo's) hold the
// day's own condition, with a temperature that bottoms out around sunrise
// and peaks mid-afternoon, as days do.
import { clockOf } from './timeline';

const minutesOf = (text) => {
  const m = /(\d{1,2}):(\d{2})/.exec(text || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const smooth = (t) => t * t * (3 - 2 * t);

export const buildDayLapse = (day) => {
  const d = day.details || {};
  const rise = minutesOf(d.sunrise);
  const set = minutesOf(d.sunset);
  const sunKnown = rise !== null && set !== null && set > rise;
  const from = sunKnown ? Math.max(0, rise - 60) : 5 * 60;
  const to = sunKnown ? Math.min(1439, set + 60) : 21 * 60;
  const hours = (d.hours || [])
    .map((h) => ({ ...h, at: minutesOf(h.time) }))
    .filter((h) => h.at !== null)
    .sort((a, b) => a.at - b.at);

  // without hours: low at sunrise, high at 15:00, easing between
  const coldest = sunKnown ? rise : 6 * 60;
  const warmest = 15 * 60;
  const curve = (m) => {
    const { low, high } = day;
    if (m <= coldest) return low;
    if (m <= warmest) return low + (high - low) * smooth((m - coldest) / (warmest - coldest));
    // cooling off after the peak, most of the way back down by midnight
    return high - (high - low) * 0.7 * smooth(Math.min(1, (m - warmest) / (1440 - warmest)));
  };

  const at = (minute) => {
    const m = Math.round(minute);
    let { code } = day;
    let isDay = sunKnown ? m >= rise && m < set : m >= 6 * 60 && m < 18 * 60;
    let temp = curve(m);
    if (hours.length) {
      // the hour it falls in sets the sky; the temperature eases to the next
      const i = Math.max(0, hours.findLastIndex((h) => h.at <= m));
      const a = hours[i];
      const b = hours[Math.min(hours.length - 1, i + 1)];
      code = a.code ?? code;
      if (!sunKnown && a.isDay !== undefined) isDay = a.isDay;
      const f = b.at > a.at ? Math.min(1, Math.max(0, (m - a.at) / (b.at - a.at))) : 0;
      temp = m < a.at ? a.temp : a.temp + (b.temp - a.temp) * f;
    }
    return {
      code,
      isDay,
      temp,
      clock: clockOf(m),
      localTime: `${day.date} ${clockOf(m)}`,
      // (only when known: they replace the city's own sun times)
      ...(sunKnown ? { sunrise: d.sunrise, sunset: d.sunset } : {}),
    };
  };

  return { from, to, at };
};

// how long a day takes to play, in seconds
export const LAPSE_SECONDS = 12;
