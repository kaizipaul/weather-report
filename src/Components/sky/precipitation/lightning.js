import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh,
  HalfFloatType, LinearFilter, OrthographicCamera, RGBAFormat, Scene, ShaderMaterial, Vector3,
  WebGLRenderTarget,
} from 'three';

// Lightning, as a storm makes it: most flashes stay inside the cloud (it
// lights up from within, no bolt); the rest come down to the ground. A
// ground flash, as high-speed cameras show it:
//  - the cloud glows and flickers first (the charge breaking down inside);
//  - a stepped leader works its way down, faint, in jerks, branching as
//    it goes (tens of milliseconds);
//  - it touches the ground and the return stroke runs up the channel it
//    made: the brilliant flash, the branches lit with it;
//  - one to three restrikes follow down the same channel (not the
//    branches), each a little weaker, tens of milliseconds apart: the
//    flicker of a bolt;
//  - the hot channel glows on for a moment as it cools.
//
// The schedule is a pure function of the clock and a seed: each slot of
// SLOT seconds may hold one flash, at its own moment, its shape from its
// own seeded numbers. So a still frame, a scrubbed clock or a recorded clip
// shows the same storm, and nothing is allocated while it runs.
//
// Drawn over the finished picture as a ribbon in screen pixels: a white
// core a couple of pixels wide and a violet-blue glow round it (the rain
// and the air scatter it: wider and dimmer in heavy rain, and the further
// off the fainter). Its top is lost in the cloud base, its foot at the
// ground on the horizon.
//
// Flashing light and photosensitivity: the sky-wide brightening (the
// clouds, the land, the page's glass) is one smooth swell per flash, with
// a gentle ripple for the restrikes, never a hard strobe; only the thin
// channel itself flickers. With reduced motion the restrikes are dropped
// and every flash is softer and slower.

export const SLOT = 1.5;
const SEG = 48; // the main channel's segments
const MAX_BRANCH = 7;
const BRANCH_SEG = 16;
// each spine point makes two vertices; a branch keeps its own strip
const MAX_POINTS = (SEG + 1) + MAX_BRANCH * (BRANCH_SEG + 1) * 2;
const MAX_STRIPS = 1 + MAX_BRANCH * 2;

// small, seeded (Park-Miller): the same numbers for the same seed
const M = 2147483647;
const rng = (seed) => {
  let a = (Math.abs(Math.floor(seed)) % (M - 1)) + 1;
  return () => {
    a = (a * 16807) % M;
    return (a - 1) / (M - 1);
  };
};
const hashSeed = (a, b) => {
  const r = rng(Math.abs(a * 73856093 + b * 19349663 + 7));
  r();
  return Math.floor(r() * (M - 2)) + 1;
};

/**
 * The flash in slot `k`, or null: when it starts (s), its kind, its timing.
 * storm 0..1 sets how often; calm (reduced motion) drops the restrikes.
 */
export const flashInSlot = (k, seed, storm) => {
  const r = rng(hashSeed(k, seed));
  // (how often: every ~2.5 s in a strong storm)
  // (heavy rain's distant storm: one every ~12 s)
  if (r() > 0.06 + 0.54 * storm) return null;
  const start = k * SLOT + r() * SLOT * 0.6;
  // ground flashes: about a third (more in the strongest storms)
  const ground = r() < 0.3 + 0.15 * storm;
  const glowUp = 0.06 + r() * 0.1; // the cloud's flicker first
  const leader = 0.035 + r() * 0.05; // the stepped leader's descent
  const strokes = [0];
  const n = Math.floor(r() * 3.4); // 0-3 restrikes
  let t = 0;
  for (let i = 0; i < n; i += 1) {
    t += 0.04 + r() * 0.07;
    strokes.push(t);
  }
  return {
    k,
    start,
    ground,
    glowUp,
    leader,
    strokes,
    // where it lights the cloud (screen, 0..1) and how far off (0..1)
    a: r(),
    b: r(),
    c: r(),
    shape: Math.floor(r() * (M - 2)) + 1,
  };
};

/**
 * How a flash looks at `s` seconds after its start: { cloud, sky, leader,
 * main, branch } (0..1). cloud: the glow inside the cloud; sky: the
 * brightening of everything (smooth); leader: how far down the leader has
 * reached; main, branch: the channel's and its branches' brightness.
 */
export const flashAt = (f, s, calm = false) => {
  const out = {
    cloud: 0, sky: 0, leader: 0, main: 0, branch: 0,
  };
  if (s < 0) return out;
  // anticipation: a few flickers in the cloud as the charge breaks down
  const pre = s < f.glowUp
    ? 0.18 * (0.6 + 0.4 * Math.sin(s * 90 + f.a * 20)) * (s / f.glowUp) : 0;
  const strokeAt = f.glowUp + (f.ground ? f.leader : 0);
  if (s < strokeAt) {
    out.cloud = pre;
    out.sky = pre * 0.5;
    if (f.ground && s > f.glowUp) {
      // the leader comes down in steps (each ~1/40 s apart, as it is seen)
      const p = (s - f.glowUp) / f.leader;
      out.leader = Math.min(1, Math.ceil(p * 6) / 6);
      out.branch = 0.22;
      out.main = 0.22;
    }
    return out;
  }
  const t = s - strokeAt;
  out.leader = 1;
  // each stroke: a sharp rise, a fast fall; restrikes weaker
  let channel = 0;
  let glow = 0;
  const strokes = calm ? [0] : f.strokes;
  strokes.forEach((at, i) => {
    const u = t - at;
    if (u < 0) return;
    const peak = i === 0 ? 1 : 0.75 - i * 0.1;
    channel = Math.max(channel, peak * Math.exp(-u * 38));
    glow += peak * Math.exp(-u * 9);
  });
  // the hot channel cooling, after the last stroke
  const lastAt = strokes[strokes.length - 1];
  const cool = 0.3 * Math.exp(-Math.max(0, t - lastAt) * 6);
  out.main = f.ground ? Math.min(1, Math.max(channel, cool)) : 0;
  out.branch = f.ground ? Math.min(1, channel * 0.7 * Math.exp(-t * 14) + 0.05 * cool) : 0;
  // the sky's swell: smooth, the restrikes only ripple it
  const swell = Math.min(1, glow * 0.75) * (calm ? 0.55 : 1);
  const slow = calm ? Math.exp(-t * 3) : 1;
  out.cloud = Math.min(1, Math.max(pre, swell * slow));
  out.sky = out.cloud * (f.ground ? 1 : 0.7);
  return out;
};

/** The flash showing at `clock`, or null (looks one slot back too). */
export const flashNow = (clock, seed, storm) => {
  const k = Math.floor(clock / SLOT);
  for (let j = 0; j <= 1; j += 1) {
    const f = flashInSlot(k - j, seed, storm);
    if (f && clock >= f.start && clock - f.start < SLOT * 1.1) return f;
  }
  return null;
};

const VERTEX = /* glsl */`
  attribute float aAcross;    // -1..1 across the ribbon
  attribute vec3 aInfo;       // x: how far down (0 top, 1 foot), y: branch (0 main), z: width
  uniform float uHalf;        // the ribbon's half width, px (the glow's reach)
  uniform vec2 uRes;
  varying vec3 vInfo;
  varying float vAcross;
  void main() {
    vInfo = aInfo;
    vAcross = aAcross;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */`
  precision highp float;
  uniform float uLeader, uMain, uBranch, uHalf, uCore, uHaze, uFade;
  varying vec3 vInfo;
  varying float vAcross;
  void main() {
    float down = vInfo.x;
    // (not yet reached by the leader)
    if (down > uLeader + 0.002) discard;
    float lvl = vInfo.y;
    float bright = lvl < 0.5 ? uMain : uBranch * (lvl < 1.5 ? 1.0 : 0.6);
    if (bright < 0.003) discard;
    // px from the channel's middle; its core this wide (thinner branches)
    float px = abs(vAcross) * uHalf;
    float core = uCore * vInfo.z;
    float c = exp(-px * px / max(core * core, 0.01));
    // the glow: the air and the rain scattering it
    float g = exp(-px / (2.5 + 7.0 * uHaze)) * mix(0.55, 0.32, uHaze);
    // the top lost in the cloud base; the leading tip brightest; the foot
    // faded where the land meets it
    float top = smoothstep(0.0, 0.09, down);
    float foot = 1.0 - smoothstep(0.95, 1.0, down) * 0.6;
    float tip = 1.0 + 1.5 * smoothstep(0.04, 0.0, uLeader - down) * step(uLeader, 0.999);
    float k = bright * top * foot * tip * uFade;
    // a white-hot core, overexposed (it is far brighter than anything
    // else in view), a tight bloom round it, and the wide violet glow
    float bloom = exp(-px / max(core * 2.2, 0.5)) * 0.55;
    vec3 col = vec3(1.0, 0.98, 1.0) * (c * 2.2 + bloom) * mix(1.0, 0.75, uHaze)
             + vec3(0.62, 0.64, 1.0) * g * 1.3;
    gl_FragColor = vec4(col * k, 1.0);
  }
`;

export default function createLightning() {
  const pos = new Float32Array(MAX_POINTS * 2 * 3);
  const across = new Float32Array(MAX_POINTS * 2);
  const info = new Float32Array(MAX_POINTS * 2 * 3);
  const index = new Uint16Array((MAX_POINTS - 1) * 6 + MAX_STRIPS * 6);
  const geo = new BufferGeometry();
  const posAttr = new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage);
  const infoAttr = new BufferAttribute(info, 3).setUsage(DynamicDrawUsage);
  const acrossAttr = new BufferAttribute(across, 1).setUsage(DynamicDrawUsage);
  const indexAttr = new BufferAttribute(index, 1).setUsage(DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aInfo', infoAttr);
  geo.setAttribute('aAcross', acrossAttr);
  geo.setIndex(indexAttr);
  geo.setDrawRange(0, 0);
  const mat = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
    // (the ribbon's winding flips with the channel's direction)
    side: DoubleSide,
    uniforms: {
      uLeader: { value: 0 },
      uMain: { value: 0 },
      uBranch: { value: 0 },
      uHalf: { value: 14 },
      uCore: { value: 1.3 },
      uHaze: { value: 0.5 },
      uFade: { value: 1 },
      uRes: { value: [1, 1] },
    },
  });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // the bolt again, at half the resolution, for the glass: each drop on the
  // pane is a lens, and shows it (precipitation/glass.js)
  const glowTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });

  // the channel in the world (km round the viewer), per strip: points and
  // how far down each is; built once per flash
  const spine = [];
  for (let i = 0; i < MAX_POINTS; i += 1) spine.push({ p: new Vector3(), down: 0 });
  const strips = []; // { from, count, level, width }
  const scratch = new Vector3();
  // (the channel's ends, a branch's, a twig's: reused flash to flash)
  const va = new Vector3();
  const vb = new Vector3();
  const ve = new Vector3();
  const ve2 = new Vector3();
  const flatP = new Float32Array(MAX_POINTS * 2);
  let built = null;
  let used = 0;
  let w = 1;
  let h = 1;

  // a jagged path from a to b, n segments, by midpoint displacement
  // (tortuous at every scale, as a channel is), into spine[from..]
  const path = (r, from, n, a, b, rough, downA, downB) => {
    for (let i = 0; i <= n; i += 1) {
      const s = spine[from + i];
      s.p.lerpVectors(a, b, i / n);
      s.down = downA + (downB - downA) * (i / n);
    }
    // displace sideways (in the horizontal plane and a little up and down)
    for (let step = n; step > 1; step = Math.floor(step / 2)) {
      const amp = rough * (step / n) * a.distanceTo(b);
      for (let i = step / 2; i < n; i += step) {
        const j = Math.floor(i);
        const s = spine[from + j];
        s.p.x += (r() - 0.5) * amp;
        s.p.z += (r() - 0.5) * amp;
        s.p.y += (r() - 0.5) * amp * 0.35;
      }
    }
    // and a fine kink at every point (a channel is jagged at every
    // scale: no straight runs)
    const segLen = a.distanceTo(b) / n;
    for (let i = 1; i < n; i += 1) {
      const s = spine[from + i];
      s.p.x += (r() - 0.5) * segLen * 0.6;
      s.p.z += (r() - 0.5) * segLen * 0.6;
    }
    // and always downward: each step drops at least a third of a segment
    // (no flat or rising runs: the leader works its way down the field,
    // so the channel is never a cartoon zigzag)
    const minDrop = ((a.y - b.y) / n) * 0.35;
    for (let i = 1; i <= n; i += 1) {
      const s = spine[from + i];
      const up = spine[from + i - 1].p.y;
      if (s.p.y > up - minDrop) s.p.y = up - minDrop;
    }
    // (the last point stays at its end: the ground, or the branch's tip)
    spine[from + n].p.y = Math.min(spine[from + n].p.y, b.y);
  };

  // build the flash's channel: top in the cloud base above the place it
  // lights, foot on the ground
  const build = (f, at) => {
    const r = rng(f.shape);
    const a = va.set(at.x, 1.2 + r() * 0.5, at.z);
    const b = vb.set(at.x + (r() - 0.5) * 2.5, 0, at.z + (r() - 0.5) * 2.5);
    used = 0;
    strips.length = 0;
    path(r, 0, SEG, a, b, 0.13, 0, 1);
    strips.push({
      from: 0, count: SEG + 1, level: 0, width: 1,
    });
    used = SEG + 1;
    const nb = 3 + Math.floor(r() * (MAX_BRANCH - 2));
    for (let i = 0; i < nb && used + 2 * (BRANCH_SEG + 1) <= MAX_POINTS; i += 1) {
      // branches leave the upper two thirds, down and out, a fair way
      const at0 = Math.floor((0.08 + r() * 0.6) * SEG);
      const s0 = spine[at0];
      const len = (0.15 + r() * 0.35) * a.distanceTo(b);
      const ang = r() * Math.PI * 2;
      // (mostly down, leaning out: a branch follows the field down)
      const end = ve.set(
        s0.p.x + Math.cos(ang) * len * 0.45,
        Math.max(0.05, s0.p.y - len * (0.65 + r() * 0.35)),
        s0.p.z + Math.sin(ang) * len * 0.45,
      );
      const downEnd = Math.min(1.2, s0.down + (s0.p.y - end.y) / a.y);
      const from = used;
      path(r, from, BRANCH_SEG, s0.p, end, 0.2, s0.down, downEnd);
      strips.push({
        from, count: BRANCH_SEG + 1, level: 1, width: 0.6,
      });
      used += BRANCH_SEG + 1;
      // and the odd twig off it
      if (r() < 0.55) {
        const j = from + 3 + Math.floor(r() * (BRANCH_SEG - 6));
        const sj = spine[j];
        const l2 = len * (0.25 + r() * 0.3);
        const a2 = ang + (r() - 0.5) * 2;
        const e2 = ve2.set(
          sj.p.x + Math.cos(a2) * l2 * 0.7,
          Math.max(0.05, sj.p.y - l2 * 0.6),
          sj.p.z + Math.sin(a2) * l2 * 0.7,
        );
        const from2 = used;
        const down2 = Math.min(1.2, sj.down + (sj.p.y - e2.y) / a.y);
        path(r, from2, BRANCH_SEG, sj.p, e2, 0.2, sj.down, down2);
        strips.push({
          from: from2, count: BRANCH_SEG + 1, level: 2, width: 0.4,
        });
        used += BRANCH_SEG + 1;
      }
    }
    built = f.k;
  };

  // project the channel to the screen and lay out the ribbon (when the
  // flash or the view changes)
  const layout = (view, half) => {
    for (let i = 0; i < used; i += 1) {
      const d = scratch.copy(spine[i].p).normalize();
      const [px, py] = view.toP(d);
      // (p space to pixels)
      flatP[i * 2] = (px / (w / h)) * w;
      flatP[i * 2 + 1] = py * h;
    }
    let v = 0;
    let n = 0;
    strips.forEach((s) => {
      const base = v;
      for (let i = 0; i < s.count; i += 1) {
        const j = s.from + i;
        const prev = s.from + Math.max(0, i - 1);
        const next = s.from + Math.min(s.count - 1, i + 1);
        let tx = flatP[next * 2] - flatP[prev * 2];
        let ty = flatP[next * 2 + 1] - flatP[prev * 2 + 1];
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl;
        ty /= tl;
        // (the halo narrows on branches, as their glow is fainter)
        const hw = half * (0.55 + 0.45 * s.width);
        for (let side = -1; side <= 1; side += 2) {
          const x = flatP[j * 2] - ty * hw * side;
          const y = flatP[j * 2 + 1] + tx * hw * side;
          pos[v * 3] = (x / w) * 2 - 1;
          pos[v * 3 + 1] = (y / h) * 2 - 1;
          pos[v * 3 + 2] = 0;
          across[v] = side * (hw / half);
          info[v * 3] = spine[j].down;
          info[v * 3 + 1] = s.level;
          info[v * 3 + 2] = s.width;
          v += 1;
        }
        if (i > 0) {
          const q = base + (i - 1) * 2;
          index.set([q, q + 1, q + 2, q + 2, q + 1, q + 3], n);
          n += 6;
        }
      }
    });
    posAttr.needsUpdate = true;
    infoAttr.needsUpdate = true;
    acrossAttr.needsUpdate = true;
    indexAttr.needsUpdate = true;
    geo.setDrawRange(0, n);
  };

  let laidOut = '';
  return {
    scene,
    camera,
    uniforms: mat.uniforms,
    setSize(width, height) {
      w = width;
      h = height;
      glowTarget.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
      laidOut = '';
    },
    // the bolt for the glass to look through (null while there is none)
    glowTexture: glowTarget.texture,
    // draw it there; returns whether there is one
    renderGlow(renderer) {
      if (!mesh.visible) return false;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(glowTarget);
      // (the renderer's clear colour is black)
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(prev);
      return true;
    },
    /**
     * Show flash `f` (or none) in its state `st` (flashAt), its top over
     * the world point `at` (km), seen through `view`; haze 0..1 (rain).
     */
    update(f, st, at, view, haze, pixelRatio = 1, dist = 8) {
      const u = mat.uniforms;
      if (!f || !f.ground || st.leader <= 0) {
        u.uMain.value = 0;
        u.uBranch.value = 0;
        mesh.visible = false;
        return false;
      }
      if (built !== f.k) {
        build(f, at);
        laidOut = '';
      }
      // a close strike: a thicker, blinding core and a wide glow; a far one
      // a thread (1 at 3 km)
      const close = Math.min(2, Math.max(0.3, 3 / dist));
      const half = (10 + 10 * haze) * (0.5 + 0.6 * close) * pixelRatio;
      const key = `${f.k}|${w}|${h}|${view.fwd.x.toFixed(4)}|${view.fwd.y.toFixed(4)}`;
      if (laidOut !== key) {
        layout(view, half);
        laidOut = key;
      }
      mesh.visible = true;
      u.uHalf.value = half;
      u.uCore.value = 1.2 * (0.5 + 0.8 * close) * pixelRatio;
      u.uHaze.value = haze;
      // the further off, the fainter (4-14 km, through the rain)
      // (through the rain: ~a third left at 8 km in a downpour)
      const through = Math.exp(-(dist - 2) * (0.04 + 0.1 * haze));
      u.uFade.value = Math.min(1.3, through * (0.8 + 0.25 * close));
      u.uLeader.value = st.leader >= 1 ? 1.3 : st.leader;
      u.uMain.value = st.main;
      u.uBranch.value = st.branch;
      return st.main > 0.003 || st.branch > 0.003;
    },
    render(renderer) {
      if (!mesh.visible) return;
      renderer.render(scene, camera);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      glowTarget.dispose();
    },
  };
}
