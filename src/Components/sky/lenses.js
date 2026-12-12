// Glass lenses drawn by the sky itself.
//
// The browser's way to bend what is behind a panel (backdrop-filter with
// an SVG displacement filter) copies the page behind each panel and runs
// the filter on it, three times for dispersion, every frame the sky moves.
// Some GPUs stutter, flicker or drop to black under that. A desktop
// compositor does it the other way round: it bends the pixels as it draws
// them. So does this: panels register here, and the sky, which owns the
// pixels, draws each panel's lens in its own WebGL pass (see skyLenses.js).
// The panel itself stays a plain, tinted DOM box with its text on top.
//
// This module is tiny and has no three.js in it, so the UI can import it
// without pulling the sky in.

const lenses = new Set();
const listeners = new Set();
let engine = false;
let look = {
  bend: 'medium', dispersion: 'medium', zoom: 'medium', frost: 'min',
};

const notify = () => listeners.forEach((fn) => fn());

// The sky's redraw, for a still sky that has no frame loop to notice a
// panel coming or going (a running sky reads the panels every frame)
let request = null;
let pending = 0;
export const setLensRequest = (fn) => { request = fn; };
const redraw = () => {
  if (!request || pending) return;
  pending = requestAnimationFrame(() => {
    pending = 0;
    request?.();
  });
};

// whether any panel wants a lens (none: the sky need not read the page's
// layout every frame to find them)
export const hasLenses = () => lenses.size > 0;

// a panel to draw a lens behind; returns the function that removes it
export const addLens = (el) => {
  lenses.add(el);
  redraw();
  return () => {
    lenses.delete(el);
    redraw();
  };
};

// what the lenses look like: off, min, medium or max each
export const setLensLook = (next) => {
  look = { ...look, ...next };
  redraw();
};

export const lensLook = () => look;

// whether a sky is running that draws lenses (no WebGL, no lenses)
export const setLensEngine = (on) => {
  if (engine === on) return;
  engine = on;
  notify();
};

export const lensEngine = () => engine;

export const subscribeLensEngine = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// The glass's tint, which the lens paints too (so the corner is one
// shape, not the lens's and the browser's laid one over the other). The
// panel names it in column-rule-color, which never shows but is always
// computed to a plain rgb()/rgba(), light-dark() included.
const CLEAR = [0.43, 0.43, 0.43, 0.28];
export const parseTint = (text) => {
  const m = /rgba?\(([^)]+)\)/.exec(text || '');
  if (!m) return CLEAR;
  const n = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
  if (n.length < 3 || n.some(Number.isNaN)) return CLEAR;
  return [n[0] / 255, n[1] / 255, n[2] / 255, n.length > 3 ? n[3] : 1];
};

// Where each lens is, in CSS pixels from the top left of `frame` (the sky
// canvas's box), with its corner radius and tint as [r, g, b, a] 0-1:
// [{ x, y, w, h, r, tint, alpha }], alpha the panel's opacity (with its
// boxes'), so the lens fades with it. Hidden, transparent or off-screen panels are left out.
export const readLenses = (frame) => {
  const out = [];
  lenses.forEach((el) => {
    if (!el.isConnected) return;
    const b = el.getBoundingClientRect();
    if (b.width < 1 || b.height < 1) return;
    if (b.right < frame.left || b.left > frame.right) return;
    if (b.bottom < frame.top || b.top > frame.bottom) return;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden') return;
    // its own opacity and every box's it sits in, so a lens fades with a
    // fading row of controls too
    let alpha = 1;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const o = Number.parseFloat((n === el ? style : getComputedStyle(n)).opacity);
      if (Number.isFinite(o)) alpha *= o;
    }
    if (alpha === 0) return;
    const r = parseFloat(style.borderTopLeftRadius) || 0;
    out.push({
      x: b.left - frame.left,
      y: b.top - frame.top,
      w: b.width,
      h: b.height,
      r: Math.min(r, b.width / 2, b.height / 2),
      tint: parseTint(style.columnRuleColor),
      alpha,
    });
  });
  return out;
};

// (for tests)
export const resetLenses = () => {
  lenses.clear();
  listeners.clear();
  engine = false;
  request = null;
};
