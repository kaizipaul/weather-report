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
