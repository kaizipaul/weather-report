import {
  InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, DoubleSide, Mesh,
  NormalBlending, ShaderMaterial, Vector2, Vector3,
} from 'three';

// Rain: each drop a thin quad stretched along its motion over one camera
// "shutter" (motion blur), in three depths: a few big soft drops close to
// the lens, a middle layer, and a dense fine curtain far off.
//
// A drop is a tiny ball lens (Garg & Nayar, "Photorealistic rendering of
// rain streaks", 2006): it gathers light from nearly the whole scene round
// it (~165°), so it shows a brighter, greyer view of the sky, much of it
// the bright sky overhead. Light from behind it is bent through it toward
// the eye, a strong forward lobe: rain lit from behind (by the sun, the
// moon, a street lamp, lightning) glows, bright at the core of each streak;
// lit from the front it only catches a faint reflection. A falling drop
// wobbles, so its streak brightens and dims in beads along its length.
//
// It is drawn over the finished sky at full resolution, every
// frame, its colour taken from that picture, so it matches the sky's
// exposure and grade without being in the HDR pass.

const RAIN_VERTEX = /* glsl */`
  attribute vec2 aCorner;   // x across (-1, 1), y along the streak (0 head, 1 tail)
  attribute vec4 aSeed;     // x, y in 0..1, z depth 0..1, w size
  uniform float uTime, uShutter, uTanY, uAspect, uFocus;
  // how hard it rains (0..1): the drops' sizes follow it
  uniform float uAmount;
  // the wind now (m/s, across the screen and away from the viewer) and
  // how far it has carried the air sideways so far (m)
  uniform float uWindX, uWindZ, uDrift;
  uniform vec2 uRes;
  uniform float uOpacity, uFarBoost;
  // the sky the drops are seen against
  uniform sampler2D tSky;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vDepth;
  // how fast the drop wobbles along its streak, and where it is in it
  varying vec2 vWobble;
  // the brighter sky overhead that a drop shows much of
  varying vec3 vTop;

  void main() {
    // depth: the three layers (near 0.4-3 m, mid 3-12, far 12-45)
    float z;
    if (aSeed.z < 0.04) z = mix(0.4, 3.0, aSeed.z / 0.04);
    else if (aSeed.z < 0.3) z = mix(3.0, 12.0, (aSeed.z - 0.04) / 0.26);
    else z = mix(12.0, 45.0, (aSeed.z - 0.3) / 0.7);
    // a box that fills the view at that depth (and a bit more, for the
    // wind's slant), wrapping round as the drops fall
    float hh = z * uTanY * 1.25;
    float hw = hh * uAspect + z * 0.4;
    // the drops' sizes follow the rain (Marshall-Palmer): drizzle is a
    // mist of fine drops a few tenths of a millimetre across, a downpour
    // has drops of 2-5 mm. Each falls at its terminal speed (Atlas et al.
    // 1973: v = 9.65 - 10.3 exp(-0.6 D), m/s, D in mm): drizzle drifts
    // down at 1-2 m/s, short streaks that the wind carries further aside
    float big = mix(0.12, 1.0, smoothstep(0.08, 0.6, uAmount));
    float dmm = 0.3 + aSeed.w * 4.2 * big;
    float speed = max(0.8, 9.65 - 10.3 * exp(-0.6 * dmm));
    // (and in drizzle the drops themselves: smaller)
    float size = aSeed.w * big;
    // drops ride the wind (small ones fully, big ones a little less),
    // with some turbulence from drop to drop
    float ride = (1.0 - size * 0.25) * (0.85 + 0.3 * fract(aSeed.x * 13.7));
    // (and never flatter than ~55°: near the ground the wind drops, and
    // a drop takes a moment to catch up with each gust)
    vec2 hv = vec2(uWindX, -uWindZ) * ride * 0.8;
    hv *= min(1.0, speed * 1.45 / max(length(hv), 1e-3));
    vec3 vel = vec3(hv.x, -speed, hv.y);
    float span = 2.0 * hh;
    float fall = mod(aSeed.y * span + uTime * speed, span);
    vec3 head = vec3(aSeed.x * 2.0 * hw - hw, hh - fall, -z);
    // the air carries it sideways; wrap that across the box too
    head.x = mod(head.x + hw + uDrift * ride, 2.0 * hw) - hw;
    vec3 tail = head - vel * uShutter;
    // (a drop blowing at the lens: keep its streak in front of it)
    if (tail.z > -0.25) tail = mix(head, tail, (head.z + 0.25) / min(head.z - tail.z, -1e-4));

    vec4 c0 = projectionMatrix * modelViewMatrix * vec4(head, 1.0);
    vec4 c1 = projectionMatrix * modelViewMatrix * vec4(tail, 1.0);
    vec2 s0 = c0.xy / c0.w * 0.5 * uRes;
    vec2 s1 = c1.xy / c1.w * 0.5 * uRes;
    vec2 along = s1 - s0;
    float len = max(length(along), 1.0);
    vec2 dir = along / len;
    vec2 nrm = vec2(-dir.y, dir.x);
    // its true width (a 1-4 mm drop), never under a pixel: a thinner one
    // covers less of its pixel, so it is fainter instead
    float pxPerM = uRes.y / (2.0 * uTanY * z);
    // (a little larger than life: rain on a phone screen reads thin)
    float wTrue = (0.0006 + 0.0009 * big + size * 0.004) * pxPerM;
    // out of focus close to the lens: a wider, fainter blur (the light
    // spread over it, not lost)
    float coc = abs(1.0 / z - 1.0 / uFocus) * uRes.y * 0.004;
    float w = max(wTrue + coc, 1.0);
    // (square root: a sub-pixel streak still reads, as the eye sees it)
    vAlpha = sqrt(min(1.0, wTrue / w)) * min(1.0, len / max(wTrue, 1.0));
    // the far curtain dissolves into the rain-filled air
    vAlpha *= exp(-z / 40.0);
    // heavy rain comes in sheets: denser curtains, tens of metres apart,
    // carried along with the air (so they sweep across with each gust);
    // seen in the middle and far layers, where many drops make one
    float sx = (head.x - uDrift) * 0.11 + z * 0.07;
    float sheet = 0.5 + 0.32 * sin(sx) + 0.18 * sin(sx * 2.3 + 1.7 + z * 0.05);
    float sheets = smoothstep(0.45, 0.9, uAmount) * smoothstep(2.0, 10.0, z);
    vAlpha *= mix(1.0, 0.25 + 1.5 * sheet * sheet, sheets);
    // (fewer far drops, each the denser, the curtain as thick: see farKeep)
    if (z >= 12.0) vAlpha = 1.0 - pow(1.0 - min(vAlpha, 0.999), uFarBoost);
    vDepth = z;
    // (too faint to show anywhere along it: not drawn at all, rather than
    // every pixel of it thrown away; the same test the pixels make)
    if (vAlpha * uOpacity < 0.002) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // (the same for every drop: read here, four times a drop, not three
    // times for each pixel of every streak)
    vTop = (texture2D(tSky, vec2(0.2, 0.95)).rgb + texture2D(tSky, vec2(0.5, 0.97)).rgb
          + texture2D(tSky, vec2(0.8, 0.95)).rgb) / 3.0;
    // (big drops wobble slower, ~ the lowest mode of a drop, and a longer
    // streak holds more of its cycles)
    vWobble = vec2(len / max(w, 1.0) * mix(0.9, 0.45, size), fract(aSeed.x * 91.7) * 6.2831853);

    vec2 s = mix(s0, s1, aCorner.y) + nrm * aCorner.x * w * 0.5
           // (rounded ends: grow it by half a width at each end)
           + dir * (aCorner.y * 2.0 - 1.0) * w * 0.5;
    vec4 c = mix(c0, c1, aCorner.y);
    gl_Position = vec4(s / (0.5 * uRes) * c.w, c.z, c.w);
    vUv = vec2(aCorner.x, aCorner.y);
  }
`;

const RAIN_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky;
  uniform vec2 uRes, uSunUv;
  uniform float uOpacity, uGlint, uFlash, uAspect, uTanY;
  // the light behind or in front of the rain, in camera space (x right,
  // y up, z toward the eye) and its strength in display terms; the warm
  // glow of street lamps below, at night
  uniform vec3 uLightCam, uLightCol, uLamp;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vDepth;
  varying vec2 vWobble;
  varying vec3 vTop;

  float hg(float c, float g) {
    float d = 1.0 + g * g - 2.0 * g * c;
    return (1.0 - g * g) / (12.566 * d * sqrt(d));
  }

  void main() {
    // soft across, fading in at the head and out at the tail
    float across = 1.0 - vUv.x * vUv.x;
    float along = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
    float a = across * along * vAlpha * uOpacity;
    if (a < 0.002) discard;
    vec2 uv = gl_FragCoord.xy / uRes;
    vec3 bg = texture2D(tSky, uv).rgb;
    // the drop shows a wide view of the sky, much of it the brighter sky
    // above: lighter and greyer than what is behind it
    vec3 col = max(mix(bg, vTop, 0.6) * 1.6, bg + 0.08);
    // the light: bent through the drop when it is behind it (looking
    // toward it), a wide faint reflection off its front when it is behind
    // us. Brightest down the streak's core, beaded by the wobble
    vec2 ndc = uv * 2.0 - 1.0;
    vec3 view = normalize(vec3(ndc.x * uTanY * uAspect, ndc.y * uTanY, -1.0));
    float c = dot(view, uLightCam);
    float lobe = hg(c, 0.82) * 0.5 + 0.02;
    float core = across * across;
    float bead = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(vUv.y * vWobble.x + vWobble.y), 4.0);
    // (near drops show it best: the far curtain is lit as a haze)
    float near = mix(0.35, 1.0, exp(-vDepth / 14.0));
    vec3 glow = uLightCol * lobe * core * bead * near;
    // the sun itself just behind a drop: a bright glint
    vec2 d = (uv - uSunUv) * vec2(uAspect, 1.0);
    glow += vec3(1.0, 0.95, 0.85) * uGlint * exp(-dot(d, d) * 6.0) * core;
    // street lamps below, at night: a warm glow on the drops near by,
    // flickering bead to bead as they fall past
    // (lit from below: brightest low in the view, fading up out of the
    // lamps' reach)
    glow += uLamp * exp(-vDepth / 7.0) * (0.3 + 0.7 * bead) * core * smoothstep(1.1, 0.0, uv.y);
    // lightning lights every drop at once
    glow += vec3(0.8, 0.85, 1.0) * uFlash * (0.5 + 0.5 * core);
    col += glow;
    // (a glowing streak shows over whatever is behind it)
    a = min(1.0, a * (1.0 + 2.5 * dot(glow, vec3(0.2126, 0.7152, 0.0722))));
    gl_FragColor = vec4(min(col, vec3(1.0)), a);
  }
`;

export const MAX_DROPS = 9000;

// farKeep: the share of the far layer's drops drawn (0..1), the rest left
// out and those kept made denser to match; the drops are seeded, so the
// same on every load (and comparable between screenshots)
export default function createRain({ farKeep = 1 } = {}) {
  // (Park and Miller's minimal standard generator)
  let st = 12345;
  const rnd = () => {
    st = (st * 16807) % 2147483647;
    return (st - 1) / 2147483646;
  };
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('aCorner', new BufferAttribute(new Float32Array([
    -1, 0, 1, 0, -1, 1, 1, 1,
  ]), 2));
  // (three.js wants a position to know how many vertices there are)
  geo.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const keep = [];
  const drop = [];
  for (let i = 0; i < MAX_DROPS; i += 1) {
    const sd = [rnd(), rnd(), rnd(), rnd() ** 2];
    (sd[2] >= 0.3 && rnd() >= farKeep ? drop : keep).push(sd);
  }
  const nMax = keep.length;
  const seeds = new Float32Array(MAX_DROPS * 4);
  [...keep, ...drop].forEach((sd, i) => seeds.set(sd, i * 4));
  geo.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = 0;

  const mat = new ShaderMaterial({
    vertexShader: RAIN_VERTEX,
    fragmentShader: RAIN_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: NormalBlending,
    // (the quad's winding flips with the streak's direction)
    side: DoubleSide,
    uniforms: {
      tSky: { value: null },
      uTime: { value: 0 },
      uWindX: { value: -2 },
      uWindZ: { value: 0 },
      uDrift: { value: 0 },
      uShutter: { value: 1 / 30 },
      uTanY: { value: Math.tan((30 * Math.PI) / 180) },
      uAspect: { value: 1 },
      uFocus: { value: 6 },
      uRes: { value: new Vector2(1, 1) },
      uSunUv: { value: new Vector2(-10, -10) },
      uOpacity: { value: 0 },
      uFarBoost: { value: 1 / farKeep },
      uAmount: { value: 0 },
      uGlint: { value: 0 },
      uFlash: { value: 0 },
      uLightCam: { value: new Vector3(0, 1, 0) },
      uLightCol: { value: new Vector3(0, 0, 0) },
      uLamp: { value: new Vector3(0, 0, 0) },
    },
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms: mat.uniforms,
    // how hard it rains (0..1): how many drops, and how strongly they show
    setAmount(rain) {
      geo.instanceCount = Math.round(nMax * Math.min(1, rain) ** 1.3);
      mat.uniforms.uOpacity.value = Math.min(1, 0.35 + rain * 0.9);
      mat.uniforms.uAmount.value = Math.min(1, rain);
    },
    setSize(w, h, fovY) {
      mat.uniforms.uRes.value.set(w, h);
      mat.uniforms.uAspect.value = w / h;
      mat.uniforms.uTanY.value = Math.tan((fovY * Math.PI) / 360);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
