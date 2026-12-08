import {
  InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, DoubleSide, Mesh,
  NormalBlending, ShaderMaterial, Vector2, Vector3,
} from 'three';

// Snow: each flake a small quad facing the camera, in three depths like
// the rain: a few big out-of-focus flakes drifting past the lens (soft
// discs, a slightly brighter rim, like a lens's bokeh), a middle layer of
// crisp flakes and a dense fine layer far off that dissolves into the
// snowy air. Flakes fall slowly (about 1 m/s), so they ride the wind
// almost fully, and the air turns them about as they fall: a smooth
// swirling field (the curl of a few slow waves, so it never pulls them
// together or apart) plus each flake's own flutter. A flake is white and
// rough: it shows the light falling on it from the sky above, not the
// sky behind it, and the city's glow from below at night.

const SNOW_VERTEX = /* glsl */`
  attribute vec2 aCorner;   // (-1..1, -1..1)
  attribute vec4 aSeed;     // x, y in 0..1, z depth 0..1, w size
  uniform float uTime, uShutter, uTanY, uAspect, uFocus;
  uniform float uWindX, uWindZ, uDrift, uDriftZ, uTurb;
  uniform vec2 uRes;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSoft;
  varying float vLen;

  // the swirl of the air: the curl of a potential made of a few slow
  // waves, so the flow has no sources or sinks (m/s, in the screen plane)
  vec2 swirl(vec3 p, float t) {
    vec2 v = vec2(0.0);
    // d/dy and -d/dx of sum(a * sin(k.p + w t))
    vec3 k1 = vec3(0.9, 0.7, 0.4), k2 = vec3(-0.5, 1.3, 0.8), k3 = vec3(1.7, -1.1, 0.5);
    float a1 = 0.55, a2 = 0.35, a3 = 0.18;
    float c1 = cos(dot(k1, p) + t * 0.31) * a1;
    float c2 = cos(dot(k2, p) + t * 0.47 + 2.1) * a2;
    float c3 = cos(dot(k3, p) + t * 0.83 + 4.4) * a3;
    v.x = c1 * k1.y + c2 * k2.y + c3 * k3.y;
    v.y = -(c1 * k1.x + c2 * k2.x + c3 * k3.x);
    return v;
  }

  vec3 at(float t, float z, float hh, float hw, float speed, float ride) {
    float span = 2.0 * hh;
    float fall = mod(aSeed.y * span + t * speed, span);
    vec3 p = vec3(aSeed.x * 2.0 * hw - hw, hh - fall, -z);
    // carried by the wind (fully: a flake weighs nothing), wrapped
    p.x = mod(p.x + hw + uDrift * ride, 2.0 * hw) - hw;
    // turned about by the air (a displacement: the swirl's own path,
    // integrated as a slow wobble, never drifting off)
    vec3 q = vec3(p.x * 0.35, (aSeed.y * 9.0 + t * 0.12), aSeed.z * 7.0);
    p.xy += swirl(q, t) * uTurb * (0.6 + 0.4 * ride);
    // and its own flutter: a tumbling flake sideslips back and forth
    float f = aSeed.w * 40.0 + aSeed.x * 17.0;
    p.x += sin(t * (1.6 + aSeed.w * 1.4) + f) * 0.12;
    p.y += sin(t * (2.3 + aSeed.x) + f * 1.3) * 0.04;
    return p;
  }

  void main() {
    // depth: near 0.3-2.5 m (out of focus), mid 2.5-10, far 10-40
    // (and the wind carries each flake toward us or away, through its
    // layer, wrapping round: faded in and out at the layer's ends so none
    // pops in. As the rain's, the wind's own: uDriftZ is how far it has
    // carried the air away from us, m)
    float z0, z1, b;
    if (aSeed.z < 0.03) { z0 = 0.3; z1 = 2.5; b = aSeed.z / 0.03; }
    else if (aSeed.z < 0.45) { z0 = 2.5; z1 = 10.0; b = (aSeed.z - 0.03) / 0.42; }
    else { z0 = 10.0; z1 = 40.0; b = (aSeed.z - 0.45) / 0.55; }
    float ride0 = 0.9 + 0.2 * fract(aSeed.y * 7.3);
    b = fract(b + uDriftZ * ride0 / (z1 - z0));
    float z = mix(z0, z1, b);
    float ends = smoothstep(0.0, 0.08, b) * smoothstep(1.0, 0.92, b);
    float hh = z * uTanY * 1.25;
    float hw = hh * uAspect + z * 0.6;
    // 0.5-1.5 m/s: big wet aggregates fall faster than fine dry flakes
    float speed = 0.6 + aSeed.w * 0.9 + 0.2 * fract(aSeed.x * 31.7);
    float ride = 0.9 + 0.2 * fract(aSeed.y * 7.3);

    vec3 head = at(uTime, z, hh, hw, speed, ride);
    // how hard it blows: past ~10 m/s a gale, the snow driven flat
    float wsp = length(vec2(uWindX, uWindZ));
    float gale = smoothstep(4.0, 16.0, wsp);
    // a short smear over the shutter (snow barely streaks, but a gust does)
    // (and in a gale the air is all eddies: each flake caught in its own,
    // tossed up or down and across by a third of the wind's speed, so the
    // streaks fan out in every slant, not ruled lines)
    vec3 qe = vec3(head.x * 0.25 - uDrift * 0.25, head.y * 0.3, z * 0.2 + aSeed.w * 5.0);
    vec2 eddy = swirl(qe, uTime * 1.5) * wsp * 0.28 * gale
              + vec2(0.0, (fract(aSeed.x * 53.1) - 0.5) * wsp * 0.25 * gale);
    vec3 vel = vec3(uWindX * ride + eddy.x, -speed + eddy.y, -uWindZ * ride);
    vec3 tail = head - vel * uShutter;

    vec4 c0 = projectionMatrix * modelViewMatrix * vec4(head, 1.0);
    vec4 c1 = projectionMatrix * modelViewMatrix * vec4(tail, 1.0);
    vec2 s0 = c0.xy / c0.w * 0.5 * uRes;
    vec2 s1 = c1.xy / c1.w * 0.5 * uRes;
    vec2 along = s1 - s0;
    float len = length(along);
    vec2 dir = len > 1e-3 ? along / len : vec2(0.0, 1.0);
    vec2 nrm = vec2(-dir.y, dir.x);

    // its true size (2-8 mm across; big wet flakes more), never under a
    // pixel; out of focus near the lens: a wider, fainter disc
    float pxPerM = uRes.y / (2.0 * uTanY * z);
    float dTrue = (0.005 + aSeed.w * aSeed.w * 0.016) * pxPerM;
    float coc = abs(1.0 / z - 1.0 / uFocus) * uRes.y * 0.006;
    float d = max(dTrue + coc, 1.5);
    // (the light spread over a bigger disc, so fainter; square root, so
    // fine far flakes still read)
    vAlpha = sqrt(min(1.0, dTrue / d)) * mix(1.0, 0.55, smoothstep(0.0, 6.0, coc));
    // the far ones dissolve into the snowing air
    vAlpha *= exp(-z / 28.0) * ends;
    // (gusts: sheets of thicker snow sweeping through on the wind, thin
    // air between them)
    float sweep = head.x - uDrift * 1.0 + head.y * 0.6 + z * 0.35;
    float gust = 0.5 + 0.5 * sin(sweep * 0.22 + 1.3) * sin(sweep * 0.083 + z * 0.05 + 4.0);
    vAlpha *= mix(1.0, 0.25 + 1.2 * gust, gale);
    vSoft = smoothstep(1.0, 8.0, coc);

    // (the eye follows a flake: never smeared much past its own size; but
    // in a gale, as with the rain, the flakes are driven past faster than
    // the eye can follow, and streak along the wind's slant: a blizzard)
    len = min(len, d * mix(0.3, mix(3.0, 12.0, fract(aSeed.y * 91.7)), gale) + 1.0);
    // (a long streak is the flake's light smeared out: fainter)
    vAlpha *= mix(1.0, sqrt(d / (d + len)) * 1.6, gale);
    vLen = len / (len + d);
    s1 = s0 + dir * len;
    vec2 mid = mix(s0, s1, 0.5);
    vec2 s = mid + nrm * aCorner.x * d * 0.5 + dir * aCorner.y * (d + len) * 0.5;
    vec4 c = mix(c0, c1, 0.5);
    gl_Position = vec4(s / (0.5 * uRes) * c.w, c.z, c.w);
    vUv = aCorner;
  }
`;

const SNOW_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky;
  uniform vec2 uRes;
  uniform float uOpacity, uFlash, uNight;
  uniform vec3 uGlow;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSoft;
  varying float vLen;

  void main() {
    // a round flake stretched along its smear: back to a disc for shape
    vec2 p = vec2(vUv.x, vUv.y * (1.0 + vLen * 2.0));
    p.y = sign(p.y) * max(abs(p.y) - vLen * 2.0, 0.0);
    float r = length(p);
    // in focus: a soft-edged dot; out of focus: a flat disc, its rim a
    // little brighter (the lens's bokeh), its edge still soft
    float dot_ = smoothstep(1.0, 0.45, r);
    float disc = smoothstep(1.0, 0.86, r) * (0.75 + 0.35 * smoothstep(0.55, 0.95, r));
    float shape = mix(dot_, disc, vSoft);
    // (a streak brightest at its head, fading along its tail)
    float taper = mix(1.0, 0.3 + 0.7 * smoothstep(1.0, -1.0, vUv.y), vLen);
    float a = shape * taper * vAlpha * uOpacity;
    if (a < 0.002) discard;
    vec2 uv = gl_FragCoord.xy / uRes;
    vec3 bg = texture2D(tSky, uv).rgb;
    // lit by the sky above (a white, rough flake: the light on it, not
    // the view through it), never darker than what is behind
    vec3 top = (texture2D(tSky, vec2(0.2, 0.95)).rgb + texture2D(tSky, vec2(0.5, 0.97)).rgb
              + texture2D(tSky, vec2(0.8, 0.95)).rgb) / 3.0;
    float l = dot(top, vec3(0.2126, 0.7152, 0.0722));
    vec3 col = mix(top, vec3(l), 0.5) * 1.9 + 0.05;
    // at night, the city's light from below, and a lit street's glow
    col += uGlow * uNight;
    col = max(col, bg * 1.15 + 0.1);
    col += vec3(0.8, 0.85, 1.0) * uFlash;
    gl_FragColor = vec4(min(col, vec3(1.0)), a);
  }
`;

export const MAX_FLAKES = 11000;

export default function createSnow() {
  const geo = new InstancedBufferGeometry();
  geo.setAttribute('aCorner', new BufferAttribute(new Float32Array([
    -1, -1, 1, -1, -1, 1, 1, 1,
  ]), 2));
  geo.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const seeds = new Float32Array(MAX_FLAKES * 4);
  for (let i = 0; i < MAX_FLAKES; i += 1) {
    seeds.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  geo.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = 0;

  const mat = new ShaderMaterial({
    vertexShader: SNOW_VERTEX,
    fragmentShader: SNOW_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: NormalBlending,
    side: DoubleSide,
    uniforms: {
      tSky: { value: null },
      uTime: { value: 0 },
      uWindX: { value: -1 },
      uWindZ: { value: 0 },
      uDrift: { value: 0 },
      uDriftZ: { value: 0 },
      uTurb: { value: 0.5 },
      // (a fast shutter: flakes read as flakes, barely smeared)
      uShutter: { value: 1 / 150 },
      uTanY: { value: Math.tan((30 * Math.PI) / 180) },
      uAspect: { value: 1 },
      uFocus: { value: 5 },
      uRes: { value: new Vector2(1, 1) },
      uOpacity: { value: 0 },
      uFlash: { value: 0 },
      uNight: { value: 0 },
      // (the city's glow on the flakes at night, in display units)
      uGlow: { value: new Vector3(0.05, 0.045, 0.043) },
    },
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms: mat.uniforms,
    // how hard it snows (0..1): how many flakes, how strongly they show
    setAmount(snow) {
      geo.instanceCount = Math.round(MAX_FLAKES * Math.min(1, snow) ** 1.2);
      mat.uniforms.uOpacity.value = Math.min(1, 0.45 + snow * 0.8);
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
