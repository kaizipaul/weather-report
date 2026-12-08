#!/usr/bin/env node
/* eslint-disable no-console, no-await-in-loop, no-restricted-syntax --
   a command-line script, one page at a time */
// The sky's screenshot matrix: every case the sky briefs ask to see (sun
// angles at two latitudes, each kind of cloud and weather, the moon's
// phases north and south, each land), as still frames with the UI hidden,
// and a comparison against the kept baselines.
//
//   npm run build && npx serve -s build -l 5000
//   node scripts/sky/matrix.cjs --url http://localhost:5000            all cases → sky-shots/
//   node scripts/sky/matrix.cjs --only storm,fog --tier mid             some, on another tier
//   node scripts/sky/matrix.cjs --compare                               and diff against baselines
//   node scripts/sky/matrix.cjs --update                                make them the baselines
//
// Uses the debug URL (src/Components/sky/sky.jsx): freeze=1 renders one
// still frame with a fixed seed, so a frame is the same every run on the
// same GPU. Baselines (scripts/sky/baselines/, JPEG) come from headless
// Chromium's software GPU at the lite tier: compare like with like.
// A frame differs when its mean colour difference is over 3 (of 255) or
// over 1% of its pixels differ by more than 24.
const fs = require('fs');
const path = require('path');
// (Playwright: preinstalled, or `npm i -D playwright`)
// eslint-disable-next-line import/no-extraneous-dependencies
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const BASELINES = path.join(__dirname, 'baselines');

// name: the debug query. On the home page with no saved cities the sky is
// the ambient one (sunrise 06:00, sunset 18:00), so times set the sun. All
// on the March equinox (DATE), so a frame doesn't change with the day the
// matrix runs, and the day is 12 hours long at every latitude: the sun sets
// at 18:00, sinks 4° by 18:16 at Dar es Salaam, by 18:25 at 50° N.
const DATE = '2026-03-20';
const CASES = {
  // the atmosphere: noon, golden hour, sunset, sun at −4° and −10°, near
  // the equator (Dar es Salaam) and at 50° N
  'sun-noon-dar': 'lat=-6.8&weather=1000&time=12:00',
  'sun-golden-dar': 'lat=-6.8&weather=1000&time=17:30',
  'sun-set-dar': 'lat=-6.8&weather=1000&time=18:00',
  'sun-minus4-dar': 'lat=-6.8&weather=1000&time=18:16',
  'sun-minus10-dar': 'lat=-6.8&weather=1000&time=18:40',
  'sun-noon-50n': 'lat=50&weather=1000&time=12:00',
  'sun-golden-50n': 'lat=50&weather=1000&time=17:30',
  'sun-set-50n': 'lat=50&weather=1000&time=18:00',
  'sun-minus4-50n': 'lat=50&weather=1000&time=18:25',
  'sun-minus10-50n': 'lat=50&weather=1000&time=19:00',
  // the clouds
  'cloud-partly': 'lat=-6.8&weather=1003&time=14:00',
  'cloud-cloudy': 'lat=-6.8&weather=1006&time=14:00',
  'cloud-overcast': 'lat=-6.8&weather=1009&time=14:00',
  // the weather
  drizzle: 'lat=-6.8&weather=1153&time=10:00&humidity=90&temp=20',
  rain: 'lat=-6.8&weather=1189&time=10:00&humidity=92&temp=20',
  'heavy-rain': 'lat=-6.8&weather=1195&time=15:00&wind=30',
  storm: 'lat=-6.8&weather=1276&time=16:00&wind=40&flash=1',
  snow: 'lat=50&weather=1213&time=11:00&temp=-2',
  blizzard: 'lat=50&weather=1225&time=13:00&temp=-8&wind=45',
  fog: 'lat=50&weather=1135&time=08:00&temp=6&humidity=99',
  // the night: the moon's phases, north and south; moonlit cloud
  'moon-new-50n': 'lat=50&weather=1000&time=22:00&moon=0',
  // (a waxing crescent has set by late evening: seen at dusk)
  'moon-crescent-50n': 'lat=50&weather=1000&time=19:30&moon=0.15',
  'moon-quarter-50n': 'lat=50&weather=1000&time=22:00&moon=0.25',
  'moon-full-50n': 'lat=50&weather=1000&time=22:00&moon=0.5',
  'moon-crescent-dar': 'lat=-6.8&weather=1000&time=19:30&moon=0.15',
  'moon-full-dar': 'lat=-6.8&weather=1000&time=22:00&moon=0.5',
  'moon-cloud': 'lat=-6.8&weather=1003&time=22:00&moon=0.5',
  // the moon through ice (a 22° halo), through droplets (a corona), and
  // behind a thick deck (a bright patch)
  'moon-halo': 'lat=-6.8&weather=1000&time=22:00&moon=0.5&clouds=cs',
  'moon-corona': 'lat=-6.8&weather=1000&time=22:00&moon=0.5&clouds=as',
  'moon-behind': 'lat=-6.8&weather=1006&time=22:00&moon=0.5&clouds=sc',
  // each kind of cloud, at a moment it is seen (clouds/genus.js)
  'genus-cu': 'lat=-6.8&weather=1003&time=14:00&clouds=cu',
  'genus-sc': 'lat=50&weather=1006&time=15:00&clouds=sc',
  'genus-st': 'lat=50&weather=1009&time=09:00&clouds=st',
  'genus-ns': 'lat=50&weather=1189&time=12:00&clouds=ns',
  'genus-cb': 'lat=-6.8&weather=1087&time=16:30&clouds=cb',
  'genus-ac': 'lat=-6.8&weather=1003&time=08:30&clouds=ac',
  'genus-as': 'lat=50&weather=1009&time=13:00&clouds=as',
  'genus-ci': 'lat=-6.8&weather=1000&time=17:40&clouds=ci',
  'genus-cc': 'lat=50&weather=1000&time=10:00&clouds=cc',
  'genus-cs': 'lat=50&weather=1000&time=15:30&clouds=cs',
  // the land
  'land-sea-golden': 'lat=-6.8&land=sea&weather=1003&time=17:40&wind=12',
  'land-hills-golden': 'lat=-6.8&land=hills&weather=1003&time=17:40',
  'land-plain-noon': 'lat=-6.8&land=plain&weather=1003&time=12:00',
  'land-hills-night': 'lat=-6.8&land=hills&weather=1000&time=22:00&moon=0.5',
};

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};

const url = String(opt('url', 'http://localhost:5000')).replace(/\/$/, '');
const out = path.resolve(ROOT, String(opt('out', 'sky-shots')));
const tier = String(opt('tier', 'lite'));
const [width, height] = String(opt('size', '480x300')).split('x').map(Number);
const only = opt('only', '');
const compare = Boolean(opt('compare', false));
const update = Boolean(opt('update', false));

const names = only ? String(only).split(',').filter((n) => CASES[n]) : Object.keys(CASES);
if (!names.length) {
  console.error(`No such case. Cases: ${Object.keys(CASES).join(', ')}`);
  process.exit(1);
}

// mean colour difference (of 255) and the share of pixels off by > 24
const diffIn = (page, a, b) => page.evaluate(async ([srcA, srcB]) => {
  const load = (src) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
  const [ia, ib] = await Promise.all([load(srcA), load(srcB)]);
  if (ia.width !== ib.width || ia.height !== ib.height) return { size: true };
  const pixels = (im) => {
    const c = document.createElement('canvas');
    c.width = im.width;
    c.height = im.height;
    const g = c.getContext('2d');
    g.drawImage(im, 0, 0);
    return g.getImageData(0, 0, im.width, im.height).data;
  };
  const pa = pixels(ia);
  const pb = pixels(ib);
  let sum = 0;
  let off = 0;
  for (let i = 0; i < pa.length; i += 4) {
    const d = (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1])
      + Math.abs(pa[i + 2] - pb[i + 2])) / 3;
    sum += d;
    if (d > 24) off += 1;
  }
  const n = pa.length / 4;
  return { mean: sum / n, share: off / n };
}, [a, b]);

const dataUrl = (file) => `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const rows = [];
  for (const name of names) {
    const started = Date.now();
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${url}/?sky=${tier}&freeze=1&date=${DATE}&${CASES[name]}`);
    // the sky alone
    await page.addStyleTag({
      content: '* { visibility: hidden !important } canvas.sky { visibility: visible !important }',
    });
    await page.waitForSelector('canvas.sky.is-ready', { timeout: 120000 });
    // (the moon and star textures load after the first frame, then redraw)
    await page.waitForTimeout(5000);
    const file = path.join(out, `${name}.jpg`);
    await page.screenshot({
      path: file, type: 'jpeg', quality: 85, timeout: 300000,
    });
    const row = { name, seconds: Math.round((Date.now() - started) / 1000), errors };
    const base = path.join(BASELINES, `${name}.jpg`);
    if (compare && fs.existsSync(base)) {
      Object.assign(row, await diffIn(page, dataUrl(file), dataUrl(base)));
      row.changed = row.size || row.mean > 3 || row.share > 0.01;
    } else if (compare) {
      row.missing = true;
    }
    if (update) {
      fs.mkdirSync(BASELINES, { recursive: true });
      fs.copyFileSync(file, base);
    }
    await page.close();
    rows.push(row);
    const verdict = (() => {
      if (row.missing) return 'no baseline';
      if (row.mean === undefined) return '';
      return `${row.changed ? 'CHANGED' : 'same'} (mean ${row.mean.toFixed(2)}, ${(row.share * 100).toFixed(2)}% off)`;
    })();
    console.log(`${name.padEnd(20)} ${String(row.seconds).padStart(4)} s  ${verdict}${errors.length ? `  errors: ${errors.join(' | ')}` : ''}`);
  }
  await browser.close();

  // a report beside the shots
  const lines = [
    `# Sky matrix (${tier}, ${width}×${height})`,
    '',
    '| Case | Time | Compared | Errors |',
    '| --- | --- | --- | --- |',
    ...rows.map((r) => {
      let cmp = '–';
      if (r.missing) cmp = 'no baseline';
      else if (r.size) cmp = 'size differs';
      else if (r.mean !== undefined) cmp = `${r.changed ? '**changed**' : 'same'}: mean ${r.mean.toFixed(2)}, ${(r.share * 100).toFixed(2)}% off`;
      return `| ![${r.name}](${r.name}.jpg)<br>${r.name} | ${r.seconds} s | ${cmp} | ${r.errors.join('<br>') || '–'} |`;
    }),
  ];
  fs.writeFileSync(path.join(out, 'report.md'), `${lines.join('\n')}\n`);
  const bad = rows.filter((r) => r.changed || r.errors.length);
  console.log(`\n${rows.length} frames → ${path.relative(ROOT, out)}/ (report.md)${update ? '; baselines updated' : ''}`);
  if (compare && bad.length) {
    console.log(`${bad.length} changed or failed: ${bad.map((r) => r.name).join(', ')}`);
    process.exit(2);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
