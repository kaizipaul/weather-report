import { useSyncExternalStore } from 'react';

// WeatherState: everything the sky is drawn from, in one place. The sky
// normally follows the city in view (useSkyWeather); the Sky lab can
// override any part of it, and presets set several parts at once. A field
// left out (or null) follows the city.
//
//   code      a WeatherAPI condition code (picks the look below)
//   hour      the city's local time, in hours (0-24)
//   cover, dark, rain, snow, fog, storm   the look itself, 0..1
//   wind, gust (km/h), windDeg (from, degrees)
//   temp (°C), humidity (%)   the air, for the fog on the glass
//   moon      its phase, 0 new, 0.5 full
//   tier      'auto' | 'low' | 'mid' | 'high'
//   land      'sea' | 'hills' | 'plain' (else the city's own)
//   genus     one kind of cloud: 'cu' | 'sc' | ... (clouds/genus.js), else
//             the weather's own

export const LOOK_KEYS = ['cover', 'dark', 'rain', 'snow', 'fog', 'storm'];

// Named weathers to jump between. Each sets a condition, a time and the
// air; the look follows from the condition until a slider changes it.
/* eslint-disable no-multi-spaces, array-bracket-spacing */
const P = [
  // id           label            code  hour  wind gust temp humidity
  ['clear',      'Clear noon',    1000, 12.5,  8,  14,  24,  40],
  ['golden',     'Golden hour',   1003, 18.6, 10,  18,  21,  55],
  ['overcast',   'Overcast',      1009, 11,   15,  25,  12,  78],
  ['drizzle',    'Drizzle',       1183,  9,   14,  24,  11,  92],
  ['downpour',   'Downpour',      1195, 16,   28,  52,   9,  97],
  ['storm',      'Thunderstorm',  1276, 17.5, 35,  70,  22,  90],
  ['fog',        'Morning fog',   1135,  7.2,  3,   5,   6,  99],
  ['snow',       'Light snow',    1213, 11,    9,  15,  -2,  85],
  ['blizzard',   'Blizzard',      1225, 14,   45,  75,  -8,  90],
  ['night',      'Clear night',   1000, 23,    5,   9,  14,  60],
  ['rainnight',  'Rainy night',   1189, 22,   18,  30,  10,  94],
];
/* eslint-enable no-multi-spaces, array-bracket-spacing */
export const PRESETS = P.map(([id, label, code, hour, wind, gust, temp, humidity]) => ({
  id,
  label,
  set: {
    code, hour, wind, gust, temp, humidity, ...(id === 'night' ? { moon: 0.5 } : {}),
  },
}));

const EMPTY = { open: false, preset: null, set: {} };
let state = EMPTY;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export const skyLab = {
  get: () => state,
  subscribe: (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  setOpen(open) {
    state = { ...state, open };
    emit();
  },
  // change some fields (null: follow the city again)
  update(fields) {
    const set = { ...state.set, ...fields };
    Object.keys(set).forEach((k) => { if (set[k] == null) delete set[k]; });
    state = { ...state, set, preset: null };
    emit();
  },
  // a preset replaces every override but the quality tier
  preset(id) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    // (and the land)
    const keep = Object.fromEntries(['tier', 'land', 'genus'].filter((k) => state.set[k]).map((k) => [k, state.set[k]]));
    state = { ...state, preset: id, set: { ...keep, ...p.set } };
    emit();
  },
  reset() {
    state = { ...EMPTY, open: state.open };
    emit();
  },
};

export const useSkyLab = () => useSyncExternalStore(skyLab.subscribe, skyLab.get, skyLab.get);

// The weather the sky is drawn from: the city's, with the lab's overrides
// on top (the look overrides are applied after the condition's look)
export const withLab = (w, set) => {
  if (!w || !set || Object.keys(set).length === 0) return w;
  const out = { ...w };
  if (set.code != null) out.code = set.code;
  if (set.hour != null) {
    const h = Math.floor(set.hour) % 24;
    const m = Math.round((set.hour - Math.floor(set.hour)) * 60) % 60;
    const hhmm = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const date = /\d{4}-\d{2}-\d{2}/.exec(w.localTime || '');
    out.localTime = date ? `${date[0]} ${hhmm}` : hhmm;
  }
  if (set.wind != null) out.wind = set.wind;
  if (set.gust != null) out.gusts = set.gust;
  if (set.windDeg != null) out.windDeg = set.windDeg;
  if (set.temp != null || set.humidity != null) {
    if (set.temp != null) out.temperature = set.temp;
    if (set.humidity != null) out.humidity = set.humidity;
    // (worked out again from the new air)
    out.dewpoint = undefined;
  }
  return out;
};

export const lookOverrides = (set) => Object.fromEntries(
  LOOK_KEYS.filter((k) => set?.[k] != null).map((k) => [k, set[k]]),
);
