import { useSyncExternalStore } from 'react';

// The sky's quality tier when it is left on "auto": a first guess from the
// device, then lowered a step at a time if the frames it draws come too slow.
// A lowered tier is remembered for that GPU for a while, so the next visit
// starts where this one settled.
//
//   low   the painted sky (no atmosphere, no volumetric clouds)
//   lite  the physical sky with coarser, smaller clouds
//   mid   the default
//   high  finer clouds and rays

export const TIERS = ['low', 'lite', 'mid', 'high'];
const rank = (t) => TIERS.indexOf(t);
export const lower = (a, b) => (rank(a) <= rank(b) ? a : b);
export const stepDown = (t) => TIERS[Math.max(0, rank(t) - 1)];
// how far "auto" steps itself down: to lite at most. The painted sky (low)
// is a different picture, not a cheaper one (no HDR sun, no atmosphere), so
// auto only starts there, on a software renderer, or by the person's choice
export const AUTO_FLOOR = 'lite';
export const autoStepDown = (t) => (rank(t) <= rank(AUTO_FLOOR) ? t : stepDown(t));

// software renderers: the GPU isn't doing the drawing
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
// older or entry-level mobile and integrated GPUs
const WEAK = /mali-(4|t[6-8])|mali-g(31|51|52|57|68)\b|adreno[^\d]*([3-5]\d\d|6[0-1]\d)\b|powervr|videocore|intel.*\bhd graphics\b|intel.*\buhd graphics 6/i;
// discrete and recent desktop-class GPUs
const STRONG = /\brtx\b|gtx 1(06|07|08)0|gtx (16|9[78])\d|radeon (rx|pro)|apple m[1-9]|\barc a\d/i;

/**
 * The first guess, from what the browser tells about the device:
 *   gpu     the WebGL renderer string ('' when hidden)
 *   memory  navigator.deviceMemory in GB (undefined where not exposed)
 *   cores   navigator.hardwareConcurrency
 *   mobile  a phone or tablet (touch as the main pointer)
 */
export const pickTier = ({
  gpu = '', memory, cores, mobile = false,
} = {}) => {
  if (SOFTWARE.test(gpu)) return 'low';
  if (memory !== undefined && memory <= 2) return 'lite';
  if (WEAK.test(gpu)) return 'lite';
  if (mobile) {
    // a phone never starts on high; a modest one starts on lite
    if ((memory !== undefined && memory < 4) || (cores !== undefined && cores <= 4)) return 'lite';
    return 'mid';
  }
  if (STRONG.test(gpu) && (memory === undefined || memory >= 8)) return 'high';
  return 'mid';
};

// a phone or tablet: touch as the main pointer
export const isMobile = () => Boolean(window.navigator?.userAgentData?.mobile
  || window.matchMedia?.('(pointer: coarse)').matches);

// what the browser exposes about this device
export const probeDevice = () => {
  let gpu = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // no WebGL: the sky falls back by itself
  }
  const nav = window.navigator || {};
  return {
    gpu,
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
    mobile: isMobile(),
  };
};

/**
 * Watches the time between frames. feed(dt) takes seconds and returns true
 * once a window of frames comes in too slow: after a warm-up (shaders
 * compiling, textures loading), more than `share` of the frames in a
 * `span`-second window took longer than `longMs` (33 ms: under 30 fps).
 */
export const createFrameWatch = ({
  warmup = 3, span = 4, share = 0.25, longMs = 34,
} = {}) => {
  let age = 0;
  let seen = 0;
  let frames = 0;
  let long = 0;
  return {
    feed(dt) {
      age += dt;
      if (age < warmup) return false;
      seen += dt;
      frames += 1;
      if (dt * 1000 > longMs) long += 1;
      if (seen < span) return false;
      const slow = long / frames > share;
      seen = 0;
      frames = 0;
      long = 0;
      return slow;
    },
  };
};

// ---- the auto tier, shared by the sky and the Sky lab ----

// (v2: steps down taken before auto stopped at lite, and while the painted
// sky's shader was broken, are forgotten)
const STORAGE_KEY = 'weather-report-sky-tier-v2';
// a lowered tier is retried after a fortnight (drivers and browsers improve)
const KEEP_MS = 14 * 24 * 3600 * 1000;

const readStored = (gpu) => {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (s && TIERS.includes(s.tier) && s.gpu === gpu && Date.now() - s.at < KEEP_MS) return s.tier;
  } catch {
    // nothing stored, or storage blocked
  }
  return null;
};

const store = (tier, gpu) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tier, gpu, at: Date.now() }));
  } catch {
    // blocked storage: this visit still steps down
  }
};

let device = null;
let tier = null;
const listeners = new Set();

const resolve = () => {
  if (tier) return tier;
  // (without WebGL, as in tests, there is no device to ask)
  if (typeof window.WebGLRenderingContext === 'undefined') return 'mid';
  device = probeDevice();
  const guess = pickTier(device);
  const stored = readStored(device.gpu);
  tier = stored ? lower(guess, stored) : guess;
  if (rank(tier) < rank(AUTO_FLOOR) && guess !== 'low') tier = AUTO_FLOOR;
  return tier;
};

export const autoTier = {
  get: resolve,
  subscribe: (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  // the frames came too slow: one step down, remembered for this GPU
  stepDown() {
    const next = autoStepDown(resolve());
    if (next === tier) return;
    tier = next;
    store(tier, device?.gpu ?? '');
    listeners.forEach((l) => l());
  },
};

export const useAutoTier = () => useSyncExternalStore(
  autoTier.subscribe, autoTier.get, autoTier.get,
);
