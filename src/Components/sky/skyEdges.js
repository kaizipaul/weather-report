// The browser paints some of the screen itself, beyond the page: the band
// under a phone's status bar and toolbars, and the gap a page bounces into
// past its ends. It fills them with the page's background, or with
// theme-color; the sky, a canvas, never reaches them. So the sky's own
// edge colours are handed to them: the root's background (what overscroll
// and the bands show), theme-color (Chrome's toolbar), and two
// hairline strips pinned to the top and bottom edges (Safari tints its
// toolbars from what sits there). Each changes slowly, at the pace the sky
// is sampled, so they glide rather than step.

const css = ([r, g, b]) => `rgb(${r} ${g} ${b})`;
const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

let saved = null;

const themeMeta = () => document.querySelector('meta[name="theme-color"]');

export const applyEdges = ({ top, bottom }, root = document.documentElement) => {
  root.style.setProperty('--sky-edge-top', css(top));
  root.style.setProperty('--sky-edge-bottom', css(bottom));
  const meta = themeMeta();
  if (meta) {
    if (saved === null) saved = meta.getAttribute('content');
    meta.setAttribute('content', hex(top));
  }
};

export const clearEdges = (root = document.documentElement) => {
  root.style.removeProperty('--sky-edge-top');
  root.style.removeProperty('--sky-edge-bottom');
  const meta = themeMeta();
  if (meta && saved !== null) meta.setAttribute('content', saved);
  saved = null;
};
