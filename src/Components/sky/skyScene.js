// The sky behind the app, drawn with three.js. Two passes share one canvas:
//   1. a full-screen shader for the sky itself: its colour by day or night,
//      the sun or the moon in its current phase, stars, drifting clouds, mist and the
//      glow of lightning;
//   2. rain (lit, motion-blurred streaks in three depths; precipitation/)
//      and snowflakes in front of a perspective camera, so near ones are
//      big and fast and far ones small and slow.
// Everything moves on the GPU from a clock; the CPU only eases a handful of
// numbers toward the next city's weather, so changing city fades the sky
// across rather than cutting.
import {
  Color, DataTexture, DataUtils, FloatType, HalfFloatType, Mesh, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry,
  Scene,
  ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer, LinearFilter,
  RGBAFormat, SRGBColorSpace, TextureLoader,
} from 'three';
import { landmarkById, skylineData } from './land/landmarks';
import { nightCamera } from './celestial/nightCamera';
import { EMPTY_SKY } from './skyParams';
import { illumination, moonBrightness } from './celestial/moonPhase';
import createAtmosphere, { canRenderAtmosphere } from './atmosphere/createAtmosphere';
import { createView, SKY_ONLY_NDC } from './atmosphere/view';
import { ATMOSPHERE_COMMON, SKYVIEW_LOOKUP } from './atmosphere/shaders';
import createPost from './post/createPost';
import { FILM_GLSL } from './post/shaders';
import { inkFor } from './post/inkPalette';
import { createFrameWatch, isMobile } from './quality';
import createClouds, { MASK_RADIUS } from './clouds/createClouds';
import createStarField from './celestial/starField';
import { auroraTonight } from './celestial/aurora';
import createRain from './precipitation/rain';
import createSnow from './precipitation/snow';
import createGlass from './precipitation/glass';
import createLightning, { flashAt, flashNow } from './precipitation/lightning';
import createSkyLenses from './skyLenses';
import {
  hasLenses, lensLook, readLenses, setLensEngine, setLensRequest,
} from './lenses';
import {
  skyOrientation, horizontal, sunEquatorial,
} from './celestial/skyOrientation';
import { gradeWeights } from './post/gradeLuts';
import { LAND_COMMON, LAND_SHADE } from './land/shaders';
import COAST from './land/coast';
import WEATHER_MAP from './clouds/weatherMap';
import createGpuTimer from './perf/gpuTimer';
import { lightFor, lightMoved } from './skyLight';
import grassWindFor from './land/grassWind';
import { easeFrost } from './glassFrost';

// how often the sky behind the text is measured, for its tone (seconds)
const TONE_EVERY = 1.5;

const KEYS = Object.keys(EMPTY_SKY);

const SKY_VERTEX = /* glsl */`
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const SKY_FRAGMENT = /* glsl */`
  precision highp float;
  uniform vec2 uRes;
  uniform float uFogOd;
  uniform float uTime, uCover, uDark, uFog, uDay, uWind, uFlash, uRain, uSnow;
  // where the lightning is (km round the viewer: over its strike)
  uniform vec3 uFlashAt;
  uniform float uThemeDark, uMoonPhase, uMoonNorth, uMoonLit, uMoonUp, uGlow, uHeight, uRising;
  // what the moon shines through (clouds/genus.js): ice (cirrostratus and
  // kin: the 22° halo) and water droplets (altocumulus, thin cloud edges:
  // the corona)
  uniform float uMoonIce, uMoonWater;
  uniform vec3 uBg;
  uniform float uGradeAmt;
  // This shader writes HDR radiance (relative to sunlight = 1) on the
  // physical path, and finished display colour on the painted one. Layers
  // designed in display terms (stars, moon, lightning) are scaled by
  // toHdr = 1 / exposure on the physical path, so they land where they
  // were meant to after tone mapping.
  float toHdr = 1.0;

  #ifdef PHYSICAL
  ${ATMOSPHERE_COMMON}
  ${SKYVIEW_LOOKUP}
  uniform sampler2D tTransmittance, tSkySun, tSkyMoon, tExposure, tLight, tClouds, tSunMask;
  uniform float uMaskR;
  // (the screen-space stripes on or off: ?rays=0, for comparing)
  uniform float uRays;
  uniform sampler2D tStars, tMoon, tMoonHeight;
  uniform vec3 uSunDir, uMoonDir, uCamFwd, uCamRight, uCamUp;
  uniform vec2 uTan, uSunP, uMoonP;
  uniform float uSunLight, uMoonLight, uExpoMax, uGlowAmount;
  // the aurora: toward the nearer magnetic pole (taken as the geographic
  // one), how active it is tonight (0-1), how far off its oval lies (km,
  // poleward of us; negative past it)
  uniform vec3 uNorth;
  uniform float uAurora, uAuroraN;

  // the shared light (see atmosphere LIGHT_FRAGMENT)
  vec3 sharedLight(float i) { return texture2D(tLight, vec2((i + 0.5) / 4.0, 0.5)).rgb; }

  // what keeps a moonless night from being black: airglow high up, and the
  // city's sodium/LED glow low down (more of it reflected off cloud)
  float aurHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float aurNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(aurHash(i), aurHash(i + vec2(1, 0)), u.x),
               mix(aurHash(i + vec2(0, 1)), aurHash(i + vec2(1, 1)), u.x), u.y);
  }
  // The northern (or southern) lights: curtains of light hanging 100 to
  // 300 km up along the auroral oval, each a thin sheet a few km thick
  // folded along its length. A ray meets a sheet once, at some height:
  // the light there is atomic oxygen's green (557.7 nm) from the sharp
  // lower edge at ~100 km fading upward, its red (630 nm) above ~180 km,
  // and molecular nitrogen's pink-violet fringe along the lower edge in
  // a strong display. Brightest where the sheet is seen edge-on, striated
  // by vertical rays along the field lines, slowly drifting
  vec3 aurora(vec3 dir) {
    // (and only once the sun is well down: in a twilight still bright
    // enough to light the land it is washed out)
    float dusk = smoothstep(-0.035, -0.17, normalize(uSunDir).y);
    if (uAurora < 0.005 || dir.y < -0.03 || dusk < 0.001) return vec3(0.0);
    vec3 east = normalize(cross(uNorth, vec3(0.0, 1.0, 0.0)));
    float dn = dot(dir, uNorth), de = dot(dir, east);
    float el = max(dir.y, 0.0);
    vec3 sum = vec3(0.0);
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      // (the arcs: the main one, a fainter one poleward, one equatorward)
      float N0 = uAuroraN + (fk == 0.0 ? 0.0 : fk == 1.0 ? 70.0 : -55.0);
      if (dn * N0 <= 0.0) continue;
      float t = N0 / dn, pe = 0.0, slope = 0.0;
      for (int it = 0; it < 3; it++) {
        pe = t * de;
        float a1 = pe * 0.006 + fk * 2.1 + uTime * 0.01, a2 = pe * 0.017 + fk * 4.0 - uTime * 0.02;
        float wav = 60.0 * sin(a1) + 22.0 * sin(a2)
                  + 70.0 * (aurNoise(vec2(pe * 0.008 + fk * 13.0, uTime * 0.005)) - 0.5);
        slope = 0.36 * cos(a1) + 0.37 * cos(a2);
        t = (N0 + wav) / dn;
        if (t <= 0.0) break;
      }
      if (t <= 0.0 || t > 2600.0) continue;
      // (how many km of the curtain's length a pixel spans there: where it
      // is seen end-on, its fine rays are too fine to draw, only their
      // glow; looking along it, the fold can't be solved, so it fades)
      float rd = abs(de / dn);
      float dpe = t * 0.0018 * (1.0 + rd) * (1.0 + rd);
      float grazeOk = smoothstep(0.06, 0.2, abs(dn) / max(length(vec2(dn, de)), 1e-4));
      // (its height there, the earth curving away under it)
      float hk = t * el + t * t / 12742.0;
      float base = 98.0 + 14.0 * aurNoise(vec2(pe * 0.025, fk * 5.0));
      float topH = mix(200.0, 330.0, uAurora);
      if (hk < base - 4.0 || hk > topH) continue;
      float lowE = smoothstep(base - 2.0, base + 3.0, hk) * (1.0 - smoothstep(topH - 60.0, topH, hk));
      float green = exp(-max(hk - base, 0.0) / mix(35.0, 55.0, uAurora));
      float red = smoothstep(160.0, 240.0, hk) * (0.08 + 0.3 * uAurora);
      float pink = exp(-pow((hk - base) / 7.0, 2.0)) * smoothstep(0.5, 0.9, uAurora);
      // (rays up the field lines, some bright, some faint; and along its
      // length the curtain brightens and fades)
      float r1 = mix(aurNoise(vec2(pe * 0.5 + fk * 7.0, uTime * 0.15)), 0.5, smoothstep(0.6, 2.5, dpe));
      float r2 = mix(aurNoise(vec2(pe * 1.7, fk + uTime * 0.3)), 0.5, smoothstep(0.2, 0.8, dpe));
      float rays = 0.3 + 0.7 * smoothstep(0.2, 0.9, r1 * 0.7 + r2 * 0.3);
      float along = smoothstep(0.15, 0.65, aurNoise(vec2(pe * 0.004 + fk * 3.0, 1.0 + uTime * 0.003)));
      vec3 em = vec3(0.12, 1.0, 0.32) * green + vec3(1.0, 0.1, 0.18) * red + vec3(0.75, 0.15, 0.9) * pink;
      // (through the sheet, ~6 km thick, at its angle)
      vec3 nr = normalize(uNorth - east * slope);
      float path = 6.0 / max(abs(dot(dir, nr)), 0.15);
      sum += em * lowE * rays * along * path * grazeOk * (fk == 0.0 ? 1.0 : 0.55);
    }
    // (dimmed and reddened low down by the air it shines through)
    float air = smoothstep(-0.03, 0.12, dir.y);
    sum *= mix(vec3(0.6, 0.35, 0.3), vec3(1.0), air) * air;
    return sum * uAurora * 1.2e-3 * dusk;
  }
  vec3 nightGlow(vec3 dir) {
    float alt = max(dir.y, 0.0);
    vec3 airglow = vec3(0.3, 0.45, 1.0) * 1.1e-3 * (0.65 + 0.35 * exp(-alt * 3.0));
    vec3 city = CITY_GLOW * 2.0e-3 * exp(-alt * 6.0) * (0.5 + uCover * 1.2);
    return airglow + city + aurora(dir);
  }

  // the sky's radiance in a direction: sunlight and moonlight scattered by
  // the air. Below the horizon (there is no ground here) the horizon haze
  // simply continues, as over the sea.
  vec3 skyRadiance(vec3 dir) {
    // below the horizon, look back up at a shallow angle (haze reflected
    // off water), dimmer the further down: no hard line, no flat band
    float below = max(-dir.y, 0.0);
    vec3 d = normalize(vec3(dir.x, max(dir.y, 0.0) + 0.0015 + below * 0.12, dir.z));
    vec3 L = lutSkyView(tSkySun, d, uSunDir) * uSunLight
           + lutSkyView(tSkyMoon, d, uMoonDir) * uMoonLight
           + nightGlow(d);
    return L * mix(1.0, 0.55, smoothstep(0.0, 0.35, below));
  }
  ${LAND_COMMON}
  #endif

  // a hash without sin(): sin of large numbers is imprecise on phone GPUs
  // and turns into visible garbage (after Dave Hoskins' "hash without sine")
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }

  // a cloud layer: billowing fbm, its edges sharpened by how much sky is cloud
  float clouds(vec2 p, float drift, float cover) {
    vec2 q = p + vec2(drift, 0.0);
    q += 0.35 * vec2(noise(q * 0.8 + uTime * 0.01), noise(q * 0.8 - 7.3)) - 0.17;
    float n = fbm(q);
    float edge = 1.0 - cover;
    return smoothstep(edge - 0.12, edge + 0.22, n * (0.55 + cover * 0.6));
  }

  // the film look of the reference photos: soft S-curve, blacks lifted to
  // a blue-grey, shadows leaning teal and highlights warm, a little faded
  vec3 grade(vec3 c, vec2 uv) {
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 0.9);
    c = c * c * (3.0 - 2.0 * c) * 0.35 + c * 0.65;
    c += vec3(-0.012, 0.004, 0.03) * (1.0 - l) + vec3(0.035, 0.01, -0.025) * l;
    c = c * 0.93 + vec3(0.035, 0.045, 0.065);
    float v = length((uv - 0.5) * vec2(1.0, 1.25));
    return c * (1.0 - 0.22 * smoothstep(0.35, 0.95, v));
  }

  #ifdef PHYSICAL
  // how much cloud the sun's light gets past at a screen point: the sharp
  // close-up near the sun, the main cloud texture beyond it. Hardened, so
  // the stripes cast from it have edges
  float sunOcc(vec2 at, vec2 sunUv, float aspect) {
    float a = texture2D(tClouds, at).a;
    vec2 o = (at - sunUv) * vec2(aspect, 1.0) / (2.0 * uMaskR) + 0.5;
    float e = max(abs(o.x - 0.5), abs(o.y - 0.5));
    if (e < 0.5) a = mix(texture2D(tSunMask, o).r, a, smoothstep(0.42, 0.5, e));
    return smoothstep(0.25, 0.75, a);
  }
  // the clouds' own weather map (shared uniforms with the march), for the
  // land under them
  precision highp sampler3D;
  uniform sampler3D tShape;
  uniform float uStorm, uFlat, uAs, uCs;
  ${WEATHER_MAP}
  ${LAND_SHADE}
  ${COAST}
  // which row of land is at this point of the screen (-1 none)
  float rowAt(vec2 at) {
    vec2 n = at * 2.0 - 1.0;
    return landHit(normalize(uCamFwd + n.x * uTan.x * uCamRight + n.y * uTan.y * uCamUp)).x;
  }
  // (this pixel's own row, set as the land is drawn)
  // the clouds' texture, magnified smoothly: it is rendered at a fraction
  // of the screen (a quarter on lite), and plain bilinear filtering left
  // its texel grid as steps along a cloud's edge. A cubic B-spline over the
  // 4x4 texels round the point, in four bilinear taps (the weights folded
  // into where each tap lands): soft as a cloud's edge is, no stairs, no
  // ringing (its weights are never negative)
  vec4 cloudsSmooth(vec2 uv) {
    vec2 size = vec2(textureSize(tClouds, 0));
    vec2 p = uv * size - 0.5;
    vec2 f = fract(p);
    vec2 i = p - f;
    vec2 f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
    vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
    vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
    vec2 w3 = f3 / 6.0;
    vec2 g0 = w0 + w1, g1 = w2 + w3;
    vec2 h0 = (i - 0.5 + w1 / g0) / size;
    vec2 h1 = (i + 1.5 + w3 / g1) / size;
    return (texture2D(tClouds, vec2(h0.x, h0.y)) * g0.x + texture2D(tClouds, vec2(h1.x, h0.y)) * g1.x) * g0.y
         + (texture2D(tClouds, vec2(h0.x, h1.y)) * g0.x + texture2D(tClouds, vec2(h1.x, h1.y)) * g1.x) * g1.y;
  }
  float gLandRow = -1.0;
  // (on the skyline's edge: the sky behind it and the land, apart, so
  // each takes its own clouds before they are blended)
  vec3 gSkyBehind = vec3(0.0), gLandCol = vec3(0.0);
  // is the land at this point of the screen?
  bool landAt(vec2 at) {
    vec2 n = at * 2.0 - 1.0;
    return landHit(normalize(uCamFwd + n.x * uTan.x * uCamRight + n.y * uTan.y * uCamUp)).x >= 0.0;
  }
  #endif
  // (declared for every tier: the last line writes it)
  // how much of a star behind this pixel gets through to us: the night's
  // clear share, less the land, the clouds and the moon's disk in front.
  // Written to the HDR alpha; the last pass adds the full-sharpness stars
  // by it (post/shaders.js)
  float gStarVis = 0.0;
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    float aspect = uRes.x / uRes.y;
    vec2 p = vec2(uv.x * aspect, uv.y);
    float night = 1.0 - uDay;
    float glow = uGlow;

    float grey = clamp(uCover * 0.6 + uDark * 0.5, 0.0, 1.0);
    float h = uv.y;
    // how much of this pixel is land (in front of the sky and the clouds)
    float landA = 0.0;
  #ifdef PHYSICAL
    // auto-exposure: bring the sky's log-average luminance to mid-grey, but
    // only so far, so that night stays dark
    float expo = min(0.18 / texture2D(tExposure, vec2(0.5)).r, uExpoMax);
    toHdr = 1.0 / expo;
    vec2 ndc = uv * 2.0 - 1.0;
    vec3 dir = normalize(uCamFwd + ndc.x * uTan.x * uCamRight + ndc.y * uTan.y * uCamUp);
    vec3 radiance = skyRadiance(dir);
    // under a cloud deck the sky is what the deck scatters: the zenith's
    // light, greyed and dimmed by how heavy it is
    vec3 zenith = sharedLight(0.0) + nightGlow(vec3(0.0, 1.0, 0.0));
    // a deck glows with sunlight diffused through it (its colour kept, so a
    // golden-hour deck stays faintly warm) on top of the skylight
    vec3 sunAbove = sharedLight(2.0);
    vec3 diffuse = overcastLight(sunAbove * 0.1 + zenith * 0.7, smoothstep(0.6, 0.95, uCover) * 0.6)
                 + nightGlow(vec3(0.0, 0.2, -1.0));
    float dl = dot(diffuse, vec3(0.2126, 0.7152, 0.0722));
    vec3 deck = mix(vec3(dl), diffuse, 0.35 * (1.0 - uDark * 0.75)) * mix(1.5, 0.35, uDark) * (0.85 + 0.3 * h);
    // (the volumetric clouds cover most of it; this greys the gaps a little)
    radiance = mix(radiance, deck, grey * 0.35);

    // the sun: its true size (0.53°), limb-darkened, at its true radiance:
    // sunlight through the air in front of it spread over its tiny disk,
    // ~15,000× the sky's. Bloom spreads it; the aureole term is Mie forward
    // scattering too narrow for the sky-view LUT to hold.
    vec3 sunT = lutTransmittance(tTransmittance, VIEW_POS, uSunDir) * uSunLight;
    float ang = safeAcos(dot(dir, uSunDir));
    float pix = 2.0 * uTan.y / uRes.y;
    float sunR = max(0.00465, pix * 1.5);
    float x = clamp(ang / sunR, 0.0, 1.0);
    float limb = 1.0 - 0.6 * (1.0 - sqrt(1.0 - x * x));
    float disk = 1.0 - smoothstep(sunR - pix, sunR + pix, ang);
    // cloud optical depth: the disk is ~15,000× the sky, so even 8% of it
    // would burn through a deck; it falls off exponentially instead and is
    // gone under a closed one, as a real sun is
    // (the clouds in front of it are composited over it below)
    vec3 sunDisk = sunT * disk * limb / (PI * sunR * sunR);
  #ifndef PHYSICAL
    radiance += sunDisk;
  #endif
    radiance += sunT * (0.03 * exp(-ang * 45.0) + 0.006 * exp(-ang * 7.0));

    // ---- the sea, or the land (land/shaders.js) ----
    // (compiled only for the land scene: in the sky alone the horizon is
    // under the screen's bottom edge, and the land's shading is most of
    // this shader, seconds of compiling on the page's first frame)
  #ifdef LAND
    {
      // the horizon's colour in this direction: what the far sea and the
      // far hills sink into (in a storm's shadow, as the haze is)
      vec3 hz = mix(skyRadiance(normalize(vec3(dir.x, 0.004, dir.z))), deck, grey * 0.35)
              * mix(1.0, 0.15, uCover * uDark);
      gLandDeck = deck;
      vec3 lh = landHit(dir);
      gLandRow = lh.x;
      if (dir.y < 0.0 && uLand < 0.999) {
        // (the sun on the water dims as cloud covers it)
        float seen = texture2D(tClouds, clamp(vec2(uSunP.x / aspect, uSunP.y), 0.0, 1.0)).a;
        gSeaEyeM = mix(EYE_KM * 1000.0, COAST_EYE, uCoast);
        radiance = seaColor(dir, pix, hz, deck, grey, seen);
      }
      if (lh.x >= 0.0) {
        // (the skyline's edge, antialiased: how far under the crest this
        // pixel's centre lies, in pixels; against a further row behind it,
        // left hard, as both are land)
        // (measured square to the outline, not straight down: a tree's
        // steep sides are edges too, which straight down they never were)
        float cover = 1.0;
        if (lh.x > 4.5) {
          // (the landmark's skyline: against the sky only)
          float b = bearingOf(dir);
          float under = (markAt(b).x - dir.y / max(length(dir.xz), 1e-4)) / pix;
          if (under < 1.0) {
            float db = degrees(pix) * 2.0;
            float slope = (markAt(b + db).x - markAt(b - db).x) / (2.0 * radians(db));
            under /= sqrt(1.0 + slope * slope);
            if (landHit(normalize(dir + uCamUp * pix)).x < 0.0) cover = smoothstep(0.0, 1.0, under);
          }
        } else if (lh.x < 3.5) {
          int ri = int(lh.x);
          float under = lh.z / landLayer(ri).x / pix;
          if (under < 3.0) {
            float az = landAz(dir);
            float slope = (landTop(ri, az + pix) - landTop(ri, az - pix)) / (2.0 * pix);
            under /= sqrt(1.0 + slope * slope);
            if (under < 1.0) {
              // (only against the sky: the edge is left hard against a row
              // of land behind)
              vec3 side = -uCamRight * pix * sign(slope);   // (outward: downhill)
              if (landHit(normalize(dir + uCamUp * pix)).x < 0.0
                  || landHit(normalize(dir + side)).x < 0.0)
                cover = smoothstep(0.0, 1.0, under);
            }
          }
        }
        landA = uLand * cover;
        float shade = mix(1.0, 0.06, uCover * uDark * uDark);
        gSkyBehind = radiance;
        gLandCol = lh.x > 4.5 ? markColor(dir, lh, hz, shade, pix, night)
                              : landColor(dir, lh, hz, shade, pix, night);
        // lightning lights the land: the glowing cloud base over it all,
        // and the channel itself, the ground near the strike most (falling
        // off with the distance from it). A close strike throws the
        // foreground out of the dark for an instant: wet ground and grass,
        // a cool grey-green, seen through the rain between
        if (uFlash > 0.001) {
          vec3 P = dir * lh.y;
          float d = length(P.xz - uFlashAt.xz);
          float near = 1.0 / (1.0 + d * d * 0.1);
          vec3 albedo = vec3(0.075, 0.085, 0.07);
          float through = exp(-lh.y * (0.03 + 0.12 * uRain));
          gLandCol += vec3(0.8, 0.85, 1.0) * albedo * uFlash * (5.0 + 30.0 * near) * through * toHdr;
        }
        // (the sky seen under a parasol tree's crown: as the skyline's
        // antialiased edge is, the sky's share of the pixel, with the
        // clouds and haze over it; and the horizon's sky, not the sky
        // model's below it, which no one ever sees)
        landA *= 1.0 - gSeeThru;
        gSkyBehind = mix(gSkyBehind, hz, gSeeThru);
        radiance = mix(radiance, gLandCol, landA);
      }
    }
  #endif

    vec3 col = radiance;
    // shared light for everything else: what the sun (or moon) and sky lend
    // a cloud 3 km up, and the colour of the horizon haze
    vec3 sunAtCloud = sunAbove;
    // a closed deck shades itself: little direct light reaches the
    // undersides we see, which is why storms stay slate even at sunset
    sunAtCloud *= 1.0 - 0.9 * smoothstep(0.55, 1.0, uCover);
    vec3 horizonRad = overcastLight(sharedLight(1.0), smoothstep(0.6, 0.95, uCover) * 0.85)
                    + nightGlow(vec3(0.0, 0.03, -1.0));
    vec3 greyLow = mix(horizonRad, deck, grey);
    vec3 band = sunAtCloud * 0.35 + horizonRad;
    vec2 sunAt = uSunP;
  #else
    // ---- the sky's own colour ----
    // day: a clear, slightly teal blue; night: deep navy, never pure black
    vec3 dayTop = vec3(0.13, 0.42, 0.74), dayLow = vec3(0.58, 0.77, 0.9);
    vec3 nightTop = vec3(0.03, 0.045, 0.1), nightLow = vec3(0.1, 0.12, 0.2);
    vec3 top = mix(nightTop, dayTop, uDay), low = mix(nightLow, dayLow, uDay);
    // a cloud deck greys the sky out
    vec3 greyTop = mix(vec3(0.07, 0.08, 0.11), vec3(0.36, 0.43, 0.5), uDay);
    vec3 greyLow = mix(vec3(0.13, 0.13, 0.16), vec3(0.66, 0.7, 0.74), uDay);
    top = mix(top, greyTop, grey);
    low = mix(low, greyLow, grey);
    vec3 col = mix(low, top, smoothstep(0.0, 0.85, h));
    // golden hour, in three bands so the colours never meet as mud: slate
    // teal (dusk) or lavender (dawn) overhead, a dusty rose between, and
    // orange or peach low down. Under a cloud deck it is mostly hidden.
    vec3 glowTop = mix(vec3(0.2, 0.29, 0.36), vec3(0.4, 0.44, 0.6), uRising);
    vec3 glowMid = mix(vec3(0.66, 0.46, 0.44), vec3(0.82, 0.7, 0.74), uRising);
    vec3 glowLow = mix(vec3(0.97, 0.46, 0.2), vec3(0.97, 0.74, 0.6), uRising);
    vec3 glowSky = mix(glowLow, glowMid, smoothstep(0.0, 0.42, h));
    glowSky = mix(glowSky, glowTop, smoothstep(0.38, 0.95, h));
    glowSky = mix(glowSky, mix(greyTop, greyLow, 0.5) * vec3(1.05, 0.95, 0.95), grey * 0.75);
    col = mix(col, glowSky, glow);
    // the band just over the horizon burns brightest at golden hour
    vec3 band = mix(vec3(1.0, 0.5, 0.2), vec3(1.0, 0.78, 0.64), uRising);
    col = mix(col, band, glow * exp(-h * 5.0) * 0.75 * (1.0 - grey * 0.7));
    // the city lights the bottom of the night sky a warm amber
    col += vec3(0.16, 0.08, 0.03) * night * exp(-h * 3.5) * (0.5 + uCover * 0.8);

  #endif

    // ---- stars and the Milky Way, only where the night is clear ----
  #ifdef PHYSICAL
    // (the clouds hide them where they are, below)
    float clear = night * (1.0 - glow);
  #else
    float clear = night * (1.0 - uCover) * (1.0 - glow);
  #endif
  #ifdef PHYSICAL
    // the real stars and the Milky Way (celestial/starField.js), fading as
    // twilight brightens the sky; scintillation twinkles them, most low down
    if (clear > 0.01) {
      vec4 sf = texture2D(tStars, uv);
      // (the stars themselves are added at the screen's full sharpness, in
      // the last pass, where this pixel lets them through: see gStarVis)
      gStarVis = clear * (1.0 - landA);
      // how bright the sky is behind, in display terms, and how much of the
      // full moon's light is up (0 none, 1 a full moon high)
      float bgD = dot(col, vec3(0.2126, 0.7152, 0.0722)) / toHdr;
      float moonWash = clamp(uMoonLight / 1.2e-2, 0.0, 1.0);
      // the Milky Way: a faint glow only a dark night shows. A moon (a
      // quarter is enough to pale it), the city's glow low down and
      // twilight wash it out; on a moonless night it is a clear band
      // (and a city's own glow: from its centre the Milky Way is gone,
      // milkyWayThrough in celestial/skyGlow.js)
      float mw = sf.a * 1.2 * (1.0 - 0.95 * smoothstep(0.0, 0.15, moonWash))
               * (1.0 - 0.7 * pow(uGlowAmount, 0.7))
               * smoothstep(0.5, 0.12, bgD);
      // (cream in its bright star clouds, from the old yellow stars; a
      // cooler grey toward its edges)
      vec3 mwTint = mix(vec3(0.72, 0.76, 0.88), vec3(1.0, 0.88, 0.74), smoothstep(0.04, 0.2, sf.a));
      col += mwTint * mw * clear * toHdr * (1.0 - landA);
    }
    if (false) {
  #else
    if (clear > 0.01) {
  #endif
    vec2 sg = p * 90.0;
    vec2 cell = floor(sg);
    float star = hash(cell);
    float twinkle = 0.6 + 0.4 * sin(uTime * (1.0 + star * 3.0) + star * 40.0);
    float dotD = length(fract(sg) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6);
    float stars = step(0.985, star) * smoothstep(0.18, 0.0, dotD) * twinkle;
    vec3 starTint = mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), hash(cell + 1.7));
    col += stars * starTint * clear * 0.9 * smoothstep(0.15, 0.6, h) * toHdr;
    // a faint dusty band crossing the sky on a slant
    vec2 g = vec2(p.x - p.y * 0.55, p.y);
    float lane = exp(-pow((g.x - aspect * 0.35) * 3.2, 2.0));
    float dust = fbm(p * 4.0 + 3.0) * fbm(p * 9.0 - 1.0);
    col += vec3(0.5, 0.48, 0.55) * lane * dust * 0.3 * clear * smoothstep(0.2, 0.7, h) * toHdr;
    }

    // ---- the sun, or the moon in tonight's phase ----
    // on a tall phone screen it sits smaller, tucked into the top corner; at
    // golden hour the sun sinks toward the horizon, bigger and orange
    float portrait = 1.0 - smoothstep(0.7, 1.2, aspect);
    float body = mix(1.0, 0.72, portrait);
    vec2 sp = vec2(aspect * mix(0.78, 0.84, portrait), mix(0.8, 0.86, portrait));
  #ifdef PHYSICAL
    float veiled = 1.0;
  #else
    float veiled = 1.0 - uCover * 0.85;
  #endif
  #ifndef PHYSICAL
    vec2 sunAt = vec2(sp.x, mix(mix(0.36, 0.42, portrait), sp.y, smoothstep(0.0, 0.5, uHeight)));
    float ds = length(p - sunAt) / (body * (1.0 + glow * 0.25));
    vec3 core = mix(vec3(1.0, 0.95, 0.84), vec3(1.0, 0.86, 0.6), glow);
    vec3 halo1 = mix(vec3(1.0, 0.78, 0.45), vec3(1.0, 0.5, 0.16), glow);
    vec3 sun = core * smoothstep(0.052, 0.044, ds)
      + halo1 * exp(-ds * 7.0) * (0.55 + glow * 0.35)
      + vec3(1.0, 0.52, 0.3) * exp(-ds * 2.0) * (0.15 + glow * 0.3);
    // behind a cloud deck the sun is only a bright patch
    col += sun * mix(veiled, 0.35, uCover) * uDay;
  #endif

    // The moon is a sphere lit by a sun that circles it once a month: at
    // new moon the light is behind it, at full moon behind us. Its edge
    // between day and night (the terminator) then falls where it should.
    // And it hangs the way the city sees it (celestial/moonTilt.js): its
    // face turned with the sky (upside down south of the equator), its lit
    // edge toward the sun (an evening crescent a boat at the equator).
    float moonUp = clamp(night + glow * 0.7, 0.0, 1.0) * uMoonUp;
    // (the moon where it truly is in the sky: off the screen, it is not drawn)
    float d = length(p - uMoonP) / body;
    // How much light it gives: by the moon's magnitude law (Allen, from
    // the phase angle a: 0 full, 180° new), m = 0.026 a + 4e-9 a^4 fainter
    // than full. The rough surface's own shadows vanish near full (the
    // opposition surge), so a quarter moon gives about a tenth of the full
    // moon's light, not half
    float moonA = abs(1.0 - 2.0 * fract(uMoonPhase)) * 180.0;
    float moonFlux = pow(10.0, -0.4 * (0.026 * moonA + 4.0e-9 * pow(moonA, 4.0)));
    // and its colour: moonlight is a little warmer than sunlight (the
    // regolith reflects red better), dimmer and redder through more air
    vec3 moonTint = vec3(1.0, 0.96, 0.9);
  #ifdef PHYSICAL
    moonTint *= lutTransmittance(tTransmittance, VIEW_POS, uMoonDir)
              / max(lutTransmittance(tTransmittance, VIEW_POS, vec3(0.0, 1.0, 0.0)), vec3(1e-4));
  #endif
    if (moonUp > 0.01 && d < 1.4) {
    float mr = 0.058 * body;
    vec2 m = (p - uMoonP) / mr;
    // (into the moon's own frame: y its north, x its east limb)
    vec2 mN = vec2(sin(uMoonNorth), cos(uMoonNorth));
    m = vec2(dot(m, vec2(mN.y, -mN.x)), dot(m, mN));
    float mlen = length(m);
    float disk = 1.0 - smoothstep(0.96, 1.0, mlen);
    vec3 normal = vec3(m, sqrt(max(0.0, 1.0 - mlen * mlen)));
    float ang = uMoonPhase * 6.2831853;
    vec3 light = vec3(vec2(sin(uMoonLit), cos(uMoonLit)) * abs(sin(ang)), -cos(ang));
    float sunlit = smoothstep(-0.03, 0.08, dot(normal, light));
  #ifdef PHYSICAL
    // the real Moon: NASA's LRO colour mosaic and elevation (the near side
    // faces us: longitude 0 at the disk's centre), lit with the
    // Lommel-Seeliger law dusty regolith follows, so the full moon stays
    // flat-bright to its edge, and the terrain's own slopes catch the low
    // light along the terminator
    float mlon = atan(normal.x, normal.z);
    float mlat = asin(clamp(normal.y, -1.0, 1.0));
    vec2 muv = vec2(0.5 + mlon / 6.2831853, 0.5 + mlat / 3.14159265);
    vec2 texel = vec2(1.0 / 512.0, 1.0 / 256.0);
    float hx = texture2D(tMoonHeight, muv + vec2(texel.x, 0.0)).r
             - texture2D(tMoonHeight, muv - vec2(texel.x, 0.0)).r;
    float hy = texture2D(tMoonHeight, muv + vec2(0.0, texel.y)).r
             - texture2D(tMoonHeight, muv - vec2(0.0, texel.y)).r;
    vec3 east = normalize(vec3(normal.z, 0.0, -normal.x) + 1e-5);
    vec3 north = cross(normal, east);
    vec3 bump = normalize(normal - (east * hx + north * hy) * 2.5);
    float ci = max(dot(bump, normalize(light)), 0.0);
    float ce = max(normal.z, 0.05);
    float ls = 2.0 * ci / (ci + ce + 1e-4);
    vec3 albedo = texture2D(tMoon, muv).rgb;
    vec3 ground = albedo * 1.35 * toHdr;
  #else
    // grey seas (maria), pocked highlands, darker toward the rim
    float seas = smoothstep(0.42, 0.62, fbm(m * 1.7 + 4.0));
    float pocks = noise(m * 11.0) * 0.5 + noise(m * 23.0) * 0.5;
    vec3 ground = vec3(0.96, 0.93, 0.86) * (1.0 - seas * 0.28) * (0.9 + 0.1 * pocks);
    ground *= (0.7 + 0.3 * normal.z) * toHdr;
  #endif
    // The moon's light is ADDED to the sky's: the air (its haze, the
    // twilight, the city's glow) lies in front of the moon, not behind it,
    // so a daytime moon is pale and a hazy one washed out. Its lit side is
    // the surface; the dark side only earthshine, sunlight bounced off the
    // Earth, a faint blue-grey that shows the maria. The disk does hide
    // the stars and airglow behind it, so it takes a touch off first.
    float twilight = clamp(glow + uDay, 0.0, 1.0);
  #ifdef PHYSICAL
    vec3 moonSurface = ground * ls;
  #else
    vec3 moonSurface = ground;
  #endif
    vec3 earthshine = ground * vec3(0.05, 0.06, 0.09) * (1.0 - twilight);
    // (behind the hills, as it rises or sets, the land hides it)
    float moonCover = disk * moonUp * veiled * (1.0 - landA);
    // (a crescent can hang in the twilight too, as in the harbour photo)
    col *= 1.0 - 0.2 * moonCover * (1.0 - sunlit) * (1.0 - twilight);
    col += mix(earthshine, moonSurface, sunlit) * moonTint * moonCover;
    gStarVis *= 1.0 - disk * moonUp * (1.0 - landA);
    }

  #ifdef PHYSICAL
    // ---- the volumetric clouds, in front of everything above ----
    // (the cloud texture is coarser than the sky: along a skyline, read it
    // a texel or two away from the edge, so the hills take only the air in
    // front of them and the sky above keeps its clouds, with no stairs)
    vec2 clTexel = 1.0 / vec2(textureSize(tClouds, 0));
    // (on land: the nearest texel at or below that is land through and
    // through; the sky keeps its own)
    // Depth-aware: a pixel reads only texels on its own side of the
    // skyline. Blending across it (as plain bilinear filtering does) lets
    // the hills' air into the sky's clouds as bright notches, and the
    // clouds onto the hills, in steps the size of a texel.
    vec2 clUv = uv;
    vec2 clCell = floor(uv / clTexel);
    // (smoothly, where it can: the four texels bilinear filtering would
    // blend, each only if it lies on this pixel's side of the skyline (all
    // sky, or all this pixel's row of land), weighted as bilinear and the
    // rest renormalised: no stairs, nothing across the edge. Only where
    // none qualifies is a texel taken whole, as below)
    float jointW = 0.0;
    vec4 jointCl = vec4(0.0), jointSky = vec4(0.0);
    float jointSkyW = 0.0;
    if (uLand > 0.0 && dir.y > -0.05) {
      vec2 fq = uv / clTexel - 0.5;
      vec2 b = floor(fq);
      vec2 w = fq - b;
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(float(k - (k / 2) * 2), float(k / 2));
        vec2 c = (b + o + 0.5) * clTexel;
        float wt = mix(1.0 - w.x, w.x, o.x) * mix(1.0 - w.y, w.y, o.y) + 1e-4;
        // (a texel is land if its top edge is, as the march has it)
        float r = rowAt(c + vec2(0.0, 0.5) * clTexel);
        vec4 tx = texture2D(tClouds, c);
        if (r < 0.0) { jointSky += tx * wt; jointSkyW += wt; }
        else if (landA > 0.0 && r == gLandRow) { jointCl += tx * wt; jointW += wt; }
      }
    }
    // (a pixel on the skyline's antialiased edge is partly sky: it reads
    // both sides, by how much of it is land)
    vec2 skyUv = uv;
    float edgeSky = landA > 0.0 ? 1.0 - landA / max(uLand, 1e-3) : 0.0;
    if (uLand > 0.0 && (landA == 0.0 || edgeSky > 0.0) && dir.y > -0.05) {
      // a sky pixel: if any of the four texels bilinear filtering would
      // blend holds only the hills' air (its top edge is on land: only the
      // lower two can be), keep to this pixel's own texel
      vec2 b0 = floor(uv / clTexel - 0.5);
      if (landAt(vec2(b0.x + 0.5, b0.y + 1.0) * clTexel)
          || landAt(vec2(b0.x + 1.5, b0.y + 1.0) * clTexel))
        skyUv = (clCell + 0.5) * clTexel;
      // (and if this texel itself holds only the hills' air, a peak rising
      // into it past this pixel: the one above)
      vec2 own = floor(skyUv / clTexel);
      if (landAt(vec2(skyUv.x, (own.y + 1.0) * clTexel.y)))
        skyUv = vec2((own.x + 0.5) * clTexel.x, (own.y + 1.5) * clTexel.y);
    }
    if (landA == 0.0) clUv = skyUv;
    if (landA > 0.0) {
      // (the centre of a texel all of whose rows are land: see the march)
      clUv = (clCell + 0.5) * clTexel;
      for (int k = 0; k < 4; k++) {
        // (marched to this pixel's own row of hills: the air in front of
        // the next row back holds more haze and more beam)
        if (rowAt(clUv + vec2(0.0, 0.5) * clTexel) == gLandRow) break;
        clUv.y -= clTexel.y;
      }
    }
    // the clouds mirrored in the sea ripple with its waves, and are as
    // strong as the water reflects there (the march mirrored them off a
    // flat sea)
    float seaRefl = 1.0;
    if (dir.y < 0.0 && landA == 0.0) {
      clUv += gSeaSlope * vec2(0.012, 0.03);
      float flatFr = 0.02 + 0.98 * pow(1.0 - min(-dir.y, 1.0), 5.0);
      // (half way: a trough facing us also mirrors cloud higher up, which
      // this texel doesn't hold)
      seaRefl = mix(1.0, clamp(gSeaFres / flatFr, 0.0, 2.5), 0.55) * (1.0 - uLand);
    }
    // (the open sky smoothly; over the land and the sea the texel rules
    // above decide which texels count)
    vec4 cl = landA == 0.0 && seaRefl == 1.0 ? cloudsSmooth(clUv) : texture2D(tClouds, clUv);
    // (an edge pixel: the land under its air, the sky behind its clouds,
    // then blended; blending first let the clear sky behind the clouds
    // through, a pale line along the crests)
    vec4 clSky = edgeSky > 0.0 ? texture2D(tClouds, skyUv) : cl;
    if (seaRefl == 1.0) {
      if (landA > 0.0 && jointW > 0.0) cl = jointCl / jointW;
      if (jointSkyW > 0.0) {
        if (landA == 0.0) cl = jointSky / jointSkyW;
        if (edgeSky > 0.0) clSky = jointSky / jointSkyW;
      }
    }
    if (seaRefl != 1.0) {
      cl.rgb *= seaRefl;
      cl.a = 1.0 - (1.0 - cl.a) * seaRefl;
    }
    // (a treetop out of a ground blizzard: only the share of the march's
    // air that lies in front of it)
    // (and over the forest the wind is broken, the drift thinner: the
    // snow falling from the clouds still there, the snow lifted off the
    // ground less)
    float shelterK = mix(1.0, 0.35, gShelter * (1.0 - 0.7 * smoothstep(0.3, 1.0, uSnow)));
    if (landA > 0.0 && gAirK * shelterK < 0.999 && uBlow > 0.01) {
      float k = mix(1.0, gAirK * shelterK, uBlow);
      float Ta = clamp(cl.a, 1e-4, 1.0);
      float Tn = pow(Ta, k);
      cl.rgb *= (1.0 - Tn) / max(1.0 - Ta, 1e-4);
      cl.a = Tn;
    }
    if (edgeSky > 0.0) {
      vec3 landPart = gLandCol * cl.a + cl.rgb;
      vec3 skyPart = gSkyBehind * clSky.a + clSky.rgb;
      col = mix(landPart, skyPart, edgeSky * uLand + (1.0 - uLand));
    } else {
      col = col * cl.a + cl.rgb;
    }
    gStarVis *= cl.a;
  #ifdef LAND
    // a coast (land/coast.js): the beach, its palms and the dhows out on
    // the water, in front of the sky and the sea
    if (uCoast > 0.001) {
      vec3 hzC = mix(skyRadiance(normalize(vec3(dir.x, 0.004, dir.z))), deck, grey * 0.35)
               * mix(1.0, 0.15, uCover * uDark);
      float seenC = texture2D(tClouds, clamp(vec2(uSunP.x / aspect, uSunP.y), 0.0, 1.0)).a;
      vec4 cst = coastColor(dir, col, pix, hzC, seenC, mix(1.0, 0.06, uCover * uDark * uDark), night);
      col = cst.rgb;
      landA = max(landA, cst.a);
      gStarVis *= 1.0 - cst.a;
    }
  #endif
    // the sun's disk is ~15,000× the sky, so a cloud passing 1% of the
    // light still shows it as a dot, and the half-resolution cloud texture
    // smears gaps across it. So the disk takes the thickest cloud anywhere
    // over it (a few taps round its centre), cubed: a real sun is gone
    // behind anything but the thinnest veil
    if (disk > 0.0) {
      vec2 sunC = vec2(uSunP.x / aspect, uSunP.y);
      vec2 tx = 2.0 / uRes;
      float tSun = texture2D(tClouds, sunC).a;
      tSun = min(tSun, texture2D(tClouds, sunC + vec2(tx.x, 0.0)).a);
      tSun = min(tSun, texture2D(tClouds, sunC - vec2(tx.x, 0.0)).a);
      tSun = min(tSun, texture2D(tClouds, sunC + vec2(0.0, tx.y)).a);
      tSun = min(tSun, texture2D(tClouds, sunC - vec2(0.0, tx.y)).a);
      // fog: the march's alpha holds the fog too, which a thick bank
      // would leave at nothing; take the fog's share out (its optical
      // depth toward the sun, uFogOd) and dim the disk by it here instead.
      // Through fog the sun is a pale white coin: crisp, barely brighter
      // than the fog round it, never a blinding flare
      float fogT = exp(-uFogOd);
      tSun = min(1.0, tSun / max(fogT, 1e-4));
      // (and gone well before the cloud is opaque: a low sun is bright
      // enough to show as a dot through all but the thinnest edge)
      vec3 coin = sunDisk * fogT * tSun * tSun * tSun * smoothstep(0.15, 0.6, tSun);
      if (uFog > 0.01) {
        float around = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float cap = mix(1e6, around * 2.2 + 1e-4, smoothstep(0.01, 0.25, uFog));
        float lum = dot(coin, vec3(0.2126, 0.7152, 0.0722));
        // (white: the fog has scattered the colour out of it)
        coin = mix(coin, vec3(lum), smoothstep(0.01, 0.25, uFog)) * min(1.0, cap / max(lum, 1e-6));
      }
      col += coin * (1.0 - landA);
    }
    // ---- the sharp stripes: crepuscular rays in screen space ----
    // the volumetric shafts are soft (each view ray crosses many shadows);
    // the stripes we see through broken cloud are the gaps round the sun
    // thrown out along lines from it, like light through blinds. March
    // toward the sun over the cloud texture: a line that ends in a gap is
    // lit, one that ends on cloud is in shadow. Cubed, so they separate.
    vec2 sunUv = vec2(uSunP.x / aspect, uSunP.y);
    if (uRays > 0.5 && uCover > 0.05 && uSunDir.y > -0.03 && sunUv.x > -0.6 && sunUv.x < 1.6 && sunUv.y < 1.8) {
      vec2 toSunUv = sunUv - uv;
      float len = length(toSunUv * vec2(aspect, 1.0));
      // only broken cloud round the sun makes stripes: a clear sun has its
      // glow in the sky already, a hidden one throws none. How mixed the
      // cloud is over a ring round the sun, 0 (all clear or all cloud) to 1
      float m = 0.0;
      for (int k = 0; k < 8; k++) {
        float a = float(k) * 0.785398;
        m += sunOcc(sunUv + vec2(cos(a) / aspect, sin(a)) * 0.08, sunUv, aspect);
      }
      m /= 8.0;
      float broken = smoothstep(0.0, 0.4, 4.0 * m * (1.0 - m));
      float strength = smoothstep(0.05, 0.35, uCover) * smoothstep(-0.03, 0.04, uSunDir.y)
                     * mix(1.0, 0.3, uDark) * (1.0 - smoothstep(0.1, 0.6, uFog)) * broken
                     // (beams are a low sun's: its light crosses many km of
                     // hazy air to reach us. Overhead they are faint, or a
                     // cloud's edge crossing the sun throws a hard fan)
                     * mix(0.25, 1.0, smoothstep(0.6, 0.15, uSunDir.y));
      // (strongest near the sun and gone smoothly a screen or so out: a
      // beam far from its source is too faint to see against the sky)
      float glowAt = (0.3 + 0.7 * exp(-len * 1.8)) * smoothstep(1.5, 0.6, len);
      // (in the open air only: a cloud near the sun would count itself
      // as the shadow and go muddy)
      float self = smoothstep(0.3, 0.8, cl.a);
      // (the march toward the sun only where a stripe can show: not on
      // cloud, not far from the sun, not round a clear or hidden one)
      float weight = glowAt * strength * self;
      if (weight > 0.0) {
        // (all the way to the sun, from every pixel: a march cut short past
        // some reach changed what each pixel saw at that radius, and drew a
        // hard arc across the sky round the sun)
        vec2 stepUv = toSunUv / float(RAY_TAPS);
        vec2 at = uv;
        float lit = 0.0, open = 0.0;
        for (int i = 0; i < RAY_TAPS; i++) {
          at += stepUv;
          float r = length((at - sunUv) * vec2(aspect, 1.0));
          float src = exp(-r * 4.0);
          lit += sunOcc(at, sunUv, aspect) * src;
          open += src;
        }
        float ratio = lit / max(open, 1e-4);
        float reach = min(open / float(RAY_TAPS) * 6.0, 1.0);
        // contrast only, round the average light: beams lighter, the shadows
        // between them darker, the sky's overall brightness kept (an added
        // glow greys the whole fan)
        float stripe = clamp((ratio - m) * 6.0, -0.85, 1.8);
        col *= 1.0 + max(stripe, -0.6) * reach * weight;
      }
    }
  #else
    // ---- clouds: two layers drifting at different speeds, for depth ----
    float drift = uTime * (0.006 + uWind * 0.03);
    vec2 cp = p * vec2(1.4, 2.6);
    float far = clouds(cp * 1.6 + 11.0, drift * 0.6, uCover * 0.85);
    float near = clouds(cp, drift, uCover);
    // light from the sun's side: sample toward it to find the clouds' lit edges
    vec2 lightAt = uDay > 0.5 ? sunAt : uMoonP;
    // (the step fades out near the light itself, where its direction would
    // spin round and leave a dark wedge pointing at the centre)
    vec2 toLight = lightAt - p;
    vec2 toSun = toLight / max(length(toLight), 0.15) * 0.05;
    float shade = clamp(near - clouds(cp + toSun * vec2(1.4, 2.6), drift, uCover), 0.0, 1.0);
    float billow = fbm(cp * 2.2 + vec2(drift * 1.3, uTime * 0.004));

    // by day: bright tops, steel-blue bodies, darker the heavier the weather
  #ifdef PHYSICAL
    // lit by the sun (or moon) through the air, plus the sky above
    vec3 up = vec3(0.0, 1.0, 0.0);
    vec3 lit = sunAtCloud * 0.3 + zenith * 1.3 + nightGlow(up) * 1.5 + deck * uCover * 0.6;
    vec3 heavy = sunAtCloud * 0.035 + zenith * 0.55 + nightGlow(vec3(0.0, 0.1, -1.0)) * 1.2
               + deck * uCover * 0.35;
  #else
    vec3 lit = mix(vec3(0.2, 0.22, 0.3), vec3(0.97, 0.96, 0.94), uDay);
    vec3 heavy = mix(vec3(0.05, 0.06, 0.08), vec3(0.3, 0.37, 0.46), uDay);
  #endif
    vec3 cloudCol = mix(lit, heavy, uDark * 0.8 + shade * 0.7);
    cloudCol *= 0.72 + 0.6 * billow;
    // at golden hour: dark slate silhouettes, their sun-side rims lit peach
  #ifdef PHYSICAL
    vec3 rim = sunAtCloud * 0.6 + zenith * 0.4;
    vec3 slate = heavy;
  #else
    vec3 rim = mix(vec3(1.0, 0.66, 0.42), vec3(0.98, 0.78, 0.7), uRising);
    vec3 slate = mix(vec3(0.17, 0.2, 0.28), vec3(0.28, 0.3, 0.4), uRising);
  #endif
    float rimLit = (1.0 - clamp(shade * 3.0, 0.0, 1.0)) * exp(-length(p - sunAt) * 1.6)
      * (1.0 - uCover * 0.75);
    vec3 glowCloud = mix(slate * (0.8 + 0.5 * billow), rim, clamp(rimLit * 1.4, 0.0, 1.0));
    cloudCol = mix(cloudCol, glowCloud, glow);
    // at night the city's amber glow lights the clouds from below
  #ifndef PHYSICAL
    cloudCol += vec3(0.2, 0.11, 0.05) * night * (1.0 - glow) * smoothstep(0.9, 0.0, h) * 0.8;
  #endif
    // the undersides sink darker in heavy weather
    cloudCol *= 1.0 - uDark * 0.35 * smoothstep(0.6, 0.0, h);
    col = mix(col, mix(cloudCol, lit, 0.25 * (1.0 - glow)), far * 0.55);
    col = mix(col, cloudCol, near * (0.75 + uDark * 0.2));
    // under a cloud deck at golden hour, a thin line of fire on the horizon
    col += band * glow * uCover * exp(-h * 14.0) * 0.55;
  #endif

    // ---- the moon's glare: its light scattered inside the eye (Spencer et
    // al., "Physically-Based Glare Effects", 1995): a bright core round
    // the disk and a long tail falling off as the cube of the distance, in
    // the moon's own colour, as strong as its phase makes it. A point
    // source's glare is exact here, where the bloom would only spread the
    // disk's (display-bright) pixels. It lies in front of everything, as
    // it is in the eye, but only as much as the clouds let the moon through;
    // and weaker by day, when the eye isn't adapted to the dark.
    if (moonUp > 0.01) {
      float rm = length(p - uMoonP) / (0.058 * body);
      float r = max(rm, 1.0);
      float psf = 0.2 * exp(-(r - 1.0) * 1.5) + 0.07 / (r * r * r);
      // (over the disk itself: an even veil, a little weaker, so the maria
      // stay; the glare then falls away from the limb)
      psf *= mix(0.7, 1.0, smoothstep(0.97, 1.06, rm));
    #ifdef PHYSICAL
      vec2 moonUv = vec2(uMoonP.x / aspect, uMoonP.y);
      // how much of the moon gets through the clouds in front of it
      float through = texture2D(tClouds, moonUv).a;
      float haze = clamp((uHaze - 1.0) / 3.0, 0.0, 1.0);
    #else
      float through = veiled;
      float haze = clamp(uFog + uCover * 0.5, 0.0, 1.0);
    #endif
      float seen = through * through;
      float adapted = (1.0 - 0.7 * clamp(glow + uDay, 0.0, 1.0)) * moonUp;
      vec3 moonlight = moonTint * moonFlux * toHdr * adapted;
      col += moonlight * psf * seen * (1.0 - landA);

      // ---- what the air and the clouds do to its light. Drawn to the
      // moon's own (enlarged) size, as a painter would, except the halo,
      // which keeps its true 22°:
      // a thin cloud (about half the light through) scatters the most; a
      // thick one hides the moon but glows where it is behind it
      float thin = 4.0 * through * (1.0 - through);
      // the aureole: a soft glow a few moon-widths wide, forward-scattered
      // by haze and by thin cloud of any kind
      float aureole = exp(-(r - 1.0) / 2.6) * 0.45 + 0.5 / (r * r);
      col += moonlight * aureole * (0.12 * haze + 0.5 * thin) * mix(0.4, 1.0, through);
      // the bright patch: the moon behind a thick cloud, its light diffused
      // through, broad and soft (and colourless: it has bounced many times)
      float behind = (1.0 - smoothstep(0.05, 0.35, through)) * smoothstep(0.0, 0.02, 1.0 - through);
      vec3 grey = vec3(dot(moonTint, vec3(0.333)));
      col += grey * moonFlux * toHdr * adapted * exp(-(r - 1.0) / 4.0) * 0.14 * behind;
      // the corona: light diffracted round water droplets of about one
      // size, an Airy pattern per colour (the ring's radius goes with the
      // wavelength): a bluish-white aureole, then a red-brown ring, faint
      // greens and blues beyond. Two droplet sizes, so the outer rings blur.
      if (uMoonWater > 0.01 && thin > 0.01) {
        vec3 k = vec3(1.0, 0.84, 0.7);
        vec3 ring = vec3(0.0);
        for (int s = 0; s < 2; s++) {
          vec3 x = 3.14159 * r / (1.55 * k * (s == 0 ? 1.0 : 1.18));
          vec3 sinc = sin(x) / max(x, vec3(1e-3));
          ring += sinc * sinc * (1.0 + 0.4 * x * x) * 0.5;
        }
        // (two or three rings at most before they blur away; and pale: by
        // moonlight the eye sees little colour)
        ring *= exp(-(r - 1.0) / 2.0);
        ring = mix(vec3(dot(ring, vec3(0.333))), ring, 0.6);
        col += moonlight * ring * 0.7 * uMoonWater * thin;
      }
    #ifdef PHYSICAL
      // the 22° halo: moonlight refracted through the ice prisms of a
      // cirrostratus veil, red on the inside edge, whiter and wider outside
      if (uMoonIce > 0.01) {
        float ang = acos(clamp(dot(dir, uMoonDir), -1.0, 1.0));
        float x = (ang - 0.384) / 0.016;
        vec3 halo = vec3(exp(-x * x * 1.4), exp(-(x - 0.5) * (x - 0.5) * 0.9),
                         exp(-(x - 1.0) * (x - 1.0) * 0.7) * 0.9);
        // (and a faint glow inside it: the inside of a halo is darker
        // than outside, but the veil itself still glows)
        // (nearly white: by moonlight the eye's colour vision fades, and a
        // moon halo looks a pale ring with a faint warm inner edge)
        halo = mix(vec3(dot(halo, vec3(0.333))), halo, 0.3);
        col += moonlight * (halo * 0.05 + 0.012 * smoothstep(0.42, 0.3, ang))
             * uMoonIce * smoothstep(0.2, 0.6, through);
      }
    #endif
    }

    // rain and snow haze the sky a little
  #ifdef PHYSICAL
    // (in a storm's shadow: the haze is lit only by what gets through)
    greyLow *= mix(1.0, 0.15, uCover * uDark);
  #endif
  #ifdef PHYSICAL
    // (the rain itself is in the air march; only snow's haze is here)
    col = mix(col, greyLow, uSnow * 0.12 * (1.0 - h * 0.5));
  #else
    col = mix(col, greyLow, (uRain * 0.18 + uSnow * 0.12) * (1.0 - h * 0.5));
  #endif

    // lightning lights the clouds from within
  #ifdef PHYSICAL
    // (inside the volume; here only the rain-filled air glows a little)
    // (and low down, the rain between us and the ground, lit through:
    // in a downpour the flash shows a wall of lit rain, not the land)
    float lowAir = smoothstep(0.08, -0.12, dir.y) * uRain;
    col += uFlash * vec3(0.75, 0.8, 1.0) * (0.06 + 0.35 * lowAir) * toHdr;
  #else
    col += uFlash * vec3(0.75, 0.8, 1.0) * (0.18 + near * 0.6) * toHdr * 1.5;
  #endif

    // low, rolling mist, warmed at golden hour
    // (the physical sky marches real fog with the clouds instead)
  #ifndef PHYSICAL
    if (uFog > 0.01) {
    float mist = fbm(vec2(p.x * 1.1 - uTime * 0.03, p.y * 4.0 + uTime * 0.006));
    float bands = 0.5 + 0.5 * sin(p.y * 14.0 + mist * 6.0 - uTime * 0.15);
    float fogAmt = uFog * smoothstep(1.15, 0.05, h) * (0.35 + 0.55 * mist + 0.3 * bands);
  #ifdef PHYSICAL
    // mist is lit like the air: the horizon's colour, brighter toward the sun
    vec3 fogCol = horizonRad * 1.15 + sunAtCloud * 0.02 * exp(-length(p - sunAt) * 2.0);
  #else
    vec3 fogCol = mix(vec3(0.16, 0.17, 0.2), vec3(0.84, 0.85, 0.87), uDay);
    fogCol = mix(fogCol, vec3(0.9, 0.72, 0.6), glow * 0.6);
  #endif
    col = mix(col, fogCol, clamp(fogAmt, 0.0, 1.0));
    }
  #endif

  #ifdef PHYSICAL
    // HDR out: exposure, bloom, tone mapping and the grade follow in post
    gl_FragColor = vec4(max(col, 0.0), gStarVis);
  #else
    col = mix(clamp(col, 0.0, 1.0), grade(clamp(col, 0.0, 1.0), uv), uGradeAmt);

    // settle into the page: dimmer in the dark theme. The light one keeps
    // the day sky's colour, so the white glass stands out against it, and
    // only pales the night enough for dark text to read
    vec3 darkTheme = mix(col * mix(1.0, 0.6, uDay * (1.0 - glow * 0.5)), uBg, 0.12);
    float lift = 1.0 - max(uDay, glow);
    vec3 dusk = mix(vec3(0.74, 0.79, 0.92), uBg, 0.2);
    vec3 lightTheme = mix(mix(col, uBg, 0.06), dusk + col * 0.25, lift * 0.62);
    col = mix(lightTheme, darkTheme, uThemeDark);

    gl_FragColor = vec4(col, 1.0);
  #endif
  }
`;

// Puts the soft, low-resolution sky texture on screen at full sharpness,
// with a fixed whisper of dither so its smooth gradients never band.
const BLIT_VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BLIT_FRAGMENT = /* glsl */`
  precision mediump float;
  uniform sampler2D tSky;
  varying vec2 vUv;
  ${FILM_GLSL}
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  void main() {
    vec3 col = texture2D(tSky, vUv).rgb;
    col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    float quiet = quietAt(vUv);
    gl_FragColor = vec4(film(halftone(col, gl_FragCoord.xy, quiet), gl_FragCoord.xy, quiet), 1.0);
  }
`;

// The sky is soft, so its costly shader runs on a small texture: about
// three texture pixels for every four CSS pixels, and never more than
// this many in all (a big desktop window).
const SKY_SCALE = 0.75;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
// per tier: the sky texture's share of the screen, and the rays' taps
// (farRain: the share of the far rain's drops: precipitation/rain.js)
const SKY_TIER = {
  lite: { scale: 0.6, rays: 24, farRain: 0.4 },
  mid: { scale: SKY_SCALE, rays: 32, farRain: 1 },
  high: { scale: SKY_SCALE, rays: 48, farRain: 1 },
};
const SKY_MAX_PIXELS = 900000;
// it changes slowly, so ~20 updates a second look continuous; rain, snow
// and the screen itself still move at the display's own rate
const SKY_EVERY = 1 / 20;

// How gusty the wind is at time t (s), 0 (its mean) to 1 (a full gust):
// a few slow waves together, so gusts come every 10-30 s, build over a
// couple of seconds, and die away
export const gustAt = (t) => {
  const w = 0.55 * Math.sin(t * 0.23) + 0.3 * Math.sin(t * 0.61 + 1.7)
    + 0.15 * Math.sin(t * 1.43 + 4.1);
  const x = Math.min(1, Math.max(0, (w + 0.2) / 0.9));
  return x * x * (3 - 2 * x);
};

/**
 * Starts a sky on `canvas`. Returns { set(target, instant), setMoon(phase,
 * up, orient), setTheme(dark, bg), resize(), render(), start(), stop(), dispose() }.
 * Options: still (one frame, no motion), seed (fixed clock), tier ('low'
 * forces the painted sky), gradeMode ('lut', 'fn' or 'none'), onTone(lum):
 * called every ~1.5 s with the relative luminance of the sky behind the
 * page's top half, so text over it can pick a readable colour (and, as
 * a second argument, its average colour as sRGB [r, g, b]; as a third its
 * edges: { top, bottom } as [r, g, b] 0-255, the sky's colour along the
 * screen's top and bottom rows, for what the browser paints beyond it).
 * scene: 'sky' (the default) or 'land', the scene it starts on (setScene).
 * sunMap: false to work the light shafts' cloud shadows out per pixel
 * (no shadow map: clouds/createClouds.js), for comparing; columnMap:
 * false to work the clouds' weather out at every step (no column map);
 * interleave: false to march every cloud pixel every frame; farKeep:
 * the share of the far rain's drops drawn (precipitation/rain.js), if not
 * the tier's own.
 * onSlow(): called once if the frames come too slow for this tier
 * (quality.js).
 */
export default function createSky(canvas, {
  still = false, seed = null, tier = 'auto', gradeMode = 'lut', onTone = null, flash = false,
  sunMap = true, columnMap = true, interleave = true, farKeep, onSlow = null, onLight = null,
  onFlash = null, onStrike = null, scene = 'sky',
} = {}) {
  const tierSet = SKY_TIER[tier] || SKY_TIER.mid;
  const renderer = new WebGLRenderer({
    canvas, antialias: false, alpha: false, powerPreference: 'low-power',
  });
  // each pass's GPU time, while someone is looking (setProfile; perf/)
  const timer = createGpuTimer(renderer.getContext());
  let profiling = false;
  const mark = (name) => { if (profiling && timer) timer.begin(name); };
  const unmark = () => { if (profiling && timer) timer.end(); };
  renderer.autoClear = false;
  // the physical atmosphere where the GPU can render to half-float
  // textures; otherwise (or with ?sky=low) the painted sky
  const physical = tier !== 'low' && canRenderAtmosphere(renderer);
  const atmosphere = physical ? createAtmosphere(renderer) : null;
  // HDR sky → bloom → exposure, AgX, LUT grade → screen
  const post = physical
    ? createPost(renderer, { exposure: atmosphere.textures.exposure, gradeMode })
    : null;
  const view = createView();
  // a landmark's skyline (land/landmarks.js), shared by the sky and the
  // clouds (which stop at it): an empty one till a city has one
  const markUniforms = {
    tMark: { value: null },
    uMark: { value: 0 },
    uMarkB0: { value: 0 },
    uMarkStep: { value: 1 },
    uMarkN: { value: 1 },
    uMarkEye: { value: 0 },
    uSunAz: { value: 0 },
  };
  const markEmpty = new DataTexture(new Float32Array([-1, 0, 0, 1]), 1, 1, RGBAFormat, FloatType);
  markEmpty.needsUpdate = true;
  markUniforms.tMark.value = markEmpty;
  let markTexture = null;
  // (which landmark's skyline it holds)
  let markLoaded = null;
  // (the landmark shown, or sinking away)
  let landmark = null;
  const sunDir = new Vector3(0, 1, 0);
  const moonDir = new Vector3(0, 1, 0);
  // volumetric clouds on the physical path
  const clouds = physical
    ? createClouds(renderer, {
      view,
      light: atmosphere.textures.light,
      transmittance: atmosphere.textures.transmittance,
      sunDir,
      moonDir,
      tier: SKY_TIER[tier] ? tier : 'mid',
      landmark: markUniforms,
      sunMap,
      columnMap,
      interleave,
    })
    : null;
  const stars = physical ? createStarField(renderer, {
    view,
    // eslint-disable-next-line no-use-before-define
    onLoad: () => { requestRender(); },
  }) : null;
  // (the stars reach the screen in the last pass, at its full sharpness)
  if (post && stars) {
    post.film.tStars.value = stars.texture;
    post.film.tPoints.value = stars.pointsTexture;
    post.film.uStars.value = 1;
  }
  // the Moon's colour and elevation maps (NASA LRO), loaded after first paint
  const moonMaps = physical ? (() => {
    const loader = new TextureLoader();
    const base = `${import.meta.env.BASE_URL}sky`;
    // eslint-disable-next-line no-use-before-define
    const redraw = () => { requestRender(); };
    const color = loader.load(`${base}/moon.jpg`, redraw);
    color.colorSpace = SRGBColorSpace;
    const height = loader.load(`${base}/moon_height.jpg`, redraw);
    return { color, height };
  })() : null;
  let moon = { phase: 0.5, up: 1 };
  const skyTarget = new WebGLRenderTarget(1, 1, {
    minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
  });

  const sky = new ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    defines: {
      ...(physical ? { PHYSICAL: '', RAY_TAPS: tierSet.rays } : {}),
      ...(scene === 'land' ? { LAND: '' } : {}),
    },
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tTransmittance: { value: atmosphere?.textures.transmittance ?? null },
      tSkySun: { value: atmosphere?.textures.skySun ?? null },
      tSkyMoon: { value: atmosphere?.textures.skyMoon ?? null },
      tExposure: { value: atmosphere?.textures.exposure ?? null },
      tLight: { value: atmosphere?.textures.light ?? null },
      tClouds: { value: null },
      // (the very uniforms the cloud march reads: the land's cloud shadows
      // and capped peaks are the same clouds, frame for frame)
      tShape: clouds ? clouds.uniforms.tShape : { value: null },
      uStorm: clouds ? clouds.uniforms.uStorm : { value: 0 },
      uFlat: clouds ? clouds.uniforms.uFlat : { value: 0 },
      uAs: clouds ? clouds.uniforms.uAs : { value: 0 },
      uCs: clouds ? clouds.uniforms.uCs : { value: 0 },
      tSunMask: { value: null },
      uMaskR: { value: MASK_RADIUS },
      uRays: { value: 1 },
      tStars: { value: stars?.texture ?? null },
      tMoon: { value: moonMaps?.color ?? null },
      tMoonHeight: { value: moonMaps?.height ?? null },
      uSunDir: { value: sunDir },
      uMoonDir: { value: moonDir },
      uCamFwd: { value: view.fwd },
      uCamRight: { value: view.right },
      uCamUp: { value: view.up },
      uTan: { value: new Vector2(1, 1) },
      uSunP: { value: new Vector2(-10, -10) },
      uMoonP: { value: new Vector2(-10, -10) },
      uSunLight: { value: 1 },
      uMoonLight: { value: 0 },
      // light pollution: its colour and amount (celestial/skyGlow.js)
      uCityGlow: { value: new Vector3(0.8, 0.79, 0.8) },
      uGlowAmount: { value: 1 },
      // how far auto-exposure may brighten a dark sky (keeps night night)
      uExpoMax: { value: 60 },
      uHaze: { value: 1 },
      uMoonIce: { value: 0 },
      uMoonWater: { value: 0 },
      uGradeAmt: { value: 1 },
      uRes: { value: new Vector2(1, 1) },
      uTime: { value: 0 },
      uCover: { value: 0 },
      uDark: { value: 0 },
      uFog: { value: 0 },
      uFogOd: { value: 0 },
      uDay: { value: 1 },
      uWind: { value: 0 },
      // the wind in the grass (land/grassWind.js)
      uGrassWind: { value: 0 },
      uGreen: { value: 0.4 },
      // the snow lying on the land (land/snowCover.js): how much of it is
      // covered, how much fresh snow is on the trees, how much it is thawing
      uSnowCover: { value: 0 },
      uSnowTrees: { value: 0 },
      uThaw: { value: 0 },
      uSnowDeep: { value: 0 },
      uSnowMost: { value: 0 },
      uSnowCold: { value: 0 },
      uMoonBlue: { value: 1 },
      uBloom: { value: 0.2 },
      // the flora (land/flora.js)
      uConifer: { value: 0.15 },
      uMed: { value: 0 },
      uSavanna: { value: 0 },
      uWet: { value: 0.5 },
      uTurn: { value: 0 },
      uBare: { value: 0 },
      uLarch: { value: new Vector2(0, 0) },
      uGrassGust: { value: 0 },
      uGrassRun: { value: 0 },
      uGrassDir: { value: new Vector2(-1, 0) },
      uBlow: { value: 0 },
      uIce: { value: 0 },
      uFlash: { value: 0 },
      uFlashAt: { value: new Vector3(0, 2, -6) },
      uRain: { value: 0 },
      uSnow: { value: 0 },
      uThemeDark: { value: 0 },
      uMoonPhase: { value: 0.5 },
      uMoonNorth: { value: 0 },
      uMoonLit: { value: Math.PI / 2 },
      uMoonUp: { value: 1 },
      uNorth: { value: new Vector3(0, 0, -1) },
      uAurora: { value: 0 },
      uAuroraN: { value: 1000 },
      uGlow: { value: 0 },
      uHeight: { value: 0.8 },
      uRising: { value: 0 },
      uBg: { value: new Color(1, 1, 1) },
      uLand: { value: 0 },
      uHills: { value: 0 },
      uLandSeed: { value: 0 },
      ...markUniforms,
      uMarkSnow: { value: 5.0 },
      uCoast: { value: 0 },
      uCoastOut: { value: 90 },
    },
  });
  const back = new Scene();
  back.add(new Mesh(new PlaneGeometry(2, 2), sky));
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blit = new ShaderMaterial({
    vertexShader: BLIT_VERTEX,
    fragmentShader: BLIT_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tSky: { value: skyTarget.texture },
      uFilm: { value: 0 },
      uFilmSeed: { value: 0 },
      uFilmPx: { value: 1 },
      uHalftone: { value: 0 },
      uInk: { value: new Vector3(0.075, 0.17, 0.3) },
      uPaper: { value: new Vector3(0.93, 0.89, 0.75) },
      tUiMask: { value: null },
      uUiOn: { value: 0 },
    },
  });
  // the film style's uniforms, wherever the sky meets the screen
  const filmUniforms = () => (post ? post.film : blit.uniforms);
  // (its grain moves with each frame drawn, unless the sky is still or
  // motion is reduced)
  const calm = typeof window !== 'undefined' && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)');
  const screen = new Scene();
  screen.add(new Mesh(new PlaneGeometry(2, 2), blit));

  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  const front = new Scene();

  // rain: lit streaks over the finished sky (precipitation/rain.js)
  const rain = createRain({ farKeep: farKeep ?? tierSet.farRain });
  front.add(rain.mesh);
  // and drops on the glass, over everything (precipitation/glass.js)
  const glass = createGlass({ mobile: isMobile() });
  // and the full screen's glass panels, bent by the sky itself (lenses.js)
  const lenses = createSkyLenses(renderer);
  let lensKey = '';
  let lensList = [];
  const readLensState = () => {
    // (reading a box forces the page's layout: on a phone, milliseconds
    // every frame, so only when there are panels to find)
    lensList = hasLenses() ? readLenses(canvas.getBoundingClientRect()) : [];
    const look = lensLook();
    const key = lensList.length
      ? JSON.stringify([lensList.map((l) => [l.x, l.y, l.w, l.h, l.r].map(Math.round)), look])
      : '';
    const moved = key !== lensKey;
    lensKey = key;
    return moved;
  };
  // (its height is a layout read too: only with lenses to draw)
  const drawLenses = () => {
    if (lensList.length) lenses.draw(lensList, lensLook(), canvas.clientHeight);
  };

  // snow: lit flakes, swirling in the wind (precipitation/snow.js)
  const snow = createSnow();
  front.add(snow.mesh);

  // lightning bolts, over the finished picture (precipitation/lightning.js)
  const lightning = createLightning();
  glass.uniforms.tBolt.value = lightning.glowTexture;
  // (its storm's own numbers: a fixed seed shows the same storm)
  const stormSeed = Math.floor(seed ?? Math.random() * 1e6);
  let boltShown = false;
  // (stepped frame by frame, for recordings: skyStep)
  let stepping = false;

  // the city's wind for the rain (see windOnScreen), and how far it has
  // carried the air sideways; what blows now eases toward it (or toward a
  // guess from the weather) as the weather does, so the rain's slant turns
  // from city to city rather than jumping
  let wind = null;
  let windNow = null;
  let drift = 0;
  let driftZ = 0;
  // how readily the glass fogs (glassFog.js), null for a guess; eased
  let fogOnGlass = null;
  let fogNow = null;
  // the moon (phase, above the horizon, mirrored south) and where the stars
  // stand, as set and as shown: eased too
  let moonTo = null;
  let moonNow = null;
  // the moon's direction in the world (y up, the sun's azimuth -z): where
  // it truly is, or, not yet placed, the screen's top corner
  const moonAt = (out) => (moonNow && moonNow.alt !== null
    ? out.set(
      Math.sin(moonNow.rel) * Math.cos(moonNow.alt),
      Math.sin(moonNow.alt),
      -Math.cos(moonNow.rel) * Math.cos(moonNow.alt),
    )
    : view.dirAtP(...view.moonP(), out));
  let starsTo = null;
  // (the clock, kept even with no stars drawn: for the night camera)
  let clockTo = null;
  let starsNow = null;
  // how far frost has grown on it (glassFrost.js), eased; and its target
  let frostOnGlass = 0;
  let frostPace = 30;
  let frostNow = 0;
  let frostAt = -1;
  // the land under the sky (land/landKind.js): the sea (land 0), or land
  // (1), hilly (hills 1) or flat (0); eased like the weather
  // (mark: a landmark's skyline; coast: its beach; view: the camera
  // turned to it)
  const land = {
    land: 0, hills: 0, mark: 0, coast: 0, view: 0,
  };
  const landTo = { ...land };

  // what the sky shows now, and what it is easing toward
  const now = { ...EMPTY_SKY };
  const target = { ...EMPTY_SKY };
  let themeDark = 0;
  let frame = 0;
  let snowGround = null;
  let last = 0;
  let skyAge = Infinity;
  let clock = seed ?? Math.random() * 100;
  sky.uniforms.uGradeAmt.value = gradeMode === 'none' ? 0 : 1;
  let toneAge = Infinity;
  let toneBusy = false;
  let toneBufs = [];
  let disposed = false;
  // a sky that isn't running its frames (still, hidden, or not started
  // yet) redraws after a change, but once per frame at most: the settings
  // a page applies as it starts (theme, size, land, weather...) come in a
  // burst, and each drawn at once was a whole frame, every shader
  // compiling, the page frozen till the GPU finished
  let pendingDraw = 0;
  let pendingApply = false;
  const requestRender = (withApply = false) => {
    pendingApply = pendingApply || withApply;
    if (frame || pendingDraw) return;
    pendingDraw = requestAnimationFrame(() => {
      pendingDraw = 0;
      const a = pendingApply;
      pendingApply = false;
      if (frame) return;
      // eslint-disable-next-line no-use-before-define
      if (a) apply();
      // eslint-disable-next-line no-use-before-define
      render();
    });
  };
  // the wind to blow: the city's, or a guess from the weather
  const windFor = () => wind || {
    mean: 0.6 + now.wind * 7, gust: (0.6 + now.wind * 7) * 1.4, side: -1, along: 0,
  };
  // the shorter way round a circle of `turn`
  const around = (from, to, turn) => ((((to - from) % turn) + turn * 1.5) % turn) - turn / 2;
  // where the stars stand (and the aurora) for an hour angle, day and latitude
  const placeStars = ({
    hour, day, lat, aurora,
  }) => {
    // the sun's true bearing: the world is turned to it, so a landmark's
    // skyline is laid out from it (land/shaders.js, bearingOf)
    markUniforms.uSunAz.value = horizontal(hour, sunEquatorial(day).dec, (lat * Math.PI) / 180).az;
    if (!stars) return;
    const m = skyOrientation({ hour, day, lat });
    stars.setOrientation(m);
    // the aurora (see the shader): toward the nearer pole; tonight's
    // activity, the oval reaching further from the pole the stronger it
    // is (its edge from ~67° to ~55° of latitude)
    const pole = lat < 0 ? -1 : 1;
    const nx = m[6] * pole;
    const nz = m[8] * pole;
    const nl = Math.hypot(nx, nz) || 1;
    const act = aurora ?? auroraTonight(day);
    const u = sky.uniforms;
    u.uNorth.value.set(nx / nl, 0, nz / nl);
    u.uAurora.value = act;
    u.uAuroraN.value = (67 - 9 * act - Math.abs(lat)) * 111;
  };
  // ease the values set from outside toward what was set, by `k` (0 to 1)
  const easeSet = (k) => {
    const w = windFor();
    if (windNow) {
      ['mean', 'gust', 'side', 'along'].forEach((key) => {
        windNow[key] += (w[key] - windNow[key]) * k;
      });
    }
    const fog = fogOnGlass ?? 0.45;
    if (fogNow !== null) fogNow += (fog - fogNow) * k;
    if (moonTo && moonNow) {
      moonNow.phase = (moonNow.phase + around(moonNow.phase, moonTo.phase, 1) * k + 1) % 1;
      moonNow.up += (moonTo.up - moonNow.up) * k;
      // (turned the short way round)
      const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
      moonNow.north += turn(moonNow.north, moonTo.north) * k;
      moonNow.lit += turn(moonNow.lit, moonTo.lit) * k;
      if (moonTo.alt !== null && moonNow.alt !== null) {
        moonNow.alt += (moonTo.alt - moonNow.alt) * k;
        moonNow.rel += turn(moonNow.rel, moonTo.rel) * k;
      }
    }
    if (starsTo && starsNow) {
      const dh = around(starsNow.hour, starsTo.hour, Math.PI * 2);
      const dd = around(starsNow.day, starsTo.day, 365.25);
      const dl = starsTo.lat - starsNow.lat;
      if (Math.abs(dh) + Math.abs(dd) / 50 + Math.abs(dl) / 20 > 1e-4) {
        starsNow = {
          ...starsTo,
          hour: starsNow.hour + dh * k,
          day: starsNow.day + dd * k,
          lat: starsNow.lat + dl * k,
        };
        placeStars(starsNow);
      }
    }
  };
  let lastLight = null;
  let lastFlash = 0;
  // lightning on the page's glass too (skyLight.js): only on change
  const tellFlash = (v) => {
    if (!onFlash || (Math.abs(v - lastFlash) < 0.03 && !(v === 0 && lastFlash > 0))) return;
    lastFlash = v;
    onFlash(v);
  };
  let grassRun = 0;
  // the camera's turn and tilt, eased toward where it should look
  let camTurn = 0;
  let camTilt = 0;
  let camEase = 1;
  let grassAt = 0;

  const apply = () => {
    // a landmark: risen into view as the land eases, and the camera turned
    // to face it (its focus a little left of the middle), the sun wherever
    // it truly is; back to facing the sun as it goes
    {
      const landOn = 'LAND' in sky.defines ? 1 : 0;
      markUniforms.uMark.value = land.mark * landOn;
      sky.uniforms.uCoast.value = land.coast * landOn;
      const shown = land.view * landOn;
      let turnTo = 0;
      let tiltTo = 0;
      // at night, the moments the camera turns to the moon (or frames it
      // with the twilight): celestial/nightCamera.js, from the clock
      if (physical && moonTo?.alt !== null && moonTo?.alt !== undefined && clockTo) {
        const cam = nightCamera({
          ...clockTo,
          moon: moonTo,
          phase: moonTo.phase,
        });
        const t = view.turnToFace(cam.look.az, cam.look.x);
        turnTo = Math.atan2(Math.sin(t), Math.cos(t)) * cam.look.w;
        tiltTo = view.tiltFor(moonTo.alt) * cam.lift.w;
      }
      // (a landmark's view over all: the camera stays on it)
      if (landmark && shown > 0) {
        const rel = (landmark.focus * Math.PI) / 180 - markUniforms.uSunAz.value;
        const t = view.turnToFace(Math.atan2(Math.sin(rel), Math.cos(rel)), -0.15);
        const k = Math.min(1, shown * 1.5);
        turnTo = turnTo * (1 - k) + Math.atan2(Math.sin(t), Math.cos(t)) * k;
        tiltTo *= 1 - k;
      }
      // (eased: a slow pan, as a person turns; at once on a still frame)
      const dTurn = Math.atan2(Math.sin(turnTo - camTurn), Math.cos(turnTo - camTurn));
      camTurn += dTurn * camEase;
      camTilt += (tiltTo - camTilt) * camEase;
      view.setTurn(camTurn);
      view.setTilt(camTilt);
    }
    if (moonNow) {
      sky.uniforms.uMoonPhase.value = moonNow.phase;
      sky.uniforms.uMoonNorth.value = moonNow.north;
      sky.uniforms.uMoonLit.value = moonNow.lit;
      sky.uniforms.uMoonUp.value = moonNow.up;
      moon = { phase: moonNow.phase, up: moonNow.up };
    }
    const u = sky.uniforms;
    u.uCover.value = now.cover;
    u.uDark.value = now.dark;
    u.uFog.value = now.fog;
    u.uDay.value = now.day;
    u.uWind.value = now.wind;
    u.uRain.value = now.rain;
    u.uSnow.value = now.snow;
    // (without the data, what today's snowfall alone would leave)
    const lying = snowGround || {
      cover: now.snow * 0.95, trees: now.snow * 0.6, thaw: 0, deep: 0, most: 0, cold: 0,
    };
    u.uSnowCover.value = lying.cover;
    u.uSnowTrees.value = lying.trees;
    u.uThaw.value = lying.thaw;
    u.uSnowDeep.value = lying.deep;
    u.uSnowMost.value = lying.most;
    u.uSnowCold.value = lying.cold;
    u.uGlow.value = now.glow;
    u.uHeight.value = now.height;
    u.uRising.value = now.rising;
    u.uThemeDark.value = themeDark;
    u.uTime.value = clock;
    // (in the sky alone the land is under the screen's edge: none of its
    // tests run, per pixel and per cloud step, for hills nobody sees)
    const landShown = 'LAND' in sky.defines ? 1 : 0;
    u.uLand.value = land.land * landShown;
    u.uHills.value = land.hills * landShown;
    // ice in front of the moon (a halo) or water droplets (a corona)
    // (a halo needs a veil: a cirrostratus sheet, not a few wisps of cirrus)
    u.uMoonIce.value = Math.min(1, now.cs + now.cc * 0.2);
    u.uMoonWater.value = Math.min(1, now.ac + now.as * 0.6 + now.cover * (1 - now.dark) * 0.7);
    // the halftone's inks follow the weather (eased with it)
    const fu = filmUniforms();
    if (fu.uHalftone.value > 0) {
      const { ink, paper } = inkFor(now);
      fu.uInk.value.set(...ink);
      fu.uPaper.value.set(...paper);
    }
    moonAt(moonDir);
    u.uMoonP.value.set(...view.toP(moonDir));
    if (atmosphere) {
      view.sunDir(now.elev, sunDir);
      // moonlight, a few hundred-thousandths of sunlight at full, boosted
      // (as a long exposure would) so a moonlit night reads blue
      // (bright enough, at full, to outshine the airglow some 25-fold and
      // light the clouds, as it does; a quarter moon a tenth of that)
      const moonLight = 1.2e-2 * moonBrightness(moon.phase) * moon.up;
      // aerosols: mist, cloud and rain thicken the air
      const haze = 1 + now.fog * 2 + now.cover * 1.5 + now.rain * 2 + now.snow * 2;
      u.uHaze.value = haze;
      u.uMoonLight.value = moonLight;
      if (post) {
        post.film.uMoonWash.value = clamp01(moonLight / 1.2e-2);
        post.film.uTime.value = clock;
      }
      u.uSunP.value.set(...view.toP(sunDir));
      const c = clouds.uniforms;
      c.uTime.value = clock;
      c.uCover.value = now.cover;
      c.uDark.value = now.dark;
      c.uStorm.value = now.storm;
      c.uSunLight.value = u.uSunLight.value;
      c.uMoonLight.value = moonLight;
      c.uFlat.value = now.flat;
      c.uCi.value = now.ci;
      c.uCc.value = now.cc;
      c.uCs.value = now.cs;
      c.uAc.value = now.ac;
      c.uAs.value = now.as;
      c.uWind.value = now.wind;
      c.uNight.value = 1 - now.day;
      c.uHaze.value = haze;
      c.uFog.value = now.fog;
      c.uRain.value = now.rain;
      c.uSnow.value = now.snow;
      c.uLand.value = u.uLand.value;
      c.uHills.value = u.uHills.value;
      c.uLandSeed.value = u.uLandSeed.value;
      // (the trees on the skyline the clouds stop at are the flora's)
      c.uConifer.value = u.uConifer.value;
      c.uMed.value = u.uMed.value;
      c.uSavanna.value = u.uSavanna.value;
      c.uWet.value = u.uWet.value;
      // the fog layer's optical depth toward the sun (see fogMarch in
      // clouds/shaders.js: 3/km × fog at the ground, 300 m deep, the eye
      // 200 m up), for the sun's disk seen through it
      u.uFogOd.value = (now.fog * 3 * 0.3 * Math.exp(-0.2 / 0.3)) / Math.max(sunDir.y, 0.02);
      // lit by the sun until it is well down, then by the moon
      c.uLightDir.value.copy(now.elev > -0.06 ? sunDir : moonDir);
      // at night the eye doesn't open up for a storm: exposure barely
      // follows the scene, and can lift a heavy night sky less, so the
      // dark stays dark and a flash lights it up
      const night = 1 - now.day;
      const heavyNight = night * now.cover * now.dark;
      post.uniforms.uMeter.value = 0.5 * (1 - night * 0.8);
      post.uniforms.uExpoMax.value = 60 * (1 - 0.75 * heavyNight);
      post.setGrade(gradeWeights({
        elevation: (now.elev * 180) / Math.PI,
        morning: now.morning > 0.5,
        cover: now.cover,
        dark: now.dark,
      }));
    }
    const r = rain.uniforms;
    r.uTime.value = clock;
    // the wind: the city's (eased), or a guess from the weather; gusts
    // swell and die over a few seconds
    {
      if (!windNow) windNow = { ...windFor() };
      const w = windNow;
      const g = gustAt(clock);
      const speed = w.mean + (w.gust - w.mean) * g;
      r.uWindX.value = speed * w.side;
      r.uWindZ.value = speed * w.along;
      // (a still frame: as if this wind had always blown)
      r.uDrift.value = still ? speed * w.side * clock : drift;
      // the grass: pushed over as hard as it blows, gust patches as the
      // gusts come, carried the way the wind blows over the ground (the
      // screen's right and away from us, laid flat)
      const u = sky.uniforms;
      const gw = grassWindFor(w, g);
      u.uGrassWind.value = gw.strength;
      u.uGrassGust.value = gw.gust;
      const dx = view.right.x * w.side + view.fwd.x * w.along;
      const dz = view.right.z * w.side + view.fwd.z * w.along;
      const dl = Math.hypot(dx, dz);
      if (dl > 1e-3) u.uGrassDir.value.set(dx / dl, dz / dl);
      // (km the air has carried the pattern; a still frame, as if this
      // wind had always blown)
      grassRun += (speed / 1000) * Math.max(0, clock - grassAt);
      grassAt = clock;
      u.uGrassRun.value = still ? (speed / 1000) * clock : grassRun;
      // blowing snow: lifted off lying snow from ~9 m/s, a ground blizzard
      // by ~18 (with fresh, loose snow, whether or not more is falling)
      const sm = (a, b, x) => {
        const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      const blow = sm(9, 18, speed) * sm(0.3, 0.8, u.uSnowCover.value) * (1 - u.uThaw.value);
      u.uBlow.value = blow;
      if (clouds) {
        const cu = clouds.uniforms;
        cu.uBlow.value = blow;
        cu.uBlowRun.value = u.uGrassRun.value;
        cu.uBlowDir.value.copy(u.uGrassDir.value);
      }
    }
    r.tSky.value = post ? post.display.texture : skyTarget.texture;
    glass.uniforms.tSky.value = r.tSky.value;
    glass.uniforms.uTime.value = clock;
    glass.uniforms.uRain.value = now.rain;
    glass.uniforms.uNight.value = 1 - now.day;
    glass.uniforms.uFlash.value = sky.uniforms.uFlash.value / 0.3;
    // the window mists over in wet weather (rain, mist, fog), as heavily as
    // the air's humidity and temperature say (a guess without them)
    {
      // (snow mists it far less: the flakes are dry, and must show through)
      const wet = Math.max(Math.min(1, now.rain * 4 + now.snow * 0.5), now.fog);
      if (fogNow === null) fogNow = fogOnGlass ?? 0.45;
      glass.uniforms.uFog.value = wet * fogNow;
    }
    // frost grows in slowly from the frame (a still frame: grown), and the
    // sun shining on the glass draws it back and glows through it
    {
      const g = glass.uniforms;
      const sunOn = now.day * clamp01(now.elev * 5) * (1 - now.dark * 0.9)
        * (1 - 0.7 * clamp01((now.cover - 0.6) / 0.4));
      // (a low sun only thins it; a high one clears much of it)
      const target = frostOnGlass * (1 - 0.55 * sunOn * clamp01(now.elev * 2.5));
      // (by the wall clock, not the frames': on a slow device each frame's
      // step is capped, and a thaw of seconds took most of a minute; a
      // hidden tab's gap counts as half a second at most)
      const wall = performance.now() / 1000;
      const dt = frostAt < 0 ? 0 : Math.min(0.5, Math.max(0, wall - frostAt));
      frostAt = wall;
      // it creeps in from a clear pane, at the pace the air sets, and
      // melts back steadily when the sun or a warmer spell gets at it (a
      // still frame, or reduced motion: as it stands, grown)
      const settled = still || (calm && calm.matches);
      const was = frostNow;
      frostNow = easeFrost(frostNow, target, dt, frostPace, settled);
      g.uFrost.value = frostNow;
      // (how hard it is thawing: on toward wholly so as a warm city melts
      // it off, eased so the look comes and goes softly)
      // (to its last wisp: the look held till the frost has gone)
      const melting = !settled && target < was - 1e-4 ? clamp01(1 - target / was) : 0;
      g.uMelt.value += (melting - g.uMelt.value) * (1 - Math.exp(-dt * 4));
      // it breathes: swelling out of the corners and drawing back, slowly
      // and never quite the same twice (two slow swells, ~9 s and ~23 s),
      // held still in a still frame or with reduced motion
      g.uBreath.value = settled ? 0
        : 0.1 * Math.sin(wall * 0.7) + 0.05 * Math.sin(wall * 0.27 + 1.3);
      g.uSunGlow.value = sunOn;
      const sp = sky.uniforms.uSunP.value;
      const asp = sky.uniforms.uRes.value.x / sky.uniforms.uRes.value.y;
      g.uSunUv.value.set(sp.x / asp, sp.y);
    }
    // the sun, where it is on screen and how much it glints through the
    // drops (a bright sun behind thin cloud; nothing under a heavy deck)
    {
      const p = sky.uniforms.uSunP.value;
      const aspect = sky.uniforms.uRes.value.x / sky.uniforms.uRes.value.y;
      r.uSunUv.value.set(p.x / aspect, p.y);
      r.uGlint.value = now.day * Math.max(0, Math.min(1, now.elev * 6)) * (1 - now.dark) * 0.5;
      r.uFlash.value = sky.uniforms.uFlash.value * 0.6;
      // the light the rain is lit by: the sun, or the moon at night,
      // through what cloud there is (none through a closed deck), in the
      // camera's frame; and the street lamps' warm glow from below
      const byDay = now.elev > -0.06;
      const L = byDay ? sunDir : moonDir;
      r.uLightCam.value.set(L.dot(view.right), L.dot(view.up), -L.dot(view.fwd));
      const through = (1 - now.dark * 0.8) * (1 - 0.8 * clamp01((now.cover - 0.85) / 0.15) ** 2);
      if (byDay) {
        const s = Math.max(0, Math.min(1, now.elev * 6)) * through * 0.6;
        const gold = Math.max(0, Math.min(1, now.elev * 4));
        r.uLightCol.value.set(s, s * (0.62 + 0.33 * gold), s * (0.35 + 0.53 * gold));
      } else {
        const m = moonBrightness(moon.phase) * moon.up * through * 0.05;
        r.uLightCol.value.set(m * 0.75, m * 0.82, m);
      }
      const lamps = (1 - now.day) * 0.3;
      r.uLamp.value.set(lamps, lamps * 0.68, lamps * 0.38);
    }
    {
      const f = snow.uniforms;
      f.uTime.value = clock;
      f.uWindX.value = r.uWindX.value;
      f.uWindZ.value = r.uWindZ.value;
      f.uDrift.value = r.uDrift.value;
      // (toward us or away: a still frame as if it had always blown)
      f.uDriftZ.value = still ? r.uWindZ.value * clock : driftZ;
      // (the air churns harder the stronger it blows)
      f.uTurb.value = 0.35 + Math.min(1.2, Math.abs(r.uWindX.value) * 0.12);
      f.tSky.value = r.tSky.value;
      f.uNight.value = 1 - now.day;
      f.uFlash.value = r.uFlash.value;
    }

    // how many drops and flakes fall, and how strongly they show
    rain.setAmount(now.rain);
    snow.setAmount(now.snow);

    // the light the page's glass catches (skyLight.js), when it moves
    if (onLight) {
      const aspect = u.uRes.value.x / u.uRes.value.y;
      const sp = u.uSunP.value;
      const [mx, my] = view.toP(moonAt(new Vector3()));
      const light = lightFor({
        sunUv: atmosphere ? [sp.x / aspect, sp.y] : [0.8, 0.3 + now.height * 0.5],
        moonUv: [mx / aspect, my],
        day: now.day,
        glow: now.glow,
        cover: now.cover,
        dark: now.dark,
        moonLit: illumination(moon.phase),
        moonUp: moon.up,
      });
      if (lightMoved(lastLight, light)) {
        lastLight = light;
        onLight(light);
      }
    }
  };

  // where the next flash lights the clouds from inside: somewhere in view,
  // 2–4 km up in the deck 4–14 km away (km, around the viewer)
  // (a ground flash lights the cloud base, low, over its channel)
  const flashDir = new Vector3();
  const flashPos = new Vector3();
  // (how far off it is, km: a thunderstorm's strikes land close, 1.5-10
  // km, most within 5; heavy rain's are a distant storm's, 10-22 km off)
  let flashDist = 8;
  const placeFlash = (a, b, c, ground = false) => {
    const aspect = view.toP(view.fwd)[0] * 2;
    view.dirAtP((0.15 + a * 0.7) * aspect, 0.45 + b * 0.4, flashDir);
    const near = Math.min(1, Math.max(0, (now.storm - 0.3) / 0.6));
    const dist = (10 + c * 12) * (1 - near) + (1.5 + c ** 1.6 * 8.5) * near;
    flashDist = dist;
    const flat = Math.hypot(flashDir.x, flashDir.z) || 1;
    const y = ground ? 1.6 + b * 0.6 : 2 + b * 2;
    flashPos.set((flashDir.x / flat) * dist, y, (flashDir.z / flat) * dist);
    clouds?.uniforms.uFlashPos.value.copy(flashPos);
    sky.uniforms.uFlashAt.value.copy(flashPos);
  };

  // lightning (precipitation/lightning.js): the storm's flashes are a
  // pure function of the clock, so a stepped or frozen frame shows the same
  // storm; with reduced motion they are softer and never flicker
  const NO_FLASH = {
    cloud: 0, sky: 0, leader: 0, main: 0, branch: 0,
  };
  // (held for screenshots, ?flash=1: a ground flash at its return stroke)
  const HELD = {
    k: -1,
    start: 0,
    ground: true,
    glowUp: 0,
    leader: 0,
    strokes: [0],
    a: 0.35,
    b: 0.5,
    c: 0.15,
    shape: 7,
  };
  const HELD_AT = {
    cloud: 1, sky: 1, leader: 1, main: 1, branch: 0.7,
  };
  let placedK = null;
  // (each flash told once, as it strikes, for its thunder)
  let heardK = null;
  const strike = () => {
    let f = null;
    let st = NO_FLASH;
    if (flash && still) {
      f = HELD;
      st = HELD_AT;
    } else if (now.storm >= 0.05 && (!still || stepping)) {
      f = flashNow(clock, stormSeed, now.storm);
      if (f) st = flashAt(f, clock - f.start, Boolean(calm && calm.matches));
    }
    if (f && f.k !== placedK) {
      placeFlash(f.a, f.b, f.c, f.ground);
      placedK = f.k;
    }
    // its thunder (sound/thunder.js): live skies only, as it strikes
    if (onStrike && f && f !== HELD && !still && f.k !== heardK
      && clock - f.start >= f.glowUp + (f.ground ? f.leader : 0)) {
      heardK = f.k;
      onStrike({ km: flashDist, seed: f.shape, inCloud: !f.ground });
    }
    const storm = f === HELD ? Math.max(now.storm, 0.6) : now.storm;
    // (a close strike lights everything; a distant one only flickers on
    // the horizon)
    const strength = f ? Math.min(1, 0.2 + 2.5 / flashDist) * Math.min(1, storm * 4) : 0;
    // (the channel is far brighter than anything it lights: the clouds
    // and the sky lit, never washed white, so the bolt stands out)
    sky.uniforms.uFlash.value = Math.min(1, st.sky) * (themeDark ? 0.3 : 0.2) * strength;
    tellFlash(st.sky > 0.02 ? Math.min(1, st.sky) * strength * 0.7 : 0);
    if (clouds) clouds.uniforms.uFlash.value = Math.min(1, st.cloud) * strength * 0.35;
    const pr = renderer.getPixelRatio();
    boltShown = lightning.update(f, st, flashPos, view, Math.min(1, now.rain), pr, flashDist);
  };

  // the average relative luminance of the finished sky across the upper
  // part of the screen (where titles and the hero sit over it), from a few
  // rows of the graded picture (half float, or 8 bits on the painted sky);
  // read rarely, since a read waits on the GPU
  const measureTone = (shown) => {
    if (!onTone || toneAge < TONE_EVERY || toneBusy) return;
    toneAge = 0;
    const w = Math.min(shown.width, 4096);
    // five rows across the upper part, then the top and bottom rows (the
    // target's rows run from the bottom)
    const rows = [0.45, 0.55, 0.65, 0.75, 0.85].map((f) => Math.floor(shown.height * f))
      .concat([shown.height - 1, 0]);
    const half = shown.texture.type === HalfFloatType;
    const Buf = half ? Uint16Array : Uint8Array;
    if (toneBufs.length !== rows.length || toneBufs[0].length < w * 4
      || !(toneBufs[0] instanceof Buf)) {
      toneBufs = rows.map(() => new Buf(w * 4));
    }
    const finish = () => {
      // as 0-255, whichever the picture is stored in
      const px = half
        ? toneBufs.map((row) => Uint8Array.from(
          row,
          (v) => Math.round(255 * Math.min(1, Math.max(0, DataUtils.fromHalfFloat(v)))),
        ))
        : toneBufs;
      const lin = (v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      let sum = 0;
      let n = 0;
      // and its average colour (linear, back to sRGB below), for the glass tint
      const rgb = [0, 0, 0];
      for (let r = 0; r < 5; r += 1) {
        const row = px[r];
        for (let x = 0; x < w; x += 4) {
          const i = x * 4;
          const cr = lin(row[i]);
          const cg = lin(row[i + 1]);
          const cb = lin(row[i + 2]);
          sum += 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
          rgb[0] += cr;
          rgb[1] += cg;
          rgb[2] += cb;
          n += 1;
        }
      }
      const srgb = (c) => {
        const v = c / Math.max(1, n);
        return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
      };
      // the colour along the top and bottom rows, averaged as displayed
      const edge = (row) => {
        const c = [0, 0, 0];
        let k = 0;
        for (let x = 0; x < w; x += 4) {
          const i = x * 4;
          c[0] += row[i];
          c[1] += row[i + 1];
          c[2] += row[i + 2];
          k += 1;
        }
        return c.map((v) => Math.round(v / Math.max(1, k)));
      };
      const edges = { top: edge(px[5]), bottom: edge(px[6]) };
      onTone(sum / Math.max(1, n), rgb.map(srgb), edges);
    };
    // read without waiting on the GPU where it can (WebGL2: the rows come
    // back a frame or two later); a read that waits stalls the page until
    // every pass queued before it has finished, the first frame's shaders
    // compiling included
    if (renderer.capabilities.isWebGL2 && renderer.readRenderTargetPixelsAsync) {
      toneBusy = true;
      const read = (y, i) => renderer.readRenderTargetPixelsAsync(shown, 0, y, w, 1, toneBufs[i]);
      Promise.all(rows.map(read))
        .then(() => { if (!disposed) finish(); })
        .catch(() => {})
        .finally(() => { toneBusy = false; });
      return;
    }
    rows.forEach((y, i) => renderer.readRenderTargetPixels(shown, 0, y, w, 1, toneBufs[i]));
    finish();
  };

  // the atmosphere's tables follow the sun, moon and haze (and skip the
  // work when none of them moved)
  const updateAtmosphere = () => {
    const u = sky.uniforms;
    atmosphere?.update({
      sunDir,
      moonDir,
      camFwd: view.fwd,
      sunLight: 1,
      moonLight: u.uMoonLight.value,
      haze: u.uHaze.value,
    });
  };

  const drawSky = () => {
    const u = sky.uniforms;
    mark('atmosphere');
    updateAtmosphere();
    // the stars twinkle (at night only, and not when the sky is still or
    // motion is reduced: then they hold steady)
    if (stars) {
      const night = u.uSunDir.value.y < 0.05;
      const twinkle = night && (!still || stepping) && !(calm && calm.matches) ? 1 : 0;
      stars.render(clock, twinkle);
    }
    mark('clouds');
    if (clouds) {
      // a lightning flash changes the clouds faster than history can follow
      const flash = clouds.uniforms.uFlash.value > 0.01;
      u.tClouds.value = clouds.render(flash ? 0.8 : 0.25);
      // the sun close-up, for the stripes: only with cloud about and the
      // sun up, on screen or near it
      const aspect = view.toP(view.fwd)[0] * 2;
      const sx = u.uSunP.value.x / aspect;
      const sy = u.uSunP.value.y;
      const near = sx > -0.6 && sx < 1.6 && sy < 1.8; // (as the shader's test)
      if (clouds.uniforms.uCover.value > 0.05 && u.uSunDir.value.y > -0.03 && near) {
        u.tSunMask.value = clouds.renderMask(sx, sy, aspect);
      }
    }
    mark('sky');
    renderer.setRenderTarget(post ? post.hdr : skyTarget);
    renderer.render(back, flat);
    mark('post');
    if (post) post.compose();
    unmark();
    measureTone(post ? post.display : skyTarget);
    renderer.setRenderTarget(null);
    skyAge = 0;
  };

  // the finished sky on screen
  const present = () => {
    mark('present');
    const f = filmUniforms();
    if (f.uFilm.value > 0 && !still && !(calm && calm.matches)) {
      f.uFilmSeed.value = (f.uFilmSeed.value + 1) % 97;
    }
    renderer.clear();
    if (post) post.present();
    else renderer.render(screen, flat);
    unmark();
  };
  // rain, snow and the drops on the glass
  const drawWeather = (falling) => {
    mark('weather');
    if (falling) renderer.render(front, camera);
    // (the drops on the pane see the bolt, and lean with the wind)
    const gu = glass.uniforms;
    gu.uBolt.value = lightning.renderGlow(renderer) ? 1 : 0;
    gu.uLean.value = Math.max(-1, Math.min(1, rain.uniforms.uWindX.value / 15));
    glass.render(renderer);
    // the bolt, so bright it shows through the rain and a fogged pane
    // alike (the mist's own glow is the glass's)
    lightning.render(renderer);
    unmark();
  };

  const render = () => {
    strike();
    // a still sky (or the first frame) has no frames to accumulate the
    // clouds' noise over: march a few now
    if (clouds) {
      updateAtmosphere();
      clouds.reset();
      for (let i = 0; i < (still ? 32 : 4); i += 1) clouds.render(1 / (i + 1), true);
    }
    drawSky();
    present();
    drawWeather(true);
    readLensState();
    drawLenses();
  };

  // how quickly the sky eases toward its target, per second: gently between
  // cities and weathers, briskly while it follows a scrubbed or played time
  const EASE_GENTLE = 1.2;
  const EASE_FOLLOW = 7;
  let easeRate = EASE_GENTLE;

  // too slow for this tier? (once; the painted sky has nowhere lower to go)
  let watch = onSlow && physical ? createFrameWatch() : null;

  const tick = (ms) => {
    frame = requestAnimationFrame(tick);
    const dt = last ? Math.min(0.1, (ms - last) / 1000) : 1 / 60;
    // (the first frame after a start has no interval to judge)
    if (watch && last && watch.feed(dt)) {
      watch = null;
      onSlow();
    }
    last = ms;
    clock += dt;
    drift += rain.uniforms.uWindX.value * dt;
    driftZ += rain.uniforms.uWindZ.value * dt;
    skyAge += dt;
    toneAge += dt;
    const ease = 1 - Math.exp(-dt * easeRate);
    KEYS.forEach((k) => { now[k] += (target[k] - now[k]) * ease; });
    easeSet(ease);
    // (the land always eases gently, even while following a scrubbed time)
    const landEase = 1 - Math.exp(-dt * EASE_GENTLE);
    land.land += (landTo.land - land.land) * landEase;
    land.hills += (landTo.hills - land.hills) * landEase;
    land.mark += (landTo.mark - land.mark) * landEase;
    land.coast += (landTo.coast - land.coast) * landEase;
    land.view += (landTo.view - land.view) * landEase;
    // (the camera pans over some 3 seconds)
    camEase = still ? 1 : 1 - Math.exp(-dt / 3);
    strike();
    apply();
    // a lightning flash needs every frame; otherwise the sky texture is
    // refreshed ~20 times a second
    const flashing = sky.uniforms.uFlash.value > 0.002;
    const fresh = flashing || skyAge >= SKY_EVERY;
    if (fresh) drawSky();
    // falling rain and snow need every frame; a still sky only needs the
    // screen redrawn when its texture changed (an undrawn frame keeps the
    // last picture on screen)
    const falling = now.rain > 0.01 || now.snow > 0.01 || boltShown;
    // (and a glass panel that moved, appeared or went needs its lens redrawn)
    const moved = readLensState();
    if (!fresh && !falling && !moved) return;
    present();
    drawWeather(falling);
    drawLenses();
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    // the screen at the display's own sharpness (up to 2x), the costly sky
    // shader on a small texture that is smoothly scaled up
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const fit = Math.min(tierSet.scale, Math.sqrt(SKY_MAX_PIXELS / (w * h)));
    const sw = Math.max(1, Math.round(w * fit));
    const sh = Math.max(1, Math.round(h * fit));
    skyTarget.setSize(sw, sh);
    post?.setSize(sw, sh);
    sky.uniforms.uRes.value.set(sw, sh);
    view.resize(sw, sh);
    clouds?.setSize(sw, sh);
    // (the stars at the screen's own sharpness: at the sky's smaller size
    // they were soft blobs)
    const pr = renderer.getPixelRatio();
    const fw = Math.round(w * pr);
    const fh = Math.round(h * pr);
    stars?.setSize(fw, fh, Math.min(2.2, Math.max(1, fh / 700)));
    sky.uniforms.uTan.value.set(view.tan.x, view.tan.y);
    rain.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio(), camera.fov);
    snow.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio(), camera.fov);
    glass.setSize(w, h);
    lightning.setSize(fw, fh);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    requestRender(true);
  };

  // panels can use the sky's lenses now; a still sky (no frame loop)
  // repaints when one comes or goes, from the sky it already drew (the
  // clouds aren't marched again)
  const repaint = () => {
    if (frame || skyAge === Infinity) return;
    present();
    renderer.render(front, camera);
    glass.render(renderer);
    lightning.render(renderer);
    readLensState();
    drawLenses();
  };
  setLensEngine(true);
  setLensRequest(repaint);

  return {
    set(next, instant = false) {
      Object.assign(target, next);
      if (instant || still) Object.assign(now, target);
      requestRender(true);
    },
    // follow the target closely (a scrubbed or played moment) or ease gently
    follow(on) {
      easeRate = on ? EASE_FOLLOW : EASE_GENTLE;
    },
    // { mean, gust } m/s, { side, along } its share across the screen and
    // away from the viewer; null for a guess from the weather
    setWind(next) {
      wind = next;
      // (a sky not running its frames shows it at once)
      if (!frame || still) windNow = null;
      requestRender(true);
    },
    // the land under the sky: kind 'sea' | 'hills' | 'plain' (landKind.js),
    // and a seed for which hills
    // the print style (skyStyle.js): 'clean', 'film' (grain) or 'halftone'
    // (dots, with a little grain for the paper)
    setStyle(style) {
      const f = filmUniforms();
      f.uFilm.value = { film: 1, halftone: 0.35 }[style] ?? 0;
      f.uHalftone.value = style === 'halftone' ? 1 : 0;
      const { ink, paper } = inkFor(now);
      f.uInk.value.set(...ink);
      f.uPaper.value.set(...paper);
      // (grain a little over a CSS pixel, at any screen sharpness)
      f.uFilmPx.value = 1.25 * Math.min(window.devicePixelRatio || 1, 2);
    },
    // the snow on the land (land/snowCover.js: snowLook): { cover, trees,
    // thaw }, 0–1, or null for none known (today's snowfall then)
    setSnowGround(next) {
      snowGround = next;
      requestRender(true);
    },
    // moonlit snow: a faint cold blue (true, the default) or silver-grey
    setMoonSnow(blue) {
      sky.uniforms.uMoonBlue.value = blue ? 1 : 0;
      requestRender();
    },
    // the grass's season (land/season.js): { green, bloom }, 0–1
    setSeason({ green = 0.4, bloom = 0.2 } = {}) {
      sky.uniforms.uGreen.value = green;
      sky.uniforms.uBloom.value = bloom;
      requestRender();
    },
    // the plants (land/flora.js): { conifer, med, savanna, turn, bare }, 0–1
    setFlora({
      conifer = 0.15, med = 0, savanna = 0, turn = 0, bare = 0, wet = 0.5,
      larchTurn = turn, larchBare = bare,
    } = {}) {
      const u = sky.uniforms;
      u.uConifer.value = conifer;
      u.uMed.value = med;
      u.uSavanna.value = savanna;
      u.uWet.value = wet;
      u.uTurn.value = turn;
      u.uBare.value = bare;
      u.uLarch.value.set(larchTurn, larchBare);
      requestRender();
    },
    // (debug: the screen-space crepuscular stripes on or off)
    setRays(on) {
      sky.uniforms.uRays.value = on ? 1 : 0;
      requestRender();
    },
    // (debug, for recording a still sky in motion one frame at a time:
    // the clock set to t seconds and a frame drawn, its clouds accumulated
    // over 'passes' marches)
    stepTo(t, passes = 8) {
      clock = t;
      // (a stepped still shows the stars twinkling and the storm's
      // lightning, as the sky would)
      stepping = true;
      strike();
      apply();
      if (clouds) {
        updateAtmosphere();
        clouds.reset();
        for (let i = 0; i < passes; i += 1) clouds.render(1 / (i + 1), true);
      }
      drawSky();
      present();
      drawWeather(true);
      readLensState();
      drawLenses();
    },
    // what the scene shows: 'sky', the sky alone (the camera raised, the
    // horizon just under the screen), or 'land', the sky over the land
    // and water round the city
    // light pollution: { rgb, amount } from celestial/skyGlow.js
    setSkyGlow({ rgb, amount }) {
      sky.uniforms.uCityGlow.value.fromArray(rgb);
      sky.uniforms.uGlowAmount.value = amount;
      clouds?.uniforms.uCityGlow.value.fromArray(rgb);
      if (post) post.film.uGlow.value = amount;
      requestRender();
    },
    setScene(mode) {
      view.setHorizon(mode === 'sky' ? SKY_ONLY_NDC : undefined);
      // (the land's shading compiled in only when it shows)
      const withLand = mode !== 'sky';
      if (withLand !== ('LAND' in sky.defines)) {
        if (withLand) sky.defines.LAND = '';
        else delete sky.defines.LAND;
        sky.needsUpdate = true;
      }
      clouds?.reset();
      resize();
      apply();
      if (frame) render();
    },
    setLand({ kind, seed = 0, landmark: markId = null }, instant = false) {
      landTo.land = kind === 'sea' ? 0 : 1;
      landTo.hills = kind === 'hills' ? 1 : 0;
      // a landmark's skyline: loaded when a city with one comes in, kept
      // while it sinks away for one without
      const next = markId ? landmarkById(markId) : null;
      landTo.view = next ? 1 : 0;
      landTo.mark = next?.skyline ? 1 : 0;
      landTo.coast = next?.coast ? 1 : 0;
      if (next?.skyline && next.id !== markLoaded) {
        const sk = skylineData(next);
        markTexture?.dispose();
        markTexture = new DataTexture(sk.data, sk.n, 1, RGBAFormat, FloatType);
        markTexture.minFilter = LinearFilter;
        markTexture.magFilter = LinearFilter;
        markTexture.needsUpdate = true;
        markUniforms.tMark.value = markTexture;
        markUniforms.uMarkB0.value = sk.first;
        markUniforms.uMarkStep.value = sk.step;
        markUniforms.uMarkN.value = sk.n;
        markUniforms.uMarkEye.value = sk.eye / 1000;
        markLoaded = next.id;
      }
      if (next?.coast) sky.uniforms.uCoastOut.value = next.coast.out;
      if (next) landmark = next;
      if (!next && land.view < 0.001) landmark = null;
      sky.uniforms.uLandSeed.value = seed;
      if (instant || still || !frame) Object.assign(land, landTo);
      requestRender(true);
    },
    // the snow line on a landmark (m above the sea: landmarks.js snowLine)
    setMarkSnow(metres) {
      sky.uniforms.uMarkSnow.value = Number.isFinite(metres) ? metres / 1000 : 5;
      requestRender();
    },
    // where the page's text sits, for the drops on the glass to keep
    // clear: [{ x, y, w, h }] CSS pixels in a vw × vh viewport
    setUi(rects, vw, vh) {
      glass.setUi(rects, vw, vh);
      // (and the print styles go smooth there)
      const f = filmUniforms();
      f.tUiMask.value = glass.uiTexture;
      f.uUiOn.value = glass.uniforms.uUiOn.value;
      requestRender();
    },
    // how readily the window fogs, 0–1 (glassFog.js); null for a guess
    // how frosted the window is, 0–1 (glassFrost.js)
    // how fast it grows (seconds, glassFrost.js frostPace), and how
    // (0 lace to 1 starbursts, frostStyle)
    setGlassFrost(next, pace = 30, style = 0.5) {
      frostOnGlass = Number.isFinite(next) ? next : 0;
      // (thawing, it keeps the crystals it grew: a warm city has no frost
      // style of its own to change them into)
      if (frostOnGlass > 0) glass.uniforms.uBurst.value = Number.isFinite(style) ? style : 0.5;
      frostPace = Number.isFinite(pace) ? Math.max(5, pace) : 30;
      requestRender(true);
    },
    // the lakes frozen, 0-1 (land/lakeIce.js)
    setLakeIce(next) {
      sky.uniforms.uIce.value = Number.isFinite(next) ? next : 0;
      requestRender(true);
    },
    setGlassFog(next) {
      fogOnGlass = next;
      if (!frame || still) fogNow = null;
      requestRender(true);
    },
    // `phase` 0 new, 0.5 full; `up` 0 to 1, whether it is above the
    // horizon; `orient` which way up it hangs (celestial/moonTilt.js:
    // { north, lit }, screen directions); `at` where it is in the sky
    // (celestial/moonPosition.js: { alt, rel }, radians; without it, the
    // top corner of the screen). Eased from the last: a city across the
    // world turns the moon round
    setMoon(phase, up = 1, orient = null, at = null) {
      const o = orient ?? { north: [0, 1], lit: [phase % 1 < 0.5 ? 1 : -1, 0] };
      moonTo = {
        phase,
        up,
        north: Math.atan2(o.north[0], o.north[1]),
        lit: Math.atan2(o.lit[0], o.lit[1]),
        alt: at?.alt ?? null,
        rel: at?.rel ?? null,
        // (for the night camera: where it is in its round of the sky)
        ha: at?.ha ?? null,
        dec: at?.dec ?? null,
      };
      // (a moon newly placed in the sky starts there, not swept in)
      if (moonNow && (moonNow.alt === null) !== (moonTo.alt === null)) moonNow = { ...moonTo };
      if (!moonNow || !frame || still) moonNow = { ...moonTo };
      requestRender(true);
    },
    // where the stars stand: the sun's hour angle (radians from solar
    // noon), the day of the year and the latitude (degrees)
    setStars({
      hour, day, lat, aurora = null,
    }) {
      clockTo = { hour, day, lat };
      if (!stars) return;
      starsTo = {
        hour, day, lat, aurora,
      };
      // (eased from the last, but placed at once the first time, or in a
      // sky not running its frames)
      if (!starsNow || !frame || still) {
        starsNow = { ...starsTo };
        placeStars(starsNow);
      }
      requestRender();
    },
    setTheme(dark, bg) {
      themeDark = dark ? 1 : 0;
      // the physical sky is the same sky in either theme, a little darker
      // in the dark one (-½ stop); readability is the text's job
      if (post) post.uniforms.uExpoBias.value = dark ? 0.7 : 1;
      if (bg) sky.uniforms.uBg.value.setRGB(bg[0] / 255, bg[1] / 255, bg[2] / 255);
      requestRender(true);
    },
    // time each pass on the GPU (where the browser can), or stop
    setProfile(on) {
      profiling = Boolean(on && timer);
    },
    // { atmosphere, clouds, sky, post, weather } ms per run of each, or
    // null where the GPU can't be timed
    getPerf() {
      if (!timer) return null;
      const t = timer.read();
      const out = { ...t };
      if (t.present !== undefined) out.post = (t.post ?? 0) + t.present;
      delete out.present;
      return out;
    },
    resize,
    render,
    start() {
      if (frame || still) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pendingDraw);
      frame = 0;
      lightning.dispose();
      markEmpty.dispose();
      markTexture?.dispose();
      [sky, blit].forEach((m) => m.dispose());
      rain.dispose();
      snow.dispose();
      glass.dispose();
      lenses.dispose();
      setLensRequest(null);
      setLensEngine(false);
      skyTarget.dispose();
      atmosphere?.dispose();
      post?.dispose();
      clouds?.dispose();
      stars?.dispose();
      moonMaps?.color.dispose();
      moonMaps?.height.dispose();
      timer?.dispose();
      renderer.dispose();
    },
  };
}
