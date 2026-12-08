// Post-processing for the HDR sky. Order:
//   sky (HDR, half-float) → bloom chain → composite (exposure, AgX, LUT
//   grade, vignette) into an 8-bit target at sky resolution → final blit
//   at screen resolution (dither, grain).
// The composite runs only when the sky changes (~20 Hz); the final blit is
// a single texture read, cheap enough for every frame rain is falling.

export const POST_VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Bloom, after Jorge Jimenez, "Next Generation Post Processing in Call of
// Duty: Advanced Warfare" (SIGGRAPH 2014): a 13-tap downsample per mip
// (Karis-averaged on the first, so the sun's few HDR pixels don't flicker
// as fireflies), then a 3×3 tent upsample added back up the chain. No
// threshold: everything blooms a little, in proportion to its energy,
// as light does in a lens.
export const BLOOM_DOWN_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSource;
  uniform vec2 uTexel;     // 1 / source size
  uniform float uKaris;    // 1 on the first downsample
  varying vec2 vUv;

  vec3 tap(vec2 o) { return texture2D(tSource, vUv + o * uTexel).rgb; }
  float weight(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))); }

  void main() {
    vec3 a = tap(vec2(-2, 2)), b = tap(vec2(0, 2)), c = tap(vec2(2, 2));
    vec3 d = tap(vec2(-2, 0)), e = tap(vec2(0, 0)), f = tap(vec2(2, 0));
    vec3 g = tap(vec2(-2, -2)), h = tap(vec2(0, -2)), i = tap(vec2(2, -2));
    vec3 j = tap(vec2(-1, 1)), k = tap(vec2(1, 1)), l = tap(vec2(-1, -1)), m = tap(vec2(1, -1));
    // five overlapping 2×2 boxes
    vec3 g0 = (j + k + l + m) * 0.25;
    vec3 g1 = (a + b + d + e) * 0.25;
    vec3 g2 = (b + c + e + f) * 0.25;
    vec3 g3 = (d + e + g + h) * 0.25;
    vec3 g4 = (e + f + h + i) * 0.25;
    vec4 w = vec4(1.0);
    float w0 = 1.0;
    if (uKaris > 0.5) {
      w0 = weight(g0);
      w = vec4(weight(g1), weight(g2), weight(g3), weight(g4));
    }
    w0 *= 0.5;
    w *= 0.125;
    vec3 sum = g0 * w0 + g1 * w.x + g2 * w.y + g3 * w.z + g4 * w.w;
    gl_FragColor = vec4(sum / (w0 + w.x + w.y + w.z + w.w), 1.0);
  }
`;

export const BLOOM_UP_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSource;
  uniform vec2 uTexel;
  uniform float uRadius;
  varying vec2 vUv;

  vec3 tap(vec2 o) { return texture2D(tSource, vUv + o * uTexel * uRadius).rgb; }

  void main() {
    vec3 sum = tap(vec2(-1, 1)) + tap(vec2(0, 1)) * 2.0 + tap(vec2(1, 1))
             + tap(vec2(-1, 0)) * 2.0 + tap(vec2(0, 0)) * 4.0 + tap(vec2(1, 0)) * 2.0
             + tap(vec2(-1, -1)) + tap(vec2(0, -1)) * 2.0 + tap(vec2(1, -1));
    gl_FragColor = vec4(sum / 16.0, 1.0);
  }
`;

// AgX (Troy Sobotka; the Filament/three.js form) with a "punchy" look: it
// compresses highlights toward white without the hue skews of per-channel
// curves, so a sunset stays orange instead of sliding to olive.
const AGX = /* glsl */`
  vec3 agx(vec3 c) {
    const mat3 toRec2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880),
                                vec3(0.0433, 0.0113, 0.8956));
    const mat3 fromRec2020 = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006),
                                  vec3(-0.0728, -0.0083, 1.1187));
    const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
                            vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
                            vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
    const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
                             vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
                             vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
    const float minEv = -12.47393, maxEv = 4.026069;
    c = inset * (toRec2020 * c);
    c = clamp((log2(max(c, 1e-10)) - minEv) / (maxEv - minEv), 0.0, 1.0);
    vec3 x2 = c * c, x4 = x2 * x2;
    c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
    // the look: a little more contrast and saturation than AgX's neutral base
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = pow(max(c, 0.0), vec3(1.2));
    luma = pow(max(luma, 0.0), 1.2);
    c = luma + 1.3 * (c - luma);
    c = outset * c;
    c = pow(max(c, 0.0), vec3(2.2));
    c = clamp(fromRec2020 * c, 0.0, 1.0);
    // linear to sRGB
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
`;

// a 2D integer hash of the pixel: white noise, no pattern between pixels
// (the dither and the grain)
const HASH_GLSL = /* glsl */`
  // (a 2D integer hash: each pixel its own value, no pattern between them)
  float hash12(vec2 p, uint salt) {
    uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u) + salt;
    uint n = (q.x ^ q.y) * 1597334673u;
    n ^= n >> 16u;
    n *= 2246822519u;
    n ^= n >> 13u;
    return float(n) * (1.0 / 4294967295.0);
  }
  // ±1 step of 8-bit colour, triangular (two values' difference): spread
  // under a rounding to 8 bits, it hides the steps evenly
  float dither8(vec2 p) {
    return (hash12(p, 7919u) - hash12(p, 104729u)) / 255.0;
  }
`;

// the grade as a function, kept to verify the baked LUTs against
// (?grade=fn); same maths as scripts/sky/lutFormat.cjs baseGrade
const GRADE_FN = /* glsl */`
  vec3 gradeFn(vec3 c) {
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 0.9);
    c = c * c * (3.0 - 2.0 * c) * 0.35 + c * 0.65;
    c += vec3(-0.012, 0.004, 0.03) * (1.0 - l) + vec3(0.035, 0.01, -0.025) * l;
    return c * 0.93 + vec3(0.035, 0.045, 0.065);
  }
`;

export const COMPOSITE_FRAGMENT = /* glsl */`
  precision highp float;
  precision highp sampler3D;
  uniform sampler2D tHdr, tBloom, tExposure, tMeter;
  uniform sampler3D tLutA, tLutB, tLutC;
  uniform float uBloom, uExpoMax, uExpoBias, uLutMix, uLutOver, uVignette, uMeter;
  uniform int uGradeMode;  // 0 none, 1 function, 2 LUTs
  varying vec2 vUv;
  ${AGX}
  ${GRADE_FN}

  // 32³ LUT with the half-texel correction, so 0 and 1 land on texel centres
  vec3 lut(sampler3D t, vec3 c) { return texture(t, c * (31.0 / 32.0) + 0.5 / 32.0).rgb; }
  ${HASH_GLSL}

  void main() {
    // the bloom chain sums its five levels; divide back to unit energy
    vec3 hdr = mix(texture2D(tHdr, vUv).rgb, texture2D(tBloom, vUv).rgb * 0.2, uBloom);
    // auto-exposure: the clear sky's log-average (from the atmosphere)
    // moved part of the way toward the scene's as rendered, clouds and all
    // (a 4×4 log-average of the smallest bloom mip), as a camera meters;
    // only part of the way, so a storm still reads darker than a clear
    // day. Capped so night stays night, then the theme's offset.
    float clearAvg = texture2D(tExposure, vec2(0.5)).r;
    float logSum = 0.0;
    for (int y = 0; y < 4; y++)
    for (int x = 0; x < 4; x++) {
      vec3 m = texture2D(tMeter, (vec2(x, y) + 0.5) / 4.0).rgb;
      logSum += log(max(dot(m, vec3(0.2126, 0.7152, 0.0722)), 1e-7));
    }
    float avg = exp(mix(log(clearAvg), logSum / 16.0, uMeter));
    float expo = min(0.18 / avg, uExpoMax) * uExpoBias;
    vec3 c = agx(hdr * expo);
    if (uGradeMode == 1) c = clamp(gradeFn(c), 0.0, 1.0);
    if (uGradeMode == 2) {
      // time of day: two LUTs blended; weather: pulled toward overcast
      vec3 g = mix(lut(tLutA, c), lut(tLutB, c), uLutMix);
      c = mix(g, lut(tLutC, c), uLutOver);
    }
    float v = length((vUv - 0.5) * vec2(1.0, 1.25));
    c *= 1.0 - uVignette * smoothstep(0.35, 0.95, v);
    // dithered as it is rounded to the 8-bit picture: the last pass
    // stretches this to the screen, and the steps of a slow gradient
    // (an overcast, a clear sky's blue), baked in here, came out as
    // soft rings rippling across it, which its own dither can't undo
    c += dither8(gl_FragCoord.xy);
    // (alpha: where the stars get through, for the last pass)
    gl_FragColor = vec4(c, texture2D(tHdr, vUv).a);
  }
`;

// The film style (skyStyle.js): the grain and the matte print of the
// reference photographs. Grain cells a little over a CSS pixel across, in
// two sizes (fine grain and its clumps), each colour layer a little apart,
// as film's three emulsions are; strongest in the mid-tones, still clear
// in a bright sky; a new pattern each frame drawn (uFilmSeed), as film
// moves through the gate. And the print: blacks lifted, whites softened.
//
// And the halftone style: the sky printed in one ink on paper, as an old
// magazine plate (its colours follow the weather: inkPalette.js),
// through a 45° screen of dots ~4.5 CSS pixels apart.
// A dot of paper in each cell, as big as the tone there is light (area =
// lightness), so a cloud is nearly all paper with ink pinpricks and the
// sky open paper dots in ink; antialiased to the pixel.
export const FILM_GLSL = /* glsl */`
  uniform float uFilm, uFilmSeed, uFilmPx, uHalftone, uUiOn;
  // the halftone's two inks, following the weather (post/inkPalette.js)
  uniform vec3 uInk, uPaper;
  // where the page's text sits (precipitation/glass.js setUi): the print
  // goes smooth behind it, so the text stays readable
  uniform sampler2D tUiMask;
  float quietAt(vec2 uv) { return uUiOn > 0.5 ? texture2D(tUiMask, uv).r : 0.0; }
  float filmHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec3 halftone(vec3 c, vec2 frag, float quiet) {
    if (uHalftone <= 0.0) return c;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // (darkened toward the shadows, as the plate was made: the sky mostly
    // ink with small dots, a cloud's shading still drawn in its dots)
    float tone = pow(clamp((l - 0.08) / 0.88, 0.0, 1.0), 1.5);
    float cell = uFilmPx * 3.6;
    vec2 r = mat2(0.7071, -0.7071, 0.7071, 0.7071) * frag / cell;
    vec2 f = fract(r) - 0.5;
    // (each dot a touch irregular, as ink spreads in paper)
    float rag = (filmHash(floor(r) + 0.5) - 0.5) * 0.05;
    float rad = sqrt(tone / 3.14159) + rag;
    float aa = 0.7 / cell;
    float paper = smoothstep(rad + aa, rad - aa, length(f));
    // (and a breath of the scene's own hue, so a sunset's gold still shows
    // where it is)
    vec3 hue = c / max(l, 0.04);
    vec3 sheet = mix(uPaper, clamp(uPaper * hue, 0.0, 1.0), 0.15);
    vec3 ink = mix(uInk, clamp(uInk * hue, 0.0, 1.0), 0.1);
    // (behind text: the two inks blended evenly, as light as the scene
    // was, which is what the text's colour was chosen against)
    float li = dot(ink, vec3(0.2126, 0.7152, 0.0722));
    float ls = dot(sheet, vec3(0.2126, 0.7152, 0.0722));
    paper = mix(paper, clamp((l - li) / (ls - li), 0.0, 1.0), quiet * 0.9);
    return mix(c, mix(ink, sheet, paper), uHalftone);
  }
  vec3 film(vec3 c, vec2 frag, float quiet) {
    if (uFilm <= 0.0) return c;
    vec2 p = floor(frag / uFilmPx) + uFilmSeed * vec2(37.1, 17.3);
    vec2 pc = floor(frag / (uFilmPx * 2.3)) + uFilmSeed * vec2(11.7, 53.9);
    // (two hashes summed: a softer, bell-shaped spread than one)
    float fine = filmHash(p) + filmHash(p + 71.3) - 1.0;
    float clump = filmHash(pc) - 0.5;
    vec3 dye = vec3(filmHash(p + 3.1), filmHash(p + 7.7), filmHash(p + 1.3)) - 0.5;
    vec3 n = vec3(fine * 0.75 + clump * 0.6) + dye * 0.25;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float amt = 0.032 + 0.045 * (1.0 - abs(l * 2.0 - 1.0));
    c += n * amt * uFilm * (1.0 - 0.5 * quiet);
    float matte = uFilm * (1.0 - uHalftone) * 0.8;
    return mix(c, c * 0.94 + vec3(0.03, 0.032, 0.038), matte);
  }
`;

// The grain and the dither: white noise from an integer hash of the pixel,
// fixed to the screen (not animated), so it can't crawl. (Interleaved
// gradient noise was here: made to be averaged over frames, held still its
// lattice shows, fine slanted lines ~15 px apart rippling across a smooth
// sky, plain on a phone's screen)
export const FINAL_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky, tStars, tPoints;
  uniform float uGrain, uStars, uMoonWash, uTime, uGlow;
  varying vec2 vUv;
  ${FILM_GLSL}

  ${HASH_GLSL}

  void main() {
    vec4 sky = texture2D(tSky, vUv);
    vec3 c = sky.rgb;
    // the stars, at the screen's own sharpness (celestial/starField.js),
    // where the sky lets them through (its alpha: the night's clear share
    // past the clouds, the land and the moon)
    if (uStars > 0.5 && sky.a > 0.003) {
      // the faint ones (steady: too faint to see flicker) and the
      // catalogue's, each twinkling on its own (celestial/starField.js)
      vec3 st = texture2D(tStars, vUv).rgb + texture2D(tPoints, vUv).rgb;
      // a star shows by its contrast with the sky behind it: the faint ones
      // go first, by the moon, low in the city's glow, in twilight and
      // under a bright moon, and the brightest stay (the limiting magnitude)
      float bg = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float stL = dot(st, vec3(0.2126, 0.7152, 0.0722));
      // (a city's glow too: from a dark site the faint ones crowd in)
      st *= stL / (stL + bg * mix(0.12, 0.6, uMoonWash) * mix(0.5, 1.6, uGlow) + 1e-5);
      // (added as light, not paint: the picture is display-encoded, the
      // stars' values are linear)
      c = pow(pow(max(c, 0.0), vec3(2.2)) + st * sky.a, vec3(1.0 / 2.2));
    }
    float n = hash12(gl_FragCoord.xy, 0u);
    // a fine film grain, strongest in the mid-tones, as on film
    float mid = 1.0 - abs(dot(c, vec3(0.333)) * 2.0 - 1.0);
    c += (n - 0.5) * uGrain * mid;
    float quiet = quietAt(vUv);
    c = film(halftone(c, gl_FragCoord.xy, quiet), gl_FragCoord.xy, quiet);
    // and a dither below one 8-bit step, which is what stops gradients banding
    c += dither8(gl_FragCoord.xy);
    gl_FragColor = vec4(c, 1.0);
  }
`;
