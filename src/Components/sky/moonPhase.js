// The moon's phase, worked out from the date: it is the same everywhere on
// Earth, so no API is needed. One lunar (synodic) month after a known new
// moon, the cycle starts again.
const SYNODIC = 29.530588853; // days from one new moon to the next
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14); // a known new moon
const DAY = 86400000;

// 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter
export const moonPhase = (ms = Date.now()) => {
  const age = ((ms - NEW_MOON) / DAY) % SYNODIC;
  return (age < 0 ? age + SYNODIC : age) / SYNODIC;
};

// the share of the disc that is lit, 0 to 1
export const illumination = (phase) => (1 - Math.cos(phase * 2 * Math.PI)) / 2;

export const phaseName = (phase) => {
  const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous',
    'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  return names[Math.round(phase * 8) % 8];
};

// Whether the moon is above the horizon, 0 to 1, at `now` minutes past
// local midnight. It runs about 50 minutes a day behind the sun: a new moon
// crosses the sky with it (highest at noon), a full moon opposite it
// (highest at midnight), so a waxing crescent hangs in the evening and a
// waning one before dawn. It is up for roughly six hours either side of
// its highest point.
export const moonUp = (phase, now) => {
  if (now === null || now === undefined) return 1;
  const highest = (720 + phase * 1440) % 1440;
  const off = Math.abs(((now - highest + 2160) % 1440) - 720);
  if (off <= 330) return 1;
  if (off >= 390) return 0;
  return (390 - off) / 60;
};
