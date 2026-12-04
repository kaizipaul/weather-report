/* eslint-disable no-bitwise -- CRC32 and PNG byte packing */
// Shared helpers for the sky's colour-grade LUTs (Node, no dependencies).
//
// A LUT is a 32×32×32 cube of RGB values in 0..1, indexed [b][g][r]. It is
// stored two ways:
//   - a 1024×32 PNG "strip" (32 slices of 32×32 side by side, blue across
//     slices, red across each slice, green down), which the app loads;
//   - an Adobe/Resolve .cube text file, for editing in a grading tool.
const fs = require('fs');
const zlib = require('zlib');

const SIZE = 32;

// ---- PNG (8-bit RGBA) ----
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const encodePng = (width, height, rgba) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit, RGBA
  // each row with the "Sub" filter (byte minus the one 4 to its left):
  // smooth gradients become runs of small numbers that deflate well
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const o = y * (stride + 1);
    raw[o] = 1;
    for (let x = 0; x < stride; x += 1) {
      const v = rgba[y * stride + x];
      const left = x >= 4 ? rgba[y * stride + x - 4] : 0;
      raw[o + 1 + x] = (v - left) & 0xff;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

// ---- cube <-> strip ----
// fn(r, g, b) -> [r, g, b], all 0..1
const buildCube = (fn) => {
  const data = new Float32Array(SIZE * SIZE * SIZE * 3);
  for (let b = 0; b < SIZE; b += 1) {
    for (let g = 0; g < SIZE; g += 1) {
      for (let r = 0; r < SIZE; r += 1) {
        const out = fn(r / (SIZE - 1), g / (SIZE - 1), b / (SIZE - 1));
        data.set(out.map((v) => Math.min(1, Math.max(0, v))), ((b * SIZE + g) * SIZE + r) * 3);
      }
    }
  }
  return data;
};

const cubeToStrip = (cube) => {
  const w = SIZE * SIZE;
  const rgba = new Uint8Array(w * SIZE * 4);
  for (let b = 0; b < SIZE; b += 1) {
    for (let g = 0; g < SIZE; g += 1) {
      for (let r = 0; r < SIZE; r += 1) {
        const i = ((b * SIZE + g) * SIZE + r) * 3;
        const o = (g * w + b * SIZE + r) * 4;
        rgba[o] = Math.round(cube[i] * 255);
        rgba[o + 1] = Math.round(cube[i + 1] * 255);
        rgba[o + 2] = Math.round(cube[i + 2] * 255);
        rgba[o + 3] = 255;
      }
    }
  }
  return encodePng(w, SIZE, rgba);
};

const writeCube = (cube, title) => {
  const lines = [`TITLE "${title}"`, `LUT_3D_SIZE ${SIZE}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1'];
  // .cube order: red fastest, then green, then blue (same as ours)
  for (let i = 0; i < cube.length; i += 3) {
    lines.push(`${cube[i].toFixed(6)} ${cube[i + 1].toFixed(6)} ${cube[i + 2].toFixed(6)}`);
  }
  return `${lines.join('\n')}\n`;
};

// trilinear resample of an n³ cube (red fastest) to SIZE³, so Resolve's
// default 33-point exports work as they are
const resample = (src, n) => {
  const out = new Float32Array(SIZE ** 3 * 3);
  const at = (r, g, b, k) => src[((b * n + g) * n + r) * 3 + k];
  let o = 0;
  for (let b = 0; b < SIZE; b += 1) {
    for (let g = 0; g < SIZE; g += 1) {
      for (let r = 0; r < SIZE; r += 1) {
        const p = [r, g, b].map((v) => (v / (SIZE - 1)) * (n - 1));
        const i = p.map((v) => Math.min(n - 2, Math.floor(v)));
        const f = p.map((v, j) => v - i[j]);
        for (let k = 0; k < 3; k += 1) {
          let v = 0;
          for (let c = 0; c < 8; c += 1) {
            const dr = c & 1;
            const dg = (c >> 1) & 1;
            const db = (c >> 2) & 1;
            const w = (dr ? f[0] : 1 - f[0]) * (dg ? f[1] : 1 - f[1]) * (db ? f[2] : 1 - f[2]);
            v += w * at(i[0] + dr, i[1] + dg, i[2] + db, k);
          }
          out[o] = v;
          o += 1;
        }
      }
    }
  }
  return out;
};

const readCube = (text) => {
  let size = 0;
  const values = [];
  text.split(/\r?\n/).forEach((line) => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    const m = /^LUT_3D_SIZE\s+(\d+)/.exec(t);
    if (m) { size = Number(m[1]); return; }
    if (/^[-\d.]/.test(t)) values.push(...t.split(/\s+/).map(Number));
  });
  if (size < 2 || values.length !== size ** 3 * 3) {
    throw new Error(`bad .cube: LUT_3D_SIZE ${size}, ${values.length / 3} entries`);
  }
  return size === SIZE ? Float32Array.from(values) : resample(values, size);
};

// ---- the current grade, ported from the sky shader's grade() ----
// Display-referred sRGB in and out. The vignette is not part of it (it
// depends on screen position) and stays in the composite pass.
const baseGrade = (r, g, b) => {
  let c = [r, g, b];
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  c = c.map((v) => l + (v - l) * 0.9);
  c = c.map((v) => v * v * (3 - 2 * v) * 0.35 + v * 0.65);
  const sh = [-0.012, 0.004, 0.03];
  const hi = [0.035, 0.01, -0.025];
  c = c.map((v, i) => v + sh[i] * (1 - l) + hi[i] * l);
  const lift = [0.035, 0.045, 0.065];
  return c.map((v, i) => v * 0.93 + lift[i]);
};

module.exports = {
  SIZE, buildCube, cubeToStrip, writeCube, readCube, baseGrade, fs,
};
