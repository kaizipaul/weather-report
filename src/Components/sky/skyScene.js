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
  ShaderMaterial, Vector2, WebGLRenderer,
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
  uniform float uThemeDark, uMoonPhase, uMoonFlip;
  uniform vec3 uBg;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }

  // a cloud layer: billowing fbm, its edges sharpened by how much sky is cloud
  float clouds(vec2 p, float drift, float cover) {
    vec2 q = p + vec2(drift, 0.0);
    q += 0.35 * vec2(fbm(q * 0.8 + uTime * 0.01), fbm(q * 0.8 - 7.3));
    float n = fbm(q);
    float edge = 1.0 - cover;
    return smoothstep(edge - 0.12, edge + 0.22, n * (0.55 + cover * 0.6));
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    float aspect = uRes.x / uRes.y;
    vec2 p = vec2(uv.x * aspect, uv.y);

    // the sky: deeper overhead, paler toward the horizon
    vec3 dayTop = vec3(0.20, 0.45, 0.86), dayLow = vec3(0.62, 0.79, 0.97);
    vec3 nightTop = vec3(0.015, 0.025, 0.08), nightLow = vec3(0.08, 0.11, 0.24);
    vec3 greyTop = mix(vec3(0.05, 0.055, 0.075), vec3(0.42, 0.47, 0.54), uDay);
    vec3 greyLow = mix(vec3(0.10, 0.11, 0.14), vec3(0.70, 0.73, 0.77), uDay);
    vec3 top = mix(nightTop, dayTop, uDay), low = mix(nightLow, dayLow, uDay);
    float grey = clamp(uCover * 0.6 + uDark * 0.5, 0.0, 1.0);
    top = mix(top, greyTop, grey);
    low = mix(low, greyLow, grey);
    vec3 col = mix(low, top, smoothstep(0.0, 1.0, uv.y));

    // stars, twinkling, only where the night is clear
    vec2 sg = p * 90.0;
    vec2 cell = floor(sg);
    float star = hash(cell);
    float twinkle = 0.6 + 0.4 * sin(uTime * (1.0 + star * 3.0) + star * 40.0);
    float dotD = length(fract(sg) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6);
    float stars = step(0.985, star) * smoothstep(0.18, 0.0, dotD) * twinkle;
    col += stars * (1.0 - uDay) * (1.0 - uCover) * 0.9 * smoothstep(0.2, 0.7, uv.y);

    // the sun, or the moon in tonight's phase, high on the right
    // on a tall phone screen it sits smaller, tucked into the top corner
    float portrait = 1.0 - smoothstep(0.7, 1.2, aspect);
    float body = mix(1.0, 0.72, portrait);
    vec2 sp = vec2(aspect * mix(0.78, 0.84, portrait), mix(0.8, 0.86, portrait));
    float d = length(p - sp) / body;
    float veiled = 1.0 - uCover * 0.85;
    vec3 sun = vec3(1.0, 0.93, 0.78) * smoothstep(0.052, 0.046, d)
      + vec3(1.0, 0.78, 0.45) * exp(-d * 7.0) * 0.55
      + vec3(1.0, 0.85, 0.6) * exp(-d * 2.2) * 0.18;
    col += sun * veiled * uDay;

    // The moon is a sphere lit by a sun that circles it once a month: at
    // new moon the light is behind it, at full moon behind us. Its edge
    // between day and night (the terminator) then falls where it should.
    // South of the equator the same moon is seen upside down, so mirrored.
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
    vec3 ground = vec3(0.95, 0.94, 0.9) * (1.0 - seas * 0.28) * (0.9 + 0.1 * pocks);
    ground *= 0.7 + 0.3 * normal.z;
    // the night side is a shade darker than the sky behind it, faintly lit
    // by sunlight bouncing off the Earth (earthshine)
    vec3 nightSide = col * 0.55 + ground * vec3(0.05, 0.06, 0.09);
    vec3 moonCol = mix(nightSide, ground, sunlit);
    float glowAmt = 0.08 + 0.22 * (1.0 - cos(ang)) * 0.5;
    vec3 halo = vec3(0.55, 0.62, 1.0) * exp(-max(d - 0.058, 0.0) * 10.0) * glowAmt;
    float night = 1.0 - uDay;
    col = mix(col, moonCol, disk * night * veiled);
    col += halo * night * veiled * (1.0 - disk);

    // two cloud layers drifting at different speeds, for depth
    float drift = uTime * (0.006 + uWind * 0.03);
    vec2 cp = p * vec2(1.4, 2.6);
    float far = clouds(cp * 1.6 + 11.0, drift * 0.6, uCover * 0.85);
    float near = clouds(cp, drift, uCover);
    // light from the sun's side: sample toward it to find the clouds' lit edges
    vec2 toSun = normalize(sp - p) * 0.05;
    float shade = clamp(near - clouds(cp + toSun * vec2(1.4, 2.6), drift, uCover), 0.0, 1.0);

    vec3 lit = mix(vec3(0.20, 0.22, 0.30), vec3(0.98, 0.98, 1.0), uDay);
    vec3 heavy = mix(vec3(0.05, 0.055, 0.07), vec3(0.36, 0.39, 0.45), uDay);
    vec3 cloudCol = mix(lit, heavy, uDark * 0.8 + shade * 0.7);
    // billows: even a sky full of cloud has lumps lit and in shadow
    float billow = fbm(cp * 2.2 + vec2(drift * 1.3, uTime * 0.004));
    cloudCol *= 0.72 + 0.6 * billow;
    // the undersides sink darker in heavy weather
    cloudCol *= 1.0 - uDark * 0.35 * smoothstep(0.6, 0.0, uv.y);
    col = mix(col, mix(cloudCol, lit, 0.25), far * 0.55);
    col = mix(col, cloudCol, near * (0.75 + uDark * 0.2));

    // rain and snow haze the sky a little
    col = mix(col, greyLow, (uRain * 0.18 + uSnow * 0.12) * (1.0 - uv.y * 0.5));

    // lightning lights the clouds from within
    col += uFlash * vec3(0.75, 0.8, 1.0) * (0.18 + near * 0.6);

    // low, rolling mist
    float mist = fbm(vec2(p.x * 1.1 - uTime * 0.03, p.y * 4.0 + uTime * 0.006));
    float bands = 0.5 + 0.5 * sin(p.y * 14.0 + mist * 6.0 - uTime * 0.15);
    float fogAmt = uFog * smoothstep(1.15, 0.05, uv.y) * (0.35 + 0.55 * mist + 0.3 * bands);
    col = mix(col, mix(vec3(0.16, 0.17, 0.2), vec3(0.86, 0.87, 0.9), uDay), clamp(fogAmt, 0.0, 1.0));

    // settle into the page: dimmer in the dark theme, washed paler in the
    // light one, so text over the sky still reads
    vec3 darkTheme = mix(col * mix(1.0, 0.55, uDay), uBg, 0.18);
    vec3 lightTheme = mix(col, uBg, mix(0.72, 0.42, uDay));
    col = mix(lightTheme, darkTheme, uThemeDark);

    // a little grain keeps the gradients from banding
    col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0 * 2.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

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
 * south), setTheme(dark, bg), resize(), render(), start(), stop(), dispose() }.
 */
export default function createSky(canvas, { still = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false });
  renderer.autoClear = false;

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
      uBg: { value: new Color(1, 1, 1) },
    },
  });
  const back = new Scene();
  back.add(new Mesh(new PlaneGeometry(2, 2), sky));
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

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

  const render = () => {
    renderer.clear();
    renderer.render(back, flat);
    renderer.render(front, camera);
  };

  const tick = (ms) => {
    frame = requestAnimationFrame(tick);
    // about 30 frames a second is plenty for a sky and halves the battery cost
    if (ms - last < 32) return;
    const dt = Math.min(0.1, (ms - last) / 1000 || 0.03);
    last = ms;
    clock += dt;
    const ease = 1 - Math.exp(-dt * 1.2);
    KEYS.forEach((k) => { now[k] += (target[k] - now[k]) * ease; });
    strike(dt);
    apply();
    render();
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    // a soft sky needs few pixels: draw at about one pixel per CSS pixel at most
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25) * 0.75);
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(sky.uniforms.uRes.value);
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
    // `phase` 0 new, 0.5 full; `south` mirrors it for the southern hemisphere
    setMoon(phase, south = false) {
      sky.uniforms.uMoonPhase.value = phase;
      sky.uniforms.uMoonFlip.value = south ? -1 : 1;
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
      [sky, rainMat, snowMat, boltMat].forEach((m) => m.dispose());
      renderer.dispose();
    },
  };
}
