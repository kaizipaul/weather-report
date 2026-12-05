#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script */
// Packs the Yale Bright Star Catalogue (5th ed., Hoffleit & Warren; public
// domain) into public/sky/stars.bin for the night sky: every star down to
// magnitude 6.0, the naked-eye limit under a dark sky, about 5,000 of them.
//
//   node scripts/sky/bake-stars.cjs BSC.json
//
// BSC.json: the catalogue as JSON, e.g. github.com/aduboisforge/Bright-Star-Catalog-JSON
// (fields RA "hh:mm:ss.s", DEC "±dd:mm:ss", MAG, "Title HD" spectral type).
//
// Each star is four little-endian int16s:
//   right ascension  0..65535 over 0..2π
//   declination      -32767..32767 over -π/2..π/2
//   magnitude × 1000
//   spectral class   O B A F G K M → 0..6 (colour from temperature)
const fs = require('fs');
const path = require('path');

const [, , input] = process.argv;
if (!input) {
  console.error('usage: bake-stars.cjs <BSC.json>');
  process.exit(1);
}
const parse = (s, hours) => {
  const sign = s.trim().startsWith('-') ? -1 : 1;
  const [a, b, c] = s.replace(/^[+-]/, '').split(':').map(Number);
  const v = a + b / 60 + c / 3600;
  return sign * v * (hours ? 15 : 1) * (Math.PI / 180);
};
const CLASSES = 'OBAFGKM';
const stars = JSON.parse(fs.readFileSync(input, 'utf8'))
  .map((s) => ({
    ra: parse(s.RA, true),
    dec: parse(s.DEC, false),
    mag: Number(s.MAG),
    cls: Math.max(0, CLASSES.indexOf((s['Title HD'] || 'G').trim()[0])),
  }))
  .filter((s) => Number.isFinite(s.ra) && Number.isFinite(s.mag) && s.mag <= 6.0)
  .sort((a, b) => a.mag - b.mag);

const out = Buffer.alloc(stars.length * 8);
stars.forEach((s, i) => {
  const ra = ((s.ra % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  out.writeUInt16LE(Math.round((ra / (2 * Math.PI)) * 65535), i * 8);
  out.writeInt16LE(Math.round((s.dec / (Math.PI / 2)) * 32767), i * 8 + 2);
  out.writeInt16LE(Math.round(s.mag * 1000), i * 8 + 4);
  out.writeInt16LE(s.cls, i * 8 + 6);
});
const file = path.join(__dirname, '../../public/sky/stars.bin');
fs.writeFileSync(file, out);
console.log(`wrote ${stars.length} stars, ${out.length} bytes, to ${file}`);
