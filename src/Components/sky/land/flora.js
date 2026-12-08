// The plants on the land, from where the city is and the day of the year:
// which kinds of tree and scrub grow (the same plain and hills, dressed by
// their climate) and where the broadleaves are in their year.
//   - conifer: the share of spruce and fir in the woods; a few in any
//     temperate wood, most of them in the north (boreal forest)
//   - med: a Mediterranean land (~30–46°): stone pines and cypress on the
//     skyline, evergreen holm oak and olive, the hills under maquis
//   - savanna: the tropics, open grass with flat-topped acacias scattered
//     over it, few woods and no hedges, red earth between the grass
//   - turn / bare: how far the broadleaves' leaves have turned (gold,
//     orange, red) and how many have fallen; temperate lands only
//   - larchTurn / larchBare: the same for the larches, the conifer that
//     sheds its needles: gold a fortnight after the birches, bare by
//     November, green again with them in spring
// A stand-in, by latitude, for the climate the city's own weather record
// will give (see docs/sky/PLAN.md §27). The south has its seasons half a
// year on. All 0–1.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const r2 = (v) => Math.round(v * 100) / 100;

// the debug looks (?flora=): the climates, whatever the latitude
export const FLORA_LOOKS = {
  // (Canadian: black spruce, with aspen and birch through it)
  boreal: { conifer: 0.75, med: 0, savanna: 0 },
  temperate: { conifer: 0.15, med: 0, savanna: 0 },
  med: { conifer: 0.1, med: 1, savanna: 0 },
  savanna: { conifer: 0, med: 0, savanna: 1 },
};

// the broadleaves' year, by the north's day: turning from mid-September
// to mid-October, falling through November, bare until the leaves break
// in April. Further north, autumn comes earlier and spring later (`late`,
// days: at 62° the birches are gold by early September, bare by mid
// October, in leaf again only at the end of May)
export function leafYear(d, late = 0) {
  let turn = 0;
  const t0 = 250 - late;
  const b0 = 295 - late;
  const s0 = 95 + late;
  if (d >= t0) turn = smooth(t0, t0 + 40, d);
  else if (d < s0) turn = 1;
  let bare = 0;
  if (d >= b0) bare = smooth(b0, b0 + 35, d);
  else if (d < s0 + 30) bare = 1 - smooth(s0, s0 + 30, d);
  return { turn, bare };
}

export default function floraFor({ lat = 0, day = 172, look = null } = {}) {
  const a = Math.abs(lat);
  const d = lat < 0 ? (day + 182.5) % 365 : day;
  const tm = smooth(44, 50, a); // Mediterranean → temperate
  const tr = smooth(28, 20, a); // → tropics
  const climate = FLORA_LOOKS[look] || {
    conifer: (1 - tr) * tm * (0.15 + 0.6 * smooth(52, 62, a)),
    med: (1 - tr) * (1 - tm) * smooth(26, 32, a),
    savanna: tr,
  };
  // (deciduous woods are the temperate lands'; the Mediterranean's
  // evergreen, the tropics' have no autumn)
  const late = 2 * Math.max(0, Math.min(a, 70) - 50);
  const { turn, bare } = leafYear(d, late);
  const larch = leafYear(d, late - 12);
  let decid = 1 - tr;
  if (look) decid = look === 'temperate' || look === 'boreal' ? 1 : 0;
  return {
    conifer: r2(climate.conifer),
    med: r2(climate.med),
    savanna: r2(climate.savanna),
    turn: r2(turn * decid),
    bare: r2(bare * decid),
    larchTurn: r2(larch.turn * decid),
    larchBare: r2(larch.bare * decid),
    // (the climate's wetness: as drawn until the city's weather record
    // gives it)
    wet: 0.5,
  };
}
