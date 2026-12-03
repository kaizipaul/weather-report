import {
  ClampToEdgeWrapping, Data3DTexture, LinearFilter, RGBAFormat, UnsignedByteType,
} from 'three';

// The colour grade as 32³ LUTs, one per time of day plus an overcast pull,
// loaded from 1024×32 PNG strips in public/sky (32 slices side by side:
// blue across slices, red across each slice, green down). Re-grade a slot
// in Resolve and convert it with scripts/sky/cube-to-strip.js.
export const SLOTS = ['dawn', 'day', 'golden', 'night', 'overcast'];
const SIZE = 32;

const texture3D = (data) => {
  const t = new Data3DTexture(data, SIZE, SIZE, SIZE);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.wrapR = ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

// the do-nothing LUT, for before the files arrive
export const identityLut = () => {
  const data = new Uint8Array(SIZE * SIZE * SIZE * 4);
  for (let b = 0; b < SIZE; b += 1) {
    for (let g = 0; g < SIZE; g += 1) {
      for (let r = 0; r < SIZE; r += 1) {
        const i = ((b * SIZE + g) * SIZE + r) * 4;
        data[i] = Math.round((r / (SIZE - 1)) * 255);
        data[i + 1] = Math.round((g / (SIZE - 1)) * 255);
        data[i + 2] = Math.round((b / (SIZE - 1)) * 255);
        data[i + 3] = 255;
      }
    }
  }
  return texture3D(data);
};

// strip pixels (RGBA, 1024×32) → 3D texture data, [b][g][r]
export const stripToLut = (pixels) => {
  const data = new Uint8Array(SIZE * SIZE * SIZE * 4);
  const w = SIZE * SIZE;
  for (let b = 0; b < SIZE; b += 1) {
    for (let g = 0; g < SIZE; g += 1) {
      for (let r = 0; r < SIZE; r += 1) {
        const from = (g * w + b * SIZE + r) * 4;
        const to = ((b * SIZE + g) * SIZE + r) * 4;
        data[to] = pixels[from];
        data[to + 1] = pixels[from + 1];
        data[to + 2] = pixels[from + 2];
        data[to + 3] = 255;
      }
    }
  }
  return data;
};

const loadStrip = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    if (img.width !== SIZE * SIZE || img.height !== SIZE) {
      reject(new Error(`${url}: expected ${SIZE * SIZE}×${SIZE}`));
      return;
    }
    resolve(texture3D(stripToLut(ctx.getImageData(0, 0, img.width, img.height).data)));
  };
  img.onerror = () => reject(new Error(`${url}: failed to load`));
  img.src = url;
});

// resolves to { dawn, day, golden, night, overcast } textures
export const loadGradeLuts = (base = `${process.env.PUBLIC_URL || ''}/sky`) => Promise.all(
  SLOTS.map((slot) => loadStrip(`${base}/grade_${slot}.png`)),
).then((textures) => Object.fromEntries(SLOTS.map((slot, i) => [slot, textures[i]])));

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Which two time-of-day LUTs to blend, and how far toward overcast, for a
// sun elevation (degrees). Night below -10°, twilight from -4° to 6°, day
// above 15°; twilight is dawn in the morning and golden in the evening.
// (The two only swap at noon or midnight, when twilight weighs nothing.)
export const gradeWeights = ({
  elevation, morning, cover = 0, dark = 0,
}) => {
  const twilight = morning ? 'dawn' : 'golden';
  let a = 'night';
  let b = twilight;
  let mix = smooth(-10, -4, elevation);
  if (elevation > 6) {
    a = twilight;
    b = 'day';
    mix = smooth(6, 15, elevation);
  }
  return {
    a, b, mix, overcast: Math.min(1, cover * dark * 1.5),
  };
};
