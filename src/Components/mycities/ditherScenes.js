// Full-bleed weather skies for the city cards, drawn on a fine grid of
// cells and printed as halftone. Each scene fills two layers:
//   soft — 0–1 amounts the card turns into an ordered dither, in two tones
//          (cloud fields, haze, glows)
//   hard — cells that are simply on (rain screens, flakes, stars, lightning)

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
    at: (x, y) => (inside(x, y) ? soft[y * w + x] : 0),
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
    clear(x, y) {
      if (inside(x, y)) hard[y * w + x] = 0;
    },
    dot(x, y) {
      const rx = Math.round(x);
      const ry = Math.round(y);
      if (inside(rx, ry)) hard[ry * w + rx] = 1;
    },
  };
};

const smoothstep = (a, b, v) => smooth(clamp((v - a) / (b - a)));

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

// A sky of cloud across the whole card: domain-warped noise, stretched
// wide, cut at a coverage level. Edges facing the light (upper left) are
// brighter and the undersides darker, so the field reads as billowing
// cloud through the dither. `cover` 0 is a clear sky, 1 overcast.
const clouds = (c, seed, {
  cover, light = 1, dark = 0.25, scale = 1, heavyTop = 0,
}) => {
  const ox = seed * 17.3;
  const f = 0.04 / scale;
  const field = (x, y) => {
    const wx = fbm(x * f * 0.8 + ox, y * f * 1.2);
    const wy = fbm(x * f * 0.8 + ox + 5.2, y * f * 1.2 + 1.3);
    return fbm(x * f * 0.85 + ox + 1.4 * wx, y * f * 1.25 + 1.4 * wy);
  };
  const cut = 0.62 - cover * 0.4;
  for (let y = 0; y < c.h; y += 1) {
    // rain clouds hang heavier at the top of the card
    const lift = heavyTop * clamp(1 - y / (c.h * 0.8)) * 0.15;
    for (let x = 0; x < c.w; x += 1) {
      const v = field(x, y) + lift;
      const body = smoothstep(cut - 0.08, cut + 0.3, v);
      if (body > 0) {
        // brighter where the field falls away towards the light
        const toward = field(x - 3, y - 4) + lift;
        const lit = clamp(0.5 + (v - toward) * 6);
        const depth = smoothstep(cut, cut + 0.35, v);
        const tone = dark + (light - dark) * (0.35 * depth + 0.65 * lit);
        c.cover(x, y, body * tone);
      }
    }
  }
};

// Rain as a slanted rule screen over the whole card, broken into streaks
// by noise, stippling at their ends and easing off above the bottom row.
const rain = (c, { pitch, amount }) => {
  for (let y = 0; y < c.floor; y += 1) {
    const ease = clamp((c.floor - y) / 6) * (0.45 + 0.55 * clamp(y / (c.h * 0.5)));
    for (let x = -Math.ceil(c.h * 0.4); x < c.w; x += 1) {
      const lane = (((x + y * 0.4) % pitch) + pitch) % pitch;
      if (lane < 1) {
        const streak = clamp((fbm(x * 0.6, y * 0.06) * amount - 0.25) * 2.6);
        if (hash(x, y) < streak * ease) c.dot(x, y);
      }
    }
  }
};

// Falling snow: flakes of every size, small far ones as single specks and
// near ones as stippled discs, thinning above the bottom row.
const snowfall = (c, rand, { count, size }) => {
  const n = Math.round((c.w * c.h * count) / 100);
  for (let i = 0; i < n; i += 1) {
    const x = rand() * c.w;
    const y = rand() * c.floor;
    const r = 0.4 + size * rand() ** 3;
    if (r < 0.9) c.dot(x, y);
    else {
      for (let py = Math.floor(y - r); py <= y + r; py += 1) {
        for (let px = Math.floor(x - r); px <= x + r; px += 1) {
          const d = Math.hypot(px - x, py - y) / r;
          if (d <= 1 && hash(px, py) > (d - 0.55) * 1.8) c.dot(px, py);
        }
      }
    }
  }
};

// Lightning: a hairline zigzag with a stippled glow around it and a faint
// dithered haze, fading out as it falls.
const bolt = (c, x, y, len) => {
  const path = [[0, 0], [-0.22, 0.42], [0.04, 0.48], [-0.2, 1]]
    .map(([px, py]) => [x + px * len, y + py * len]);
  const near = (px, py) => {
    let best = { d: Infinity, t: 0 };
    for (let i = 0; i < path.length - 1; i += 1) {
      const [ax, ay] = path[i];
      const [bx, by] = path[i + 1];
      const vx = bx - ax;
      const vy = by - ay;
      const k = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy));
      const d = Math.hypot(px - (ax + vx * k), py - (ay + vy * k));
      if (d < best.d) best = { d, t: (ay + vy * k - y) / len };
    }
    return best;
  };
  const x0 = Math.floor(x - len * 0.35 - 8);
  const x1 = Math.ceil(x + len * 0.2 + 8);
  for (let py = Math.floor(y); py <= Math.min(c.floor - 1, y + len); py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const { d, t } = near(px, py);
      const fade = 1 - 0.5 * t;
      // a bright core in a glow that lifts the cloud around it
      if (d < 2.5) c.clear(px, py);
      if (d < 0.8) c.dot(px, py);
      else if (d < 2.5 && hash(px, py) < 0.35 * fade * (1 - d / 2.5)) c.dot(px, py);
      c.shade(px, py, 0.95 * fade * clamp(1 - d / 7));
    }
  }
};

// Stars across the sky: mostly fine specks, some brighter, a few
// four-point sparkles, and none where cloud covers them.
const stars = (c, rand, density = 1) => {
  const count = Math.round((c.w * c.floor * density) / 60);
  for (let i = 0; i < count; i += 1) {
    const x = Math.round(rand() * c.w);
    const y = Math.round(rand() * (c.floor - 1));
    const size = rand();
    if (c.at(x, y) < 0.15) {
      c.dot(x, y);
      if (size > 0.9) {
        c.dot(x + 1, y);
        c.dot(x, y + 1);
        c.dot(x + 1, y + 1);
      }
      if (size > 0.985) {
        for (let k = 2; k <= 4; k += 1) {
          c.dot(x - k + 0.5, y + 0.5);
          c.dot(x + k + 0.5, y + 0.5);
          c.dot(x + 0.5, y - k + 0.5);
          c.dot(x + 0.5, y + k + 0.5);
        }
      }
    }
  }
};

// a faint band of milky haze across a clear night
const milkyWay = (c, seed) => {
  for (let y = 0; y < c.floor; y += 1) {
    for (let x = 0; x < c.w; x += 1) {
      const band = clamp(1 - Math.abs(y - c.h * 0.15 - (x - c.w * 0.4) * 0.35) / (c.h * 0.35));
      c.shade(x, y, band * 0.3 * fbm(x * 0.05 + seed, y * 0.08));
    }
  }
};

// Fog: long horizontal banks of mist, thickest low down.
const fog = (c, seed) => {
  for (let y = 0; y < c.h; y += 1) {
    for (let x = 0; x < c.w; x += 1) {
      const bank = fbm(x * 0.012 + seed * 3.1, y * 0.09);
      const low = 0.55 + 0.45 * clamp(y / c.h);
      c.shade(x, y, smoothstep(0.35, 0.75, bank) * low * 0.85);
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

// Draws the scene for `code` on a w×h grid of cells. `bottom` is the row
// where the card's bottom line of text starts.
export const drawScene = (w, h, {
  code, isDay = true, seed = 1, bottom = h * 0.74,
}) => {
  const c = makeCanvas(w, h, Math.max(h * 0.4, bottom - 1));
  const rand = seeded(seed);
  const scene = sceneFor(code);
  const heavy = HEAVY.includes(code);
  const sky = Number(seed) % 97;
  // the sun or moon sits right of centre, above the bottom row
  const r = Math.min(h * 0.24, 20);
  const big = Math.min(r * 1.45, c.floor / 2 - 1);
  const body = { x: w - r * 3.2, y: c.floor / 2 };
  const moon = (size) => sphere(c, body.x, body.y, size, {
    bite: { x: body.x + size * 0.47, y: body.y - size * 0.31, r: 0.85 },
    reach: 1,
  });

  switch (scene) {
    case 'clear':
      if (isDay) {
        clouds(c, sky, {
          cover: 0.08, light: 0.55, dark: 0.2, scale: 1.5,
        });
        sphere(c, body.x, body.y, big, { reach: 1.45 });
      } else {
        milkyWay(c, sky);
        stars(c, rand);
        moon(big * 0.9);
      }
      break;
    case 'partly':
      if (isDay) sphere(c, body.x, body.y, big, { reach: 1.45 });
      else moon(big * 0.8);
      clouds(c, sky, { cover: 0.45 });
      if (!isDay) stars(c, rand, 0.7);
      break;
    case 'fog':
      clouds(c, sky, {
        cover: 0.3, light: 0.5, dark: 0.15, scale: 1.4,
      });
      fog(c, sky);
      break;
    case 'drizzle':
      clouds(c, sky, { cover: 0.75, light: 0.8, heavyTop: 1 });
      rain(c, { pitch: 8, amount: 0.95 });
      break;
    case 'rain':
      clouds(c, sky, { cover: heavy ? 1 : 0.85, light: 0.85, heavyTop: 1 });
      rain(c, { pitch: heavy ? 4 : 6, amount: heavy ? 1.3 : 1.1 });
      break;
    case 'sleet':
      clouds(c, sky, { cover: 0.8, heavyTop: 1 });
      rain(c, { pitch: 9, amount: 1 });
      snowfall(c, rand, { count: 0.5, size: 1.6 });
      break;
    case 'snow':
      clouds(c, sky, { cover: 0.7, light: 0.9, heavyTop: 1 });
      snowfall(c, rand, { count: heavy ? 1.8 : 1.1, size: heavy ? 1.9 : 1.4 });
      break;
    case 'thunder':
      clouds(c, sky, {
        cover: 1, light: 0.95, dark: 0.35, heavyTop: 1.5,
      });
      rain(c, { pitch: 6, amount: 1 });
      bolt(c, w - r * 3, h * 0.12, Math.max(8, c.floor - h * 0.12));
      break;
    default:
      // overcast: a broad bank over a fainter one
      clouds(c, sky + 31, {
        cover: 1, light: 0.45, dark: 0.12, scale: 1.6,
      });
      clouds(c, sky, { cover: 0.7, light: 0.95, dark: 0.25 });
  }
  // ease the sky off behind the text: the name block on the left and the
  // bottom row, so the words stay crisp
  for (let y = 0; y < h; y += 1) {
    const low = y >= c.floor ? 0.45 : 1;
    for (let x = 0; x < w; x += 1) {
      const left = 0.35 + 0.65 * smoothstep(0.12, 0.5, x / w);
      const keep = Math.min(left, low);
      const i = y * w + x;
      c.soft[i] *= keep;
      if (c.hard[i] && hash(x + 7, y + 3) > keep) c.hard[i] = 0;
    }
  }
  return c;
};
