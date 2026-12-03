// Little weather scenes for the city cards, drawn on a fine grid of cells
// in a halftone print style. Each scene fills two layers:
//   soft — 0–1 amounts the card turns into an ordered dither (cloud shading)
//   hard — cells that are simply on (line and dot screens, stars, lightning)
// Sizes follow the card's height in cells and the scene is anchored to the
// right edge, so it keeps its shape however wide the card is.

/* eslint-disable no-bitwise */
// Small seeded random, so a city's stars don't move between redraws.
export const seeded = (seed) => {
  let a = (Number(seed) * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// smooth value noise, 0–1
const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/* eslint-enable no-bitwise */

const smooth = (t) => t * t * (3 - 2 * t);
const noise = (x, y) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const top = hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u;
  const bottom = hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u;
  return top * (1 - v) + bottom * v;
};
const fbm = (x, y) => 0.6 * noise(x, y) + 0.3 * noise(x * 2.1, y * 2.1)
  + 0.1 * noise(x * 4.3, y * 4.3);

const clamp = (v) => Math.min(1, Math.max(0, v));

const makeCanvas = (w, h, floor) => {
  const soft = new Float32Array(w * h);
  const hard = new Uint8Array(w * h);
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  return {
    w,
    h,
    floor,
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
      const rx = Math.round(x);
      const ry = Math.round(y);
      if (inside(rx, ry)) hard[ry * w + rx] = 1;
    },
  };
};

// Line halftone: horizontal rules every `pitch` cells, each 1 to pitch-1
// cells thick as `amount(x, y)` (0–1) rises, like an engraved print.
const lines = (c, box, amount, pitch = 4) => {
  const y1 = Math.min(c.h - 1, box.bottom);
  const x1 = Math.min(c.w - 1, box.right);
  for (let y = Math.max(0, Math.floor(box.top)); y <= y1; y += 1) {
    const band = Math.floor(y / pitch) * pitch;
    const off = y - band;
    for (let x = Math.max(0, Math.floor(box.left)); x <= x1; x += 1) {
      const a = amount(x, band + pitch / 2);
      if (a > 0) {
        const t = Math.max(1, Math.min(pitch - 1, Math.round(a * (pitch - 1))));
        const start = Math.floor((pitch - t) / 2);
        if (off >= start && off < start + t) c.dot(x, y);
      }
    }
  }
};

// A ball lit from the upper left, as a soft line halftone: fine rules,
// one or two cells thick, that break into stipple towards the rim and on
// the shaded side, with hairlines trailing past the edge and a faint
// dithered glow around it.
const sphere = (c, cx, cy, r, { bite = null, reach = 1.2 } = {}) => {
  const pitch = 3;
  const bitten = (x, y) => bite && Math.hypot((x - bite.x) / r, (y - bite.y) / r) < bite.r;
  const y0 = Math.max(0, Math.floor(cy - r * 1.4));
  const y1 = Math.min(c.floor - 1, cy + r * 1.4);
  const x0 = Math.max(0, Math.floor(cx - r * Math.max(reach, 1.4)));
  const x1 = Math.min(c.w - 1, cx + r * Math.max(reach, 1.4));
  for (let y = y0; y <= y1; y += 1) {
    const band = Math.floor(y / pitch) * pitch;
    const off = y - band;
    const dy = (band + pitch / 2 - cy) / r;
    for (let x = x0; x <= x1; x += 1) {
      const dx = (x - cx) / r;
      const d = Math.hypot(dx, dy);
      const grain = hash(x, y);
      if (!bitten(x, y)) {
        // glow
        const g = Math.hypot(dx, (y - cy) / r);
        if (g > 0.95) c.shade(x, y, 0.13 * clamp(1 - (g - 0.95) / 0.4));
        if (d <= 1) {
          const lit = Math.sqrt(1 - d * d) * (1 - (0.3 * (dx + dy)) / 1.4);
          const thick = lit > 0.78 ? 2 : 1;
          const rim = clamp((d - 0.78) / 0.22) * 0.65;
          const shadow = clamp((0.3 - lit) / 0.3) * 0.6;
          if (off < thick && grain > Math.max(rim, shadow)) c.dot(x, y);
        } else if (off === 0 && Math.abs(dy) < 1 && Math.hypot(dx / reach, dy) <= 1) {
          const edge = Math.sqrt(1 - dy * dy);
          const keep = 0.75 * clamp((reach - Math.abs(dx)) / (reach - edge));
          if (grain < keep) c.dot(x, y);
        }
      }
    }
  }
};

// A cumulus cloud: overlapping puffs lit from the upper left, with ragged
// noisy edges, shaded darker towards its flat base. Front puffs cover back
// ones, which gives the billows their edges.
const cloud = (c, cx, cy, r, rand, { light = 1, dark = 0.06 } = {}) => {
  const puffs = [
    // crown, then the shoulders, then the low front row
    [rand() * 0.4 - 0.2, -0.55, 0.62 + rand() * 0.12],
    [-0.75 + rand() * 0.1, -0.15, 0.5 + rand() * 0.1],
    [0.7 + rand() * 0.1, -0.2, 0.52 + rand() * 0.1],
    [-1.3, 0.3, 0.42],
    [-0.5, 0.25, 0.48],
    [0.3, 0.3, 0.5],
    [1.15, 0.32, 0.42],
  ].map(([px, py, pr]) => ({ x: cx + px * r, y: cy + py * r, r: pr * r }));
  const top = cy - 1.3 * r;
  const base = cy + 0.62 * r;
  for (let y = Math.floor(top); y <= base; y += 1) {
    for (let x = Math.floor(cx - 1.9 * r); x <= cx + 1.8 * r; x += 1) {
      const wobble = (fbm(x * 0.22, y * 0.22) - 0.5) * 0.5;
      let owner = null;
      puffs.forEach((p) => {
        const d = Math.hypot(x - p.x, y - p.y) / p.r + wobble;
        if (d < 1) owner = { p, d };
      });
      if (owner) {
        const { p, d } = owner;
        // shade each puff like a ball lit from the upper left, so where one
        // overlaps another its shadowed edge draws the billow
        const nx = (x - p.x) / p.r;
        const ny = (y - p.y) / p.r;
        const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, d) ** 2));
        const diffuse = clamp(-0.4 * nx - 0.5 * ny + 0.77 * nz);
        const depth = clamp((y - top) / (base - top));
        const tone = (0.1 + 0.9 * diffuse ** 1.4) * (1 - 0.4 * depth);
        c.cover(x, y, dark + (light - dark) * tone);
      }
    }
  }
  return { left: cx - 1.5 * r, right: cx + 1.4 * r, base };
};

// Slanted rule screen under the cloud, broken up by noise and thinning out
// as it falls.
const rain = (c, from, { pitch, amount }) => {
  for (let y = Math.ceil(from.base); y < c.floor; y += 1) {
    const fall = clamp(1 - (y - from.base) / (c.floor - from.base));
    for (let x = Math.floor(from.left - 6); x <= from.right; x += 1) {
      const lane = (((x + y * 0.4) % pitch) + pitch) % pitch;
      const broken = fbm(x * 0.7, y * 0.07) * (0.35 + 0.65 * fall) * amount;
      if (lane < 1 && broken > 0.22) c.dot(x, y);
    }
  }
};

// Snow as a dot screen on a 45° grid, dots shrinking as they fall.
const snow = (c, from, rand, { pitch, size }) => {
  for (let gy = from.base + pitch / 2; gy < c.floor; gy += pitch / 2) {
    const odd = Math.round((gy - from.base) / (pitch / 2)) % 2;
    for (let gx = from.left - 4 + (odd ? pitch / 2 : 0); gx <= from.right + 4; gx += pitch) {
      const fall = clamp(1 - (gy - from.base) / (c.floor - from.base + 2));
      const rad = size * (0.35 + 0.65 * rand()) * (0.4 + 0.6 * fall);
      if (rand() < 0.8) {
        for (let y = Math.floor(gy - rad); y <= gy + rad; y += 1) {
          for (let x = Math.floor(gx - rad); x <= gx + rad; x += 1) {
            if (Math.hypot(x - gx, y - gy) <= rad) c.dot(x, y);
          }
        }
      }
    }
  }
};

// a filled zigzag bolt, tapering as it falls
const bolt = (c, x, y, len) => {
  const pts = [[0, 0], [-0.32, 0.5], [0.05, 0.5], [-0.3, 1]];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const steps = Math.ceil(len);
    for (let k = 0; k <= steps; k += 1) {
      const fy = ay + ((by - ay) * k) / steps;
      const px = x + (ax + ((bx - ax) * k) / steps) * len;
      const thick = 1.6 * (1 - fy * 0.6);
      for (let t = -thick; t <= thick; t += 0.5) c.dot(px + t, y + fy * len);
    }
  }
};

// a clear night: fine specks, some brighter, and a few four-point sparkles
const stars = (c, rand, density = 1) => {
  const count = Math.round((c.w * c.floor * density) / 140);
  for (let i = 0; i < count; i += 1) {
    const x = c.w * (0.2 + 0.8 * rand());
    const y = c.floor * rand() ** 1.3;
    const size = rand();
    c.dot(x, y);
    if (size > 0.8) {
      c.dot(x + 1, y);
      c.dot(x, y + 1);
      c.dot(x + 1, y + 1);
    }
    if (size > 0.95) {
      for (let k = 2; k <= 4; k += 1) {
        c.dot(x - k + 0.5, y + 0.5);
        c.dot(x + k + 0.5, y + 0.5);
        c.dot(x + 0.5, y - k + 0.5);
        c.dot(x + 0.5, y + k + 0.5);
      }
    }
  }
};

// fog: horizontal rules swelling and thinning with drifting noise
const fog = (c) => lines(c, {
  left: c.w * 0.35, right: c.w, top: 2, bottom: c.floor,
}, (x, y) => {
  const fade = clamp((x / c.w - 0.35) / 0.3) * clamp((c.floor - y) / 6);
  const swell = clamp(fbm(x * 0.035, y * 0.13) * 1.9 - 0.55);
  return fade > 0.05 ? 0.01 + swell * fade : 0;
}, 4);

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

// Draws the scene for `code` on a w×h grid of cells. `bottom` is the row
// where the card's bottom line of text starts.
export const drawScene = (w, h, {
  code, isDay = true, seed = 1, bottom = h * 0.74,
}) => {
  const c = makeCanvas(w, h, Math.max(h * 0.4, bottom - 1));
  const rand = seeded(seed);
  const scene = sceneFor(code);
  const heavy = HEAVY.includes(code);
  // one unit of scene size, from the card's height
  const r = Math.min(h * 0.24, 20);
  const cx = w - r * 2.9;
  const cy = r * 1.35;
  // the sun or moon fills the space above the bottom row
  const big = Math.min(r * 1.45, c.floor / 2 - 1);
  const body = { x: w - r * 3.2, y: c.floor / 2 };

  switch (scene) {
    case 'clear':
      if (isDay) sphere(c, body.x, body.y, big, { reach: 1.45 });
      else {
        stars(c, rand);
        sphere(c, body.x, body.y, big * 0.9, {
          bite: { x: body.x + big * 0.42, y: body.y - big * 0.28, r: 0.85 },
          reach: 1,
        });
      }
      break;
    case 'partly':
      if (isDay) sphere(c, cx + r * 0.9, cy - r * 0.55, r * 0.85, { reach: 1.4 });
      else {
        stars(c, rand, 0.6);
        sphere(c, cx + r * 0.9, cy - r * 0.55, r * 0.7, {
          bite: { x: cx + r * 1.25, y: cy - r * 0.8, r: 0.85 },
          reach: 1,
        });
      }
      cloud(c, cx - r * 0.2, cy + r * 0.25, r * 0.85, rand);
      break;
    case 'fog':
      fog(c);
      break;
    case 'drizzle':
      rain(c, cloud(c, cx, cy, r, rand, { light: 0.8 }), { pitch: 9, amount: 0.9 });
      break;
    case 'rain':
      rain(c, cloud(c, cx, cy, r, rand), {
        pitch: heavy ? 4 : 6,
        amount: heavy ? 1.4 : 1.1,
      });
      break;
    case 'sleet': {
      const under = cloud(c, cx, cy, r, rand);
      rain(c, under, { pitch: 9, amount: 1 });
      snow(c, under, rand, { pitch: 9, size: 1.2 });
      break;
    }
    case 'snow':
      snow(c, cloud(c, cx, cy, r, rand, { light: 0.85 }), rand, {
        pitch: heavy ? 6 : 8,
        size: heavy ? 1.9 : 1.5,
      });
      break;
    case 'thunder': {
      const under = cloud(c, cx, cy, r * 1.05, rand, { light: 1, dark: 0.3 });
      rain(c, under, { pitch: 6, amount: 1.1 });
      bolt(c, cx + r * 0.25, under.base - 1, Math.max(6, c.floor - under.base + 2));
      break;
    }
    default:
      // overcast: a fainter bank behind a nearer cloud
      cloud(c, cx + r * 0.9, cy - r * 0.35, r * 0.75, rand, { light: 0.55, dark: 0.04 });
      cloud(c, cx - r * 0.3, cy + r * 0.2, r * 0.9, rand);
  }
  return c;
};
