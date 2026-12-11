#!/usr/bin/env node
/* eslint-disable no-console, no-bitwise -- a command-line script; PNG bytes */
// Bakes a landmark's skyline (land/landmarks.js): the real horizon as seen
// from a place, cast over a digital elevation model. For every quarter
// degree of bearing across the view, a ray is walked out over the ground
// and the highest point it sees kept (the Earth's curve, eased by the air's
// refraction, lowering the far land): how high it stands (the tangent of
// its elevation), how far away it is and how high above the sea.
//
//   NODE_USE_ENV_PROXY=1 node scripts/sky/bake-skyline.cjs <id> <lat> <lon> \
//     <bearing> [halfWidthDeg=70] [nearKm=12] [farKm=80]
//
// e.g. Kilimanjaro from Moshi:
//   node scripts/sky/bake-skyline.cjs kilimanjaro -3.3349 37.3404 0
//
// Elevations: the Terrarium tiles of the AWS Open Data terrain set
// (s3.amazonaws.com/elevation-tiles-prod; SRTM, GMTED and others, public
// domain or open licences), zoom 11 (about 76 m a pixel at the equator).
// Tiles are cached in .cache/terrain. Writes
// src/Components/sky/land/skylines/<id>.json:
//   { from: [lat, lon], eye: m, bearing, step, tan: [...], km: [...], m: [...] }
// tan ×1e5, km ×10 and m rounded, one each per step from bearing - half
// to bearing + half.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const [, , id, latS, lonS, bearingS, halfS = '70', nearS = '12', farS = '80'] = process.argv;
if (!id || !latS || !lonS || !bearingS) {
  console.error('usage: bake-skyline.cjs <id> <lat> <lon> <bearing> [half] [nearKm] [farKm]');
  process.exit(1);
}
const LAT = +latS;
const LON = +lonS;
const BEARING = +bearingS;
const HALF = +halfS;
const NEAR = +nearS;
const FAR = +farS;
const STEP = 0.25;
const Z = 11;
// (the eye stands as the sky's camera does, 25 m over the ground)
const EYE_M = 25;
// (refraction: light bends round the Earth a little, as if it were 15% larger)
const R_KM = 6371 * 1.15;
const ROOT = path.join(__dirname, '..', '..');
const CACHE = path.join(ROOT, '.cache', 'terrain');

// ---- PNG (8-bit RGB or RGBA, not interlaced) ----
const decodePng = (buf) => {
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at);
    const type = buf.toString('ascii', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const [depth, colour, , , interlace] = data.subarray(8, 13);
      if (depth !== 8 || interlace !== 0 || ![2, 6].includes(colour)) {
        throw new Error(`unsupported PNG (depth ${depth}, colour ${colour})`);
      }
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? out[row + x - channels] : 0;
      const b = y > 0 ? out[row - stride + x] : 0;
      const c = x >= channels && y > 0 ? out[row - stride + x - channels] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
      }
      out[row + x] = v & 255;
    }
  }
  return {
    width, height, channels, data: out,
  };
};

// ---- the terrain ----
const tileXY = (lat, lon) => {
  const n = 2 ** Z;
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
};
const tiles = new Map();
const loadTile = async (tx, ty) => {
  const k = `${tx}/${ty}`;
  if (tiles.has(k)) return tiles.get(k);
  const file = path.join(CACHE, `${Z}_${tx}_${ty}.png`);
  if (!fs.existsSync(file)) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const png = decodePng(fs.readFileSync(file));
  const h = new Float32Array(png.width * png.height);
  for (let i = 0; i < h.length; i += 1) {
    const o = i * png.channels;
    h[i] = png.data[o] * 256 + png.data[o + 1] + png.data[o + 2] / 256 - 32768;
  }
  tiles.set(k, h);
  return h;
};
const elevation = async (lat, lon) => {
  const [fx, fy] = tileXY(lat, lon);
  const tx = Math.floor(fx);
  const ty = Math.floor(fy);
  const h = await loadTile(tx, ty);
  const px = Math.min(255, Math.floor((fx - tx) * 256));
  const py = Math.min(255, Math.floor((fy - ty) * 256));
  return h[py * 256 + px];
};

const main = async () => {
  const eye = (await elevation(LAT, LON)) + EYE_M;
  const cosLat = Math.cos((LAT * Math.PI) / 180);
  const tan = [];
  const km = [];
  const m = [];
  for (let b = BEARING - HALF; b <= BEARING + HALF + 1e-9; b += STEP) {
    const a = (b * Math.PI) / 180;
    let best = -Infinity;
    let bestD = FAR;
    let bestH = eye;
    for (let d = NEAR; d <= FAR; d += 0.1) {
      // eslint-disable-next-line no-await-in-loop -- a tile at a time, cached
      const e = await elevation(LAT + (d / 111.2) * Math.cos(a), LON + (d / (111.2 * cosLat)) * Math.sin(a));
      const t = ((e - eye) / 1000 - (d * d) / (2 * R_KM)) / d;
      if (t > best) {
        best = t;
        bestD = d;
        bestH = e;
      }
    }
    tan.push(Math.round(best * 1e5));
    km.push(Math.round(bestD * 10));
    m.push(Math.round(bestH));
  }
  const out = {
    from: [LAT, LON], eye: Math.round(eye), bearing: BEARING, step: STEP, tan, km, m,
  };
  const dir = path.join(ROOT, 'src', 'Components', 'sky', 'land', 'skylines');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.json`);
  fs.writeFileSync(file, `${JSON.stringify(out)}\n`);
  const top = tan.indexOf(Math.max(...tan));
  console.log(`${file}: ${tan.length} bearings, eye ${out.eye} m; highest at ${(BEARING - HALF + top * STEP).toFixed(2)}°, `
    + `${((Math.atan(tan[top] / 1e5) * 180) / Math.PI).toFixed(2)}° up, ${km[top] / 10} km, ${m[top]} m`);
};
main().catch((e) => { console.error(e); process.exit(1); });
