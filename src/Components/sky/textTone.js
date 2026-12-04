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
