// The halftone style's two inks (ink and paper, linear RGB 0–1), following
// the weather, as a printer would pick a plate's colours for its picture:
// navy on cream for a clear day, sepia on warm paper at sunrise and
// sunset, graphite on grey under a heavy sky, slate in rain, steel blue on
// white in snow, soft grey in fog, and indigo on silver at night.
const PALETTES = {
  clear: { ink: [0.075, 0.17, 0.3], paper: [0.93, 0.89, 0.75] },
  golden: { ink: [0.3, 0.12, 0.06], paper: [0.97, 0.85, 0.66] },
  grey: { ink: [0.15, 0.16, 0.18], paper: [0.86, 0.85, 0.82] },
  rain: { ink: [0.1, 0.17, 0.23], paper: [0.82, 0.85, 0.85] },
  snow: { ink: [0.19, 0.27, 0.38], paper: [0.95, 0.96, 0.97] },
  fog: { ink: [0.3, 0.32, 0.34], paper: [0.9, 0.9, 0.88] },
  night: { ink: [0.03, 0.04, 0.11], paper: [0.74, 0.77, 0.84] },
};

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v) => Math.min(1, Math.max(0, v));

/**
 * The inks for a sky (skyParams.js fields: day, glow, cover, dark, storm,
 * rain, snow, fog). Each weather is laid over the last, by how much of it
 * there is: the day's light first, then the clouds, the rain or snow, the
 * fog, and night over all.
 */
export const inkFor = (sky) => {
  let { ink, paper } = PALETTES.clear;
  const layer = (name, t) => {
    const p = PALETTES[name];
    const k = clamp(t);
    ink = mix(ink, p.ink, k);
    paper = mix(paper, p.paper, k);
  };
  layer('golden', (sky.glow ?? 0) * (1 - (sky.cover ?? 0) * 0.6));
  layer('grey', Math.max((sky.cover ?? 0) * (sky.dark ?? 0) * 1.4, sky.storm ?? 0));
  layer('rain', (sky.rain ?? 0) * 0.9);
  layer('snow', (sky.snow ?? 0) * 0.9);
  layer('fog', (sky.fog ?? 0) * 0.85);
  layer('night', 1 - (sky.day ?? 1));
  return { ink, paper };
};

export default inkFor;
