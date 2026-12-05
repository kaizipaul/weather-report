// Weather icon pipeline (see ICONS.md): geometry in, SVG files out.
// 20×20 canvas, 1 unit = 1px at 20px.
/* eslint-disable max-len, no-console -- coordinate lists read better on one line */
// Run: npm i --no-save paper paperjs-offset
//      node scripts/weather-icons.cjs src/Components/weathericon/icons
const fs = require('fs');
const path = require('path');
const paper = require('paper');
const { PaperOffset } = require('paperjs-offset');

paper.setup(new paper.Size(20, 20));
const { Path, Point } = paper;

// ---------- constants ----------
const SHEET = 0.4; // vellum sheet tone (CSS --wx-sheet overrides it per theme)
const GLOW = 0.6; // sun or moon seen through a frosted cloud
const STREAK_W = 1.5; // rain streaks, bolt, big flake arms
const SMALL_W = 1; // small flake arms

// ---------- geometry helpers ----------
const circle = (x, y, r) => new Path.Circle(new Point(x, y), r);
const rrect = (x, y, w, h, r) => new Path.Rectangle({ point: [x, y], size: [w, h], radius: r });
const ellipse = (cx, cy, rx, ry) => new Path.Ellipse({ center: [cx, cy], radius: [rx, ry] });
const empty = () => new Path();
const union = (...ps) => ps.filter(Boolean).reduce((a, b) => a.unite(b, { insert: false }));
const minus = (a, ...bs) => bs.filter(Boolean).reduce((acc, b) => acc.subtract(b, { insert: false }), a);
const inter = (a, b) => a.intersect(b, { insert: false });
const moved = (p, dx, dy) => { const c = p.clone({ insert: false }); c.translate(new Point(dx, dy)); return c; };
const strokeOutline = (d, w) => {
  const p = new Path(d);
  const o = PaperOffset.offsetStroke(p, w / 2, { cap: 'round', join: 'round', insert: false });
  p.remove();
  return o;
};
const line = (x1, y1, x2, y2, w = STREAK_W) => strokeOutline(`M${x1},${y1}L${x2},${y2}`, w);
const polyline = (pts, w = STREAK_W) => strokeOutline(`M${pts.map((p) => p.join(',')).join('L')}`, w);
const round = (d) => d.replace(/-?\d*\.\d+/g, (n) => String(+(+n).toFixed(2)));

// ---------- shared parts ----------
// Cloud: wide and low (16 × 10.5): a flat pill base, a small bump on the left
// and a big one right of centre.
const cloudShape = () => union(
  circle(6.75, 11.25, 2.75),
  circle(11.75, 9.75, 4.25),
  rrect(2, 11, 16, 5.5, 2.75),
);
// Cloud positions: alone; raised over precipitation; lower-left of a sun or moon.
const CLOUD = {
  alone: [0, 0], raised: [0, -2.75], beside: [-1, 1.75], besideRaised: [-1, -1],
};
const cloudAt = (where) => moved(cloudShape(), ...CLOUD[where]);

// Sun: disc and eight rays.
const rays = ({
  cx, cy, rayIn, rayOut,
}, w) => union(...Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return line(cx + rayIn * Math.cos(a), cy + rayIn * Math.sin(a), cx + rayOut * Math.cos(a), cy + rayOut * Math.sin(a), w);
}));
const SUN = {
  alone: {
    cx: 10, cy: 10, r: 4.25, rayIn: 6.25, rayOut: 8.75, w: STREAK_W,
  },
  beside: {
    cx: 13, cy: 7, r: 3.25, rayIn: 4.75, rayOut: 6.25, w: 1.25,
  },
  besideRaised: {
    cx: 13.5, cy: 6.25, r: 2.75, rayIn: 4.25, rayOut: 5.5, w: 1.25,
  },
};

// Moon: the lit part (full tone, moonlight) and the unlit rest of the disc (sheet tone,
// its own shade colour). Waxing is lit on the right.
const PHASES = {
  'waxing-crescent': [0.2, 1],
  'first-quarter': [0.5, 1],
  'waxing-gibbous': [0.75, 1],
  full: [1, 1],
  'waning-gibbous': [0.75, -1],
  'last-quarter': [0.5, -1],
  'waning-crescent': [0.2, -1],
};
const MOON = {
  alone: { cx: 10, cy: 10, r: 7 },
  beside: { cx: 13, cy: 7, r: 5 },
  besideRaised: { cx: 13.5, cy: 6, r: 4.25 },
};
const moonParts = ({ cx, cy, r }, phase) => {
  const disc = circle(cx, cy, r);
  const [k, side] = PHASES[phase];
  if (k >= 1) return { lit: disc, dark: empty() };
  const half = inter(disc, rrect(side > 0 ? cx : cx - r, cy - r, r, 2 * r, 0));
  const term = ellipse(cx, cy, Math.max(r * Math.abs(1 - 2 * k), 0.01), r);
  const lit = k < 0.5 ? minus(half, term) : inter(union(half, term), disc);
  return { lit, dark: minus(disc, lit) };
};

// ✨ for new-moon nights: lens-flare stars, crossed streaks of light. Each streak is
// a thin tapered needle; four of equal reach (vertical, horizontal, two diagonals)
// cross over a bright core. No halo.
const needle = (cx, cy, L, w, angle) => {
  const ux = Math.cos(angle); const uy = Math.sin(angle);
  const tip1 = [cx + L * ux, cy + L * uy]; const tip2 = [cx - L * ux, cy - L * uy];
  const side1 = [cx - w * uy, cy + w * ux]; const side2 = [cx + w * uy, cy - w * ux];
  return new Path(`M${tip1}Q${side1} ${tip2}Q${side2} ${tip1}Z`);
};
// [cx, cy, reach, tone]: full-tone flares get a core, small sheet ones are bare streaks.
const flareLayers = ([cx, cy, r, opacity]) => {
  const k = Math.min(1, r / 6);
  const streaks = [
    needle(cx, cy, r, 1.1 * k + 0.2, Math.PI / 2), needle(cx, cy, r, 1.1 * k + 0.2, 0),
    needle(cx, cy, r, 0.75 * k + 0.15, Math.PI / 4), needle(cx, cy, r, 0.75 * k + 0.15, -Math.PI / 4),
  ];
  if (opacity < 1) {
    return [{
      d: union(...streaks), tone: 'moon', opacity, rim: false,
    }];
  }
  return [{ d: union(...streaks, circle(cx, cy, Math.max(r * 0.13, 0.75))), tone: 'moon', rim: false }];
};
const SPARKLES = {
  alone: [[8.25, 11.5, 7.75, 1], [15.25, 3.75, 3.25, 1], [17.25, 16.75, 2.25, SHEET]],
  beside: [[13.75, 6.75, 5.5, 1], [5, 3, 2, SHEET]],
  besideRaised: [[14, 6, 5, 1], [6.5, 2.5, 1.75, SHEET]],
};

// Precipitation under a raised cloud.
const STREAKS = () => union(line(6.5, 12.75, 5.5, 18), line(10.25, 12.75, 9.25, 18), line(14, 12.75, 13, 18));
const SHOWER = () => union(line(5, 14.5, 4.25, 18.25), line(8.75, 14.5, 8, 18.25), line(12.5, 14.5, 11.75, 18.25));
const DRIZZLE = () => union(
  line(6.25, 15, 6, 16), line(10, 15, 9.75, 16), line(13.75, 15, 13.5, 16),
  line(8.25, 18, 8, 19), line(12, 18, 11.75, 19),
);
// ❄️: six arms, V-branches near the tips.
const flake = (cx, cy, R, w, branches = true) => {
  const parts = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const ux = Math.cos(a); const uy = Math.sin(a);
    parts.push(line(cx, cy, cx + R * ux, cy + R * uy, w));
    if (branches) {
      const bx = cx + R * 0.58 * ux; const by = cy + R * 0.58 * uy; const L = R * 0.36;
      [Math.PI / 4, -Math.PI / 4].forEach((t) => {
        const vx = ux * Math.cos(t) - uy * Math.sin(t); const vy = ux * Math.sin(t) + uy * Math.cos(t);
        parts.push(line(bx, by, bx + L * vx, by + L * vy, w));
      });
    }
  }
  return union(...parts);
};
const hexagon = (cx, cy, r) => new Path.RegularPolygon(new Point(cx, cy), 6, r);

// ---------- output ----------
// A layer: { d, tone: 'ink'|'sun'|'moon'|'shade'|'cloud'|'rim'|'gloss', opacity }. Layers never overlap.
const CLASS = {
  sun: 'wx-sun-part', moon: 'wx-moon-part', shade: 'wx-moon-shade', cloud: 'wx-cloud-part', rim: 'wx-rim', gloss: 'wx-gloss',
};
const toSvg = (layers) => {
  const els = layers.filter((l) => l.d && !l.d.isEmpty()).map(({ d, tone, opacity = 1 }) => {
    const classes = [CLASS[tone], opacity === SHEET && 'wx-sheet'].filter(Boolean);
    const cls = classes.length ? ` class="${classes.join(' ')}"` : '';
    const op = opacity < 1 ? ` fill-opacity="${opacity}"` : '';
    return `  <path${cls} fill="currentColor"${op} d="${round(d.pathData)}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none">\n${els.join('\n')}\n</svg>\n`;
};

// A frosted cloud in front of what's behind it (a sun, a moon, sparkles):
// behind-parts are cut where the cloud covers them, and the full-tone ones glow
// through it. `front` parts (rain, a bolt, a flake) sit on top of everything.
const compose = (cloud, behind = [], front = []) => {
  const frontAll = front.length ? union(...front.map((f) => f.d)) : null;
  const layers = [];
  let cloudBody = minus(cloud, frontAll);
  behind.forEach(({
    d, tone, opacity = 1, rim,
  }) => {
    layers.push({
      d: minus(d, cloud, frontAll), tone, opacity, rim,
    });
    if (opacity === 1) {
      const through = minus(inter(d, cloud), frontAll);
      layers.push({
        d: through, tone, opacity: GLOW, rim,
      });
      cloudBody = minus(cloudBody, through);
    }
  });
  return [{ d: cloudBody, tone: 'cloud', opacity: SHEET }, ...layers, ...front];
};

const sunLayers = (s) => [
  { d: rays(s, s.w), tone: 'sun', opacity: SHEET },
  { d: circle(s.cx, s.cy, s.r), tone: 'sun' },
];
const moonLayers = (m, phase) => {
  const { lit, dark } = moonParts(m, phase);
  return [{ d: dark, tone: 'shade', opacity: SHEET }, { d: lit, tone: 'moon' }];
};
const sparkleLayers = (list) => list.flatMap(flareLayers);
const nightLayers = (where, phase) => (phase === 'new'
  ? sparkleLayers(SPARKLES[where])
  : moonLayers(MOON[where], phase));
const nightName = (phase) => (phase === 'new' ? 'sparkles' : `moon-${phase}`);

const icons = {
  sun: () => sunLayers(SUN.alone),
  'cloud-sun': () => compose(cloudAt('beside'), sunLayers(SUN.beside)),
  'cloud-sun-rain': () => compose(cloudAt('besideRaised'), sunLayers(SUN.besideRaised), [{ d: SHOWER(), tone: 'ink' }]),
  cloud: () => [{ d: cloudShape(), tone: 'cloud', opacity: SHEET }],
  // Overcast: two frosted clouds; where they overlap is the darkest value.
  clouds: () => {
    const back = cloudShape();
    back.scale(0.7, new Point(18.5, 4.5));
    const front = moved(cloudShape(), -0.5, 1.75);
    const o = inter(back, front);
    return [
      { d: minus(back, o), tone: 'cloud', opacity: SHEET },
      { d: minus(front, o), tone: 'cloud', opacity: SHEET },
      { d: o, tone: 'cloud' },
    ];
  },
  fog: () => compose(cloudAt('raised'), [], [{
    d: union(line(3, 15.25, 13, 15.25), line(15.5, 15.25, 17, 15.25), line(6, 18.25, 17, 18.25), line(3, 18.25, 3.5, 18.25)),
    tone: 'cloud',
  }]),
  drizzle: () => compose(cloudAt('raised'), [], [{ d: DRIZZLE(), tone: 'ink' }]),
  rain: () => compose(cloudAt('raised'), [], [{ d: STREAKS(), tone: 'ink' }]),
  sleet: () => compose(cloudAt('raised'), [], [
    { d: union(line(6.5, 12.75, 5.5, 18), line(10.25, 12.75, 9.25, 18)), tone: 'ink' },
    { d: flake(14.5, 15.5, 2.75, SMALL_W, false), tone: 'ink', rim: false },
  ]),
  snow: () => compose(moved(cloudShape(), 0, -3.5), [], [{ d: flake(10.25, 13.75, 4.75, SMALL_W), tone: 'ink', rim: false }]),
  snowflake: () => {
    const f = flake(10, 10, 8.75, STREAK_W);
    return [{
      d: minus(hexagon(10, 10, 4), f), tone: 'ink', opacity: SHEET, rim: false,
    }, { d: f, tone: 'ink', rim: false }];
  },
  'cloud-bolt': () => compose(cloudAt('raised'), [], [{
    d: polyline([[11.5, 11.25], [8.25, 15.25], [11.75, 15.25], [9, 19]]),
    tone: 'ink',
  }]),
};
// Night: every phase alone, behind a cloud, and behind a cloud with showers.
['new', ...Object.keys(PHASES)].forEach((phase) => {
  const name = nightName(phase);
  icons[name] = () => nightLayers('alone', phase);
  icons[`cloud-${name}`] = () => compose(cloudAt('beside'), nightLayers('beside', phase));
  icons[`cloud-${name}-rain`] = () => compose(cloudAt('besideRaised'), nightLayers('besideRaised', phase), [{ d: SHOWER(), tone: 'ink' }]);
});

// Every icon gets a glassy edge, drawn twice and shown one per theme by CSS:
// - rim (light theme): the silhouette grown by 0.5 and shifted down 0.75, a
//   shadow heavier underneath, like the edge of a pane of frosted glass. It
//   started with the white clouds, which vanish on light cards without it.
// - gloss (dark theme): the same edge shifted up instead, a highlight heavier on
//   top, like glass catching light from above. It grows only 0.25 all round.
// The two overlap, but only one is ever visible. Fine line work (snowflakes,
// sparkles) has neither: it clogs the gaps between a flake's branches and
// thickens the needles. A layer opts out with `rim: false`.
const RIM = 0.5;
const RIM_DROP = 0.75;
// The gloss grows less all round, so it reads as light on the top edge, not an outline.
const GLOSS = 0.25;
const withRim = (layers) => {
  const parts = layers.filter((l) => l.d && !l.d.isEmpty());
  const rimmed = parts.filter((l) => l.rim !== false);
  if (!rimmed.length) return layers;
  const body = union(...rimmed.map((l) => l.d));
  const edge = (grow, dy) => minus(
    union(PaperOffset.offset(body, grow, { join: 'round', insert: false }), moved(body, 0, dy)),
    ...parts.map((l) => l.d),
  );
  return [{ d: edge(RIM, RIM_DROP), tone: 'rim' }, { d: edge(GLOSS, -RIM_DROP), tone: 'gloss' }, ...layers];
};

const outDir = process.argv[2];
fs.mkdirSync(outDir, { recursive: true });
Object.entries(icons).forEach(([name, draw]) => {
  fs.writeFileSync(path.join(outDir, `${name}.svg`), toSvg(withRim(draw())));
});
console.log(Object.keys(icons).length, 'icons');
