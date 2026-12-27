// The Moon drawn for the page, pixel by pixel, the way the sky shader
// draws it (skyScene.js): NASA's LRO colour map wrapped on a sphere, lit
// by the sun from the phase (the Lommel-Seeliger law dusty regolith
// follows, so the full moon stays flat-bright to its edge), the dark side
// faintly lit by the Earth, the face turned as the city sees it
// (moonTilt.js) and wobbled as the month goes (moonFacts.js libration).
//
// Pure: it fills an RGBA buffer, so it runs in tests and in a canvas.

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// sRGB to linear and back, by a gamma of 2.2: near enough for a texture.
// Both by table: a pow() per channel per pixel is most of the cost on a
// phone
const LIN = new Float32Array(256).map((_, i) => (i / 255) ** 2.2);
const OUT_N = 4095;
const OUT = new Uint8ClampedArray(OUT_N + 1)
  .map((_, i) => Math.round(255 * (i / OUT_N) ** (1 / 2.2)));
const toByte = (v) => {
  if (v >= 1) return OUT[OUT_N];
  return v > 0 ? OUT[Math.floor(v * OUT_N)] : 0;
};

// atan2 by a polynomial (within 1e-5 radians: far finer than a texel),
// some times quicker than Math.atan2 per pixel
const atan2 = (y, x) => {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  const hi = ax > ay ? ax : ay;
  const a = (ax > ay ? ay : ax) / (hi || 1);
  const q = a * a;
  let r = (((-0.0464964749 * q + 0.15931422) * q - 0.327622764) * q) * a + a;
  if (ay > ax) r = 1.5707963 - r;
  if (x < 0) r = 3.1415927 - r;
  return y < 0 ? -r : r;
};

// (without the map: a plain grey highland)
const FLAT = [0.36, 0.35, 0.33];

/**
 * Draws the moon into `out` (an RGBA byte array, `size`×`size`), from:
 *   tex        { data, width, height }: the colour map (ImageData), or null
 *   phase      0 new, 0.5 full
 *   north      the angle (radians, clockwise from up) of the moon's north
 *              on the screen
 *   lit        the angle of its lit edge in its own frame (radians from its
 *              north toward its east limb); by default the waxing moon's
 *              east limb, the waning moon's west
 *   l, b       the libration (radians): the point of the face turned to us
 *   earthshine how bright its dark side is (a share of the lit side's)
 */
export const drawMoon = (out, size, {
  tex = null, phase = 0.5, north = 0, lit = null, l = 0, b = 0, earthshine = 0.045,
} = {}) => {
  const litAngle = lit ?? (phase % 1 < 0.5 ? Math.PI / 2 : -Math.PI / 2);
  const ang = phase * 2 * Math.PI;
  const side = Math.abs(Math.sin(ang));
  const L = [Math.sin(litAngle) * side, Math.cos(litAngle) * side, -Math.cos(ang)];
  const nx = Math.sin(north);
  const ny = Math.cos(north);
  const cl = Math.cos(l);
  const sl = Math.sin(l);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const half = size / 2;
  // (the buffer is the output: filled in place)
  const px = out;
  for (let y = 0; y < size; y += 1) {
    const sy = 1 - (y + 0.5) / half;
    for (let x = 0; x < size; x += 1) {
      const sx = (x + 0.5) / half - 1;
      const i = (y * size + x) * 4;
      const r2 = sx * sx + sy * sy;
      const edge = Math.min(1, Math.max(0, (1 - Math.sqrt(r2)) * half + 0.5));
      if (edge <= 0) {
        px[i + 3] = 0;
      } else {
        // into the moon's own frame: y its north, x its east limb
        const mx = sx * ny - sy * nx;
        const my = sx * nx + sy * ny;
        const mz = Math.sqrt(Math.max(0, 1 - r2));
        // the face, wobbled: nodded by b, then turned by l
        const by = my * cb + mz * sb;
        const z1 = mz * cb - my * sb;
        const bx = mx * cl + z1 * sl;
        const bz = z1 * cl - mx * sl;
        let c0 = FLAT[0];
        let c1 = FLAT[1];
        let c2 = FLAT[2];
        if (tex) {
          const u = (0.5 + atan2(bx, bz) / (2 * Math.PI)) * tex.width;
          const cy = Math.max(-1, Math.min(1, by));
          const v = (0.5 - atan2(cy, Math.sqrt(1 - cy * cy)) / Math.PI) * tex.height;
          const tx = ((Math.floor(u) % tex.width) + tex.width) % tex.width;
          const ty = Math.min(tex.height - 1, Math.max(0, Math.floor(v)));
          const t = (ty * tex.width + tx) * 4;
          c0 = LIN[tex.data[t]];
          c1 = LIN[tex.data[t + 1]];
          c2 = LIN[tex.data[t + 2]];
        }
        const ci = mx * L[0] + my * L[1] + mz * L[2];
        const sunlit = smooth(-0.03, 0.08, ci);
        const ls = ci > 0 ? (2 * ci) / (ci + Math.max(mz, 0.05)) : 0;
        const day = 1.35 * ls;
        // earthshine: a faint blue-grey that still shows the maria
        const k = (1 - sunlit) * earthshine;
        const d = day * sunlit;
        px[i] = toByte(c0 * (d + k * 0.85));
        px[i + 1] = toByte(c1 * (d + k * 0.95));
        px[i + 2] = toByte(c2 * (d + k * 1.25));
        px[i + 3] = Math.round(255 * edge);
      }
    }
  }
  return out;
};

export default drawMoon;
