#!/usr/bin/env node
/* eslint-disable no-console -- a command-line script */
// Bakes the sky's current colour grade into LUTs (step 0 of the LUT grade:
// no visual change). Writes the base grade as a .cube for grading tools and
// as the PNG strips the app loads, one per time-of-day slot; re-grade any
// slot in Resolve and convert it back with cube-to-strip.cjs.
//
//   node scripts/sky/bake-lut.cjs
const path = require('path');
const {
  buildCube, cubeToStrip, writeCube, baseGrade, fs,
} = require('./lutFormat.cjs');

const root = path.resolve(__dirname, '../..');
const cube = buildCube(baseGrade);
const SLOTS = ['dawn', 'day', 'golden', 'night', 'overcast'];

fs.mkdirSync(path.join(root, 'public/sky'), { recursive: true });
fs.mkdirSync(path.join(root, 'scripts/sky/luts'), { recursive: true });
fs.writeFileSync(path.join(root, 'scripts/sky/luts/grade_base.cube'), writeCube(cube, 'grade_base'));
const png = cubeToStrip(cube);
fs.writeFileSync(path.join(root, 'scripts/sky/luts/grade_base.png'), png);
SLOTS.forEach((slot) => {
  const file = path.join(root, `public/sky/grade_${slot}.png`);
  fs.writeFileSync(file, png);
  console.log('wrote', path.relative(root, file), `${png.length} bytes`);
});
