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
  const bright = new Uint8Array(w * h);
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  return {
    w,
    h,
    floor,
    soft,
    hard,
    bright,
    // full-strength ink, for lightning
    flash(x, y) {
      const rx = Math.round(x);
      const ry = Math.round(y);
      if (inside(rx, ry)) bright[ry * w + rx] = 1;
    },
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

// A sky of cloud across the whole card: domain-warped noise for the big
// shapes, plus a billow term (folded noise) that puffs the edges and
// tops into cauliflower lumps. Shading looks a few steps towards the light
// (upper left): cells with more cloud in that direction sit in shadow,
// open ones catch the light, and undersides darken.
// `cover` 0 is a clear sky, 1 overcast.
const clouds = (c, seed, {
  cover, light = 1, dark = 0.2, scale = 1, heavyTop = 0,
}) => {
  const ox = seed * 17.3;
  const f = 0.04 / scale;
  const billow = (x, y) => {
    const n = 1 - Math.abs(2 * noise(x * f * 3.2 + ox, y * f * 3.6) - 1);
    return 0.65 * n + 0.35 * (1 - Math.abs(2 * noise(x * f * 7 + ox, y * f * 8) - 1));
  };
  const field = (x, y) => {
    const wx = fbm(x * f * 0.8 + ox, y * f * 1.2);
    const wy = fbm(x * f * 0.8 + ox + 5.2, y * f * 1.2 + 1.3);
    const big = fbm(x * f * 0.85 + ox + 1.4 * wx, y * f * 1.25 + 1.4 * wy);
    return big + (billow(x, y) - 0.6) * 0.16;
  };
  const cut = 0.62 - cover * 0.4;
  const lifts = Array.from({ length: c.h }, (_, y) => heavyTop * clamp(1 - y / (c.h * 0.8)) * 0.15);
  const at = (x, y) => field(x, y) + (lifts[Math.max(0, Math.min(c.h - 1, y))] || 0);
  for (let y = 0; y < c.h; y += 1) {
    for (let x = 0; x < c.w; x += 1) {
      const v = at(x, y);
      const body = smoothstep(cut - 0.06, cut + 0.22, v);
      if (body > 0) {
        // march towards the light: thick cloud that way means shadow
        const ahead = (at(x - 2, y - 3) + at(x - 4, y - 6) + at(x - 7, y - 10)) / 3;
        const lit = clamp(0.55 + (v - ahead) * 5);
        // the underside: cloud above but not below
        const under = clamp((at(x, y - 5) - at(x, y + 5)) * 4);
        const depth = smoothstep(cut, cut + 0.4, v);
        const tone = dark + (light - dark) * clamp(0.25 * depth + 0.75 * lit - 0.35 * under);
        // feathered, fluffy edge
        const edge = body * (0.75 + 0.25 * billow(x, y));
        c.cover(x, y, edge * tone);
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

// Snowflake motifs: six arms with V-shaped branches, drawn as lines and
// rasterised onto a coarse grid, so each reads as a pixel/stitch pattern.
const segDist = (px, py, [ax, ay, bx, by]) => {
  const vx = bx - ax;
  const vy = by - ay;
  const k = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy));
  return Math.hypot(px - ax - vx * k, py - ay - vy * k);
};
const makeFlake = (n, branches, thickness) => {
  const segs = [];
  for (let k = 0; k < 6; k += 1) {
    const a = Math.PI / 2 + (k * Math.PI) / 3;
    const dx = Math.cos(a);
    const dy = -Math.sin(a);
    segs.push([0, 0, dx, dy]);
    branches.forEach(([t, len]) => {
      [-1, 1].forEach((side) => {
        const b = a + (side * Math.PI) / 3;
        segs.push([dx * t, dy * t, dx * t + Math.cos(b) * len, dy * t - Math.sin(b) * len]);
      });
    });
  }
  const half = (n - 1) / 2;
  const pts = [];
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const d = Math.min(...segs.map((sg) => segDist((i - half) / half, (j - half) / half, sg)));
      if (d < thickness / half) pts.push([i - half, j - half]);
    }
  }
  return pts;
};
const FLAKES = {
  // cross-stitch: every point is a little stitched X
  stitch: { cell: 4, pts: makeFlake(9, [[0.6, 0.35]], 0.5) },
  // chunky blocks
  blocks: { cell: 2, pts: makeFlake(11, [[0.62, 0.32]], 0.42) },
  // fine pixel arms with two sets of branches
  branch: { cell: 1, pts: makeFlake(21, [[0.4, 0.28], [0.72, 0.2]], 0.4) },
};
const flake = (c, kind, cx, cy) => {
  const { cell, pts } = FLAKES[kind];
  pts.forEach(([u, v]) => {
    const x = Math.round(cx + u * cell);
    const y = Math.round(cy + v * cell);
    if (kind === 'stitch') {
      [-1, 0, 1].forEach((d) => {
        c.dot(x + d, y + d);
        c.dot(x + d, y - d);
      });
    } else {
      for (let dy = 0; dy < cell; dy += 1) {
        for (let dx = 0; dx < cell; dx += 1) c.dot(x + dx, y + dy);
      }
    }
  });
};
const flakeSize = (kind) => {
  const { cell, pts } = FLAKES[kind];
  return (Math.max(...pts.map(([u]) => Math.abs(u))) + 1) * cell;
};
// a few motifs drifting down the right of the card, the rest as chunks
const flakes = (c, rand, count) => {
  const kinds = Object.keys(FLAKES);
  for (let i = 0; i < count; i += 1) {
    const slot = (c.w * 0.5) / count;
    // prefer a different motif each time, falling back to one that fits
    const start = i + Math.floor(rand() * 3);
    const kind = [0, 1, 2].map((k) => kinds[(start + k) % 3])
      .find((kd) => flakeSize(kd) * 2 + 2 <= slot && flakeSize(kd) * 2 + 4 <= c.floor) || 'branch';
    const half = flakeSize(kind);
    if (half * 2 + 4 <= c.floor && half * 2 + 2 <= slot) {
      const x = c.w * 0.48 + slot * (i + 0.5) + (rand() - 0.5) * (slot - half * 2 - 2);
      const y = half + 2 + rand() * (c.floor - half * 2 - 4);
      for (let py = Math.floor(y - half - 1); py <= y + half + 1; py += 1) {
        for (let px = Math.floor(x - half - 1); px <= x + half + 1; px += 1) c.clear(px, py);
      }
      flake(c, kind, Math.round(x), Math.round(y));
    }
  }
};

// ---------- lightning, three ways by severity ----------
const clearAround = (c, x0, y0, x1, y1) => {
  for (let y = Math.floor(y0); y <= y1; y += 1) {
    for (let x = Math.floor(x0); x <= x1; x += 1) c.clear(x, y);
  }
};
const inPoly = (pts, x, y) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
// the classic bolt silhouette, height 1: a wide upper blade, a shelf,
// and a long lower blade down to the tip
const BOLT = [[0.33, 0], [0.78, 0], [0.48, 0.37], [0.74, 0.37], [0.1, 1], [0.3, 0.56],
  [0.06, 0.56]];
const boltAt = (x, y, len) => BOLT.map(([u, v]) => [x + (u - 0.42) * len * 0.8, y + v * len]);

// clear the cloud in a band around a bolt so it stands out against dark sky
const carve = (c, shape, x, y, len) => {
  for (let py = Math.floor(y - 4); py <= y + len + 4; py += 1) {
    for (let px = Math.floor(x - len * 0.45); px <= x + len * 0.45; px += 1) {
      const near = [[0, 0], [-4, 0], [4, 0], [0, -4], [0, 4], [-3, -3], [3, 3], [-3, 3], [3, -3]]
        .some(([dx, dy]) => inPoly(shape, px + dx, py + dy));
      if (near) c.cover(px, py, 0);
    }
  }
};

// "possible": a pixel bolt shedding blocks from its top that drift up
// and away
const pixelBolt = (c, x, y, len, rand) => {
  const b = 2; // block size in cells
  const shape = boltAt(x, y + len * 0.12, len * 0.88);
  carve(c, shape, x, y + len * 0.12, len * 0.88);
  const block = (bx, by) => {
    for (let k = 0; k < b; k += 1) {
      for (let j = 0; j < b; j += 1) c.flash(bx + j, by + k);
    }
    // extruded side in the lighter screen, where no block sits
    for (let k = 1; k <= b; k += 1) c.shade(bx + b, by + k, 0.8);
    for (let j = 1; j <= b; j += 1) c.shade(bx + j, by + b, 0.8);
  };
  for (let gy = Math.floor(y); gy < y + len; gy += b) {
    for (let gx = Math.floor(x - len * 0.3); gx < x + len * 0.3; gx += b) {
      // a block is in if most of it is inside the bolt
      const cover = [[0.25, 0.25], [1.75, 0.25], [0.25, 1.75], [1.75, 1.75], [1, 1]]
        .filter(([dx, dy]) => inPoly(shape, gx + dx, gy + dy)).length;
      if (cover >= 3) {
        const up = (gy - y) / len; // 0 top, 1 bottom
        block(gx, gy);
        // the upper blade sheds blocks that drift up and away
        if (up < 0.35 && rand() < 0.22) {
          // fly off in 3-cell-step jumps so stray blocks sit on a grid
          const fly = 1 - up / 0.35;
          block(
            gx + 3 * Math.round((2 + rand() * 8) * fly),
            gy - 3 * Math.round((1 + rand() * 5) * fly),
          );
        }
      }
    }
  }
};

// "patchy": a solid screen-printed bolt, its ink worn through in flecks
const printedBolt = (c, x, y, len) => {
  const shape = boltAt(x, y, len);
  carve(c, shape, x, y, len);
  for (let py = Math.floor(y - 3); py <= y + len + 3; py += 1) {
    for (let px = Math.floor(x - len * 0.35); px <= x + len * 0.35; px += 1) {
      const inside = inPoly(shape, px + 0.5, py + 0.5);
      // rough edge: nudge the test by a little noise
      const rough = inPoly(shape, px + 0.5 + (noise(px * 0.9, py * 0.9) - 0.5) * 1.6, py + 0.5);
      if (inside || rough) c.clear(px, py);
      if (inside && rough) {
        const wear = fbm(px * 0.35, py * 0.35) * 0.7 + hash(px, py) * 0.3;
        if (wear < 0.58) c.flash(px, py);
        else c.cover(px, py, 0.6);
      }
    }
  }
};

// "heavy": a multi-strand strike — several jagged channels running side
// by side, sharing one wobble, with fine forks branching off and a glow
const strandedBolt = (c, x, y, len, rand) => {
  const strands = 8;
  const spread = len * 0.45;
  let shared = 0;
  let drift = 0;
  const offsets = Array.from({ length: Math.ceil(len) + 1 }, () => {
    drift = drift * 0.85 + (rand() - 0.5) * 1.2;
    shared += drift + (rand() < 0.1 ? (rand() - 0.5) * 4 : 0);
    return shared;
  });
  const paths = Array.from({ length: strands }, (_, s) => {
    let own = 0;
    const base = x - spread / 2 + ((spread * s) / (strands - 1)) * (0.6 + 0.4 * rand());
    return offsets.map((o, k) => {
      own += (rand() - 0.5) * 0.9;
      // strands fan out a little towards the ground
      return base + o + own + (((base - x) * k) / len) * 0.6;
    });
  });
  clearAround(c, x - spread, y, x + spread * 1.2, y + len);
  paths.forEach((p, s) => {
    const thick = s % 3 === 0;
    p.forEach((px, k) => {
      const py = y + k;
      c.flash(px, py);
      if (thick) c.flash(px + 1, py);
      // glow, brightest near the cloud
      const fade = 1 - (0.5 * k) / len;
      for (let g = -3; g <= 3; g += 1) {
        c.shade(Math.round(px + g), py, 0.55 * (1 - Math.abs(g) / 4) * fade);
      }
    });
  });
  // forks: thin crooked branches stippling out
  for (let f = 0; f < 9; f += 1) {
    const p = paths[Math.floor(rand() * strands)];
    const k0 = Math.floor(rand() * len * 0.8);
    let fx = p[k0];
    let fy = y + k0;
    const dir = rand() < 0.5 ? -1 : 1;
    const flen = 6 + rand() * len * 0.4;
    for (let k = 0; k < flen; k += 1) {
      fx += dir * (0.4 + rand() * 0.9);
      fy += 0.4 + rand() * 0.7;
      if (fy >= c.floor) break;
      if (hash(Math.round(fx), Math.round(fy)) > k / flen) c.flash(fx, fy);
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
// how severe a thunderstorm is: possible, patchy, heavy
export const stormLevel = (code) => {
  if ([1276, 1282].includes(code)) return 'heavy';
  if ([1273, 1279].includes(code)) return 'patchy';
  return 'possible';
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
      flakes(c, rand, 1);
      break;
    case 'snow':
      clouds(c, sky, { cover: 0.7, light: 0.9, heavyTop: 1 });
      snowfall(c, rand, { count: heavy ? 1.8 : 1.1, size: heavy ? 1.9 : 1.4 });
      flakes(c, rand, heavy ? 3 : 2);
      break;
    case 'thunder': {
      const level = stormLevel(code);
      clouds(c, sky, {
        cover: 1, light: 0.95, dark: 0.3, heavyTop: 1.5,
      });
      rain(c, { pitch: level === 'heavy' ? 4 : 6, amount: level === 'possible' ? 0.8 : 1.1 });
      const top = Math.max(2, h * 0.08);
      const len = Math.max(10, c.floor - top - 1);
      if (level === 'heavy') strandedBolt(c, w - r * 3, top, len, rand);
      else if (level === 'patchy') printedBolt(c, w - r * 3.2, top, len);
      else pixelBolt(c, w - r * 3.4, top + len * 0.05, len * 0.95, rand);
      break;
    }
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
