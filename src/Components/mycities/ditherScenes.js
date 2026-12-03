// Little weather scenes for the city cards, drawn on a grid of dither cells.
// Each scene fills two layers:
//   soft — 0–1 amounts the card turns into an ordered dither (shading)
//   hard — cells that are simply on (raindrops, flakes, stars, lightning)
// Coordinates are in cells and anchored to the card's right edge, so a
// scene keeps its shape however wide the card is.

// Small seeded random, so a city's stars don't move between redraws.
export const seeded = (seed) => {
  let a = (Number(seed) * 2654435761) >>> 0 || 1; // eslint-disable-line no-bitwise
  return () => {
    /* eslint-disable no-bitwise */
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    /* eslint-enable no-bitwise */
  };
};

const clamp = (v) => Math.min(1, Math.max(0, v));

const makeCanvas = (w, h) => {
  const soft = new Float32Array(w * h);
  const hard = new Uint8Array(w * h);
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  return {
    w,
    h,
    soft,
    hard,
    // keep the stronger amount
    shade(x, y, v) {
      if (inside(x, y)) soft[y * w + x] = Math.max(soft[y * w + x], v);
    },
    // replace what's behind (a cloud in front of the sun)
    cover(x, y, v) {
      if (inside(x, y)) {
        soft[y * w + x] = v;
        hard[y * w + x] = 0;
      }
    },
    dot(x, y) {
      if (inside(x, y)) hard[Math.round(y) * w + Math.round(x)] = 1;
    },
  };
};

// The sun: a ball lit from the top-left, so the dither thins towards the
// bottom-right, ringed with dotted rays.
const sun = (c, cx, cy, r, { rays = true } = {}) => {
  for (let y = Math.floor(cy - r * 1.8); y <= cy + r * 1.8; y += 1) {
    for (let x = Math.floor(cx - r * 1.8); x <= cx + r * 1.8; x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r) c.shade(x, y, 0.9 - 0.32 * ((x - cx + y - cy) / (2 * r) + 0.5));
      else c.shade(x, y, 0.16 * clamp(1 - (d - r) / (r * 0.8)));
    }
  }
  if (!rays) return;
  for (let k = 0; k < 8; k += 1) {
    const a = (k * Math.PI) / 4 + Math.PI / 8;
    const long = k % 2 ? 0.75 : 1.1;
    for (let d = r + 2; d <= r + 2 + r * long; d += 1) {
      c.dot(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
  }
};

const crescent = (c, cx, cy, r) => {
  for (let y = Math.floor(cy - r * 2.2); y <= cy + r * 2.2; y += 1) {
    for (let x = Math.floor(cx - r * 2.2); x <= cx + r * 2.2; x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      const bite = Math.hypot(x - (cx + r * 0.55), y - (cy - r * 0.35));
      if (d <= r && bite > r * 0.85) c.shade(x, y, 0.95);
      else if (d > r) c.shade(x, y, 0.22 * clamp(1 - (d - r) / (r * 1.2)));
    }
  }
};

// A puffy cloud: a few overlapping circles over a flat base, lit from the
// top so it's dense up top and thins towards the base.
const PUFFS = [[-11, 1, 6], [-3, -3, 8.5], [7, 0, 7], [14, 3, 5]];
const cloud = (c, cx, cy, s, { light = 0.85, dark = 0.3 } = {}) => {
  const top = cy - 11.5 * s;
  const base = cy + 6 * s;
  for (let y = Math.floor(top) - 1; y <= base; y += 1) {
    for (let x = Math.floor(cx - 18 * s); x <= cx + 20 * s; x += 1) {
      // how far inside the nearest puff (cells); > 0 means inside
      const depth = Math.max(...PUFFS.map(([px, py, pr]) => (
        pr * s - Math.hypot(x - (cx + px * s), y - (cy + py * s))
      )));
      if (depth > 0) {
        const t = clamp((y - top) / (base - top));
        const edge = clamp(depth / 1.5);
        c.cover(x, y, (light - (light - dark) * t) * (0.6 + 0.4 * edge));
      }
    }
  }
  return { left: cx - 14 * s, right: cx + 17 * s, base };
};

// slanted streaks falling from under the cloud
// how far down rain, snow and stars go: clear of the card's bottom row
const floor = (c) => c.floor;

const rain = (c, from, rand, { drops, length }) => {
  for (let i = 0; i < drops; i += 1) {
    const x0 = from.left + rand() * (from.right - from.left);
    const y0 = from.base + 1 + rand() * (floor(c) - length - from.base);
    for (let k = 0; k < length; k += 1) c.dot(x0 - k * 0.5, y0 + k);
  }
};

const flakes = (c, from, rand, { count, big }) => {
  for (let i = 0; i < count; i += 1) {
    const x = Math.round(from.left - 4 + rand() * (from.right - from.left + 8));
    const y = Math.round(from.base + 1 + rand() * (floor(c) - from.base));
    c.dot(x, y);
    if (rand() < big) {
      // a little plus-shaped flake
      c.dot(x - 1, y);
      c.dot(x + 1, y);
      c.dot(x, y - 1);
      c.dot(x, y + 1);
    }
  }
};

const bolt = (c, x, y) => {
  // zig, zag, two cells thick
  const path = [[0, 0], [-3, 5], [1, 5], [-3, 12]];
  for (let p = 0; p < path.length - 1; p += 1) {
    const [ax, ay] = path[p];
    const [bx, by] = path[p + 1];
    const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2;
    for (let k = 0; k <= steps; k += 1) {
      const px = x + ax + ((bx - ax) * k) / steps;
      const py = y + ay + ((by - ay) * k) / steps;
      c.dot(px, py);
      c.dot(px + 1, py);
    }
  }
};

// a clear night: specks, a few plus-shaped stars and the odd big one,
// thicker towards the top of the sky
const stars = (c, rand, density = 1) => {
  const count = Math.round((c.w * c.h * density) / 70);
  for (let i = 0; i < count; i += 1) {
    const x = Math.round(c.w * (0.25 + 0.75 * rand()));
    const y = Math.round(floor(c) * rand() ** 1.4);
    const size = rand();
    c.dot(x, y);
    if (size > 0.82) {
      c.dot(x - 1, y);
      c.dot(x + 1, y);
      c.dot(x, y - 1);
      c.dot(x, y + 1);
    }
    if (size > 0.95) {
      c.dot(x - 2, y);
      c.dot(x + 2, y);
      c.dot(x, y - 2);
      c.dot(x, y + 2);
      c.shade(x - 1, y - 1, 0.6);
      c.shade(x + 1, y - 1, 0.6);
      c.shade(x - 1, y + 1, 0.6);
      c.shade(x + 1, y + 1, 0.6);
    }
  }
};

const fog = (c) => {
  for (let y = 0; y < c.h; y += 1) {
    const band = 0.5 + 0.5 * Math.sin((y / c.h) * Math.PI * 5);
    for (let x = 0; x < c.w; x += 1) {
      const fade = clamp((x / c.w - 0.25) / 0.5) * clamp((floor(c) - y) / 4);
      c.shade(x, y, band * fade * 0.55);
    }
  }
};

// Which scene a condition gets: finer than the colour tone.
export const SCENES = {
  clear: [1000],
  partly: [1003],
  cloudy: [1006, 1009],
  fog: [1030, 1135, 1147],
  drizzle: [1072, 1150, 1153, 1168, 1171],
  rain: [1063, 1180, 1183, 1186, 1189, 1192, 1195, 1198, 1201, 1240, 1243, 1246],
  sleet: [1069, 1204, 1207, 1237, 1249, 1252, 1261, 1264],
  snow: [1066, 1114, 1210, 1213, 1216, 1219, 1255, 1258, 1117, 1222, 1225],
  thunder: [1087, 1273, 1276, 1279, 1282],
};
const HEAVY = [1189, 1192, 1195, 1201, 1243, 1246, 1117, 1222, 1225, 1276, 1282];

export const sceneFor = (code) => Object.keys(SCENES)
  .find((name) => SCENES[name].includes(code)) || 'cloudy';

// Draws the scene for `code` on a w×h grid of cells.
export const drawScene = (w, h, {
  code, isDay = true, seed = 1, bottom = h * 0.74,
}) => {
  const c = makeCanvas(w, h);
  c.floor = Math.max(h * 0.4, bottom - 1);
  const rand = seeded(seed);
  const scene = sceneFor(code);
  const heavy = HEAVY.includes(code);
  // cloud size follows the card's height, sitting right of centre
  const s = Math.min(1.1, Math.max(0.5, h / 44));
  const cx = w - 30 * s;
  const cy = Math.min(h * 0.36, 12 * s);

  switch (scene) {
    case 'clear':
      if (isDay) sun(c, w - 24 * s, Math.min(h * 0.42, 12 * s), 5.5 * s);
      else {
        stars(c, rand);
        crescent(c, w - 30 * s, Math.min(h * 0.38, 11 * s), 4.5 * s);
      }
      break;
    case 'partly':
      if (isDay) sun(c, cx + 12 * s, cy - 6 * s, 5 * s, { rays: false });
      else {
        stars(c, rand, 0.6);
        crescent(c, cx + 13 * s, cy - 9 * s, 5 * s);
      }
      cloud(c, cx - 2 * s, cy + 3 * s, s * 0.9);
      break;
    case 'fog':
      fog(c);
      break;
    case 'drizzle':
      rain(c, cloud(c, cx, cy, s, { light: 0.7 }), rand, { drops: Math.round(w / 9), length: 2 });
      break;
    case 'rain':
      rain(c, cloud(c, cx, cy, s, { light: 0.85, dark: 0.45 }), rand, {
        drops: Math.round(w / (heavy ? 3 : 5)),
        length: heavy ? 5 : 3,
      });
      break;
    case 'sleet': {
      const under = cloud(c, cx, cy, s);
      rain(c, under, rand, { drops: Math.round(w / 9), length: 3 });
      flakes(c, under, rand, { count: Math.round(w / 7), big: 0.2 });
      break;
    }
    case 'snow':
      flakes(c, cloud(c, cx, cy, s, { light: 0.75 }), rand, {
        count: Math.round(w / (heavy ? 2 : 4)),
        big: heavy ? 0.45 : 0.3,
      });
      break;
    case 'thunder': {
      const under = cloud(c, cx, cy, s * 1.05, { light: 0.95, dark: 0.6 });
      rain(c, under, rand, { drops: Math.round(w / 5), length: 4 });
      bolt(c, cx + 2 * s, under.base);
      break;
    }
    default:
      // overcast: two clouds, the far one fainter
      cloud(c, cx + 9 * s, cy - 4 * s, s * 0.75, { light: 0.5, dark: 0.2 });
      cloud(c, cx - 6 * s, cy + 3 * s, s);
  }
  return c;
};
