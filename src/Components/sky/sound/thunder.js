// Thunder, made on the device (Web Audio: no sound files, nothing fetched),
// for each lightning flash the sky shows (precipitation/lightning.js).
//
// It is the channel's own shock wave, heard late: sound covers a kilometre
// in about three seconds, so a strike 3 km off is heard ~9 s after its
// flash. A long channel is at many distances at once, so its sound comes
// in over seconds: a rumble, swelling and falling as nearer and further
// stretches arrive, the nearest first. Close by (under ~2 km) it opens
// with a crack: the sharp front of the shock from the nearest stretch,
// all the high notes still in it. The air soaks up the high notes over
// distance, so far thunder is a low growl; past ~20 km it is not heard at
// all. A flash inside the cloud is further up and softer.
//
// Off unless chosen (settings: skySound); a browser only lets a page make
// sound after the person has done something on it, so start() is called
// from the click that turns it on.

const SPEED = 0.343; // km per second
const AUDIBLE = 22; // km: past this, nothing is heard

// small, seeded: the same flash always sounds the same
const rng = (seed) => {
  let a = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => {
    a = (a * 16807) % 2147483647;
    return (a - 1) / 2147483646;
  };
};

export const thunderDelay = (km) => km / SPEED;

/**
 * How a thunder sounds from `km` away: { delay (s), gain (0..1), cutoff
 * (Hz, the highest notes left), crack (0..1), length (s) }; null if too
 * far to hear. inCloud: a flash in the cloud (higher up, softer).
 */
export const thunderFor = (km, inCloud = false) => {
  if (km > AUDIBLE) return null;
  const d = Math.max(0.3, km);
  return {
    delay: thunderDelay(d + (inCloud ? 1.5 : 0)),
    // (spreading, and the air's absorption on top)
    gain: Math.min(1, 1.6 / (1 + d * 0.9)) * (inCloud ? 0.6 : 1),
    cutoff: Math.max(140, 4200 / (1 + d * 0.9)),
    crack: inCloud ? 0 : Math.max(0, Math.min(1, (2.5 - d) / 1.5)),
    length: 2.5 + Math.min(6, d * 0.8),
  };
};

export default function createThunder() {
  let ctx = null;
  let out = null;
  let noise = null;
  const pending = new Set();

  const ensure = () => {
    if (ctx) return ctx;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    ctx = new AC();
    // (a gentle limiter: a close crack never clips)
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 6;
    out = ctx.createGain();
    out.gain.value = 0.8;
    out.connect(comp).connect(ctx.destination);
    // brown noise, 4 s, made once: the rumble's raw material (its energy
    // falls with pitch, as thunder's does)
    const n = ctx.sampleRate * 4;
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = noise.getChannelData(0);
    const r = rng(12345);
    let last = 0;
    for (let i = 0; i < n; i += 1) {
      last = (last + 0.02 * (r() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    return ctx;
  };

  // one burst of noise through a low-pass, shaped by an envelope
  const burst = (at, gain, cutoff, attack, decay, rate = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = rate;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    lp.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    src.connect(lp).connect(g).connect(out);
    src.start(at, Math.random() * 2);
    src.stop(at + attack + decay + 0.05);
    pending.add(src);
    src.onended = () => pending.delete(src);
  };

  return {
    // call from a click (the browser's rule for sound)
    start() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    stop() {
      pending.forEach((s) => { try { s.stop(); } catch (e) { /* already stopped */ } });
      pending.clear();
      if (ctx && ctx.state === 'running') ctx.suspend();
    },
    /** A flash `km` off, seeded by `seed`, `inCloud` or to the ground. */
    play(km, seed = 1, inCloud = false) {
      if (!ctx || ctx.state !== 'running') return;
      const t = thunderFor(km, inCloud);
      if (!t) return;
      const r = rng(seed);
      const t0 = ctx.currentTime + t.delay;
      // the crack: a sharp, bright tearing, close by only
      if (t.crack > 0) {
        burst(t0, 0.9 * t.crack * t.gain, 6000, 0.004, 0.18, 1.6);
        burst(t0 + 0.05, 0.6 * t.crack * t.gain, 3000, 0.01, 0.35, 1.2);
      }
      // the rumble: stretches of the channel arriving one after another,
      // each its own swell, the later (further) ones lower and softer
      const n = 5 + Math.floor(r() * 5);
      for (let i = 0; i < n; i += 1) {
        const k = i / n;
        const at = t0 + 0.08 + k * t.length * (0.6 + 0.5 * r());
        const g = t.gain * (0.55 + 0.45 * r()) * (1 - 0.55 * k);
        burst(at, g, t.cutoff * (1 - 0.5 * k), 0.15 + r() * 0.4, 1.2 + r() * 2.2, 0.6 + 0.3 * r());
      }
    },
    dispose() {
      this.stop();
      ctx?.close();
      ctx = null;
    },
  };
}

// one for the page, made when first asked for
let shared = null;
export const sharedThunder = () => {
  if (!shared) shared = createThunder();
  return shared;
};
