// The sky behind the app, drawn with three.js. Two passes share one canvas:
//   1. a full-screen shader for the sky itself: its colour by day or night,
//      the sun or the moon in its current phase, stars, drifting clouds, mist and the
//      glow of lightning;
//   2. a 3D box of rain streaks and snowflakes in front of a perspective
//      camera, so near drops are big and fast and far ones small and slow.
// Everything moves on the GPU from a clock; the CPU only eases a handful of
// numbers toward the next city's weather, so changing city fades the sky
// across rather than cutting.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments,
  Mesh, NormalBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Points, Scene,
  ShaderMaterial, Vector2, WebGLRenderTarget, WebGLRenderer, LinearFilter,
} from 'three';
import { EMPTY_SKY } from './skyParams';

const KEYS = Object.keys(EMPTY_SKY);

const SKY_VERTEX = /* glsl */`
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const SKY_FRAGMENT = /* glsl */`
  precision highp float;
  uniform vec2 uRes;
  uniform float uTime, uCover, uDark, uFog, uDay, uWind, uFlash, uRain, uSnow;
  uniform float uThemeDark, uMoonPhase, uMoonFlip, uMoonUp, uGlow, uHeight, uRising;
  uniform vec3 uBg;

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

  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    float aspect = uRes.x / uRes.y;
    vec2 p = vec2(uv.x * aspect, uv.y);
    float night = 1.0 - uDay;
    float glow = uGlow;

    // ---- the sky's own colour ----
    // day: a clear, slightly teal blue; night: deep navy, never pure black
    vec3 dayTop = vec3(0.13, 0.42, 0.74), dayLow = vec3(0.58, 0.77, 0.9);
    vec3 nightTop = vec3(0.03, 0.045, 0.1), nightLow = vec3(0.1, 0.12, 0.2);
    vec3 top = mix(nightTop, dayTop, uDay), low = mix(nightLow, dayLow, uDay);
    // a cloud deck greys the sky out
    vec3 greyTop = mix(vec3(0.07, 0.08, 0.11), vec3(0.36, 0.43, 0.5), uDay);
    vec3 greyLow = mix(vec3(0.13, 0.13, 0.16), vec3(0.66, 0.7, 0.74), uDay);
    float grey = clamp(uCover * 0.6 + uDark * 0.5, 0.0, 1.0);
    top = mix(top, greyTop, grey);
    low = mix(low, greyLow, grey);
    float h = uv.y;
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

    // ---- stars and the Milky Way, only where the night is clear ----
    float clear = night * (1.0 - uCover) * (1.0 - glow);
    if (clear > 0.01) {
    vec2 sg = p * 90.0;
    vec2 cell = floor(sg);
    float star = hash(cell);
    float twinkle = 0.6 + 0.4 * sin(uTime * (1.0 + star * 3.0) + star * 40.0);
    float dotD = length(fract(sg) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6);
    float stars = step(0.985, star) * smoothstep(0.18, 0.0, dotD) * twinkle;
    vec3 starTint = mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), hash(cell + 1.7));
    col += stars * starTint * clear * 0.9 * smoothstep(0.15, 0.6, h);
    // a faint dusty band crossing the sky on a slant
    vec2 g = vec2(p.x - p.y * 0.55, p.y);
    float lane = exp(-pow((g.x - aspect * 0.35) * 3.2, 2.0));
    float dust = fbm(p * 4.0 + 3.0) * fbm(p * 9.0 - 1.0);
    col += vec3(0.5, 0.48, 0.55) * lane * dust * 0.3 * clear * smoothstep(0.2, 0.7, h);
    }

    // ---- the sun, or the moon in tonight's phase ----
    // on a tall phone screen it sits smaller, tucked into the top corner; at
    // golden hour the sun sinks toward the horizon, bigger and orange
    float portrait = 1.0 - smoothstep(0.7, 1.2, aspect);
    float body = mix(1.0, 0.72, portrait);
    vec2 sp = vec2(aspect * mix(0.78, 0.84, portrait), mix(0.8, 0.86, portrait));
    vec2 sunAt = vec2(sp.x, mix(mix(0.36, 0.42, portrait), sp.y, smoothstep(0.0, 0.5, uHeight)));
    float veiled = 1.0 - uCover * 0.85;
    float ds = length(p - sunAt) / (body * (1.0 + glow * 0.25));
    vec3 core = mix(vec3(1.0, 0.95, 0.84), vec3(1.0, 0.86, 0.6), glow);
    vec3 halo1 = mix(vec3(1.0, 0.78, 0.45), vec3(1.0, 0.5, 0.16), glow);
    vec3 sun = core * smoothstep(0.052, 0.044, ds)
      + halo1 * exp(-ds * 7.0) * (0.55 + glow * 0.35)
      + vec3(1.0, 0.52, 0.3) * exp(-ds * 2.0) * (0.15 + glow * 0.3);
    // behind a cloud deck the sun is only a bright patch
    col += sun * mix(veiled, 0.35, uCover) * uDay;

    // The moon is a sphere lit by a sun that circles it once a month: at
    // new moon the light is behind it, at full moon behind us. Its edge
    // between day and night (the terminator) then falls where it should.
    // South of the equator the same moon is seen upside down, so mirrored.
    float moonUp = clamp(night + glow * 0.7, 0.0, 1.0) * uMoonUp;
    float d = length(p - sp) / body;
    if (moonUp > 0.01 && d < 1.4) {
    float mr = 0.058 * body;
    vec2 m = (p - sp) / mr;
    m.x *= uMoonFlip;
    float mlen = length(m);
    float disk = 1.0 - smoothstep(0.96, 1.0, mlen);
    vec3 normal = vec3(m, sqrt(max(0.0, 1.0 - mlen * mlen)));
    float ang = uMoonPhase * 6.2831853;
    vec3 light = vec3(sin(ang), 0.0, -cos(ang));
    float sunlit = smoothstep(-0.03, 0.08, dot(normal, light));
    // grey seas (maria), pocked highlands, darker toward the rim
    float seas = smoothstep(0.42, 0.62, fbm(m * 1.7 + 4.0));
    float pocks = noise(m * 11.0) * 0.5 + noise(m * 23.0) * 0.5;
    vec3 ground = vec3(0.96, 0.93, 0.86) * (1.0 - seas * 0.28) * (0.9 + 0.1 * pocks);
    ground *= 0.7 + 0.3 * normal.z;
    // the night side is a shade darker than the sky behind it, faintly lit
    // by sunlight bouncing off the Earth (earthshine)
    // (against a bright twilight sky it simply disappears)
    vec3 nightSide = mix(col * 0.55 + ground * vec3(0.05, 0.06, 0.09), col, clamp(glow + uDay, 0.0, 1.0));
    vec3 moonCol = mix(nightSide, ground, sunlit);
    float full = (1.0 - cos(ang)) * 0.5;
    // a big soft halo when the moon shines through thin cloud, as in haze
    vec3 halo = vec3(0.6, 0.62, 0.8) * exp(-max(d - 0.058, 0.0) * mix(10.0, 4.0, uCover))
      * (0.06 + 0.24 * full) * (1.0 + uCover);
    // (a crescent can hang in the twilight too, as in the harbour photo)
    col = mix(col, moonCol, disk * moonUp * veiled);
    col += halo * moonUp * (1.0 - disk * sunlit) * mix(1.0, 0.6, uCover);
    }

    // ---- clouds: two layers drifting at different speeds, for depth ----
    float drift = uTime * (0.006 + uWind * 0.03);
    vec2 cp = p * vec2(1.4, 2.6);
    float far = clouds(cp * 1.6 + 11.0, drift * 0.6, uCover * 0.85);
    float near = clouds(cp, drift, uCover);
    // light from the sun's side: sample toward it to find the clouds' lit edges
    vec2 lightAt = uDay > 0.5 ? sunAt : sp;
    // (the step fades out near the light itself, where its direction would
    // spin round and leave a dark wedge pointing at the centre)
    vec2 toLight = lightAt - p;
    vec2 toSun = toLight / max(length(toLight), 0.15) * 0.05;
    float shade = clamp(near - clouds(cp + toSun * vec2(1.4, 2.6), drift, uCover), 0.0, 1.0);
    float billow = fbm(cp * 2.2 + vec2(drift * 1.3, uTime * 0.004));

    // by day: bright tops, steel-blue bodies, darker the heavier the weather
    vec3 lit = mix(vec3(0.2, 0.22, 0.3), vec3(0.97, 0.96, 0.94), uDay);
    vec3 heavy = mix(vec3(0.05, 0.06, 0.08), vec3(0.3, 0.37, 0.46), uDay);
    vec3 cloudCol = mix(lit, heavy, uDark * 0.8 + shade * 0.7);
    cloudCol *= 0.72 + 0.6 * billow;
    // at golden hour: dark slate silhouettes, their sun-side rims lit peach
    vec3 rim = mix(vec3(1.0, 0.66, 0.42), vec3(0.98, 0.78, 0.7), uRising);
    vec3 slate = mix(vec3(0.17, 0.2, 0.28), vec3(0.28, 0.3, 0.4), uRising);
    float rimLit = (1.0 - clamp(shade * 3.0, 0.0, 1.0)) * exp(-length(p - sunAt) * 1.6)
      * (1.0 - uCover * 0.75);
    vec3 glowCloud = mix(slate * (0.8 + 0.5 * billow), rim, clamp(rimLit * 1.4, 0.0, 1.0));
    cloudCol = mix(cloudCol, glowCloud, glow);
    // at night the city's amber glow lights the clouds from below
    cloudCol += vec3(0.2, 0.11, 0.05) * night * (1.0 - glow) * smoothstep(0.9, 0.0, h) * 0.8;
    // the undersides sink darker in heavy weather
    cloudCol *= 1.0 - uDark * 0.35 * smoothstep(0.6, 0.0, h);
    col = mix(col, mix(cloudCol, lit, 0.25 * (1.0 - glow)), far * 0.55);
    col = mix(col, cloudCol, near * (0.75 + uDark * 0.2));
    // under a cloud deck at golden hour, a thin line of fire on the horizon
    col += band * glow * uCover * exp(-h * 14.0) * 0.55;

    // rain and snow haze the sky a little
    col = mix(col, greyLow, (uRain * 0.18 + uSnow * 0.12) * (1.0 - h * 0.5));

    // lightning lights the clouds from within
    col += uFlash * vec3(0.75, 0.8, 1.0) * (0.18 + near * 0.6);

    // low, rolling mist, warmed at golden hour
    if (uFog > 0.01) {
    float mist = fbm(vec2(p.x * 1.1 - uTime * 0.03, p.y * 4.0 + uTime * 0.006));
    float bands = 0.5 + 0.5 * sin(p.y * 14.0 + mist * 6.0 - uTime * 0.15);
    float fogAmt = uFog * smoothstep(1.15, 0.05, h) * (0.35 + 0.55 * mist + 0.3 * bands);
    vec3 fogCol = mix(vec3(0.16, 0.17, 0.2), vec3(0.84, 0.85, 0.87), uDay);
    fogCol = mix(fogCol, vec3(0.9, 0.72, 0.6), glow * 0.6);
    col = mix(col, fogCol, clamp(fogAmt, 0.0, 1.0));
    }

    col = grade(clamp(col, 0.0, 1.0), uv);

    // settle into the page: dimmer in the dark theme. The light one keeps
    // the day sky's colour, so the white glass stands out against it, and
    // only pales the night enough for dark text to read
    vec3 darkTheme = mix(col * mix(1.0, 0.6, uDay * (1.0 - glow * 0.5)), uBg, 0.12);
    float lift = 1.0 - max(uDay, glow);
    vec3 dusk = mix(vec3(0.74, 0.79, 0.92), uBg, 0.2);
    vec3 lightTheme = mix(mix(col, uBg, 0.06), dusk + col * 0.25, lift * 0.62);
    col = mix(lightTheme, darkTheme, uThemeDark);

    gl_FragColor = vec4(col, 1.0);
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
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  void main() {
    vec3 col = texture2D(tSky, vUv).rgb;
    col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// The sky is soft, so its costly shader runs on a small texture: about
// three texture pixels for every four CSS pixels, and never more than
// this many in all (a big desktop window).
const SKY_SCALE = 0.75;
const SKY_MAX_PIXELS = 900000;
// it changes slowly, so ~20 updates a second look continuous; rain, snow
// and the screen itself still move at the display's own rate
const SKY_EVERY = 1 / 20;

// Rain: each drop is a short line, two vertices, falling through a box in
// front of the camera and wrapping round to the top.
const RAIN_VERTEX = /* glsl */`
  attribute vec4 aSeed;   // x, y, z in 0..1 and which end of the streak
  uniform float uTime, uWind;
  varying float vFade;
  void main() {
    float speed = 18.0 + aSeed.y * 6.0;
    vec3 pos = vec3(aSeed.x * 44.0 - 22.0, 0.0, -3.0 - aSeed.z * 30.0);
    pos.y = 14.0 - mod(aSeed.y * 28.0 + uTime * speed, 28.0);
    vec3 dir = normalize(vec3(-0.25 - uWind * 0.35, -1.0, 0.0));
    pos += dir * aSeed.w * (0.5 + aSeed.z * 0.25);
    vFade = 1.0 - aSeed.z * 0.6;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const RAIN_FRAGMENT = /* glsl */`
  precision mediump float;
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vFade;
  void main() { gl_FragColor = vec4(uColor, uAlpha * vFade); }
`;

// Snow: soft round flakes that sway as they fall.
const SNOW_VERTEX = /* glsl */`
  attribute vec3 aSeed;
  uniform float uTime, uWind, uScale;
  varying float vFade;
  void main() {
    float speed = 1.2 + aSeed.y * 1.4;
    vec3 pos = vec3(aSeed.x * 44.0 - 22.0, 0.0, -3.0 - aSeed.z * 30.0);
    pos.y = 14.0 - mod(aSeed.y * 28.0 + uTime * speed, 28.0);
    pos.x += sin(uTime * 0.6 + aSeed.y * 30.0) * 0.6 - uTime * uWind * 1.5;
    pos.x = mod(pos.x + 22.0, 44.0) - 22.0;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = uScale * (0.8 + aSeed.x) * 70.0 / -mv.z;
    vFade = 1.0 - aSeed.z * 0.55;
    gl_Position = projectionMatrix * mv;
  }
`;

const SNOW_FRAGMENT = /* glsl */`
  precision mediump float;
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(uColor, uAlpha * vFade * smoothstep(0.5, 0.15, d));
  }
`;

const MAX_RAIN = 1400;
const MAX_SNOW = 900;

// Random seeds for each drop or flake: x, y and depth (more of them far
// away), plus, for rain, which end of its streak a vertex is.
const seeds = (count, size, ends = false) => {
  const per = ends ? 2 : 1;
  const data = new Float32Array(count * size * per);
  for (let n = 0; n < count; n += 1) {
    const s = [Math.random(), Math.random(), Math.random() ** 1.4];
    for (let e = 0; e < per; e += 1) data.set(ends ? [...s, e] : s, (n * per + e) * size);
  }
  return data;
};

// A jagged bolt with a fork or two, in the far distance.
const boltGeometry = () => {
  const pts = [];
  const walk = (x0, y0, steps, spread) => {
    let [x, y] = [x0, y0];
    const forks = [];
    for (let i = 0; i < steps; i += 1) {
      const nx = x + (Math.random() - 0.5) * spread;
      const ny = y - 0.9 - Math.random() * 0.8;
      // three strands side by side read as one bright, thick channel
      for (let o = -0.05; o < 0.06; o += 0.05) pts.push(x + o, y, -26, nx + o, ny, -26);
      if (Math.random() < 0.12 && steps > 6) forks.push([nx, ny]);
      [x, y] = [nx, ny];
    }
    forks.forEach(([fx, fy]) => walk(fx, fy, Math.floor(steps / 3), spread * 0.8));
  };
  walk((Math.random() - 0.5) * 30, 16, 18, 1.6);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
  return geometry;
};

/**
 * Starts a sky on `canvas`. Returns { set(target, instant), setMoon(phase,
 * south, up), setTheme(dark, bg), resize(), render(), start(), stop(), dispose() }.
 */
export default function createSky(canvas, { still = false } = {}) {
  const renderer = new WebGLRenderer({
    canvas, antialias: false, alpha: false, powerPreference: 'low-power',
  });
  renderer.autoClear = false;
  const skyTarget = new WebGLRenderTarget(1, 1, {
    minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
  });

  const sky = new ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uRes: { value: new Vector2(1, 1) },
      uTime: { value: 0 },
      uCover: { value: 0 },
      uDark: { value: 0 },
      uFog: { value: 0 },
      uDay: { value: 1 },
      uWind: { value: 0 },
      uFlash: { value: 0 },
      uRain: { value: 0 },
      uSnow: { value: 0 },
      uThemeDark: { value: 0 },
      uMoonPhase: { value: 0.5 },
      uMoonFlip: { value: 1 },
      uMoonUp: { value: 1 },
      uGlow: { value: 0 },
      uHeight: { value: 0.8 },
      uRising: { value: 0 },
      uBg: { value: new Color(1, 1, 1) },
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
    uniforms: { tSky: { value: skyTarget.texture } },
  });
  const screen = new Scene();
  screen.add(new Mesh(new PlaneGeometry(2, 2), blit));

  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  const front = new Scene();

  const rainGeo = new BufferGeometry();
  rainGeo.setAttribute('aSeed', new BufferAttribute(seeds(MAX_RAIN, 4, true), 4));
  rainGeo.setAttribute('position', new BufferAttribute(new Float32Array(MAX_RAIN * 2 * 3), 3));
  const rainMat = new ShaderMaterial({
    vertexShader: RAIN_VERTEX,
    fragmentShader: RAIN_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0 },
      uColor: { value: new Color() },
      uAlpha: { value: 0 },
    },
  });
  const rain = new LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  front.add(rain);

  const snowGeo = new BufferGeometry();
  snowGeo.setAttribute('aSeed', new BufferAttribute(seeds(MAX_SNOW, 3), 3));
  snowGeo.setAttribute('position', new BufferAttribute(new Float32Array(MAX_SNOW * 3), 3));
  const snowMat = new ShaderMaterial({
    vertexShader: SNOW_VERTEX,
    fragmentShader: SNOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0 },
      uScale: { value: 1 },
      uColor: { value: new Color() },
      uAlpha: { value: 0 },
    },
  });
  const snow = new Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  front.add(snow);

  const boltMat = new LineBasicMaterial({
    color: 0xe8ecff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false,
  });
  let bolt = null;

  // what the sky shows now, and what it is easing toward
  const now = { ...EMPTY_SKY };
  const target = { ...EMPTY_SKY };
  let themeDark = 0;
  let frame = 0;
  let last = 0;
  let skyAge = Infinity;
  let clock = Math.random() * 100;
  let nextStrike = 3;
  let strikeAt = -10;

  const apply = () => {
    const u = sky.uniforms;
    u.uCover.value = now.cover;
    u.uDark.value = now.dark;
    u.uFog.value = now.fog;
    u.uDay.value = now.day;
    u.uWind.value = now.wind;
    u.uRain.value = now.rain;
    u.uSnow.value = now.snow;
    u.uGlow.value = now.glow;
    u.uHeight.value = now.height;
    u.uRising.value = now.rising;
    u.uThemeDark.value = themeDark;
    u.uTime.value = clock;
    rainMat.uniforms.uTime.value = clock;
    rainMat.uniforms.uWind.value = now.wind;
    snowMat.uniforms.uTime.value = clock;
    snowMat.uniforms.uWind.value = now.wind;

    // how many drops and flakes fall, and how strongly they show
    rainGeo.setDrawRange(0, Math.round(MAX_RAIN * now.rain) * 2);
    snowGeo.setDrawRange(0, Math.round(MAX_SNOW * now.snow));
    const ink = themeDark ? [0.78, 0.84, 0.95] : [0.32, 0.4, 0.55];
    rainMat.uniforms.uColor.value.setRGB(...ink);
    rainMat.uniforms.uAlpha.value = (themeDark ? 0.32 : 0.38) * Math.min(1, now.rain * 3);
    snowMat.uniforms.uColor.value.setRGB(...(themeDark ? [0.92, 0.94, 1] : [1, 1, 1]));
    snowMat.uniforms.uAlpha.value = (themeDark ? 0.75 : 0.95) * Math.min(1, now.snow * 3);
  };

  // lightning: a quick double flash, then the bolt fades
  const strike = (dt) => {
    if (now.storm < 0.05 || still) {
      sky.uniforms.uFlash.value = 0;
      boltMat.opacity = 0;
      return;
    }
    nextStrike -= dt;
    if (nextStrike <= 0) {
      strikeAt = clock;
      nextStrike = 2 + Math.random() * (9 - now.storm * 6);
      if (bolt) {
        front.remove(bolt);
        bolt.geometry.dispose();
      }
      bolt = new LineSegments(boltGeometry(), boltMat);
      front.add(bolt);
    }
    const since = clock - strikeAt;
    const second = since > 0.12 ? Math.exp(-(since - 0.12) * 10) * 0.8 : 0;
    const pulse = Math.exp(-since * 14) + second;
    sky.uniforms.uFlash.value = Math.min(1, pulse) * (themeDark ? 0.55 : 0.35) * now.storm;
    boltMat.opacity = Math.min(1, pulse * 1.4);
  };

  const drawSky = () => {
    renderer.setRenderTarget(skyTarget);
    renderer.render(back, flat);
    renderer.setRenderTarget(null);
    skyAge = 0;
  };

  const render = () => {
    drawSky();
    renderer.clear();
    renderer.render(screen, flat);
    renderer.render(front, camera);
  };

  const tick = (ms) => {
    frame = requestAnimationFrame(tick);
    const dt = last ? Math.min(0.1, (ms - last) / 1000) : 1 / 60;
    last = ms;
    clock += dt;
    skyAge += dt;
    const ease = 1 - Math.exp(-dt * 1.2);
    KEYS.forEach((k) => { now[k] += (target[k] - now[k]) * ease; });
    strike(dt);
    apply();
    // a lightning flash needs every frame; otherwise the sky texture is
    // refreshed ~20 times a second
    const flashing = sky.uniforms.uFlash.value > 0.002;
    const fresh = flashing || skyAge >= SKY_EVERY;
    if (fresh) drawSky();
    // falling rain and snow need every frame; a still sky only needs the
    // screen redrawn when its texture changed (an undrawn frame keeps the
    // last picture on screen)
    const falling = now.rain > 0.01 || now.snow > 0.01 || boltMat.opacity > 0.01;
    if (!fresh && !falling) return;
    renderer.clear();
    renderer.render(screen, flat);
    if (falling) renderer.render(front, camera);
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    // the screen at the display's own sharpness (up to 2x), the costly sky
    // shader on a small texture that is smoothly scaled up
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const fit = Math.min(SKY_SCALE, Math.sqrt(SKY_MAX_PIXELS / (w * h)));
    const sw = Math.max(1, Math.round(w * fit));
    const sh = Math.max(1, Math.round(h * fit));
    skyTarget.setSize(sw, sh);
    sky.uniforms.uRes.value.set(sw, sh);
    snowMat.uniforms.uScale.value = renderer.getPixelRatio() * Math.min(1.6, h / 700);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!frame) {
      apply();
      render();
    }
  };

  return {
    set(next, instant = false) {
      Object.assign(target, next);
      if (instant || still) Object.assign(now, target);
      if (!frame) {
        apply();
        render();
      }
    },
    // `phase` 0 new, 0.5 full; `south` mirrors it for the southern
    // hemisphere; `up` 0 to 1, whether it is above the horizon
    setMoon(phase, south = false, up = 1) {
      sky.uniforms.uMoonPhase.value = phase;
      sky.uniforms.uMoonFlip.value = south ? -1 : 1;
      sky.uniforms.uMoonUp.value = up;
      if (!frame) render();
    },
    setTheme(dark, bg) {
      themeDark = dark ? 1 : 0;
      if (bg) sky.uniforms.uBg.value.setRGB(bg[0] / 255, bg[1] / 255, bg[2] / 255);
      if (!frame) {
        apply();
        render();
      }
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
      cancelAnimationFrame(frame);
      frame = 0;
      [rainGeo, snowGeo, bolt?.geometry].forEach((g) => g?.dispose());
      [sky, blit, rainMat, snowMat, boltMat].forEach((m) => m.dispose());
      skyTarget.dispose();
      renderer.dispose();
    },
  };
}
