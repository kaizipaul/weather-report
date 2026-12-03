// Colours pinned to real temperatures (°C), so 4° looks cold in any
// forecast, rather than "the warm end of this week's range".
const STOPS = [
  [-12, 'var(--wx-storm)'],
  [0, 'var(--wx-rain)'],
  [8, 'var(--wx-snow)'],
  [15, 'var(--fair)'],
  [22, 'var(--wx-sun)'],
  [30, 'var(--accent)'],
  [38, 'var(--danger)'],
];

// A left-to-right gradient for a track that runs from min to max degrees.
// Stops outside the track still shape the colours at its edges.
const tempGradient = (min, max) => {
  const span = Math.max(1, max - min);
  const stops = STOPS.map(([t, colour]) => `${colour} ${(((t - min) / span) * 100).toFixed(1)}%`);
  return `linear-gradient(in oklch 90deg, ${stops.join(', ')})`;
};

export default tempGradient;
