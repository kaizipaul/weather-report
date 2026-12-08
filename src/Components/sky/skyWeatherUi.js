// The weather on the page's glass, as the sky has it: a faint sheen of the
// sky's light sweeping across the cards on the wind (quicker and more often
// the harder it blows, the way the wind carries it), and condensation
// beading on them on a humid day (the same air that fogs the window,
// glassFog.js). Read by skyWeather.css from a few custom properties on the
// root; on low-power devices, or with reduced motion, the sheen stays still.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * windMean: the wind (m/s), windSide: which way it blows across the
 * screen (-1 to the left, 1 to the right), fog: the window's fog (0..1,
 * glassFog.js) or null.
 * Returns { wind 0..1, period (s between sweeps), dir 'left' | 'right',
 * dew 0..1 }.
 */
export const weatherUiFor = ({ windMean, windSide = -1, fog = null } = {}) => {
  const wind = Number.isFinite(windMean) ? smooth(0.5, 14, windMean) : 0.15;
  return {
    wind,
    // a calm day: a slow drift every half minute; a gale: every few seconds
    period: Math.round((26 - 21 * wind) * 10) / 10,
    dir: windSide > 0 ? 'right' : 'left',
    // (glassFog's floor is 0.1: only a properly humid day beads the cards)
    dew: fog === null ? 0 : Math.round(smooth(0.35, 0.9, fog) * 100) / 100,
  };
};

// a tile of condensation (140 CSS px square, repeating): beads scattered at
// random, a few large and many fine, each a pale disc with a bright point
// where the light catches it. Seeded, so it is the same tile every time;
// alpha bakes in how heavy the dew is.
const TILE = 140;
export const dewTile = (alpha, seed = 7) => {
  if (alpha <= 0.005) return 'none';
  let x = seed;
  const rand = () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
  const beads = [];
  for (let i = 0; i < 70; i += 1) {
    const r = 0.5 + rand() ** 3 * 2.4;
    const cx = (rand() * TILE).toFixed(1);
    const cy = (rand() * TILE).toFixed(1);
    const a = (alpha * (0.5 + rand() * 0.5)).toFixed(3);
    beads.push(`<circle cx='${cx}' cy='${cy}' r='${r.toFixed(2)}' fill='rgb(255 255 255/${a})'/>`);
    if (r > 1.2) {
      const hx = (Number(cx) - r * 0.35).toFixed(1);
      const hy = (Number(cy) - r * 0.35).toFixed(1);
      beads.push(`<circle cx='${hx}' cy='${hy}' r='${(r * 0.3).toFixed(2)}' fill='rgb(255 255 255/${Math.min(1, alpha * 2).toFixed(3)})'/>`);
    }
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${TILE}' height='${TILE}'>${beads.join('')}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

export const applyWeatherUi = (ui, root = document.documentElement) => {
  root.style.setProperty('--sky-wind', ui.wind.toFixed(2));
  root.style.setProperty('--sky-wind-period', `${ui.period}s`);
  root.style.setProperty('--sky-dew', ui.dew.toFixed(2));
  root.style.setProperty('--sky-dew-beads', dewTile(ui.dew * 0.32));
  root.setAttribute('data-sky-wind', ui.dir);
};

export const clearWeatherUi = (root = document.documentElement) => {
  ['--sky-wind', '--sky-wind-period', '--sky-dew', '--sky-dew-beads'].forEach((p) => root.style.removeProperty(p));
  root.removeAttribute('data-sky-wind');
};
