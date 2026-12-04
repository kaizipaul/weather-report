#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script */
// Converts a 32³ .cube (exported from Resolve, Photoshop or Affinity) into
// the PNG strip the app loads.
//
//   node scripts/sky/cube-to-strip.js my_sunset.cube public/sky/grade_golden.png
const { readCube, cubeToStrip, fs } = require('./lutFormat');

const [, , input, output] = process.argv;
if (!input || !output) {
  console.error('usage: cube-to-strip.js <in.cube> <out.png>');
  process.exit(1);
}
fs.writeFileSync(output, cubeToStrip(readCube(fs.readFileSync(input, 'utf8'))));
console.log('wrote', output);
