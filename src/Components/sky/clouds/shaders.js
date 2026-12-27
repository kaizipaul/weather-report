import { ATMOSPHERE_COMMON } from '../atmosphere/shaders';
import { LAND_COMMON } from '../land/shaders';
import WEATHER_MAP from './weatherMap';

// Volumetric clouds, ray-marched through a shell of sky 1.2–10 km up,
// after Schneider (Horizon Zero Dawn, SIGGRAPH 2015 and "Nubis", 2017) and
// Hillaire ("Physically Based Sky, Atmosphere and Cloud Rendering in
// Frostbite", 2016):
//  - shape: a weather map (how much cloud, how tall) over each spot, a
//    height profile, Perlin-Worley lumps eroded by Worley detail
//  - light: the sun (or moon) through the air (the atmosphere's
//    transmittance) and through the cloud toward it (a short march), with
//    a dual-lobe phase and Wrenninge's multiple-scattering octaves; plus
//    the sky from above and the ground from below
//  - lightning: a point of light inside a storm tower, diffused by the cloud
//  - energy-conserving integration (Hillaire), so big steps don't lose light
// Output: rgb in-scattered radiance (same units as the sky), a transmittance.

export const CLOUD_VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// shared by the march and the sun close-up: the uniforms, the cloud's
// shape, its light, the air in front
const CLOUD_COMMON = /* glsl */`
  precision highp float;
  precision highp sampler3D;
  ${ATMOSPHERE_COMMON}
  uniform sampler3D tShape, tDetail;
  uniform sampler2D tLight;
  uniform vec3 uCamFwd, uCamRight, uCamUp, uLightDir, uFlashPos;
  uniform vec2 uTan, uRes;
  uniform float uTime, uCover, uDark, uStorm, uWind, uFrame, uFlash, uNight, uFog, uRain, uSnow;
  // blowing snow: how hard (0-1), which way over the ground, how far the
  // wind has carried it (km)
  uniform float uBlow, uBlowRun;
  uniform vec2 uBlowDir;
  // the kind of cloud (clouds/genus.js): uFlat lays the low clouds out flat
  // (0 heaped cumulus, ~0.6 stratocumulus, 1 stratus), the rest are how
  // much there is of each thin high and mid layer
  uniform float uFlat, uCi, uCc, uCs, uAc, uAs;
  // the sun and moon as seen from each cloud, through the air above it
  // and along the planet's curve: a high or distant cloud stays sunlit
  // after sunset, red, when the lower ones have gone grey
  uniform sampler2D tTransmittance;
  uniform vec3 uSunDir, uMoonDir;
  uniform float uSunLight, uMoonLight;
  uniform int uSteps;
  // the inner loops' sizes, per tier (createClouds.js CLOUD_TIERS): the
  // light march toward the sun at each step in cloud (its steps, the first
  // one's length in km and how much each grows: the same ~4 km reach), the
  // fine steps through a cloud's skin, and the fog's samples
  #ifndef LIGHT_STEPS
  #define LIGHT_STEPS 6
  #define LIGHT_FIRST 0.08
  #define LIGHT_GROW 1.9
  #endif
  #ifndef FINE_STEPS
  #define FINE_STEPS 16
  #endif
  #ifndef FOG_STEPS
  #define FOG_STEPS 16
  #endif
  ${LAND_COMMON}

  const float BASE = 1.2;        // cloud base, km above the ground
  const float TOP = 10.0;        // highest storm top
  const float ANVIL_LO = 7.6, ANVIL_HI = 9.6;
  const float SIGMA = 28.0;      // extinction per km at density 1
  const float MAX_DIST = 150.0;  // km

  vec3 sharedLight(float i) { return texture2D(tLight, vec2((i + 0.5) / 4.0, 0.5)).rgb; }
  // (pos from the planet's centre; greyed under a heavy deck as E is)
  vec3 lightAt(vec3 pos) {
    vec3 l = lutTransmittance(tTransmittance, pos, uSunDir) * uSunLight
           + lutTransmittance(tTransmittance, pos, uMoonDir) * uMoonLight;
    return overcastLight(l, smoothstep(0.6, 0.95, uCover) * 0.6);
  }

  float remap(float v, float a, float b, float c, float d) {
    return c + (v - a) / (b - a) * (d - c);
  }
  float sat(float v) { return clamp(v, 0.0, 1.0); }

  ${WEATHER_MAP}

  // the cloud's shape before its edges were carved (set by density()): how
  // deep inside the heap a point is, so a carved-out crevice can be told
  // from open air
  float gBase = 0.0;
  // (and the lumps of a deck's or storm's base there, 0 to 1)
  float gLump = 0.5;

  // the column of sky over a spot: what of the cloud's shape depends only
  // on where, not how high (set by column(); shapeAt() reads it)
  vec4 cWx;
  float cCoverage, cFair, cBase0, cTop, cSc, cSheet;
  // (the kind of cloud: the same everywhere)
  void columnKind() {
    cFair = (1.0 - uFlat) * (1.0 - uDark);
    cSheet = smoothstep(0.7, 1.0, uFlat);
    cSc = uFlat * (1.0 - cSheet);
  }
  // worked out from the weather there (weatherAt) and the noise
  // (and whether there is no cloud in it at any height: no cover, no
  // stratus sheet to close over it, no anvil spreading above it)
  bool cEmpty = true;
  void columnFrom(vec2 xz, vec4 wx) {
    columnKind();
    cEmpty = wx.x <= 0.0 && cSheet * uCover <= 0.0 && (uStorm <= 0.0 || wx.z <= 0.45);
    if (cEmpty) {
      // (nothing to read the lumps and rolls for)
      cWx = wx;
      cCoverage = 0.0;
      cBase0 = BASE;
      cTop = BASE + 1.0;
      gLump = 0.5;
      return;
    }
    float coverage = wx.x;
    // the deck's thickness grows with how heavy the weather is; towers
    // climb from it, to 9 km in a storm
    // (and varies a lot from place to place: thin patches glow, thick
    // ones loom dark; that contrast is a storm's drama)
    // (fair weather: heaps a kilometre or so tall, the strongest cells
    // building into congestus towers three or four km high, as on a hot
    // afternoon)
    float fair = cFair;
    float deck = mix(0.5 + 0.7 * fair * (0.6 + 0.8 * wx.w), 2.6, uDark * uDark)
               * mix(1.0, 0.15 + 1.7 * smoothstep(0.35, 0.95, wx.w), uDark);
    float tower = mix(mix(1.6, 3.8, fair), 8.2, uStorm);
    // the base sags and lifts in heavy weather (rolls, ragged lows); a
    // stratus deck hangs lower, a few hundred metres up
    float base0 = BASE + ((wx.w - 0.5) * 1.2 + (wx.z - 0.5) * 0.6) * uDark
                - 0.45 * smoothstep(0.75, 1.0, uFlat);
    // a deck seen from below is never a flat ceiling: its base hangs in
    // shallow lumps a kilometre or two across (what draws a grey sky's
    // relief), and under rain in ragged, lower shreds (scud)
    vec2 bq = xz + windOffset().xz;
    float lump = texture(tShape, vec3(bq / 2.4, 0.18)).g;
    gLump = lump;
    // (a storm's base too: lowered in lumps and rolls under the updraught,
    // the shelf and the scud ahead of the rain)
    float lowered = max(uFlat, uStorm * 0.8);
    base0 -= lowered * (lump - 0.5) * mix(0.18, 0.45, uDark);
    // laid flat: a sheet a few hundred metres to a kilometre or so thick
    float top = base0 + mix(mix(deck, tower, wx.y), mix(0.35, 1.4, uDark), uFlat)
              * mix(1.0, 0.3 + 1.4 * lump, uFlat * 0.9 * (1.0 - 0.75 * smoothstep(0.7, 1.0, uFlat)));
    // a deck closes up into a sheet, rolls (stratocumulus) or none (stratus)
    // (stratocumulus keeps its gaps, in rolls lined up across the wind,
    // a few km apart: only stratus closes them)
    float sheet = cSheet;
    float sc = cSc;
    vec2 wq = xz + windOffset().xz;
    float across = dot(wq, normalize(vec2(0.35, -1.0)));
    float roll = 0.5 + 0.5 * sin(across * 2.2 + wx.w * 5.0);
    // (and broken into cells along each roll: dark, thick hearts with thin
    // bright rims and slots of sky between them, as stratocumulus is seen
    // from below)
    float along = dot(wq, normalize(vec2(1.0, 0.35)));
    float cellN = texture(tShape, vec3(across / 2.2, along / 3.4, 0.62)).g;
    roll = roll * 0.6 + cellN * 0.55;
    coverage *= mix(1.0, smoothstep(0.3, 0.75, roll), sc);
    coverage = mix(coverage, sat(coverage * 1.5 + 0.25), sheet * uCover);
    cWx = wx;
    cCoverage = coverage;
    cBase0 = base0;
    cTop = top;
  }

  // the weather map, drawn into a texture (COLUMN_FRAGMENT): weatherAt()
  // for a square of sky round the viewer, finer near it than far away (a
  // texel ~60 m overhead, ~220 m 10 km out, ~550 m 30 km out; its cells are
  // 13 to 90 km). The base's lumps and the rolls, a few km across, are
  // still read here.
  #ifdef COLUMN_MAP
  uniform sampler2D tColumn;
  #endif
  // (km to the map's -1..1, and back: logarithmic, both ways from the viewer)
  const float COL_K = 4.0;
  vec2 colWarp(vec2 xz) {
    return sign(xz) * log(1.0 + abs(xz) / COL_K) / log(1.0 + COL_R / COL_K);
  }
  vec2 colUnwarp(vec2 s) {
    return sign(s) * COL_K * (exp(abs(s) * log(1.0 + COL_R / COL_K)) - 1.0);
  }
  void column(vec2 xz) {
    #ifdef COLUMN_MAP
    vec2 s = colWarp(xz);
    // (a texel in from its edge; beyond that, worked out here)
    if (max(abs(s.x), abs(s.y)) < 1.0 - 2.0 / float(COL_N)) {
      columnFrom(xz, texture2D(tColumn, s * 0.5 + 0.5));
      return;
    }
    #endif
    columnFrom(xz, weatherAt(xz));
  }

  // (where in the column the last shapeAt() was: its height through the
  // cloud, 0 base to 1 top, and its point in the shape noise)
  float gHf = 0.0;
  vec3 gSp = vec3(0.0);
  // the cloud's shape at height h of the current column, before its edges
  // are carved (the 'cheap' density)
  float shapeAt(vec3 pos, float h) {
    if (h < BASE - 0.5 || h > TOP) return 0.0;
    vec4 wx = cWx;
    float fair = cFair, sc = cSc, sheet = cSheet;
    float hf = (h - cBase0) / (cTop - cBase0);
    gHf = hf;
    // rounded bottoms are flat (the condensation level), tops domed (or
    // flat too, under an inversion)
    float profile = smoothstep(0.0, 0.06, hf) * smoothstep(1.0, mix(0.7, 0.85, uFlat), hf);
    // the anvil: a thin, wide sheet the storm spreads out at the tropopause
    float anvil = uStorm * smoothstep(0.45, 0.7, wx.z) * smoothstep(ANVIL_LO, ANVIL_LO + 0.5, h)
                * smoothstep(ANVIL_HI, ANVIL_HI - 0.8, h);
    // towers narrow as they climb (more of the column is eroded away)
    // (and a heap is a dome: its sides draw in toward the top)
    float taper = mix(1.0, 0.55, hf * wx.y) * mix(1.0, 1.0 - 0.55 * hf * hf, fair);
    float shapeAmt = max(profile * cCoverage * taper, anvil * 0.8);
    if (shapeAmt <= 0.001) return 0.0;

    vec3 wind = windOffset();
    // (the wind picks up with height: a tower's top runs ahead of its
    // foot, so it leans downwind and its shape shears as it drifts)
    vec3 sp = vec3(pos.x, h, pos.z) + wind * (1.0 + 0.12 * (h - BASE))
            + vec3(0.0, uTime * 0.004, 0.0);
    gSp = sp;
    vec4 s = texture(tShape, sp / 7.5);
    float lowFbm = s.g * 0.625 + s.b * 0.25 + s.a * 0.125;
    float base = remap(s.r, lowFbm - 1.0, 1.0, 0.0, 1.0);
    // (never fully solid: even a closed deck keeps its lumps and rolls)
    base = sat(remap(base, 1.0 - shapeAmt * mix(mix(0.8, 0.65, sc), 0.95, sheet), 1.0, 0.0, 1.0)) * shapeAmt;
    return base;
  }

  // cloud density at a point (h: km above ground); 'cheap' skips detail
  float density(vec3 pos, float h, bool cheap) {
    gBase = 0.0;
    if (h < BASE - 0.5 || h > TOP) return 0.0;
    column(pos.xz);
    if (cEmpty) return 0.0;
    float base = shapeAt(pos, h);
    gBase = base;
    if (base <= 0.0 || cheap) return base;
    float hf = gHf, sc = cSc, sheet = cSheet;
    vec3 sp = gSp;
    vec3 wind = windOffset();
    // erode the edges: wispy near the base, billowing (inverted) higher up
    // (a fair-weather cumulus is carved deepest: its cauliflower; a
    // stratus barely, it is a smooth sheet)
    // (built as a cumulus grows: its bubbles big and sparse at the base,
    // small and tightly packed toward the top, where it boils hardest)
    // (stratocumulus is heaped too, if less: each cell is a flattened
    // cumulus with its own lumpy top and crisp, light-catching skin; a
    // deck that is smooth all over looks moulded)
    float heap = max(1.0 - uFlat, 0.55 * sc) * (1.0 - 0.5 * uDark);
    float bubble = mix(1.4, mix(2.0, 0.85, sat(hf)), heap);
    // (the bubbles are not carried rigidly with the cloud: they rise
    // through it, fastest in a growing heap's top, so the edges boil and
    // change shape as it drifts; a deck's churn is slow)
    vec3 rise = vec3(0.0, uTime * mix(0.006, 0.03, heap * sat(hf * 1.5)), 0.0);
    vec3 d = texture(tDetail, (sp + wind * 0.5 - rise) / bubble).rgb;
    float dfbm = d.r * 0.625 + d.g * 0.25 + d.b * 0.125;
    float dmod = mix(dfbm, 1.0 - dfbm, sat(hf * 4.0));
    float carve = (mix(0.4, 0.55, (1.0 - uDark) * (1.0 - uFlat)) + 0.15 * sc) * mix(1.0, 0.45, sheet);
    float dens = sat(remap(base, dmod * carve, 1.0, 0.0, 1.0));
    // dense at its surface, thinner deeper in: each bubble's skin turns
    // the light sharply (the crisp, light-catching edges), while light
    // still soaks through the heap's heart
    dens = mix(dens, sat(dens * 3.5) * mix(1.0, 0.6, sat(base * 1.5)), heap);
    return dens;
  }

  float hg(float c, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * c, 1.5));
  }
  // bright forward lobe (the silver lining) and a little back-scatter
  // (and a narrow third lobe, the diffraction peak of the droplets: only
  // the first, single-scattered octave keeps it, so it lights the thin
  // edges of a cloud in front of the sun and not its body)
  float phase(float c, float k) {
    float p = mix(hg(c, -0.2 * k), hg(c, 0.8 * k), 0.75);
    return k > 0.99 ? p + 0.04 * hg(c, 0.95) : p;
  }

  // optical depth from a point toward the light, in six growing steps
  float lightDepth(vec3 pos, float h) {
    float od = 0.0;
    float t = 0.0;
    float step = LIGHT_FIRST;
    for (int i = 0; i < LIGHT_STEPS; i++) {
      t += step;
      vec3 q = pos + uLightDir * (t - step * 0.5);
      float qh = h + uLightDir.y * (t - step * 0.5);
      od += density(q, qh, i > 1) * step;
      step *= LIGHT_GROW;
    }
    return od * SIGMA;
  }

  // how much sunlight reaches a point in the air below the clouds: follow
  // the light up through the cloud layer at a few heights and take what
  // gets through. Clouds are near opaque, so this is mostly 0 or 1: the
  // shafts and the shadows between them.
  // It depends only on where the point's line to the light meets the
  // ground (p0): the clouds' shadow on the ground plane, cast along the
  // light. So it is a map (SUNMAP_FRAGMENT), filled a band at a time,
  // and the fog march reads it, instead of the cloud three times a step
  // (the idea from Cloud Lab's light cache, lovisdotio/cloud-lab).
  // (the light's slope: no lower than 2°, so a shadow is cast from no more
  // than ~90 km away)
  float shadowSlope() { return max(uLightDir.y, 0.036); }
  float shadowAt(vec2 p0) {
    float ly = shadowSlope();
    float od = 0.0;
    // (a stratus deck hangs lower and is thinner: look for it there)
    float lo = BASE - 0.45 * smoothstep(0.75, 1.0, uFlat) + mix(0.3, 0.2, uFlat);
    for (int k = 0; k < 3; k++) {
      float hs = lo + float(k) * mix(1.0, 0.3, uFlat);
      vec2 q = p0 + uLightDir.xz * (hs / ly);
      // (the full shape: the cheap one, without the detail that erodes it,
      // leaves a thin film everywhere, which would shadow all the air)
      od += smoothstep(0.05, 0.12, density(vec3(q.x, 0.0, q.y), hs, false));
    }
    // (steep: crisp shadow edges, so the shafts have hard sides)
    return exp(-od * 6.0);
  }
  #ifdef SUN_MAP
  uniform sampler2D tSunMap;
  #endif
  float sunVisible(vec3 pos, float h) {
    if (uCover < 0.01) return 1.0;
    vec2 p0 = pos.xz - uLightDir.xz * (h / shadowSlope());
    #ifdef SUN_MAP
    vec2 uv = p0 / (2.0 * SUN_MAP_R) + 0.5;
    // (beyond the map's edge, a texel in: work it out here)
    if (max(abs(uv.x - 0.5), abs(uv.y - 0.5)) < 0.5 - 1.0 / float(SUN_MAP_N)) {
      return texture2D(tSunMap, uv).r;
    }
    #endif
    return shadowAt(p0);
  }

  // rain falling from the cloud base: curtains where the showers are
  // heaviest, slanting downwind, streaked top to bottom, and in light rain
  // evaporating before they reach the ground (virga). Extinction per km.
  // how much of a shower falls at a spot, 0 to 1
  // (its own pattern of cells a few km across, drifting with the clouds:
  // under a rain deck the cloud cover is everywhere, the showers are not)
  float showerAt(vec2 xz) {
    vec2 q = xz + windOffset().xz * 0.6;
    float cell = texture(tShape, vec3(q / 14.0, 0.37)).r * 0.7
               + texture(tShape, vec3(q / 5.0, 0.71)).g * 0.3;
    // (about a fifth of the area in light rain, a third in heavy)
    float t = mix(0.74, 0.66, uRain);
    return smoothstep(t, t + 0.05, cell) * smoothstep(0.3, 0.6, weatherAt(xz).x);
  }
  float rainCurtain(vec3 pos, float h) {
    if (uRain < 0.01 || h > BASE + 0.2) return 0.0;
    vec3 wdir = normalize(vec3(1.0, 0.0, 0.35));
    vec3 q = pos - wdir * (BASE - h) * (0.2 + 0.8 * uWind);
    float shower = showerAt(q.xz);
    // the rain-filled air everywhere under it (visibility drops to a few
    // km in heavy rain), and showers: columns a few km across under the
    // heaviest cells, with clear air between
    float haze = uRain * 0.02;
    // (seen as a column only from outside it: close by, the rain is the
    // streaks in front of the lens)
    shower *= smoothstep(2.0, 4.5, length(pos.xz));
    if (shower <= 0.0) return haze * smoothstep(BASE + 0.2, BASE - 0.3, h);
    // fine vertical streaks, drifting down with the rain
    // (broad enough not to alias in the coarse far steps)
    vec3 sp = vec3(q.x / 1.6, (h + uTime * 0.008) / 5.0, q.z / 1.6) + windOffset() * 0.3;
    float streak = texture(tShape, sp).r;
    float top = smoothstep(BASE + 0.2, BASE - 0.3, h);
    float reach = mix(smoothstep(0.0, 0.9, h), 1.0, uRain);
    // (a shaft is dense: a few km of it hides what is behind)
    return (haze + (0.6 + uRain) * 1.2 * shower * (0.6 + 0.8 * streak) * reach) * top;
  }

  // the air below the clouds, marched toward them: ground fog (thick in
  // mist, thin wisps otherwise), lit by the sun where the clouds let it
  // through. Returns the fog's light (rgb) and what gets through it (a),
  // and in 'dim' how much the cloud shadows take from the sky behind: the
  // air's own glow (haze and blue) is in the sky already (the atmosphere
  // LUTs) as if all of it were sunlit, so the shadowed share of the near
  // air is taken back out of it; those dark bands are the crepuscular rays.
  // ---- the hills' shadow in the air ----
  // A low sun behind the hills leaves the air in front of them in their
  // shadow; through the notches between peaks (and the gaps in the cloud)
  // it streams out in beams. For a point in the air: follow the light back
  // to each row of hills (they ring the viewer) and see if its crest stands
  // above the light there. The crests along the light's bearing are read
  // once per pixel.
  float gHillTop[4];
  vec2 gLightFlat;
  float gLightTan;
  void hillPrep() {
    gLightFlat = normalize(uLightDir.xz + 1e-5);
    gLightTan = uLightDir.y / max(length(uLightDir.xz), 1e-4);
    float az = landAz(vec3(gLightFlat.x, 0.0, gLightFlat.y));
    for (int i = 0; i < 4; i++) {
      vec3 L = landLayer(i);
      gHillTop[i] = landTop(i, az) * L.x + EYE_KM + L.x * L.x / 12740.0;
    }
  }
  float hillLight(vec2 xz, float h) {
    if (uLand < 0.001) return 1.0;
    float dS = dot(xz, gLightFlat);
    float r2 = dot(xz, xz);
    float lit = 1.0;
    for (int i = 0; i < 4; i++) {
      float R = landLayer(i).x;
      if (r2 > R * R) continue;
      // how far toward the light to that row
      float ahead = -dS + sqrt(max(R * R - r2 + dS * dS, 0.0));
      float need = (gHillTop[i] - h) / max(ahead, 0.02);
      lit = min(lit, smoothstep(0.006, -0.006, need - gLightTan));
    }
    return mix(1.0, lit, uLand);
  }

  vec4 fogMarch(vec3 dir, float tEnd, float jitter, vec3 E, vec3 amb, out float dim, out vec3 shafts) {
    hillPrep();
    vec3 scat = vec3(0.0);
    vec3 beam = vec3(0.0);
    float T = 1.0;
    float cosT = dot(dir, uLightDir);
    float ly = max(uLightDir.y, 0.02);
    // forward scattering (a bright glow toward the sun) with some even fill
    float ph = mix(hg(cosT, 0.0), hg(cosT, 0.75), 0.6);
    // the shafts' own glow: wider, so they fan out across the sky
    float phB = mix(hg(cosT, 0.3), hg(cosT, 0.8), 0.5);
    float airOd = 0.0, shadowOd = 0.0;
    const int N = FOG_STEPS;
    for (int i = 0; i < N; i++) {
      // more samples near the eye, where the fog and the shafts change
      // fastest; squared spacing
      float u0 = (float(i) + jitter) / float(N);
      float u1 = (float(i) + 1.0 + jitter) / float(N);
      float ta = tEnd * u0 * u0, tb = tEnd * min(u1 * u1, 1.0);
      float st = max(tb - ta, 0.0);
      vec3 pos = VIEW_POS + dir * ta;
      float h = max(length(pos) - GROUND_R, 0.0);
      vec3 local = vec3(pos.x, 0.0, pos.z);
      // ground fog: a layer a few hundred metres deep that rolls and
      // thins in wisps (the cloud noise, drifting with the wind)
      vec3 wp = vec3(pos.x, h * 3.0, pos.z) + windOffset() * 0.5;
      float wisp = texture(tShape, wp / 2.5).r;
      float layer = uFog * 3.0 * exp(-h / 0.3);
      float rainD = rainCurtain(local, h);
      // falling snow: it fills the air under the deck evenly (visibility
      // ~4 km in light snow, ~900 m in heavy: extinction 3/V per km), in
      // slow drifting veils, and unlike rain it is white and lit from
      // every side, so the far land fades into a pale glow, not a grey
      // wall; in a heavy fall the horizon is lost altogether
      float snowD = 0.0;
      if (uSnow > 0.01) {
        float vis = mix(4.5, 0.9, smoothstep(0.1, 1.0, uSnow));
        float veils = 0.75 + 0.5 * texture(tShape, vec3(local.xz / 1.8, h * 0.8) + windOffset() * 0.4).g;
        snowD = 3.0 / vis * veils * smoothstep(BASE + 0.2, BASE - 0.4, h);
      }
      // and in a gale the lying snow is lifted and driven along the
      // ground: a white stream a few tens of metres deep, densest at the
      // surface, in long streamers racing downwind
      // (its height over the land as the land is drawn: the land's eye is
      // EYE_KM up, this march's 0.2 km. Thinning fast above a man's
      // height, so from up here the tallest spruce stand out of it)
      float hGr = max(h - (length(VIEW_POS) - GROUND_R) + EYE_KM, 0.0);
      if (uBlow > 0.01 && hGr < 0.06) {
        vec2 bp = vec2(-uBlowDir.y, uBlowDir.x);
        float a = dot(local.xz, uBlowDir) - uBlowRun;
        float c = dot(local.xz, bp);
        float stream = texture(tShape, vec3(a / 0.3, c / 0.05, hGr * 40.0)).r * 0.65
                     + texture(tShape, vec3(a / 1.2 + 0.3, c / 0.25, 0.5)).g * 0.35;
        // (its top ragged: the stream heaves up in billows as it goes)
        // (a defined top, not a long fade: dense to a few metres, nearly
        // clear by twenty)
        float top = mix(0.006, 0.011, stream);
        snowD += uBlow * 70.0 * exp(-pow(hGr / top, 1.6)) * (0.25 + 1.5 * smoothstep(0.3, 0.8, stream));
      }
      float fog = layer * (0.35 + 1.3 * wisp) + rainD + snowD;
      float vis = sunVisible(local, h) * hillLight(local.xz, h);
      // the sun reaches into the fog through the fog above: a low sun
      // barely does; light scattered many times inside it comes out
      // softened and whiter, from every side
      float odUp = layer * 0.3 / ly;
      float odV = layer * 0.3;    // straight up through the layer
      vec3 sun = E * vis * (ph * exp(-odUp)
        // diffused down through the fog, as through a thin cloud
        + ly / PI / (1.0 + odV * 0.5)
        // and a soft golden glow toward the sun, its forward peak
        // widened by the many bounces
        + hg(cosT, 0.55) * 0.35 / (1.0 + odUp * 0.25));
      // the sky's light, bounced around inside the fog, comes out whiter
      vec3 fill = mix(vec3(dot(amb, vec3(0.2126, 0.7152, 0.0722))), amb, mix(1.0, 0.35, sat(odV)));
      // (rain shafts are lit only from above, through the cloud they fall
      // from: they hang darker than the sky beyond them)
      float rainShare = fog > 1e-5 ? rainD / fog : 0.0;
      float snowShare = fog > 1e-5 ? snowD / fog : 0.0;
      vec3 S = (sun * mix(1.0, 0.35, snowShare) + fill * mix(1.0, 1.25, snowShare)) * mix(1.0, 0.45, rainShare) * fog;
      float stepT = exp(-fog * st);
      scat += T * (fog > 1e-5 ? (S - S * stepT) / fog : vec3(0.0));
      // the air (haze and the blue), denser low down
      float air = (0.01 + 0.012 * uHaze) * exp(-h / 1.5) * st * T;
      airOd += air;
      shadowOd += air * (1.0 - vis);
      beam += E * phB * vis * air;
      T *= stepT;
    }
    // (stronger toward the sun, where the haze's forward glow is)
    // (bold, as a photographer's long lens on a hazy evening: the shadowed
    // air takes most of the sky's glow with it)
    float share = (1.0 - exp(-airOd * 12.0)) * mix(0.6, 1.0, sat(cosT));
    dim = airOd > 0.0 ? min(share * shadowOd / airOd, 0.85) : 0.0;
    // and the sunlit shafts between the shadows glow: only where clouds
    // break the light up (a clear sky has its haze glow in the LUTs), less
    // under a heavy, dim deck
    // (with clouds to break the light up; or, without, a low sun behind
    // the hills, streaming between the peaks)
    float hillsLow = uLand * uHills * smoothstep(0.3, 0.02, uLightDir.y);
    shafts = beam * 1.2 * max(smoothstep(0.05, 0.4, uCover), 0.6 * hillsLow) * (1.0 - 0.7 * uDark);
    return vec4(scat, T);
  }

  // ---- the high and mid clouds: thin sheets, each at one height, too thin
  // to march through (as Nubis draws its cirrus): an optical depth at each
  // spot, lit in one go. High (8.5 km, ice): cirrus, combed out along the
  // jet stream into fibres and hooks; cirrocumulus, a fine ripple of tiny
  // cloudlets; cirrostratus, a milky veil with a halo round the sun. Mid
  // (4.5 km, water): altocumulus, rows of grey-shadowed cloudlets;
  // altostratus, a grey sheet the sun shines through as through ground glass.
  const float HIGH_KM = 8.5, MID_KM = 4.5;
  vec2 windAxes(vec2 q) {
    vec2 w = normalize(vec2(1.0, 0.35));
    return vec2(dot(q, w), dot(q, vec2(-w.y, w.x)));
  }
  // (fine patterns fade to their mean far off, where a pixel spans many
  // cloudlets: no shimmer at the horizon)
  float highOd(vec2 xz, float far) {
    // (the jet stream: high clouds race along faster than low ones)
    vec2 q = xz + windOffset().xz * 2.5;
    vec2 a = windAxes(q);
    float patches = texture(tShape, vec3(q / 70.0, 0.91)).g;
    float od = 0.0;
    if (uCi > 0.005) {
      // fibres: noise stretched 10:1 along the wind, bent by a slow warp
      // into the hooks of mares' tails
      float warp = texture(tShape, vec3(q / 28.0, 0.29)).r - 0.5;
      float y = a.y + warp * 7.0;
      // (soft noise and soft thresholds: the texture is coarse, and a hard
      // cut shows its texels as blocks)
      float band = texture(tShape, vec3(a.x / 45.0, y / 6.0, 0.53)).r;
      float fib = texture(tDetail, vec3(a.x / 40.0, y / 2.2, 0.4)).r;
      fib = mix(fib, 0.5, far);
      // (sparse: a few streaks, in patches, with blue sky between)
      float c = band * 0.8 + fib * 0.3 + patches * 0.5;
      od += smoothstep(1.25 - uCi * 0.22, 1.45, c) * 0.6 * uCi;
    }
    if (uCc > 0.005) {
      // a ripple of cloudlets 300-odd metres across, in patches
      // (no smaller than a few pixels on a small screen, or they turn
      // into a grid of texels; and smoothed away sooner with distance)
      float cell = texture(tShape, vec3(a.x / 3.0, a.y / 2.6, 0.66)).g;
      cell = mix(smoothstep(0.45, 0.85, cell), 0.3, smoothstep(12.0, 45.0, length(xz)));
      float area = smoothstep(0.5 - uCc * 0.3, 0.75 - uCc * 0.2, patches);
      od += cell * area * 0.8 * uCc;
    }
    if (uCs > 0.005) {
      // a thin milky veil, faintly streaked
      float streak = texture(tShape, vec3(a.x / 40.0, a.y / 4.0, 0.12)).g;
      od += (0.22 + 0.2 * patches + 0.12 * streak) * uCs;
    }
    return od;
  }
  float midOd(vec2 xz, float far) {
    vec2 q = xz + windOffset().xz * 1.6;
    vec2 a = windAxes(q);
    float patches = texture(tShape, vec3(q / 45.0, 0.41)).g;
    float od = 0.0;
    if (uAc > 0.005) {
      // cloudlets about a kilometre across, lined up in rows across the wind
      float cell = texture(tShape, vec3(a.x / 4.0, a.y / 5.0, 0.77)).g;
      float rows = 0.5 + 0.5 * sin(a.x * 3.0 + patches * 6.0);
      cell = cell * 0.88 + rows * 0.14;
      cell = mix(smoothstep(0.5, 0.88, cell), 0.35, far);
      float area = smoothstep(0.45 - uAc * 0.25, 0.7 - uAc * 0.15, patches);
      od += cell * area * 4.0 * uAc;
    }
    if (uAs > 0.005) {
      // a broad grey sheet, thicker and thinner in vast patches
      float thick = texture(tShape, vec3(q / 25.0, 0.21)).r;
      // (the sun shows through as through ground glass: a few optical
      // depths, no more)
      od += (0.9 + 1.2 * patches + 0.5 * thick) * uAs;
    }
    return od;
  }
  // a sheet's light, as seen from below: sunlight scattered (ice is very
  // forward-scattering) and diffused through it, and the sky's light
  vec4 sheetLight(float od, float g, vec3 E, vec3 amb, float cosT) {
    if (od < 1e-4) return vec4(0.0, 0.0, 0.0, 1.0);
    float T = exp(-od);
    float ly = max(uLightDir.y, 0.05);
    float ph = mix(hg(cosT, -0.15), hg(cosT, g), 0.7);
    // (the sun's direct share fades in a thick sheet; the thick middle of
    // a cloudlet goes grey, its thin edge shines)
    vec3 S = E * (ph * exp(-od * 0.6) + ly / PI * 0.6 / (1.0 + od * 0.25))
           + amb * mix(1.0, 0.65, sat(od / 4.0));
    return vec4(S * (1.0 - T), T);
  }
  // both layers along a ray (rgb light, a what gets through); the high one
  // behind the mid one
  vec4 sheets(vec3 dir, vec3 E, vec3 amb, vec3 hazeCol, float cosT) {
    vec4 outv = vec4(0.0, 0.0, 0.0, 1.0);
    if (uCi + uCc + uCs + uAc + uAs < 0.01 || dir.y < 0.0) return outv;
    for (int k = 0; k < 2; k++) {
      bool high = k == 0;
      float t = raySphere(VIEW_POS, dir, GROUND_R + (high ? HIGH_KM : MID_KM));
      if (t <= 0.0) continue;
      vec3 pos = VIEW_POS + dir * t;
      float far = smoothstep(25.0, 90.0, t);
      float od = high ? highOd(pos.xz, far) : midOd(pos.xz, far);
      // (lit as the sun is seen from up there: the afterglow on cirrus)
      E = lightAt(pos);
      // altocumulus cloudlets are lumps, not paint: a step toward the sun
      // finds how much of the cloudlet lies between, so each one has a lit
      // side and a grey, shadowed one (the low sun's long shading)
      if (!high && uAc > 0.005 && od > 0.05) {
        vec2 toSun = uLightDir.xz / max(length(uLightDir.xz), 1e-3);
        float ahead = midOd(pos.xz + toSun * mix(0.25, 0.6, 1.0 - max(uLightDir.y, 0.0)), far);
        E *= mix(1.0, exp(-max(ahead - od * 0.6, 0.0) * 0.9), (1.0 - far) * sat(uAc * 2.0));
      }
      // (a veil's forward glow is wide and soft: small plates, mixed)
      vec4 L = sheetLight(od, high ? mix(0.85, 0.6, uCs) : 0.7, E, amb, cosT);
      if (high && uCs > 0.005) {
        // the 22° halo: sunlight refracted through the veil's ice
        // prisms, red inside, whiter outside
        float ang = acos(clamp(cosT, -1.0, 1.0));
        float x = (ang - 0.384) / 0.02;
        vec3 ring = vec3(exp(-x * x * 1.6), exp(-(x - 0.4) * (x - 0.4)), exp(-(x - 0.9) * (x - 0.9)) * 0.9);
        // (by moonlight a pale ring, nearly white, a faint warm inner
        // edge at most: at night the eye sees little colour)
        ring = mix(ring, vec3(dot(ring, vec3(0.333))), 0.75 * uNight);
        L.rgb += E * ring * mix(0.12, 0.07, uNight) * uCs * (1.0 - L.a);
      }
      // sinking into the haze far off, and gone before the horizon
      float fade = exp(-t * 0.006 * uHaze);
      L.rgb = L.rgb * fade + hazeCol * (1.0 - L.a) * (1.0 - fade);
      float edge = smoothstep(160.0, 70.0, t);
      L = mix(vec4(0.0, 0.0, 0.0, 1.0), L, edge);
      // (the mid layer lies in front of the high one)
      outv = vec4(L.rgb + L.a * outv.rgb, L.a * outv.a);
    }
    return outv;
  }

`;

export const CLOUD_FRAGMENT = /* glsl */`
  ${CLOUD_COMMON}
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  // (marched one pixel in each uStride × uStride block a frame, the one at
  // uOffset in it: each texel here stands for that pixel; see RESOLVE)
  uniform vec2 uOffset;
  uniform float uStride;

  void main() {
    vec2 px = floor(gl_FragCoord.xy) * uStride + uOffset + 0.5;
    vec2 ndc = px / uRes * 2.0 - 1.0;
    vec3 dir = normalize(uCamFwd + ndc.x * uTan.x * uCamRight + ndc.y * uTan.y * uCamUp);
    // (greyed under a heavy deck: see overcastLight)
    float oc = smoothstep(0.6, 0.95, uCover);
    vec3 E = overcastLight(sharedLight(2.0), oc * 0.6);   // sun + moon through the air
    vec3 zenith = overcastLight(sharedLight(0.0), oc * 0.5);
    vec3 horizon = overcastLight(sharedLight(1.0), oc * 0.85);
    // the ground lit by the sun and sky, but in the clouds' own shadow: a
    // heavy deck lets only a few percent through
    float shadow = mix(1.0, 0.06, uCover * uDark * uDark);
    float jitter = ign(px + 5.588238 * mod(uFrame, 64.0));

    // ---- the air in front: fog and the shafts of light ----
    // (as far as the cloud base, or the ground below the horizon, the sea
    // the sky reflects; 40 km at most, the haze LUT has the rest)
    vec3 fdir = dir;
    if (fdir.y < 0.002) fdir = normalize(vec3(fdir.x, 0.002, fdir.z));
    float tBase = raySphere(VIEW_POS, fdir, GROUND_R + BASE);
    float tFog = min(tBase > 0.0 ? tBase : 40.0, 40.0);
    if (dir.y < 0.0) tFog = min(tFog, 0.2 / -dir.y);
    // the hills stop the view: only the air in front of them (land/). A
    // texel is land only if all of it is (its top edge is): one the
    // skyline crosses keeps its clouds, and the sky shader reads the
    // hills' air from the texels below
    vec3 lh = landHit(normalize(dir + uCamUp * (uTan.y / uRes.y)));
    float landA = lh.x >= 0.0 ? uLand : 0.0;
    if (landA > 0.0) tFog = mix(tFog, min(tFog, lh.y), step(0.999, landA));
    // the fog's own light: the sky all round (the horizon's colour, the
    // zenith's) in the clouds' shadow, and the city's glow at night
    vec3 fogAmb = mix(horizon, zenith, 0.35) * shadow * 0.9
                + CITY_GLOW * 2.2e-3 * uNight * (0.5 + uCover);
    float dim;
    vec3 shafts;
    vec4 fog = fogMarch(fdir, tFog, jitter, E, fogAmb, dim, shafts);
    // in front of the hills: the fog, and the beams streaming between
    // the peaks and the clouds (the hills' own shadow in the air is in
    // them). Not the shadowed air's dimming: the land draws its own air,
    // already in that shadow (land/shaders.js). (The sky shader reads a
    // land pixel's air only from a texel marched to the same row of hills:
    // across rows it jumped, in dashes along the crests.)
    // (a share of them: the land's own air already holds the haze's even
    // glow, these are the beams' contrast on top of it)
    if (landA > 0.999) { gl_FragColor = vec4(fog.rgb + shafts * 0.35, fog.a); return; }
    vec4 air = vec4(fog.rgb + shafts, fog.a * (1.0 - dim));
    if ((uCover < 0.01 && uCi + uCc + uCs + uAc + uAs < 0.01)) { gl_FragColor = air; return; }
    // below the horizon the sky shader shows the sky reflected (as off the
    // sea): reflect the clouds the same way
    // (over land there is no mirror: a texel the skyline crosses looks just
    // over the horizon instead)
    float below = uLand > 0.5 ? 0.0 : max(-dir.y, 0.0);
    if (uLand > 0.5) dir = normalize(vec3(dir.x, max(dir.y, 0.0015), dir.z));
    // (steeper than the sky's reflection, so the sea mirrors the deck
    // overhead rather than the gap at the horizon)
    // (eased in from level, so there is no seam at the horizon)
    if (below > 0.0) {
      dir = normalize(vec3(dir.x, below * 0.5 + 0.03 * smoothstep(0.0, 0.04, below), dir.z));
    }

    float t0 = raySphere(VIEW_POS, dir, GROUND_R + BASE - 0.5);
    float t1 = raySphere(VIEW_POS, dir, GROUND_R + TOP);
    // (no low cloud, or none in reach: the march is skipped, the thin high
    // and mid sheets are still drawn)
    bool lowCloud = uCover >= 0.01 && t0 >= 0.0 && t0 <= MAX_DIST;
    if (!lowCloud) t0 = max(t0, 0.0);
    // rays near the horizon run through the layer almost level: give them
    // further to go (in bigger steps; it is all haze out there)
    t1 = min(t1, t0 + mix(70.0, 22.0, sat(dir.y * 8.0)));

    // night: airglow above, the city's glow reflected from below
    vec3 airglow = vec3(0.3, 0.45, 1.0) * 1.1e-3;
    vec3 city = CITY_GLOW * 2.8e-3 * (0.5 + uCover) * uNight;
    vec3 ground = (E * max(uLightDir.y, 0.0) * 0.1 / PI + zenith * 0.3) * shadow + city;
    vec3 flashCol = vec3(0.75, 0.82, 1.0) * uFlash;

    float cosT = dot(dir, uLightDir);
    vec3 hazeCol = horizon * shadow + CITY_GLOW * 3.2e-3 * uNight * (0.5 + uCover);
    float steps = float(uSteps);
    float dt = (t1 - t0) / steps;
    // a different start each frame (IGN, moved per frame as Jimenez does):
    // the banding becomes fine noise, and the temporal pass averages it
    float t = t0 + dt * jitter;

    vec3 scat = vec3(0.0);
    float T = 1.0;
    float distSum = 0.0, wSum = 0.0;
    // coarse steps through empty air; on first touching cloud, step back
    // and go through its skin in fine steps, where the light changes
    // fastest (a sunset lights only a thin layer under a storm's base)
    // (the fine steps cover the same four coarse ones, however many)
    float fineDt = dt * 4.0 / float(FINE_STEPS);
    int fineLeft = -1;   // -1: not in cloud yet
    for (int i = 0; i < 200; i++) {
      if (!lowCloud || i >= uSteps + 24 || T < 0.003 || t > t1) break;
      vec3 pos = VIEW_POS + dir * t;
      float h = length(pos) - GROUND_R;
      // flat-earth coordinates for the noise: the planet's curve only
      // matters for where the shell is, not for its texture
      vec3 local = vec3(pos.x, 0.0, pos.z);
      float dens = density(local, h, false);
      // a crevice: where the heap was but its carving took the cloud away;
      // the bulges around it shade it from the sky (taken before the light
      // march reuses gBase)
      float crevice = sat((gBase - dens) * 2.5);
      // a heavy base too thick for the light to tell its parts apart is
      // still drawn by them: the lumps that hang lowest catch less of the
      // light from the open horizon, and read darker
      float hang = mix(1.0, 1.45 - 0.9 * gLump, sat(max(uStorm, uDark * uFlat) * 0.8));
      if (dens > 0.001 && fineLeft < 0) {
        fineLeft = FINE_STEPS;
        t = max(t0, t - dt * 0.9);
        continue;
      }
      float st = fineLeft > 0 ? fineDt : dt;
      if (fineLeft > 0) fineLeft--;
      if (dens > 0.001) {
        float sigma = dens * SIGMA * mix(1.0, 2.2, uDark);
        float od = lightDepth(local, h);
        // multiple scattering as octaves (Wrenninge 2013): each bounce
        // carries half the energy, sees half the depth, scatters wider
        vec3 sun = vec3(0.0);
        float a = 1.0, b = 1.0, c = 1.0;
        for (int o = 0; o < 3; o++) {
          sun += a * phase(cosT, c) * exp(-od * b);
          a *= 0.5; b *= 0.4; c *= 0.6;
        }
        // light that has diffused all the way through: a thick slab lets
        // through about 1 / (1 + 0.75 τ (1 - g)) ≈ 1 / (1 + 0.11 τ) of the
        // irradiance, spread evenly over every direction (÷ π)
        // (a share of it: the rest is in the octaves above, and too much
        // of this even glow flattens a heap's lobes into one white mass)
        sun += 0.6 * max(uLightDir.y, 0.08) / PI / (1.0 + od * 0.2);
        // "powder": the dark creases of a cloud lit from behind the viewer
        float powder = 1.0 - exp(-sigma * 0.12);
        sun *= mix(1.0, powder * 2.0, sat(0.5 - 0.5 * cosT) * 0.6);
        float hf = sat((h - BASE) / 6.0);
        // skylight: the sky above, dimmed deep inside heavy cloud, the
        // ground (and city) below
        // skylight diffuses down through the cloud above as sunlight does
        // (the light march's depth stands in for it): thin spots glow,
        // thick ones go dark, which is what gives a storm's base its relief
        // (a deck is lit from below only by what has come through it: its
        // thick hearts go much darker than its thin rims, the relief of a
        // grey sky)
        float through = mix(1.0 / (1.0 + od * 0.08), exp(-od * 0.035),
                            max(uFlat * (1.0 - 0.6 * smoothstep(0.7, 1.0, uFlat)), uStorm * 0.7));
        // (deep in the folds between the lobes: what draws each billow)
        float ao = 1.0 - 0.75 * crevice;
        // (a fair-weather cloud's shadowed side is lit by the blue sky
        // around it, and reads blue: the photographs' look)
        vec3 amb = mix(ground, (zenith * mix(1.35, 1.0, uDark) + airglow) * mix(1.0, through, 0.85), sat(hf * 2.0 + 0.2))
                 * mix(1.0, 0.6, uDark * (1.0 - hf)) * ao * mix(hang, 1.0, sat(hf * 3.0));
        // (the sun as seen from this very point of the cloud)
        vec3 S = lightAt(pos) * sun + amb;
        // lightning: a point of light inside the tower, spread wide by
        // multiple scattering
        if (uFlash > 0.0) {
          float fd = length(vec3(local.x, h, local.z) - uFlashPos);
          S += flashCol * 1.6 * exp(-fd * 0.9) / (1.0 + fd * fd * 0.4);
        }
        S *= sigma;
        float stepT = exp(-sigma * st);
        vec3 Sint = (S - S * stepT) / sigma;
        scat += T * Sint;
        float took = T * (1.0 - stepT);
        distSum += took * t;
        wSum += took;
        T *= stepT;
      }
      t += st;
    }
    // aerial perspective: distant clouds sink into the haze toward the
    // horizon's colour
    float mean = wSum > 0.0 ? distSum / wSum : t0;
    float fade = exp(-mean * 0.006 * uHaze);
    // the march stops once almost nothing gets through; call that nothing,
    // or the sun (15,000× the sky) would still shine through as a dot
    // (squared beyond that: a thin cloud still dims the sun a lot more
    // than its look suggests, and its disk must not show through as a dot)
    T = clamp((T - 0.004) / 0.996, 0.0, 1.0);
    T *= T;
    // (that haze is in the storm's shadow too, so it barely glows)
    // (at night it is the city's glow that lights it, brightest low down:
    // the far cloud base over a town glows instead of sinking into black)
    scat = scat * fade + hazeCol * (1.0 - T) * (1.0 - fade);
    // the shell ends at MAX_DIST: fade what is left there into the sky
    float edge = lowCloud ? smoothstep(MAX_DIST, MAX_DIST * 0.6, t0) : 0.0;
    T = mix(1.0, T, edge);
    scat *= edge;
    // the thin high and mid sheets, behind the low clouds
    // (lit by the sky above them: deeper blue than the horizon)
    vec4 sh = sheets(dir, E, zenith * 1.1 + airglow, hazeCol, cosT);
    scat += T * sh.rgb;
    T *= sh.a;
    scat *= mix(1.0, 0.55, smoothstep(0.0, 0.35, below));
    // the fog and shafts lie in front of the clouds; the shafts' shadows
    // only darken open sky (a cloud's own haze is already in its shadow)
    // the sea mirrors the clouds only as much as water reflects at that
    // angle (Fresnel): a lot near the horizon, little at our feet
    if (below > 0.0) {
      float fr = 0.02 + 0.98 * pow(1.0 - below, 5.0);
      scat *= fr;
      T = mix(1.0, T, fr);
    }
    gl_FragColor = mix(vec4(fog.rgb + shafts + fog.a * scat, fog.a * T * (1.0 - dim)), air, landA);
  }
`;

export const SUNMASK_FRAGMENT = /* glsl */`
  ${CLOUD_COMMON}
  // ---- the sun close-up: just how much cloud stands in front of each
  // point of a small window round the sun, sharp (full detail, no
  // jitter, no history) for the crepuscular stripes to be cast from ----
  uniform vec2 uMaskC;
  uniform float uMaskR, uAspect;
  void main() {
    vec2 o = (gl_FragCoord.xy / uRes - 0.5) * 2.0 * uMaskR;
    vec2 suv = uMaskC + vec2(o.x / uAspect, o.y);
    vec2 ndc = suv * 2.0 - 1.0;
    vec3 dir = normalize(uCamFwd + ndc.x * uTan.x * uCamRight + ndc.y * uTan.y * uCamUp);
    gl_FragColor = vec4(1.0);
    if (uCover < 0.01 || dir.y < 0.0) return;
    float t0 = raySphere(VIEW_POS, dir, GROUND_R + BASE - 0.5);
    float t1 = raySphere(VIEW_POS, dir, GROUND_R + TOP);
    if (t0 < 0.0 || t0 > MAX_DIST) return;
    // (near clouds only: far ones are haze, and too small to cast stripes)
    t1 = min(t1, t0 + 25.0);
    const int N = 64;
    float dt = (t1 - t0) / float(N);
    float od = 0.0;
    for (int i = 0; i < N; i++) {
      vec3 pos = VIEW_POS + dir * (t0 + (float(i) + 0.5) * dt);
      float h = length(pos) - GROUND_R;
      od += density(vec3(pos.x, 0.0, pos.z), h, false) * dt;
      if (od * SIGMA > 8.0) break;
    }
    float T = exp(-od * SIGMA * mix(1.0, 2.2, uDark));
    gl_FragColor = vec4(T, T, T, 1.0);
  }
`;

// The clouds' shadow map (see sunVisible): a square of ground round the
// viewer, each texel what of the light gets through the clouds above it,
// along the light. Drawn a band of rows per frame.
export const SUNMAP_FRAGMENT = /* glsl */`
  ${CLOUD_COMMON}
  void main() {
    vec2 p0 = (gl_FragCoord.xy / float(SUN_MAP_N) - 0.5) * 2.0 * SUN_MAP_R;
    float v = uCover < 0.01 ? 1.0 : shadowAt(p0);
    gl_FragColor = vec4(v, v, v, 1.0);
  }
`;

// The weather map (see column()): weatherAt() for each texel's spot.
export const COLUMN_FRAGMENT = /* glsl */`
  ${CLOUD_COMMON}
  void main() {
    vec2 st = gl_FragCoord.xy / float(COL_N);
    gl_FragColor = weatherAt(colUnwarp(st * 2.0 - 1.0));
  }
`;

// Temporal accumulation: each frame's march (jittered) is blended into the
// running average, after clamping that average to what this frame's
// neighbourhood allows, so drifting clouds and lightning don't smear.
// (Interleaved, the march has one pixel in each uStride × uStride block,
// the one at uOffset: that pixel takes it, the rest keep their history,
// clamped by the marched pixels round them, until their turn comes; after
// Schneider's Nubis, which marches 1 in 16)
export const RESOLVE_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tCurrent, tHistory;
  uniform vec2 uTexel;
  uniform float uBlend, uStride;
  uniform vec2 uOffset;
  // the view now and the view the history was drawn from: the clouds are
  // seen from a fixed eye, so as the camera turns each one only moves
  // across the screen, and where it was is exact
  uniform vec3 uCamFwd, uCamRight, uCamUp, uPrevFwd, uPrevRight, uPrevUp;
  uniform vec2 uTan;
  varying vec2 vUv;

  void main() {
    vec2 p = floor(gl_FragCoord.xy);
    vec2 c = (floor(p / uStride) + 0.5) * uTexel;
    vec4 cur = texture2D(tCurrent, c);
    // where this pixel's sky was in the history
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 d = uCamFwd + ndc.x * uTan.x * uCamRight + ndc.y * uTan.y * uCamUp;
    float f = dot(d, uPrevFwd);
    vec2 h = vec2(dot(d, uPrevRight) / (f * uTan.x), dot(d, uPrevUp) / (f * uTan.y)) * 0.5 + 0.5;
    // (just turned into view: no history; this frame's march, smoothly
    // scaled up, until its own pixels come round)
    if (f <= 0.0 || any(lessThan(h, vec2(0.0))) || any(greaterThan(h, vec2(1.0)))) {
      gl_FragColor = texture2D(tCurrent, vUv);
      return;
    }
    vec4 lo = cur, hi = cur;
    for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec4 n = texture2D(tCurrent, c + vec2(x, y) * uTexel);
      lo = min(lo, n);
      hi = max(hi, n);
    }
    vec4 hist = clamp(texture2D(tHistory, h), lo, hi);
    bool mine = all(equal(mod(p, uStride), uOffset));
    gl_FragColor = mine ? mix(hist, cur, uBlend) : hist;
  }
`;
