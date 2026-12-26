import {
  CanvasTexture, Color, CustomBlending, GLSL3, HalfFloatType, LinearFilter, Mesh, NearestFilter,
  NoBlending, NormalBlending, OneFactor, OneMinusSrcAlphaFactor,
  OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Vector2,
  WebGLRenderTarget,
} from 'three';

// Rain on a window, seen from the room. The screen is the glass: rain sits
// on its outer face, condensation (when the air is close to its dew point,
// see glassFog.js) mists its inner face, nearer to us. So the drops are
// seen through the mist: softened and veiled by it, never clearing it.
//
// Drops are sized in CSS pixels, as real ones are a fixed size, so a
// bigger window holds more of them rather than bigger ones: many small
// beads, fewer large, and the odd runner sliding down in stop-start jerks,
// leaving a trail of droplets. Every drop is a lens lit from behind: a
// sharp, flipped, magnified view of the world outside, a thin dark contact
// line where it wets the glass, darker sides where the light bends away,
// and the bright sky focused into a crescent along its lower edge. The
// room's light catches it only faintly. Drawn last, at full resolution;
// procedural (hashed cells), nothing stored; the blurred world behind is
// an eighth of the resolution.
//
// Text keeps clear: where the page's cards and headings sit (setUi), the
// bigger drops and the runners fade to a few faint specks, so a word is
// never read through a lens.

// drops are sized against this many CSS pixels of screen height (a phone's
// height: there they look as they always did; taller screens hold more)
const REF_PX = 820;

const VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const COMMON = /* glsl */`
  uniform float uAspect;
  // hashes without sine (after Dave Hoskins), steady across GPUs
  vec3 hash32(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash32(i).x, hash32(i + vec2(1.0, 0.0)).x, f.x),
               mix(hash32(i + vec2(0.0, 1.0)).x, hash32(i + vec2(1.0)).x, f.x), f.y);
  }

  // the city at night behind the glass: windows, street lamps and car
  // lights, low in the view and scattered, as out-of-focus discs (soft,
  // the bokeh a camera focused on the glass sees) or, through a drop's
  // lens, sharp points. Warm white, some amber, the odd red or green
  vec3 cityLights(vec2 uv, float soft) {
    vec3 sum = vec3(0.0);
    vec2 p = vec2(uv.x * uAspect, uv.y);
    for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? 0.075 : 0.045;
      vec2 g = p / cell + float(k) * 7.3;
      vec2 id = floor(g);
      for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 c = id + vec2(i, j);
        vec3 r = hash32(c + float(k) * 31.7);
        vec2 at = (c + 0.2 + 0.6 * r.xy - float(k) * 7.3) * cell;
        // (low in the view: the city along the horizon and below)
        float low = smoothstep(0.62, 0.38, at.y);
        if (r.z > 0.3 * low) continue;
        vec3 h = hash32(c + 91.3);
        vec3 tint = h.x < 0.55 ? vec3(1.0, 0.86, 0.68)
                  : h.x < 0.8 ? vec3(1.0, 0.62, 0.3)
                  : h.x < 0.9 ? vec3(1.0, 0.25, 0.2) : vec3(0.45, 1.0, 0.6);
        float rad = mix(0.008, 0.024, h.y * h.y) * mix(0.2, 1.0, soft);
        float d = length(p - at);
        // (a bokeh disc: flat, with a slightly brighter rim; a point: a
        // tight core)
        float disc = soft > 0.5
          ? smoothstep(rad, rad * 0.55, d) * (0.8 + 0.2 * smoothstep(rad * 0.3, rad * 0.8, d))
          : exp(-d * d / (rad * rad * 0.15));
        sum += tint * disc * mix(0.15, 0.7, h.z * h.z);
      }
    }
    return sum;
  }

`;

// the world behind, softened as fogged glass shows it (a small, blurred
// copy of the sky, scaled up smoothly)
const BLUR_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec3 c = vec3(0.0);
    float w = 0.0;
    for (int y = -3; y <= 3; y++)
    for (int x = -3; x <= 3; x++) {
      float k = exp(-float(x * x + y * y) / 6.0);
      c += texture2D(tSky, vUv + vec2(x, y) * uTexel).rgb * k;
      w += k;
    }
    gl_FragColor = vec4(c / w, 1.0);
  }
`;

// The frost, baked once as an arrival map: for every pixel, how far the
// frost must reach (in screen heights) before it freezes there, and the
// ice it then shows. The screen compares that with the reach now, every
// frame, in a few sums, so the frost grows, melts and breathes smoothly
// and nothing in it slides: its grain, its ragged edge and its crystals
// are fixed to the glass, only uncovered and covered. Baked again only
// when the screen's size or the kind of frost changes, not as it grows.
// Two targets at once (GLSL3):
//   0: the hoar's arrival (rg, 16 bits), the crystals' arrival (ba, 16 bits)
//   1: r the crystals (feathers, starbursts), g the lace's stars,
//      b the halo round the crystals (0..0.6) or, above it, a frozen
//      droplet, a the hoar's grain
// Arrivals are stored over ARRIVE_MAX screen heights.
const ARRIVE_MAX = 1.5;
const FROST_SHARED = /* glsl */`
  const float ARRIVE_MAX = ${ARRIVE_MAX.toFixed(2)};
  // how much a point lies on a corner's diagonal (1) rather than straight
  // in from an edge (0): where the frost's corner lobes are, at any depth
  float cornerness(vec2 uv) {
    vec2 e = min(uv, 1.0 - uv) * vec2(uAspect, 1.0);
    float c = min(e.x, e.y) / max(max(e.x, e.y), 1e-4);
    return c * c;
  }
  // where the frost arrives with the least reach: it takes hold in the
  // corners first, where the glass is coldest, and creeps along the edges
  // only once a corner's has grown in a little way. (Screen heights.)
  float arrival(vec2 uv) {
    vec2 e = min(uv, 1.0 - uv) * vec2(uAspect, 1.0);
    // (the nearer edge, its corners rounded)
    const float K = 0.06;
    float edge = -K * log(exp(-e.x / K) + exp(-e.y / K) + 1e-30);
    float corner = length(e) * 0.8;
    float along = edge * 1.5 + 0.07;
    // (a smooth minimum, so a corner's quarter-disc blends into the edge)
    float h = clamp(0.5 + 0.5 * (along - corner) / 0.06, 0.0, 1.0);
    return max(0.0, mix(along, corner, h) - 0.06 * h * (1.0 - h));
  }
`;

const FROST_FRAGMENT = /* glsl */`
  precision highp float;
  uniform float uScale;
  // how it grows: 0 a lace of small stars (a mild frost), 1 starbursts
  // (extreme cold)
  uniform float uBurst;
  // the furthest it ever reaches (screen heights): the crystals are drawn
  // to their full length, uncovered as the frost passes them
  uniform float uReachMax;
  in vec2 vUv;
  layout(location = 0) out vec4 oArrive;
  layout(location = 1) out vec4 oIce;
  ${COMMON}
  ${FROST_SHARED}
  const float REF_PX = ${REF_PX.toFixed(1)};
  vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
  // the way in from the frame at uv: out of the corner nearby, else
  // straight in from the nearer edge
  vec2 inward(vec2 uv) {
    vec2 e = min(uv, 1.0 - uv) * vec2(uAspect, 1.0);
    vec2 sgn = vec2(uv.x < 0.5 ? 1.0 : -1.0, uv.y < 0.5 ? 1.0 : -1.0);
    const float K = 0.06;
    float wx = exp(-e.x / K), wy = exp(-e.y / K);
    vec2 edgeIn = normalize(wx * vec2(sgn.x, 0.0) + wy * vec2(0.0, sgn.y) + 1e-5);
    vec2 cornerIn = normalize(sgn * (e + 1e-3));
    float c = 1.0 - smoothstep(0.15, 0.45, length(e));
    return normalize(mix(edgeIn, cornerIn, c) + 1e-5);
  }
  // (1 at 0, falling to 0 by b: smoothstep with its edges in order)
  float under(float a, float b, float x) { return 1.0 - smoothstep(a, b, x); }
  // [0, 1) into two bytes, for an 8-bit target
  vec2 pack16(float v) {
    v = clamp(v, 0.0, 0.9999);
    float hi = floor(v * 255.0) / 255.0;
    return vec2(hi, fract(v * 255.0));
  }
  // barbs off a spine, as frost grows them: at 60° (ice's hexagonal
  // habit), sweeping forward, packed close and each its own length, so
  // the edge is serrated, not combed; with finer teeth between them.
  // along, across: the point in the spine's frame; reach: how far the
  // barbs reach out here; sp: their spacing; w: a hairline.
  float barbs(float along, float across, float reach, float sp, float seed, float w) {
    float ab = abs(across);
    float k = (along - ab * 0.577) / sp;
    float n = floor(k + 0.5);
    float own = hash32(vec2(n, seed + (across > 0.0 ? 0.0 : 17.0))).x;
    float len = reach * (0.35 + 0.65 * own);
    float b = under(w * 0.2, w * 1.1, abs(k - n) * sp * 0.866)
            * under(len * 0.6, len + 1e-4, ab) * step(0.0, along - ab * 0.577);
    float k2 = (along - ab * 0.577) / (sp * 0.38);
    float teeth = under(w * 0.1, w * 0.8, abs(fract(k2) - 0.5) * sp * 0.38 * 0.866)
                * under(reach * 0.12, reach * 0.3 + 1e-4, ab) * step(0.0, along - ab * 0.577);
    return max(b, teeth * 0.7);
  }
  // side fronds off a spine: every so often a branch leaves it at 60°,
  // sweeping forward, a smaller feather with its own barbs; so a
  // feather branches, as fern frost does, rather than standing alone.
  // (along, across: the point in the spine's frame; len: the spine's
  // length; w: a hairline)
  // Returns x: the crisp ice, y: the fuzz round it, z: how far along the
  // spine it counts as for growing (it grows out once the spine is past
  // its root, a little behind the spine's tip).
  vec3 fronds(float along, float across, float len, float seed, float w) {
    float sp = len * 0.2;
    float ab = abs(across);
    float side = across > 0.0 ? 0.0 : 31.0;
    vec3 best = vec3(0.0, 0.0, along);
    // (a branch points forward, so the point may sit on this one's or the last's)
    float m0 = floor(along / sp);
    for (int o = 0; o <= 1; o++) {
      float m = m0 - float(o);
      vec3 hb = hash32(vec2(m, seed + side));
      // (not every node branches; none at the root or out by the tip)
      if (hb.x < 0.35 || m < 0.5) continue;
      float a0 = (m + 0.25 + 0.5 * hb.y) * sp;
      if (a0 > len * 0.78) continue;
      float da = along - a0;
      float u = da * 0.5 + ab * 0.866;
      float v = ab * 0.5 - da * 0.866;
      float lb = len * mix(0.14, 0.32, hb.z) * (1.0 - a0 / len * 0.6);
      if (u < 0.0 || u > lb + w) continue;
      float tb = u / max(lb, 1e-4);
      float stem = under(w * 0.3, w * 1.2, abs(v)) * under(lb - w * 2.0, lb + w, u);
      float sub = barbs(u, v, lb * 0.3 * (1.0 - tb), len * 0.022, hb.y * 71.0, w)
                * under(lb - w * 2.0, lb + w, u);
      float c = max(stem * mix(0.85, 0.5, tb), sub * 0.55);
      if (c > best.x) best.z = a0 + u / 1.3;
      best.x = max(best.x, c);
      best.y = max(best.y, under(lb * 0.05, lb * 0.22 * (1.0 - tb) + 1e-4, abs(v)) * (1.0 - tb * 0.6));
    }
    return best;
  }
  // one size of feathers: in cells "cell" reference units across, each
  // a spine pointing in from the frame (leaning and bowed its own way)
  // with serrated barbs and fronds off both sides.
  // Returns x: the crisp ice, y: the frost round it, z: the reach at which
  // the crispest hit has grown in (screen heights; large if none).
  vec3 feathers(vec2 p, float cell, float seed) {
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec3 best = vec3(0.0, 0.0, ARRIVE_MAX);
    float w = 1.0 / REF_PX;                 // a hairline: one CSS pixel
    for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(i, j);
      vec3 h = hash32(c + seed);
      if (h.z < 0.25) continue;
      vec2 at = (c + 0.15 + 0.7 * h.xy) * cell;
      vec2 uvc = vec2(at.x / uAspect, at.y) / uScale;
      float root = arrival(uvc);
      float grow = 1.0 + 0.35 * h.y;
      // (only those whose root the frost ever reaches)
      if (root > uReachMax * grow) continue;
      vec2 d = rot(inward(uvc), (h.z - 0.62) * 1.7);
      vec2 rel = p - at;
      float along = dot(rel, d);
      float len = cell * mix(0.7, 1.7, h.x * h.x);
      // (bowed a little, its own way: a frost feather is never ruled straight)
      float across = dot(rel, vec2(-d.y, d.x)) - (h.y - 0.5) * 1.1 * along * along / len;
      float t = along / len;
      if (t < -0.08 || t > 1.1) continue;
      float inSpan = smoothstep(-0.08, 0.02, t) * under(0.95, 1.1, t);
      float ab = abs(across);
      float sw = w * mix(0.8 + cell * 14.0, 0.6, clamp(t, 0.0, 1.0));
      float spine = under(sw * 0.3, sw * 1.3, ab) * inSpan * mix(1.0, 0.55, t);
      float bReach = len * 0.22 * (1.0 - clamp(t, 0.0, 1.0)) * (0.7 + 0.3 * h.y);
      float sp = cell * mix(0.028, 0.06, fract(h.y * 7.3));
      float barb = barbs(along, across, bReach, sp, h.x * 97.0, w) * inSpan;
      vec3 fr = fronds(along, across, len, h.z * 43.0 + seed, w);
      float core = max(max(spine, barb * 0.6), fr.x * 0.8 * inSpan);
      // (the frost reaches this point of it once it has passed the root by
      // as far again: a feather grows out at the pace the frost does)
      float eq = fr.x * 0.8 > max(spine, barb * 0.6) ? fr.z : along;
      float arrive = (root + max(eq, 0.0) / uScale) / grow;
      float fur = noise(p * 230.0 + seed) * noise(p * 61.0 + seed * 1.7);
      float fuzz = under(bReach * 0.2, bReach + 1e-4, ab);
      float halo = (exp(-ab / (cell * 0.035)) * 0.55 + max(fuzz, fr.y) * fur * 0.7) * inSpan * mix(1.0, 0.4, t);
      if (core > best.x) { best.x = core; best.z = arrive; }
      best.y = max(best.y, halo);
    }
    return best;
  }
  // starbursts: frost radiating from where it first took hold, often a
  // frozen droplet, a small matte dome at the centre; seven to eleven
  // serrated, bowed feathers out in all directions, each its own length,
  // the longer branching.
  // Returns x: the crisp ice, y: the frost round it, z: the reach at which
  // the crispest hit has grown in; w: the dome (0..1).
  vec4 starbursts(vec2 p, float cell, float seed) {
    vec2 id = floor(p / cell);
    vec4 best = vec4(0.0, 0.0, ARRIVE_MAX, 0.0);
    float w = 1.0 / REF_PX;
    for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(i, j);
      vec3 h = hash32(c + seed);
      // (fewer, and only the odd small one, the milder the frost)
      if (h.z < mix(0.92, 0.3, uBurst)) continue;
      vec2 at = (c + 0.2 + 0.6 * h.xy) * cell;
      vec2 uvc = vec2(at.x / uAspect, at.y) / uScale;
      float root = arrival(uvc);
      float grow = 1.0 + 0.3 * h.y;
      if (root > uReachMax * grow) continue;
      vec2 rel = p - at;
      float r = length(rel);
      float maxLen = cell * mix(0.65, 1.35, h.x) * mix(0.55, 1.0, uBurst);
      if (r > maxLen * 1.05) continue;
      float nArms = 7.0 + floor(h.y * 5.0);
      float step6 = 6.2831853 / nArms;
      float base = h.x * 6.2831853;
      float th = atan(rel.y, rel.x);
      float sct = (th - base) / step6;
      for (int o = -1; o <= 1; o++) {
        float k = floor(sct + 0.5) + float(o);
        vec3 hk = hash32(vec2(k, h.z * 91.0) + c);
        float ang = base + (k + (hk.x - 0.5) * 0.45) * step6;
        vec2 d = vec2(cos(ang), sin(ang));
        float along = dot(rel, d);
        float len = maxLen * mix(0.4, 1.0, hk.y);
        // (each arm bowed its own way, more toward its tip)
        float across = dot(rel, vec2(-d.y, d.x)) - (hk.z - 0.5) * 1.3 * along * along / len;
        float t = along / len;
        if (t < 0.0 || t > 1.05) continue;
        float inSpan = under(0.92, 1.05, t);
        float ab = abs(across);
        float sw = w * mix(0.8 + cell * 12.0, 0.6, t);
        float spine = under(sw * 0.3, sw * 1.3, ab) * inSpan * mix(1.0, 0.6, t);
        float bReach = len * 0.3 * (1.0 - t * 0.85) * (0.6 + 0.4 * hk.z);
        float barb = barbs(along, across, bReach, cell * mix(0.016, 0.03, hk.z), hk.y * 53.0, w)
                   * inSpan;
        // (the longer arms branch: fronds off them)
        vec3 fr = hk.y > 0.45
          ? fronds(along, across, len, hk.x * 61.0 + k, w) * vec3(inSpan, inSpan, 1.0)
          : vec3(0.0, 0.0, along);
        float fuzz = max(under(bReach * 0.2, bReach + 1e-4, ab), fr.y);
        float fur = noise(p * 260.0 + k) * noise(p * 70.0 + seed);
        float core = max(max(spine, barb * 0.85), fr.x);
        // (grown out from the centre once the frost has passed it, a
        // little faster than the frost itself creeps)
        float eq = fr.x > max(spine, barb * 0.85) ? fr.z : along;
        float arrive = (root + eq / (1.4 * uScale)) / grow;
        if (core > best.x) { best.x = core; best.z = arrive; }
        // (a frond is filled: dense fur between its barbs)
        best.y = max(best.y, (exp(-ab / (cell * 0.03)) * 0.55 + fuzz * (0.35 + fur) * 0.75) * inSpan);
      }
      // the frozen droplet it grew from
      if (h.y > 0.45) {
        float dr = cell * 0.05 * (0.6 + 0.8 * h.x);
        float dome = under(dr * 0.8, dr, r);
        if (dome > best.w) { best.w = dome; best.z = min(best.z, root / grow); }
      }
    }
    return best;
  }
  // lace: small six-armed stars, dendrites packed side by side where the
  // frost is thin and spreading, each with its own tilt and size and tiny
  // branches off its arms. All of them, baked; the screen shows as many
  // as the frost round them is dense.
  float lace(vec2 p, float cell, float seed) {
    vec2 id = floor(p / cell);
    float best = 0.0;
    float w = 1.0 / REF_PX;
    for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(i, j);
      vec3 h = hash32(c + seed);
      // (in clumps: they gather where others have)
      float clump = smoothstep(0.3, 0.7, noise(c * 0.35 + seed));
      if (h.z > 0.85 * (0.6 + 0.9 * clump)) continue;
      vec2 at = (c + 0.2 + 0.6 * h.xy) * cell;
      vec2 rel = p - at;
      float r = length(rel);
      float L = cell * mix(0.28, 0.6, h.x);
      if (r > L) continue;
      float tilt = h.y * 1.0472;
      float th = atan(rel.y, rel.x) - tilt;
      float k = floor(th / 1.0472 + 0.5);
      float ang = tilt + k * 1.0472;
      vec2 d = vec2(cos(ang), sin(ang));
      float along = dot(rel, d);
      float across = dot(rel, vec2(-d.y, d.x));
      // (no two arms alike: each its own length, the odd one stunted;
      // a crystal on glass grows lopsided)
      vec3 ha = hash32(vec2(k, h.z * 57.0) + c);
      float La = L * (ha.x < 0.18 ? 0.25 : 0.45 + 0.55 * ha.y);
      float t = along / La;
      float arm = under(w * 0.6, w * 1.8, abs(across)) * under(0.85, 1.0, t);
      float side = barbs(along, across, La * 0.42 * (1.0 - t * 0.7), L * 0.12, h.x * 31.0 + k, w * 1.4)
                 * under(0.8, 1.0, t);
      // (and filled: a dendrite is a flat plate of ice between its arms
      // near the heart, a fuzz further out)
      float plate = under(L * 0.18, L * 0.32, r);
      float fill = under(La * 0.25, La * 0.45 * (1.0 - t * 0.6) + 1e-4, abs(across)) * under(0.7, 1.0, t)
                 * (0.4 + 0.6 * noise(p * 300.0 + seed));
      // (the sparser the stars round it, the fainter: none alone and bright)
      float star = max(max(arm, side * 0.9), max(plate * 0.85, fill * 0.55));
      best = max(best, star * smoothstep(0.35, 0.95, clump + 0.4 * (1.0 - h.z)));
    }
    return best;
  }

  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y) * uScale;
    // the hoar's edge, ragged at several scales and fixed to the glass:
    // patches along the frame as it starts, lobes as it deepens
    float rough = (noise(p * 3.0) - 0.5) * 0.7 + (noise(p * 9.0 + 4.0) - 0.5) * 0.35
                + (noise(p * 27.0 + 9.0) - 0.5) * 0.15;
    float a = arrival(vUv);
    vec4 burst = starbursts(p, 0.13, 3.0);
    vec3 small = feathers(p + 0.37, 0.045, 17.0);
    float halo = clamp(max(burst.y, small.y * 0.8), 0.0, 1.0);
    // the hoar arrives later where its edge is ragged back, earlier along
    // the crystals: it creeps out along them
    float aHoar = a / max(0.3, 1.0 - rough + halo * 0.4);
    // the crisp ice: the starbursts', or the small feathers' (fainter in a
    // milder frost); and when it arrives
    float sm = small.x * mix(0.35, 0.8, uBurst);
    float crisp = max(burst.x, sm);
    float aIce = burst.x >= sm ? burst.z : small.z;
    if (burst.w > 0.0) aIce = min(aIce, burst.z);
    // (the hoar's grain: sandy, a couple of pixels across, on two turned
    // grids so no grid shows)
    float g1 = noise(rot(p, 0.6) * REF_PX / 2.8);
    float g2 = noise(rot(p, -0.9) * REF_PX / 1.7 + 5.0);
    float g3 = noise(p * REF_PX / 9.0 + 2.0);
    float sand = 0.85 + 0.38 * ((g1 * 0.45 + g2 * 0.3 + g3 * 0.25) - 0.5) * 2.0;
    // (in drifts: the lace's stars gather in patches)
    float drift = smoothstep(0.35, 0.7, noise(p * 7.0 + 11.0) * 0.7 + noise(p * 19.0 + 3.0) * 0.3);
    float lacy = lace(p + 1.3, 0.02, 41.0) * drift;
    oArrive = vec4(pack16(aHoar / ARRIVE_MAX), pack16(aIce / ARRIVE_MAX));
    float hb = burst.w > 0.01 ? 0.6 + 0.4 * burst.w : halo * 0.6;
    oIce = vec4(crisp, lacy, hb, clamp((sand - 0.4) / 0.9, 0.0, 1.0));
  }
`;

const FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky, tBlur;
  // uScale: the screen's height in reference units (REF_PX CSS pixels)
  uniform float uTime, uRain, uFog, uScale, uNight, uUiOn;
  // lightning: how bright the sky outside flashes (0..1); the bolt itself
  // (precipitation/lightning.js), while there is one
  uniform float uFlash, uBolt;
  uniform sampler2D tBolt;
  // the wind across the pane (-1..1, + to the right): runners lean with it
  uniform float uLean;
  // frost (glassFrost.js): how far it has grown; and the sun, where it is
  // (uv, may be off screen) and how strongly it shines on the glass
  uniform float uFrost, uSunGlow;
  // the frost baked as an arrival map (frostPass, FROST_FRAGMENT); uMelt:
  // how hard it is thawing (0..1)
  uniform sampler2D tFrostA, tFrostB;
  uniform float uMelt;
  // (drawn into a smaller image to be scaled up (see GLASS_PX): its colour
  // premultiplied, so the drops' soft edges scale up without a fringe)
  uniform float uPremul;
  // how it grows: 0 a lace of small stars (a mild frost), 1 starbursts
  uniform float uBurst;
  // the frost breathing in and out of the corners (about ±0.15)
  uniform float uBreath;
  uniform vec2 uSunUv;
  uniform sampler2D tUi;
  varying vec2 vUv;
  ${COMMON}
  ${FROST_SHARED}
  const float REF_PX = ${REF_PX.toFixed(1)};

  // the water on the pane, as the shading needs it: its outline as a
  // signed distance (reference units; < 0 inside), its radius, which way
  // and how far across it (n: the unit circle's), how strongly it shows,
  // how soft its edge (seen through mist), and how far it clears the mist
  // round it and the wet edge of a track (kept, but the mist is on the
  // inner face, out of their reach)
  // (fresh: 1 for water just thrown by a hit, still moving; 0 once it lies)
  struct Drop { vec2 n; float sd; float r; float w; float soft; float clear; float edge; float fresh; };
  #define NO_DROP Drop(vec2(0.0), 1e3, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)

  // Two drops that touch merge: water pulls itself into one body, so
  // their outlines are joined with a smooth minimum (a neck of water
  // grows between them as they near, a third of the smaller one's radius
  // ahead), and inside it the lens turns from one to the other. So beads
  // that touch flow together, a runner swallows the beads in its way, and
  // a splash's droplets are drawn back into the drop that threw them.
  void keep(inout Drop b, Drop d) {
    b.clear = max(b.clear, d.clear);
    b.edge = max(b.edge, d.edge);
    if (d.sd > 100.0 || d.w <= 0.001) return;
    if (b.sd > 100.0) {
      b.n = d.n; b.sd = d.sd; b.r = d.r; b.w = d.w; b.soft = d.soft; b.fresh = d.fresh;
      return;
    }
    float k = 0.45 * min(b.r, d.r) + 1e-5;
    // (h: 1 where the one kept so far is the nearer)
    float h = clamp(0.5 + 0.5 * (d.sd - b.sd) / k, 0.0, 1.0);
    b.sd = mix(d.sd, b.sd, h) - k * h * (1.0 - h);
    b.n = mix(d.n, b.n, h);
    b.r = mix(d.r, b.r, h);
    b.w = mix(d.w, b.w, h);
    b.soft = mix(d.soft, b.soft, h);
    b.fresh = mix(d.fresh, b.fresh, h);
  }

  // one layer of beads in cells "cell" reference units across: each cell
  // may hold one, which lands at a random moment, sits and evaporates.
  // splash (0..1): how often a landing throws droplets
  Drop beads(vec2 p, float cell, float rate, float density, float seed, float soft, float splash) {
    Drop o = NO_DROP;
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec3 r = hash32(id + seed);
    vec3 r2 = hash32(id + seed + 17.31);
    float cyc = uTime * rate + r.z * 9.0;
    float life = fract(cyc);
    vec3 rc = hash32(id + seed + floor(cyc) * 3.17);
    // (not there this time round, however wet the patch: below)
    if (rc.x > density * 1.5) return o;
    // seconds since it landed
    float age = life / rate;
    vec2 c = (rc.yz - 0.5) * 0.5;
    // (sizes spread wide: a few big for many small)
    float rad0 = mix(0.07, 0.3, pow(r2.x, 2.5));
    // (most of the glass is far from any bead: a pixel beyond the furthest
    // this one reaches (landing wide, lobed, fuller below, with its soft
    // edge and the neck by which it merges with another) or its splash
    // can't touch, so the rest is skipped. The same picture, for a
    // fraction of the work)
    float most = rad0 * 1.8 + 2.0 / (REF_PX * cell);
    if (splash > 0.0 && age < 0.4) most = max(most, rad0 * 3.6 + 2.0 / (REF_PX * cell));
    if (length(f - c) > most) return o;
    // (in patches: where the spray happened to land, wetter; between,
    // drier glass. Never an even grid of dots)
    float patchy = noise(p * 2.3 + seed * 0.37) * 0.75 + noise(p * 9.0 + seed) * 0.5;
    if (rc.x > density * mix(0.25, 1.5, clamp(patchy, 0.0, 1.0))) return o;
    // it lands flattened and wide, and pulls itself round within a fifth
    // of a second, wobbling as it settles
    float settle = smoothstep(0.0, 0.2, age);
    float rad = rad0 * smoothstep(0.0, 0.02, age) * (1.0 - life * 0.6)
              * (1.0 + (0.3 + 0.08 * sin(age * 45.0)) * (1.0 - settle));
    vec2 d = f - c;
    // (sitting on vertical glass: a flatter top, fuller below, never round)
    d.y *= d.y > 0.0 ? 1.12 : 0.94;
    float a = atan(d.y, d.x);
    rad *= 1.0 + 0.08 * sin(a * 2.0 + r2.z * 6.3) + 0.05 * sin(a * 3.0 + r.x * 6.3);
    float dist = length(d);
    float fade = smoothstep(1.0, 0.85, life);
    o.sd = (dist - rad) * cell;
    o.r = rad * cell;
    o.n = d / max(rad, 1e-4);
    o.w = fade;
    // (seen through mist, its outline blurs)
    o.soft = soft * rad * cell * 0.16;
    o.clear = smoothstep(rad * 2.0, rad * 1.15, dist) * fade;
    // the splash: a crown of tiny droplets flung out round it as it hits,
    // drawn back in and swallowed within about a third of a second (each
    // merges into it: keep() grows the neck), sagging a little as they go
    if (splash > 0.0 && age < 0.4) {
      float pull = smoothstep(0.02, 0.38, age);
      for (int i = 0; i < 6; i++) {
        vec3 hs = hash32(id + seed + float(i) * 7.13 + floor(cyc) * 1.7);
        if (hs.z > splash) continue;
        float ang = (float(i) + hs.x * 0.8) * 1.0472;
        float reach = rad0 * mix(1.5, 2.4, hs.y) * mix(1.0, 0.5, pull);
        vec2 sc = c + vec2(cos(ang), sin(ang) * 0.85 - 0.3 * pull * hs.y) * reach;
        // (kept inside the cell, or it would be cut off at its edge)
        sc = clamp(sc, vec2(-0.44), vec2(0.44));
        float sr = rad0 * mix(0.1, 0.24, hs.z) * (1.0 - 0.8 * pull);
        vec2 ds = f - sc;
        Drop sp = NO_DROP;
        sp.sd = (length(ds) - sr) * cell;
        sp.r = sr * cell;
        sp.n = ds / max(sr, 1e-4);
        sp.w = fade;
        sp.soft = o.soft;
        keep(o, sp);
      }
    }
    return o;
  }

  // Impacts: raindrops hitting the pane, many a second in a downpour.
  // Each hit spreads flat and wide for an instant and throws a crown of
  // droplets out round it (sprayed downwind), then within half a second
  // pulls itself round and draws them back in (keep() merges them), and the
  // new bead fades into the film of beads already there. Cells "cell"
  // reference units across, each hit "rate" times a second at most;
  // density: the share of hits that land.
  Drop impacts(vec2 p, float cell, float rate, float density, float seed, float soft) {
    Drop o = NO_DROP;
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec3 r = hash32(id + seed);
    float cyc = uTime * rate + r.z * 7.0;
    vec3 rc = hash32(id + seed + floor(cyc) * 5.31);
    if (rc.x > density) return o;
    // seconds since this one hit
    float age = fract(cyc) / rate;
    if (age > 1.0) return o;
    vec2 c = (rc.yz - 0.5) * 0.3;
    float rad0 = mix(0.1, 0.15, rc.z);
    // flat and wide as it hits, round by ~0.15 s (a wobble as it settles);
    // then it thins out into the film over the next half second
    float settle = smoothstep(0.0, 0.15, age);
    float rad = rad0 * (1.0 + (0.45 + 0.1 * sin(age * 60.0)) * (1.0 - settle));
    float fade = 1.0 - smoothstep(0.55, 1.0, age);
    vec2 d = f - c;
    d.y *= mix(1.25, 1.0, settle) * (d.y > 0.0 ? 1.1 : 0.95);
    float dist = length(d);
    o.sd = (dist - rad) * cell;
    o.r = rad * cell;
    o.n = d / rad;
    o.w = fade;
    o.soft = soft * rad * cell * 0.16;
    o.fresh = 1.0 - smoothstep(0.0, 0.18, age);
    // the crown: flung out in the first instants, left lying as beads;
    // sprayed downwind (the wind across the pane) and sagging as they go
    float out1 = smoothstep(0.0, 0.04, age);
    float pull = smoothstep(0.12, 0.6, age);
    // the instant of the hit: a thin, broken ring of water thrown out
    // round it (the crown's rim, seen flat on), spreading and gone in a
    // fifth of a second, the droplets left where it broke up
    if (age < 0.22) {
      float k = age / 0.22;
      float R = rad0 * mix(1.1, 3.0, sqrt(k));
      float th = rad0 * 0.22 * (1.0 - k * 0.7);
      float ang = atan(d.y, d.x);
      float broken = sin(ang * 7.0 + r.x * 20.0) + 0.6 * sin(ang * 11.0 + r.y * 9.0);
      if (broken > -0.5) {
        Drop ring = NO_DROP;
        ring.sd = (abs(dist - R) - th) * cell;
        ring.r = max(th, 1e-3) * cell * 2.0;
        ring.n = (d / max(dist, 1e-4)) * clamp((dist - R) / max(th, 1e-4), -1.0, 1.0);
        ring.w = 1.0 - k * k;
        ring.soft = o.soft;
        ring.fresh = 1.0 - k * k;
        keep(o, ring);
      }
    }
    vec2 wind = vec2(clamp(uLean, -1.0, 1.0) * 0.35, 0.0);
    for (int i = 0; i < 7; i++) {
      vec3 hs = hash32(id + seed + float(i) * 3.71 + floor(cyc) * 2.3);
      if (hs.z < 0.2) continue;
      float ang = (float(i) + hs.x * 0.7) * 0.8976;
      vec2 dir = normalize(vec2(cos(ang), sin(ang)) + wind + 1e-5);
      // (most stay where they land, as beads: only the nearest are drawn back)
      float reach = rad0 * mix(2.2, 4.2, hs.y) * out1 * mix(1.0, 0.7, pull * (1.0 - hs.y));
      vec2 sc = c + dir * reach - vec2(0.0, 0.05 * pull * hs.y);
      // (kept inside the cell)
      sc = clamp(sc, vec2(-0.45), vec2(0.45));
      float sr = rad0 * mix(0.28, 0.45, hs.z) * (1.0 - 0.3 * pull);
      vec2 ds = f - sc;
      Drop sp = NO_DROP;
      sp.sd = (length(ds) - sr) * cell;
      sp.r = sr * cell;
      sp.n = ds / max(sr, 1e-4);
      sp.w = fade;
      sp.soft = o.soft;
      sp.fresh = 1.0 - smoothstep(0.04, 0.35, age);
      keep(o, sp);
    }
    return o;
  }

  // drops running down columns w wide and hgt tall (reference units): in
  // some, a drop that slides down its cell in jerks, a thin wet streak
  // behind it and a trail of droplets left in it. density: how many
  // columns have one
  Drop runners(vec2 p, float w, float hgt, float seed, float soft, float density) {
    Drop o = NO_DROP;
    vec2 g = vec2(p.x / w, p.y / hgt);
    vec2 id = floor(g);
    vec2 f = fract(g);
    vec3 r = hash32(id + seed);
    if (r.x > density) return o;
    // stop-start: the speed varies with a wobble that never runs backward
    // (faster the more water there is to feed it)
    float speed = mix(0.06, 0.16, r.y) * (0.7 + 0.8 * uRain);
    float ph = uTime * speed + r.z * 5.0;
    float ph2 = ph - 0.045 * sin(ph * 14.0 + r.x * 30.0);
    float y = 1.0 - fract(ph2);
    float aspect = hgt / w;
    // its path wanders a little as it meets dry glass
    // (a wind across the pane pushes it aside as it runs: it leans,
    // further the further it has come down)
    float lean = clamp(uLean, -1.0, 1.0) * 0.17;
    float pathX = 0.5 + 0.12 * sin(f.y * 9.0 + r.y * 40.0) * (0.4 + r.z) - lean * (2.0 * f.y - 1.0);
    float x = 0.5 + 0.12 * sin(y * 9.0 + r.y * 40.0) * (0.4 + r.z) - lean * (2.0 * y - 1.0);
    float rad = mix(0.13, 0.3, r.y * r.y);
    vec2 d = vec2(f.x - x, (f.y - y) * aspect);
    // (a round head below; above, it draws out where it pulls free)
    d.y *= d.y > 0.0 ? 0.62 : 1.08;
    d.x *= 1.0 + 0.25 * smoothstep(0.0, -rad, d.y);   // flatter, wider foot
    float dist = length(d);
    float alive = smoothstep(0.98, 0.9, y) * smoothstep(0.0, 0.05, y);
    o.sd = (dist - rad) * w;
    o.r = rad * w;
    o.n = d / rad;
    o.w = alive;
    o.soft = soft * rad * w * 0.16;
    o.clear = smoothstep(rad * 1.8, rad * 1.05, dist) * alive;
    float above = f.y - y;
    float back = smoothstep(1.0 - y, 0.0, above);
    float off = abs(f.x - pathX);
    float track = smoothstep(rad * 1.25, rad * 0.95, off) * step(0.0, above);
    o.clear = max(o.clear, track * back * alive);
    o.edge = smoothstep(rad * 0.18, 0.0, abs(off - rad * 1.12)) * step(0.0, above) * back * alive;
    // the wet streak it leaves: a thin film down its track, a long, narrow
    // lens (curved across, flat along), thinning and drying further back,
    // joined to the head (keep() merges them)
    // (and drying out before its cell ends: never cut off)
    float dry = smoothstep(0.0, 0.55, back);
    float filmW = rad * 0.28 * dry * smoothstep(0.0, 0.04, above);
    if (above > 0.0 && filmW > 0.01) {
      Drop fm = NO_DROP;
      fm.sd = (off - filmW) * w;
      fm.r = filmW * w;
      fm.n = vec2((f.x - pathX) / filmW, 0.0);
      // (a sheen, far fainter than a drop)
      fm.w = alive * 0.32 * dry;
      fm.soft = o.soft;
      keep(o, fm);
    }
    // beaded with droplets left behind, smaller further back
    float n = aspect * 3.0;
    float ty = fract(f.y * n);
    vec3 tr = hash32(vec2(id.x, floor(f.y * n)) + seed);
    vec2 td = vec2(f.x - pathX + (tr.x - 0.5) * rad * 0.6, (ty - 0.5) * aspect / n);
    float trad = rad * mix(0.18, 0.42, tr.y) * back * step(0.35, tr.z);
    if (above > 0.0 && trad > 0.005) {
      Drop t = NO_DROP;
      t.sd = (length(td) - trad) * w;
      t.r = trad * w;
      t.n = td / trad;
      t.w = alive;
      t.soft = o.soft;
      keep(o, t);
    }
    return o;
  }


  void main() {
    // in reference units: drops keep their size in CSS pixels whatever the
    // screen, so a bigger window holds more of them
    vec2 p = vec2(vUv.x * uAspect, vUv.y) * uScale;
    // the header (city, temperature) sits over the top of the screen: fewer,
    // smaller drops and lighter mist there, so it reads cleanly
    float header = smoothstep(0.55, 0.72, vUv.y);
    // and where the page's cards and headings are (soft-edged, see setUi)
    float ui = uUiOn > 0.5 ? texture2D(tUi, vUv).r : 0.0;

    // ---- the mist on the inner face: the world behind softened, paler and
    // greyer, uneven (thicker low down, in patches, with a fine grain).
    // (light fog is a faint veil; only near-saturated air turns it milky)
    float f = uFog * uFog * (3.0 - 2.0 * uFog);
    float patchy = 0.75 + 0.5 * noise(p * 3.0 + 7.0) - 0.15 * vUv.y;
    float grain = 0.9 + 0.2 * noise(p * 140.0);
    float mist = clamp(f * patchy * grain, 0.0, 1.0) * (1.0 - 0.35 * header);
    vec3 soft = texture2D(tBlur, vUv).rgb;
    float l = dot(soft, vec3(0.2126, 0.7152, 0.0722));
    vec3 above = texture2D(tBlur, vec2(0.5, 0.92)).rgb;
    // (the mist's droplets scatter the bright sky above into it; at night
    // it keeps a little of its own glow rather than going murky)
    vec3 milk = vec3(l) * 1.08 + above * 0.22 + 0.03 * (1.0 - uNight);
    milk = mix(milk, vec3(l) * vec3(0.85, 0.92, 1.08) + 0.006, uNight);
    vec3 fogCol = mix(soft, milk, 0.35 + 0.45 * f);
    // the night city's lights glow through the mist as soft discs (only
    // where there is mist to show them: elsewhere the loop is skipped)
    if (uNight > 0.01 && mist > 0.02) {
      fogCol += cityLights(vUv, 1.0) * uNight * mix(0.4, 0.22, f);
    }
    // a flash outside lights the mist from behind: it glows, cool white
    fogCol += vec3(0.8, 0.85, 1.0) * uFlash * 0.35 * (0.4 + 0.6 * f);
    // and the bolt itself, scattered by the mist into a soft glowing band
    // along it (a few wide taps of its half-resolution copy)
    if (uBolt > 0.5 && mist > 0.02) {
      vec3 bg = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        float a = float(i) * 1.0472 + 0.5;
        vec2 o = vec2(cos(a) / uAspect, sin(a));
        bg += texture2D(tBolt, vUv + o * 0.012).rgb + texture2D(tBolt, vUv + o * 0.03).rgb * 0.6;
      }
      fogCol += bg / 9.6 * (0.5 + 1.2 * f);
    }
    float fogA = mist * 0.95;

    // ---- the rain on the outer face, behind the mist
    Drop best = NO_DROP;
    if (uRain > 0.01) {
      Drop b;
      // the runners first: as one slides down it gathers up the beads in
      // its way, so its track is swept clean (but for its own streak and
      // droplets). In heavy rain a third, finer set: a window in a
      // downpour runs with them
      float dens = 0.15 + uRain * 0.6;
      float heavy = smoothstep(0.5, 0.9, uRain);
      Drop run = runners(p, 0.06, 0.36, 3.0, mist, dens);
      Drop run2 = runners(p + vec2(0.031, 0.17), 0.075, 0.48, 11.0, mist, dens);
      Drop run3 = runners(p + vec2(0.017, 0.41), 0.045, 0.3, 19.0, mist, heavy * 0.45);
      // (fainter over the header and the page's text, never gone)
      float keepRun = (1.0 - 0.6 * header) * (1.0 - 0.75 * ui);
      run.w *= keepRun;
      run2.w *= keepRun;
      run3.w *= keepRun;
      float swept = 1.0 - smoothstep(0.35, 0.85, max(max(run.clear, run2.clear), run3.clear));
      // many small, fewer large: four sizes, the large ones rarest; the
      // harder it rains, the more often they land, the bigger ones with a
      // splash (faded, not thinned, behind text: never cut in half)
      float pace = 0.6 + 0.8 * uRain;
      float spl = 0.3 + 0.6 * uRain;
      b = beads(p, 0.009, 0.09 * pace, 0.35 + uRain * 0.6, 23.0, mist, 0.0);
      b.w *= (1.0 - 0.4 * ui) * swept; keep(best, b);
      b = beads(p, 0.018, 0.07 * pace, 0.2 + uRain * 0.7, 31.0, mist, 0.0);
      b.w *= (1.0 - 0.6 * ui) * swept; keep(best, b);
      b = beads(p, 0.034, 0.05 * pace, uRain * 0.7, 7.0, mist, spl * 0.6);
      b.w *= (1.0 - 0.85 * ui) * swept; keep(best, b);
      b = beads(p, 0.07, 0.03 * pace, uRain * 0.45 * (1.0 - 0.75 * header), 1.0, mist, spl);
      b.w *= (1.0 - 0.9 * ui) * swept; keep(best, b);
      // and the rain hitting it: dozens of splashes a second in a
      // downpour, a few in a shower (fewer over the text)
      b = impacts(p, 0.09, 0.8, smoothstep(0.1, 0.9, uRain) * 0.6, 53.0, mist);
      b.w *= (1.0 - 0.7 * ui) * (1.0 - 0.5 * header); keep(best, b);
      keep(best, run);
      keep(best, run2);
      keep(best, run3);
    }

    // ---- the drops: lenses onto the sharp world outside, lit from behind
    vec3 dropCol = vec3(0.0);
    // (its outline antialiased over about a pixel, softer through mist)
    float pxA = 0.7 / REF_PX + best.soft;
    float a = best.sd < 100.0 ? smoothstep(pxA, -pxA, best.sd) * best.w : 0.0;
    float dropPx = best.r * REF_PX;
    if (a > 0.003) {
      // (where across the merged body: toward its edge as its outline
      // nears, so a neck between two drops shades as an edge too)
      vec2 n = normalize(best.n + 1e-5) * clamp(1.0 + best.sd / max(best.r, 1e-5), 0.0, 1.0);
      float r = min(length(n), 1.0);
      float z = sqrt(max(0.0, 1.0 - r * r));
      vec3 sky = texture2D(tSky, vec2(0.5, 0.95)).rgb;
      // a lens gathers light from all round it, not just straight behind:
      // the softened surroundings, so a drop never goes darker than the
      // glass round it (at night that light is most of what makes it read
      // as water, not ink)
      vec3 around = soft;
      vec3 lit = max(sky, around * mix(1.0, 1.6, uNight));
      // a lightning flash outside: every drop lights up at once, the sky
      // it gathers suddenly bright
      vec3 flashL = vec3(0.8, 0.85, 1.0) * uFlash;
      lit += flashL * 1.4;
      // a fisheye onto the world outside, flipped: a bead of water on the
      // pane is a strong, short lens, so it holds a tiny, sharp, upside-down
      // picture of the whole scene: straight through at its centre, ever
      // further off toward its rim (the slope steepening, the light bent
      // harder), the ground and the hills at its top, the sky at its
      // bottom. (r / z: the tangent of the surface's slope; the bend grows
      // with it, so the rim sweeps far across the view.) Its colours part a
      // little at the rim, as a lens's do.
      vec2 dirN = r > 1e-4 ? n / r : vec2(0.0);
      float reach = 0.13 * r / max(z, 0.28);
      vec2 toUv = vec2(1.0 / uAspect, 1.0);
      // (past the screen's edge, mirrored back: the world goes on)
      vec2 uvG = vUv - dirN * reach * toUv;
      uvG = 1.0 - abs(1.0 - abs(uvG));
      vec2 uvR = 1.0 - abs(1.0 - abs(vUv - dirN * reach * 0.965 * toUv));
      vec2 uvB = 1.0 - abs(1.0 - abs(vUv - dirN * reach * 1.04 * toUv));
      vec2 uv = clamp(uvG, 0.002, 0.998);
      vec3 seen = vec3(texture2D(tSky, clamp(uvR, 0.002, 0.998)).r,
                       texture2D(tSky, uv).g,
                       texture2D(tSky, clamp(uvB, 0.002, 0.998)).b);
      // (and the city's lights outside, as sharp points through the lens,
      // cooler at night: the eye reads a lit window against the dark)
      if (uNight > 0.01) {
        seen *= mix(vec3(1.0), vec3(0.78, 0.88, 1.1), uNight);
        seen += cityLights(uv, 0.0) * uNight * 1.4;
      }
      // the bolt, through the lens: a tiny, sharp, upside-down copy in
      // every drop that looks its way (the drop sees a wide view, so most
      // hold it somewhere, near their rim if not at their middle)
      if (uBolt > 0.5) seen += texture2D(tBolt, uv).rgb * 1.6;
      if (dropPx < 2.5) {
        // too small to see into: a faint lighter speck
        dropCol = mix(around, lit, 0.3) * 1.1 + 0.004 + 0.018 * uNight;
        // (a droplet still flying off a splash: a speck that flashes)
        dropCol += (texture2D(tBlur, vec2(vUv.x, 0.88)).rgb + flashL) * 0.9 * best.fresh;
        a *= mix(0.55, 0.9, best.fresh);
      } else {
        dropCol = mix(seen, around * 1.15, 0.12 + 0.2 * uNight) * 1.06;
        // the sides: light bends out of view there, less at the top (lit
        // through from the sky above) and not at all along the bottom,
        // where the light focused through it makes a bright edge
        float edge = smoothstep(0.72, 1.0, r);
        float side = mix(0.25, 1.0, smoothstep(0.4, -0.3, n.y)) * smoothstep(-0.95, -0.55, n.y);
        dropCol *= 1.0 - mix(0.5, 0.32, uNight) * edge * side;
        // the contact line: a hairline where the water wets the glass, all
        // round, that says it sits on the pane (about a pixel wide)
        float px1 = 1.0 / max(dropPx, 1.0);
        float contact = smoothstep(1.0 - 2.2 * px1, 1.0 - 0.6 * px1, r);
        dropCol *= 1.0 - 0.35 * contact * (1.0 - smoothstep(-0.5, -0.9, n.y));
        // the bright sky outside, focused through it: a lip along the
        // bottom and a soft crescent low inside
        float lip = smoothstep(0.8, 0.98, r) * smoothstep(-0.45, -0.9, n.y);
        dropCol += lit * mix(0.55, 0.9, uNight) * lip;
        float cres = smoothstep(0.35, 0.8, r) * smoothstep(-0.15, -0.75, n.y) * (1.0 - edge);
        dropCol += lit * mix(0.28, 0.45, uNight) * cres;
        // the room's light, faintly, off its near face: a dim small glint
        // (we look at it from behind, so no bright sun-side sparkle)
        float pin = smoothstep(0.12, 0.03, length(n - vec2(-0.25, 0.5)));
        dropCol += (lit * 0.25 + 0.05) * pin;
        // at night the room behind us is the brightest thing about: its
        // lamp catches each drop's curved near face, a thin warm rim
        // (strongest up toward the light) and a brighter glint, so rain
        // on a dark window still reads as water
        vec3 room = vec3(0.075, 0.068, 0.058) * uNight;
        float rimN = smoothstep(0.62, 0.93, r) * (1.0 - smoothstep(0.97, 1.0, r))
                   * (0.45 + 0.55 * smoothstep(-0.4, 0.7, n.y - 0.3 * n.x));
        dropCol += room * (rimN * 1.1 + pin * 3.0);
        // and a flash outside lights the whole lens
        dropCol += flashL * (0.35 + 0.6 * cres + 0.8 * lip);
        // a splash, while its water still moves: the ring's thin sheet and
        // the flung droplets are steep, sharply curved surfaces, so each
        // catches the bright sky above as a tight specular point or arc,
        // the brightest thing on the pane for a moment, on the side
        // facing up; it goes as the water settles into beads.
        if (best.fresh > 0.01) {
          vec3 N = normalize(vec3(n, max(z, 0.05)));
          vec3 L = normalize(vec3(-0.15, 0.75, 0.65));
          float spec = pow(max(dot(N, L), 0.0), 48.0);
          // (Fresnel: off its steep sides it mirrors more)
          float fres = 0.04 + 0.96 * pow(1.0 - z, 5.0);
          // (the light it mirrors is the sky that facet faces: the patch
          // above and to its side, so it takes that sky's colour, the
          // blue overhead, a sunset's orange low down, a storm's grey)
          vec2 skyUv = vec2(clamp(vUv.x + N.x * 0.35, 0.02, 0.98),
                            mix(0.62, 0.97, smoothstep(-0.3, 0.9, N.y)));
          vec3 skyL = texture2D(tBlur, skyUv).rgb + flashL;
          dropCol += skyL * best.fresh * (spec * 2.2 + fres * 0.5 * smoothstep(-0.2, 0.6, n.y));
        }
      }
      dropCol = max(dropCol, vec3(0.0));
    }

    // ---- outer drops over the world, the inner mist over both. Heavy mist
    // would hide the drops altogether; over a drop it veils by at most
    // ~30%, as a camera focused on the drops sees them: still clearly
    // there, a little softened and paled (premultiplied).
    float veil = mix(fogA, min(fogA, 0.3), a);
    vec3 col = fogCol * veil + dropCol * a * (1.0 - veil);
    float alpha = 1.0 - (1.0 - veil) * (1.0 - a);

    // ---- frost, on the glass in front of it all. Ice scatters the light
    // through it: the mist a pale veil over the softened world, milkier
    // the denser it is; the crisp ice brighter, most where the mist round
    // it is thin. Lit as relief: its density rises toward the light (the
    // sun, or the sky above) and falls away from it, so a feather reads as
    // a ridge of ice standing in the frost, not a line drawn over it.
    // Glowing warm round the sun; the city's lights blurred through it at
    // night; kept light over the page's text.
    if (uFrost > 0.005) {
      // (baked once: frostPass. Here only uncovered as far as it reaches)
      vec4 fa4 = texture2D(tFrostA, vUv);
      vec4 fb4 = texture2D(tFrostB, vUv);
      float aHoar = (fa4.r + fa4.g / 255.0) * ARRIVE_MAX;
      float aIce = (fa4.b + fa4.a / 255.0) * ARRIVE_MAX;
      float haloD = fb4.b;
      float halo = haloD >= 0.6 ? 1.0 : haloD / 0.6;
      float drop = haloD >= 0.6 ? (haloD - 0.6) / 0.4 : 0.0;
      float sand = 0.4 + fb4.a * 0.9;
      // how far it reaches here: as far as the cold has grown it, held
      // back near the sun (the light warms the glass), and breathing: it
      // swells out of the corners and draws back, slowly, as a pane does
      // when someone breathes on it from inside
      float toSunF = length((vUv - uSunUv) * vec2(uAspect, 1.0));
      float reach = mix(0.03, 0.42, uFrost) * min(uAspect, 1.0)
                  * (1.0 - 0.6 * uSunGlow * exp(-toSunF * 2.2))
                  * (1.0 + uBreath * cornerness(vUv));
      reach = max(reach, 1e-3);
      // (in reaches: < 0 inside)
      float front = aHoar / reach - 1.0;
      float grow = clamp(-front * 1.4 + 0.25, 0.0, 1.0);
      float cover = 1.0 - smoothstep(-0.12, 0.08, front);
      // the hoar: gathered along the crystals with clear pockets between
      // them, a dense crust by the frame
      float pockets = mix(0.3, 1.25, smoothstep(0.0, 0.6, halo + smoothstep(0.55, 0.95, grow)));
      float mist = cover * (0.12 + 0.55 * grow) * pockets * sand;
      mist += cover * smoothstep(0.65, 1.0, grow) * 0.22 * sand;
      // the lace: packed in the band just inside the front (in extreme
      // cold), or through it all, densest by the frame (a mild frost);
      // fading in as the frost round its stars thickens
      float band = (1.0 - smoothstep(0.45, 0.95, grow)) * smoothstep(-0.02, 0.3, -front) * 1.3;
      float spread = smoothstep(-0.02, 0.35, -front) * (0.75 + 0.5 * grow);
      float laceAt = mix(spread, band, uBurst);
      float lacy = fb4.g * smoothstep(0.1, 0.55, laceAt);
      mist = max(mist, cover * laceAt * fb4.g * 0.3);
      mist = max(mist, lacy * 0.6 * mix(1.0, 1.0 - smoothstep(0.9, 1.0, grow + 0.1), uBurst));
      // the crystals: uncovered as the frost passes them, the tips
      // tapering in; sunk into the crust by the frame
      float shown = smoothstep(0.0, 0.03, reach - aIce);
      float crispF = fb4.r * shown * smoothstep(0.0, 0.25, grow + 0.15);
      crispF = max(crispF, lacy * mix(0.6, 0.5, uBurst));
      crispF *= (1.0 - smoothstep(0.75, 1.0, grow)) * 0.55 + 0.45;
      drop *= shown;
      // thawing, the fine hoar goes first, to a wet, clearer film; the
      // feathers, thicker ice, linger as glassy lines a little longer
      float dense = clamp(mist + drop * 0.6, 0.0, 1.0) * (1.0 - 0.55 * uMelt);
      float crisp = crispF * (1.0 - 0.2 * uMelt);
      vec3 fr = vec3(dense, crisp, drop);
      float fa = clamp(dense * 0.85 + crisp * 0.45, 0.0, 0.92) * (1.0 - 0.7 * ui);
      // relief: the slope of the ice toward the light (a frozen droplet a
      // dome: it shades as one). Taken before the per-pixel branch: screen
      // derivatives inside one are undefined, and break into blocks on GPUs
      float hgt = dense + crisp * 0.6 + fr.z * 0.9;
      vec2 slope = vec2(dFdx(hgt), dFdy(hgt));
      if (fa > 0.002) {
        vec3 skyHi = texture2D(tBlur, vec2(0.5, 0.92)).rgb;
        vec3 milky = vec3(l) * 1.12 + skyHi * 0.28 + 0.012;
        vec3 ice = mix(soft, milky, smoothstep(0.0, 0.7, dense) * 0.8 + 0.15);
        // (ice in shade is cool, a faint blue)
        ice *= vec3(0.95, 0.98, 1.04);
        ice = mix(ice, ice * vec3(0.86, 0.94, 1.1) + 0.004, uNight * 0.7);
        vec2 toLight = uSunGlow > 0.05
          ? normalize((uSunUv - vUv) * vec2(uAspect, 1.0) + vec2(0.0, 1e-4))
          : vec2(-0.35, 0.94);
        float relief = clamp(dot(slope, toLight) * 6.0, -1.0, 1.0);
        vec3 lit = max(skyHi, soft) * 0.55 + 0.02;
        ice += lit * relief * 0.18 * (0.4 + 0.6 * dense);
        // (the crisp ice, brighter where the mist round it is thin)
        ice += lit * crisp * mix(0.8, 0.35, dense);
        float toSun = length((vUv - uSunUv) * vec2(uAspect, 1.0));
        ice += vec3(1.0, 0.82, 0.6) * uSunGlow * exp(-toSun * 3.0) * (0.3 * dense + 0.6 * crisp) * 0.6;
        if (uNight > 0.01) {
          ice += cityLights(vUv, 1.0) * uNight * (0.25 * dense + 0.35 * crisp);
          // the room's own light on it: frost on a window at night is lit
          // from indoors, a pale glow against the dark outside, its
          // feathers catching it most
          ice += vec3(0.075, 0.072, 0.068) * uNight * (dense * 0.9 + crisp * 1.4);
        }
        // the frozen droplets: matte, frosted beads, as pale as the
        // thickest ice, lit on the side toward the light like a dome
        vec3 bead = max(milky, ice) * 1.08 + lit * (0.22 + 0.35 * max(relief, 0.0)) + 0.01;
        ice = mix(ice, bead, fr.z * 0.85);
        // (melting ice turns to water: it clears toward the world behind,
        // its edges catching a wet sheen from the light)
        ice = mix(ice, soft * 0.92 + lit * (0.12 + 0.3 * max(relief, 0.0)), uMelt * 0.5);
        // (the odd facet catching the light: a glint, on the crisp ice)
        vec3 h = hash32(floor(p * REF_PX / 3.0));
        ice += step(0.993, h.x) * crisp * (0.3 + 0.4 * h.y) * (0.4 + uSunGlow);
        ice = max(ice, vec3(0.0));
        col = ice * fa + col * (1.0 - fa);
        alpha = fa + alpha * (1.0 - fa);
      }
    }
    if (alpha < 0.003) discard;
    gl_FragColor = uPremul > 0.5 ? vec4(col, alpha) : vec4(col / alpha, alpha);
  }
`;

const COPY_FRAGMENT = /* glsl */`
  uniform sampler2D tGlass;
  varying vec2 vUv;
  void main() { gl_FragColor = texture2D(tGlass, vUv); }
`;

// The glass's drops and mist are drawn at no more than this many pixels
// per CSS pixel, then scaled up: on a phone's dense screen (2 device
// pixels or more to each CSS pixel) that is under half the pixels, and the
// drops, lenses a few CSS pixels across, look the same. The frost is drawn
// at the screen's own resolution: its crystals are hairlines.
export const GLASS_PX = 1.25;
// (on a phone or tablet, one: as sharp as a plain desktop screen has it,
// for about a third less work)
export const GLASS_PX_MOBILE = 1;

export default function createGlass({ mobile = false } = {}) {
  const glassPx = mobile ? GLASS_PX_MOBILE : GLASS_PX;
  const blurTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const blur = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: { tSky: { value: null }, uTexel: { value: new Vector2(1, 1) } },
  });
  const mat = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: NormalBlending,
    extensions: { derivatives: true },
    uniforms: {
      tSky: { value: null },
      tBlur: { value: blurTarget.texture },
      uTime: { value: 0 },
      uRain: { value: 0 },
      uFog: { value: 0 },
      uFrost: { value: 0 },
      uBurst: { value: 0.5 },
      uSunGlow: { value: 0 },
      uSunUv: { value: new Vector2(2, 2) },
      uAspect: { value: 1 },
      uScale: { value: 1 },
      uNight: { value: 0 },
      uFlash: { value: 0 },
      uBolt: { value: 0 },
      tBolt: { value: null },
      uLean: { value: 0 },
      tFrostA: { value: null },
      tFrostB: { value: null },
      uBreath: { value: 0 },
      uMelt: { value: 0 },
      tUi: { value: null },
      uUiOn: { value: 0 },
      uPremul: { value: 0 },
    },
  });
  // the smaller image, and the pass that lays it on the screen
  const lowTarget = new WebGLRenderTarget(1, 1, {
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const copy = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: COPY_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: { tGlass: { value: lowTarget.texture } },
  });
  // the frost, baked at the screen's own resolution (its crystals are
  // hairlines), when the screen or the kind of frost changes: two 8-bit
  // targets drawn at once (the arrivals packed in 16 bits), read exactly
  const frostTarget = new WebGLRenderTarget(1, 1, {
    count: 2,
    format: RGBAFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  [mat.uniforms.tFrostA.value, mat.uniforms.tFrostB.value] = frostTarget.textures;
  const mu = mat.uniforms;
  const frostPass = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FROST_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: {
      uAspect: mu.uAspect,
      uScale: mu.uScale,
      uBurst: { value: 0.5 },
      uReachMax: { value: 0.5 },
    },
  });
  // (what the frost texture was last drawn for)
  const drawn = { burst: -1, w: 0, h: 0 };
  const size = new Vector2();
  const clearColor = new Color();
  const quad = new Mesh(new PlaneGeometry(2, 2), mat);
  // the page's text areas, drawn small and soft into a canvas (setUi)
  const uiCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const uiTexture = uiCanvas ? new CanvasTexture(uiCanvas) : null;
  if (uiTexture) {
    uiTexture.minFilter = LinearFilter;
    uiTexture.generateMipmaps = false;
    mat.uniforms.tUi.value = uiTexture;
  }
  const scene = new Scene();
  scene.add(quad);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    // the text-area mask, shared with the print styles (post/shaders.js)
    uiTexture,
    uniforms: mat.uniforms,
    render(renderer) {
      const u = mat.uniforms;
      if (u.uRain.value < 0.01 && u.uFog.value < 0.01 && u.uFrost.value < 0.005) return;
      if (u.uFrost.value >= 0.005) {
        // the frost's arrival map: baked for this screen and this kind of
        // frost, then only uncovered (no redraws as it grows, melts or
        // breathes, or as the sun moves)
        renderer.getDrawingBufferSize(size);
        if (size.x !== drawn.w || size.y !== drawn.h || u.uBurst.value !== drawn.burst) {
          if (frostTarget.width !== size.x || frostTarget.height !== size.y) {
            frostTarget.setSize(size.x, size.y);
          }
          const fu = frostPass.uniforms;
          fu.uBurst.value = u.uBurst.value;
          // (as far as it ever reaches: full frost, breathing out)
          fu.uReachMax.value = 0.42 * Math.min(u.uAspect.value, 1) * 1.2;
          const prev = renderer.getRenderTarget();
          quad.material = frostPass;
          renderer.setRenderTarget(frostTarget);
          renderer.render(scene, camera);
          renderer.setRenderTarget(prev);
          quad.material = mat;
          Object.assign(drawn, { burst: u.uBurst.value, w: size.x, h: size.y });
        }
      }
      {
        // the softened world behind, from the latest sky: the mist shows
        // it, and drops gather light from it
        const prev = renderer.getRenderTarget();
        blur.uniforms.tSky.value = u.tSky.value;
        quad.material = blur;
        renderer.setRenderTarget(blurTarget);
        renderer.render(scene, camera);
        renderer.setRenderTarget(prev);
        quad.material = mat;
      }
      // on a dense screen, without frost: drawn small, then scaled up
      const scale = Math.min(1, glassPx / renderer.getPixelRatio());
      if (scale < 1 && u.uFrost.value < 0.005) {
        renderer.getDrawingBufferSize(size);
        const lw = Math.max(1, Math.round(size.x * scale));
        const lh = Math.max(1, Math.round(size.y * scale));
        if (lowTarget.width !== lw || lowTarget.height !== lh) lowTarget.setSize(lw, lh);
        const prev = renderer.getRenderTarget();
        renderer.getClearColor(clearColor);
        const clearAlpha = renderer.getClearAlpha();
        renderer.setRenderTarget(lowTarget);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, false, false);
        mat.blending = NoBlending;
        u.uPremul.value = 1;
        renderer.render(scene, camera);
        mat.blending = NormalBlending;
        u.uPremul.value = 0;
        renderer.setClearColor(clearColor, clearAlpha);
        renderer.setRenderTarget(prev);
        quad.material = copy;
        renderer.render(scene, camera);
        quad.material = mat;
        return;
      }
      renderer.render(scene, camera);
    },
    setSize(w, h) {
      mat.uniforms.uAspect.value = w / h;
      mat.uniforms.uScale.value = h / REF_PX;
      // (an eighth of the screen, blurred again: a soft, cheap copy)
      const bw = Math.max(1, Math.round(w / 8));
      const bh = Math.max(1, Math.round(h / 8));
      blurTarget.setSize(bw, bh);
      blur.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    },
    // where text sits on the page: [{ x, y, w, h }] in CSS pixels of a
    // viewport `vw` × `vh` (empty: nowhere)
    setUi(rects, vw, vh) {
      if (!uiTexture || !vw || !vh) return;
      const cw = 128;
      const ch = Math.max(1, Math.round((cw * vh) / vw));
      uiCanvas.width = cw;
      uiCanvas.height = ch;
      const g = uiCanvas.getContext('2d');
      g.fillStyle = '#000';
      g.fillRect(0, 0, cw, ch);
      // (a soft edge: the drops fade in over a couple of drop widths)
      g.filter = 'blur(2px)';
      g.fillStyle = '#fff';
      const sx = cw / vw;
      const sy = ch / vh;
      rects.forEach((r) => g.fillRect(r.x * sx, r.y * sy, r.w * sx, r.h * sy));
      g.filter = 'none';
      uiTexture.needsUpdate = true;
      mat.uniforms.uUiOn.value = rects.length ? 1 : 0;
    },
    dispose() {
      [mat, blur, frostPass, copy].forEach((m) => m.dispose());
      frostTarget.dispose();
      lowTarget.dispose();
      uiTexture?.dispose();
      blurTarget.dispose();
      quad.geometry.dispose();
    },
  };
}
