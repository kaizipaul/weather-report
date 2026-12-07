// Light pollution: the city's light thrown up into the air and the clouds
// at night (a scene setting: neither weather service reports it). Its
// amount (a dark-sky site to a city centre) and the lamps' colour (old
// sodium amber, a mix, or today's white LEDs).
//
// The glow lights the air low down and the clouds' undersides, and takes
// the faint stars and the Milky Way with it: from a city centre only the
// brightest stars show and the Milky Way is gone; from a dark site it
// casts shadows.

export const GLOW_LEVELS = ['dark', 'rural', 'suburb', 'city'];
export const GLOW_LAMPS = ['sodium', 'mixed', 'led'];

// how much light, relative to a city's (the sky's tuned default)
const AMOUNT = {
  dark: 0.03, rural: 0.15, suburb: 0.45, city: 1,
};
// the lamps' colour as the glow off cloud and haze shows it, before it is
// brought to the same brightness: low-pressure sodium's amber (589 nm,
// with the high-pressure lamps' broader orange), a mix, cool white LEDs
const TINT = {
  sodium: [1, 0.6, 0.28],
  mixed: [0.8, 0.79, 0.8],
  led: [0.78, 0.8, 0.86],
};
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const BASE = lum(TINT.mixed);

/**
 * { rgb: the glow's colour times its amount (the shaders' CITY_GLOW),
 *   amount: 0 (none) to 1 (a city) }
 */
export const skyGlow = (level = 'city', lamps = 'mixed') => {
  const amount = AMOUNT[level] ?? AMOUNT.city;
  const tint = TINT[lamps] ?? TINT.mixed;
  const k = (BASE / lum(tint)) * amount;
  return { rgb: tint.map((c) => c * k), amount };
};

// how much of the Milky Way a night shows through the glow, 0 to 1
export const milkyWayThrough = (amount) => 1 - 0.7 * amount ** 0.7;
