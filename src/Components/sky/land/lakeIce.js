// Whether the lakes are frozen, 0 open water to 1 solid ice. A lake
// freezes after a spell of cold, not on one cold morning: with only today's
// air temperature, the season stands in for the spell (the coldest weeks a
// month after the solstice). A hard frost freezes it whenever; a thaw
// above freezing in a mild season opens it.
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const lakeIce = ({ tempC, lat = 0, day = 0 }) => {
  if (!Number.isFinite(tempC)) return 0;
  // 1 in the depth of winter (late January north, late July south)
  const peak = lat < 0 ? 202 : 20;
  const winter = 0.5 + 0.5 * Math.cos((2 * Math.PI * (day - peak)) / 365.25);
  const cold = smooth(2, -8, tempC);
  const season = smooth(0.4, 0.75, winter);
  const ice = Math.max(cold * season, smooth(-10, -20, tempC));
  return Math.round(ice * 100) / 100;
};

export default lakeIce;
