// The grass through the year: how green it is and how much is in flower,
// from where the city is (latitude), the day of the year and how humid the
// air is now (a stand-in for how wet the season has been).
//   - temperate (above ~45°): green from spring through summer, dull and
//     dormant in winter; flowers in late spring
//   - Mediterranean (~30–46°): green with the winter rains into spring,
//     gold through the dry summer; flowers in spring, as in Tuscany
//   - tropics (below ~23°): no winter; wet seasons green, dry ones gold.
//     The rains follow the sun: they come a few weeks after it passes
//     overhead, so near the equator twice a year (East Africa's long rains
//     in March-May, short ones in October-December) and nearer the tropics
//     once, in their summer (the Sahel's July-September). The air's
//     humidity nudges it: a wet spell in a dry season, a dry one in the
//     rains. Flowers with green
// The south has its seasons half a year on. Returns { green, bloom }, 0–1.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;
// a yearly wave, 1 on day 'peak', 0 half a year away
const wave = (day, peak) => 0.5 + 0.5 * Math.cos((TAU * (day - peak)) / 365);
// a seasonal pulse a few weeks wide round day 'peak'
const pulse = (day, peak, width) => {
  const d = Math.abs(((day - peak + 547.5) % 365) - 182.5);
  return Math.exp(-((d / width) ** 2));
};

export default function grassSeason({ lat = 0, day = 172, humidity = null } = {}) {
  const a = Math.abs(lat);
  // the north's day of the year for the same season
  const d = lat < 0 ? (day + 182.5) % 365 : day;
  const wet = Number.isFinite(humidity) ? smooth(40, 80, humidity) : 0.5;

  const temperate = { green: 0.25 + 0.75 * wave(d, 175), bloom: pulse(d, 140, 30) };
  const med = { green: 0.15 + 0.85 * wave(d, 75), bloom: pulse(d, 110, 28) };
  // (the tropics by the calendar, not the north's day: the sun's
  // declination some 25 days back, against the latitude)
  const decl = 23.44 * Math.sin((TAU * (day - 25 - 80)) / 365);
  const rains = Math.exp(-(((decl - lat) / 12) ** 2));
  const tWet = clamp01(rains * 0.8 + (wet - 0.5) * 0.5 + 0.1);
  const tropic = { green: 0.1 + 0.9 * tWet, bloom: 0.7 * tWet };

  const tm = smooth(44, 50, a); // Mediterranean → temperate
  const tr = smooth(28, 20, a); // → tropics
  const pick = (k) => (1 - tr) * ((1 - tm) * med[k] + tm * temperate[k]) + tr * tropic[k];
  // (outside the tropics the air's humidity still nudges it: a wet spell
  // greens a dry season a little)
  const nudge = (1 - tr) * (wet - 0.5) * 0.3;
  const green = clamp01(pick('green') + nudge);
  return {
    green: Math.round(green * 100) / 100,
    bloom: Math.round(clamp01(pick('bloom') * (0.4 + 0.6 * green)) * 100) / 100,
  };
}
