import {
  Mesh, NormalBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
} from 'three';

// Rain on the glass: the screen is a window with drops on it. Beads of
// several sizes land, sit and slowly evaporate; bigger drops run down in
// stop-start jerks, wandering a little, leaving a trail of tiny droplets
// and wiping the beads from their path. Each drop is a lens: it shows the
// sky behind it flipped and magnified, darker at its rim, with a glint
// of the bright sky above. Drawn last, over the sky and the falling rain,
// at full resolution; procedural (hashed cells), nothing stored.

const VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky;
  uniform float uTime, uRain, uAspect;
  varying vec2 vUv;

  // hashes without sine (after Dave Hoskins), steady across GPUs
  vec3 hash32(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }
  vec3 hash31(float p) {
    vec3 q = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }

  // one layer of beads in cells "cell" (screen heights) across: each cell
  // may hold one, which lands at a random moment, sits, and evaporates.
  // Returns the lens offset (xy, -1..1 across the drop) and its cover (z)
  vec3 beads(vec2 p, float cell, float rate, float density, float seed) {
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec3 r = hash32(id + seed);
    vec3 r2 = hash32(id + seed + 17.31);
    // its life: lands, sits, shrinks away; a new one each cycle
    float cyc = uTime * rate + r.z * 9.0;
    float life = fract(cyc);
    vec3 rc = hash32(id + seed + floor(cyc) * 3.17);
    if (rc.x > density) return vec3(0.0);
    vec2 c = (rc.yz - 0.5) * 0.55;
    float rad = mix(0.1, 0.3, r2.x * r2.x)
              * smoothstep(0.0, 0.02, life) * (1.0 - life * 0.6);
    vec2 d = f - c;
    d.y *= 1.0 + 0.15 * r2.y;   // a little flattened
    // (never quite round: water clings to the glass unevenly)
    float a = atan(d.y, d.x);
    rad *= 1.0 + 0.1 * sin(a * 2.0 + r2.z * 6.3) + 0.06 * sin(a * 3.0 + r.x * 6.3);
    float dist = length(d);
    float m = smoothstep(rad, rad * 0.8, dist) * smoothstep(1.0, 0.85, life);
    return vec3(d / max(rad, 1e-4), m);
  }

  // drops running down: columns w wide and hgt tall (screen heights),
  // a few of them holding a drop that slides down its cell in jerks.
  // Returns the lens offset and cover (xyz) and, in w, how much the path it
  // has wiped clear covers this point (the beads go)
  vec4 runners(vec2 p, float w, float hgt, float seed) {
    vec2 g = vec2(p.x / w, p.y / hgt);
    vec2 id = floor(g);
    vec2 f = fract(g);
    vec3 r = hash32(id + seed);
    if (r.x > 0.15 + uRain * 0.6) return vec4(0.0);
    // stop-start: the speed varies with a wobble that never runs backward
    float speed = mix(0.06, 0.16, r.y);
    float ph = uTime * speed + r.z * 5.0;
    float ph2 = ph - 0.045 * sin(ph * 14.0 + r.x * 30.0);
    float y = 1.0 - fract(ph2);              // top to bottom in its cell
    // wandering a little side to side as it meets dry glass
    float x = 0.5 + 0.18 * sin(y * 9.0 + r.y * 40.0) * (0.4 + r.z);
    float aspect = hgt / w;                  // cell units: make them square
    vec2 d = vec2(f.x - x, (f.y - y) * aspect);
    float rad = mix(0.22, 0.34, r.y);
    // (rounder below, drawn out above, where it is pulling free)
    d.y *= d.y > 0.0 ? 0.55 : 1.15;
    float dist = length(d);
    float m = smoothstep(rad, rad * 0.8, dist) * smoothstep(0.98, 0.9, y) * smoothstep(0.0, 0.05, y);
    vec3 drop = vec3(d / rad, m);
    // the trail above it: wiped glass, beaded with tiny droplets
    float above = f.y - y;
    float trailX = 0.5 + 0.18 * sin(f.y * 9.0 + r.y * 40.0) * (0.4 + r.z);
    float inPath = smoothstep(rad * 1.1, rad * 0.6, abs(f.x - trailX))
                 * step(0.0, above) * smoothstep(1.0 - y, 0.0, above * 1.4);
    // (droplets spaced about a drop apart, in square units of the width)
    float n = aspect * 2.5;
    float ty = fract(f.y * n);
    vec2 td = vec2(f.x - trailX, (ty - 0.5) * aspect / n);
    float trad = rad * 0.35 * smoothstep(1.0 - y, 0.0, above);
    float tm = smoothstep(trad, trad * 0.7, length(td)) * inPath;
    if (tm > drop.z) drop = vec3(td / max(trad, 1e-4), tm);
    // (and the wet path itself: a thin film, a faint smear of the sky)
    float film = inPath * 0.35 * smoothstep(1.0 - y, 0.0, above * 1.2);
    if (film > drop.z) drop = vec3(vec2((f.x - trailX) / (rad * 1.1), 0.0) * 0.4, film);
    return vec4(drop, inPath);
  }

  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y);
    vec3 big = beads(p, 0.055, 0.035, uRain * 0.7, 1.0);
    vec3 small = beads(p, 0.024, 0.06, uRain * 0.85, 7.0);
    vec3 tiny = beads(p, 0.011, 0.09, 0.3 + uRain * 0.6, 23.0);
    vec4 run = runners(p, 0.07, 0.42, 3.0);
    vec4 run2 = runners(p + vec2(0.031, 0.17), 0.09, 0.55, 11.0);
    float wiped = max(run.w, run2.w);
    big.z *= 1.0 - wiped;
    small.z *= 1.0 - wiped;
    tiny.z *= 1.0 - wiped;
    // the nearest (biggest cover) drop wins
    vec3 d = tiny;
    if (small.z > d.z) d = small;
    if (big.z > d.z) d = big;
    if (run.z > d.z) d = run.xyz;
    if (run2.z > d.z) d = run2.xyz;
    if (d.z < 0.01) discard;
    float r = min(length(d.xy), 1.0);
    // a lens: the sky behind, flipped and magnified, from a wider patch
    vec2 uv = clamp(vUv - d.xy * vec2(1.0 / uAspect, 1.0) * 0.045, 0.002, 0.998);
    vec3 col = texture2D(tSky, uv).rgb;
    // darker toward the rim (light bent away), a glint of the sky above
    col *= mix(1.08, 0.72, smoothstep(0.6, 1.0, r));
    // (and a bright crescent low inside it: the sky above, focused)
    col += texture2D(tSky, vec2(0.5, 0.9)).rgb * 0.35 * smoothstep(0.5, 0.9, r) * smoothstep(0.2, -0.6, d.y);
    vec3 top = texture2D(tSky, vec2(0.5, 0.95)).rgb;
    float glint = smoothstep(0.32, 0.0, length(d.xy - vec2(-0.3, 0.42)));
    col += (top * 0.6 + 0.12) * glint * 0.8;
    gl_FragColor = vec4(col, d.z);
  }
`;

export default function createGlass() {
  const mat = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: NormalBlending,
    uniforms: {
      tSky: { value: null },
      uTime: { value: 0 },
      uRain: { value: 0 },
      uAspect: { value: 1 },
    },
  });
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(2, 2), mat));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    uniforms: mat.uniforms,
    render(renderer) {
      if (mat.uniforms.uRain.value < 0.01) return;
      renderer.render(scene, camera);
    },
    setSize(w, h) {
      mat.uniforms.uAspect.value = w / h;
    },
    dispose() {
      mat.dispose();
      scene.children[0].geometry.dispose();
    },
  };
}
