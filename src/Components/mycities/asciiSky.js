// Animated ascii skies for the city cards, built with ascii.rest's kit.
// Each condition stacks a few layers: the kit's own looks (clouds, rain,
// snow, stars, the sun, rolling fog) and some pieces drawn here as text
// (the moon, lightning in three strengths, snowflake motifs). Every layer
// stays clear of the city name and the card's bottom row so the words read.
import {
  clouds, layer, look, rainfall, snowfall, stars, sun,
} from 'ascii.rest/kit';

// Which scene a condition gets (WeatherAPI condition codes).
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

// how severe a thunderstorm is: possible, patchy, heavy
export const stormLevel = (code) => {
  if ([1276, 1282].includes(code)) return 'heavy';
  if ([1273, 1279].includes(code)) return 'patchy';
  return 'possible';
};

/* eslint-disable no-bitwise */
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/* eslint-enable no-bitwise */

const clamp = (v) => Math.min(1, Math.max(0, v));

// A piece drawn here as text: `cell(col, row, t)` gives a character or ' '
// for nothing, so the layers under it show through.
const textPiece = (name, cols, rows, cell, fps = 12) => ({
  meta: {
    name, category: 'nature', note: name, cols, rows, fps,
  },
  default: () => (t) => {
    const lines = [];
    for (let r = 0; r < rows; r += 1) {
      let line = '';
      for (let c = 0; c < cols; c += 1) line += cell(c, r, t) || ' ';
      lines.push(line);
    }
    return lines.join('\n');
  },
});

// Lines of text art placed with their top-left at (col, row).
const stamp = (art, col, row) => {
  const lines = art.split('\n');
  return (c, r) => {
    const line = lines[r - row];
    const ch = line && c >= col ? line[c - col] : undefined;
    return ch && ch !== ' ' ? ch : null;
  };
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

// the classic bolt, in a unit box: a wide upper blade, a shelf and a long
// lower blade down to its tip
const BOLT = [[0.33, 0], [0.78, 0], [0.48, 0.37], [0.74, 0.37], [0.1, 1], [0.3, 0.56],
  [0.06, 0.56]];

// Lightning comes and goes: a quick double flash every few seconds, then a
// dim afterglow until the next.
const PERIOD = 5;
const flash = (t, seed) => {
  const p = (t + seed * 1.7) % PERIOD;
  if (p < 0.12 || (p > 0.22 && p < 0.34)) return 1;
  if (p < 1) return 0.55;
  return 0.25;
};

// "possible": a bolt of solid blocks shedding blocks off its top that
// float up and away
const pixelBolt = (cols, rows, at, seed) => {
  const h = rows;
  const w = h * 2 * 0.55; // cells are twice as tall as wide
  const box = BOLT.map(([u, v]) => [at + (u - 0.42) * w, v * h]);
  return (c, r, t) => {
    const f = flash(t, seed);
    if (inPoly(box, c + 0.5, r + 0.5)) {
      if (f === 1) return '█';
      return f > 0.5 ? '▓' : '▒';
    }
    // shed blocks drifting up and to the right
    const rise = Math.floor(t * 2);
    const near = c > at - 2 && c < at + w * 1.2 && r < h * 0.55;
    if (near && hash(c - rise, r + rise, seed) < 0.045) return f === 1 ? '▓' : '░';
    return null;
  };
};

// "patchy": a screen-printed bolt, its ink worn through in places
const printedBolt = (cols, rows, at, seed) => {
  const h = rows;
  const w = h * 2 * 0.55;
  const box = BOLT.map(([u, v]) => [at + (u - 0.42) * w, v * h]);
  return (c, r, t) => {
    if (!inPoly(box, c + 0.5, r + 0.5)) return null;
    const f = flash(t, seed);
    const wear = hash(c, r, seed);
    if (wear < 0.18) return null;
    if (f === 1) return wear < 0.5 ? '#' : '@';
    if (f > 0.5) return wear < 0.5 ? '+' : '#';
    return wear < 0.5 ? ':' : '+';
  };
};

// "heavy": a multi-strand strike, several jagged channels side by side
// with forks off them, flickering
const strandedBolt = (cols, rows, at, seed) => {
  const strands = 4;
  const paths = Array.from({ length: strands }, (_, s) => {
    let x = at + s * 1.6;
    return Array.from({ length: rows }, (__, r) => {
      const step = Math.round((hash(r, s, seed) - 0.5) * 2.4);
      const prev = x;
      x += step;
      return { x: Math.round(prev), step };
    });
  });
  return (c, r, t) => {
    const f = flash(t + (r * 0.02), seed);
    for (let s = 0; s < strands; s += 1) {
      const { x, step } = paths[s][r];
      if (c === x) {
        if (f < 0.5 && s % 2) return null;
        if (step < 0) return '/';
        if (step > 0) return '\\';
        return f === 1 ? '|' : ':';
      }
    }
    // forks
    if (f === 1 && hash(c, r, seed + 9) < 0.05 && Math.abs(c - paths[0][r].x - 3) < 5) {
      return hash(c, r, seed + 4) < 0.5 ? '/' : '\\';
    }
    return null;
  };
};

// a crescent moon, a little glow round it
const moon = (cx, cy, rad) => (c, r) => {
  const x = (c + 0.5 - cx) / 2; // cells are twice as tall as wide
  const y = r + 0.5 - cy;
  const d = Math.hypot(x, y);
  const bite = Math.hypot(x - rad * 0.45, y + rad * 0.3);
  if (d <= rad && bite > rad * 0.85) return d < rad * 0.6 ? '@' : '%';
  return null;
};

// two snowflake motifs, drawn here in plain characters
const FLAKES = [
  [
    ' \\ | / ',
    '-- * --',
    ' / | \\ ',
  ].join('\n'),
  [
    '  . : .  ',
    '.  \\|/  .',
    ':--<*>--:',
    "'  /|\\  '",
    '  \' : \'  ',
  ].join('\n'),
];

// flakes drifting slowly down the right of the card, wrapping round
const drifting = (cols, rows, count, seed) => (c, r, t) => {
  for (let i = 0; i < count; i += 1) {
    const art = FLAKES[(i + seed) % FLAKES.length];
    const h = art.split('\n').length;
    const lane = Math.round(cols * (0.5 + (0.42 * (i + 0.5)) / count));
    const fall = Math.floor(t * 0.8 + i * 5 + seed) % (rows + h);
    const ch = stamp(art, lane - 3, fall - h)(c, r);
    if (ch) return ch;
  }
  return null;
};

// Keeps a layer clear of the card's words: the city name (top left), the
// temperature (top right) and the bottom row. The edges are ragged so the
// art frays out rather than stopping at a straight cut.
const clear = (cols, bottom) => (c, r) => {
  if (r >= bottom) return false;
  const fray = (hash(c, r, 77) - 0.5) * 0.1;
  const u = (c + 0.5) / cols + fray;
  const v = (r + 0.5) / bottom;
  if (v < 0.62 && u < 0.4) return false;
  if (v < 0.75 && u > 0.8) return false;
  return true;
};
const keepClear = (cols, bottom) => {
  const ok = clear(cols, bottom);
  return (x, y, t, at) => ok(at.col, at.row);
};
const clearText = (cols, bottom, cell) => {
  const ok = clear(cols, bottom);
  return (c, r, t) => (ok(c, r) ? cell(c, r, t) : null);
};

const fogLook = () => look({
  name: 'fog',
  ramp: ' .-=≡',
  period: 16,
  body: (k) => {
    const n = k.noise({ travel: 'left', size: 'large' });
    return (x, y, t) => {
      const band = 0.5 + 0.5 * Math.sin(y * 7 + n(x, y, t) * 4);
      const v = n(x * 0.6, y * 2.5, t) * band;
      return v > 0.25 ? clamp((v - 0.25) * 1.8) : null;
    };
  },
});

/**
 * The sky for a card: `cols` × `rows` characters, `bottom` the first row of
 * the card's bottom line of text. Returns a piece for <Ascii>.
 */
export const skyFor = ({
  code, isDay = true, seed = 1, cols, rows, bottom = rows - 3,
}) => {
  const scene = sceneFor(code);
  const heavy = HEAVY.includes(code);
  const keep = keepClear(cols, bottom);
  const sized = (l) => l.size(cols, rows).mask(keep);
  const sky = (o = {}) => sized(clouds({ scale: 'large', speed: 'slow', ...o }));
  const lit = Math.round(cols * 0.62);
  const name = `sky-${scene}`;

  switch (scene) {
    case 'clear':
      if (isDay) return sized(sun({ speed: 'slow' }).move('left', 'still'));
      return layer(
        sized(stars({ density: 'normal', seed })),
        textPiece('moon', cols, rows, clearText(cols, bottom, moon(lit, bottom / 2, bottom * 0.32))),
      );
    case 'partly':
      return isDay
        ? sized(clouds({ scale: 'large', speed: 'slow' }).add(sun({ speed: 'slow' }), 0.7))
        : layer(
          sized(stars({ density: 'sparse', seed })),
          textPiece('moon', cols, rows, clearText(cols, bottom, moon(lit, bottom / 2, bottom * 0.3))),
          sky(),
        );
    case 'fog':
      return sized(fogLook());
    case 'drizzle':
      return sized(sky().add(rainfall({ wind: 'left', density: 'sparse', seed })));
    case 'rain':
      return sized(sky().add(rainfall({ wind: 'left', density: heavy ? 'dense' : 'normal', seed })));
    case 'sleet':
      return layer(
        sized(sky().add(rainfall({ wind: 'left', density: 'sparse', seed }))),
        sized(snowfall({ density: 'sparse', seed })),
      );
    case 'snow':
      return layer(
        sized(sky().add(snowfall({ density: heavy ? 'dense' : 'normal', seed }))),
        textPiece('flakes', cols, rows, clearText(cols, bottom, drifting(cols, bottom, heavy ? 2 : 1, seed))),
      );
    case 'thunder': {
      const level = stormLevel(code);
      const draw = { possible: pixelBolt, patchy: printedBolt, heavy: strandedBolt }[level];
      return layer(
        sized(sky({ scale: 'huge' }).add(rainfall({
          wind: 'left', density: level === 'heavy' ? 'dense' : 'normal', seed,
        }))),
        textPiece(`${name}-bolt`, cols, rows, clearText(cols, bottom, draw(cols, bottom, lit - 4, seed))),
      );
    }
    default:
      return sized(clouds({ scale: 'huge', speed: 'slow' }));
  }
};
