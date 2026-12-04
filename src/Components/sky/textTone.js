// Text that sits straight on the sky (titles, the hero, the bare header)
// takes the colour that reads best against it: light over a dark sky, dark
// over a bright one. The sky reports its luminance behind the top half of
// the page; this picks the tone, with a little hysteresis so a sky hovering
// near the line doesn't flicker the text.

// WCAG relative luminance of the two text colours (#fff and #0a0a0a)
const LIGHT_TEXT = 1;
const DARK_TEXT = 0.003;

export const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Both tones contrast equally at sky luminance ≈ 0.18; switch either side
// of it.
const TO_LIGHT_SKY = 0.21;
const TO_DARK_SKY = 0.16;

export const nextTone = (lum, current) => {
  if (current === 'light') return lum < TO_DARK_SKY ? 'dark' : 'light';
  if (current === 'dark') return lum > TO_LIGHT_SKY ? 'light' : 'dark';
  return lum >= 0.18 ? 'light' : 'dark';
};

// the contrast the chosen text gets against the sky
export const toneContrast = (lum, tone) => contrast(lum, tone === 'light' ? DARK_TEXT : LIGHT_TEXT);

// sets <html data-sky-tone="light|dark">; warns in development when even
// the better choice falls short of WCAG AA for large text (3:1) or body (4.5:1)
export const applyTone = (lum, root = document.documentElement) => {
  const tone = nextTone(lum, root.dataset.skyTone);
  // eslint-disable-next-line no-param-reassign
  if (root.dataset.skyTone !== tone) root.dataset.skyTone = tone;
  if (process.env.NODE_ENV === 'development') {
    const ratio = toneContrast(lum, tone);
    // eslint-disable-next-line no-console
    if (ratio < 4.5) console.warn(`sky: text contrast ${ratio.toFixed(2)}:1 (sky luminance ${lum.toFixed(3)})`);
  }
  return tone;
};

// ---- the glass's tint ----
// The glass takes a faint cast of the sky behind it (sky.css mixes
// --sky-tint into the surfaces at about a tenth). The sky's average colour
// is kept for its hue and saturation, at a fixed middle lightness, so a
// bright or dark sky tints the glass without lightening or darkening it.

const hsl = ([r, g, b]) => {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === R) h = ((G - B) / d) % 6;
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
};

// the tint for a sky colour: its hue, its saturation (capped, so a vivid
// sunset stays a hint), at 55% lightness
export const tintFor = (rgb) => {
  const [h, s] = hsl(rgb);
  return { h: Math.round(h), s: Math.round(Math.min(s, 0.55) * 100), l: 55 };
};

export const tintCss = ({ h, s, l }) => `hsl(${h} ${s}% ${l}%)`;

// whether a new tint differs enough to restyle the page (each change
// restyles every surface, so small drifts are skipped)
export const tintMoved = (a, b) => {
  if (!a) return true;
  const dh = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h));
  return (dh * Math.min(a.s, b.s)) / 100 > 4 || Math.abs(a.s - b.s) > 4;
};

let lastTint = null;

export const applyTint = (rgb, root = document.documentElement) => {
  const next = tintFor(rgb);
  if (!tintMoved(lastTint, next)) return lastTint;
  lastTint = next;
  root.style.setProperty('--sky-tint', tintCss(next));
  return next;
};

export const clearTint = (root = document.documentElement) => {
  root.style.removeProperty('--frost-blur');
  lastTint = null;
  root.style.removeProperty('--sky-tint');
};

// ---- how much the glass frosts ----
// A bright sky needs less blur behind the glass for its text to read (and
// shows more of the scene); a dark or murky one more, so a night sky's
// stars and lights don't speckle the text. 16 px in full day to 26 px at
// night, eased between.
export const frostFor = (lum) => {
  const t = Math.min(1, Math.max(0, (lum - 0.015) / (0.2 - 0.015)));
  return Math.round(26 - 10 * t * t * (3 - 2 * t));
};

export const applyFrost = (lum, root = document.documentElement) => {
  const next = `${frostFor(lum)}px`;
  if (root.style.getPropertyValue('--frost-blur') !== next) root.style.setProperty('--frost-blur', next);
};
