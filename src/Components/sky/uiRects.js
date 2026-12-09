// Where the page's text sits over the sky, for the drops on the glass to
// keep clear of it: the frosted surfaces (cards, panels, the sheet) and the
// headings that sit straight on the sky. Rectangles in CSS pixels of the
// viewport, only those on screen, rounded so a still page gives the same
// answer twice (and the glass isn't redrawn for nothing).
const SURFACES = ['.card', '.city-panel', '.sheet', '.pop-menu'];
// (text straight on the sky: given a margin, as a drop at its edge
// would still blur a letter)
const BARE_TEXT = [
  '.hero', '.page-heading', '.city-heading', '.page-title', '.empty-title', '.empty-copy', '.eyebrow',
  '.brand', '.here-note', '.refresh-status',
];
const MARGIN = 12;
export const TEXT_SELECTOR = [...SURFACES, ...BARE_TEXT].join(', ');
const BARE = BARE_TEXT.join(', ');

export const textRects = (root = document, vw = window.innerWidth, vh = window.innerHeight) => {
  const out = [];
  root.querySelectorAll(TEXT_SELECTOR).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return;
    const m = el.matches(BARE) ? MARGIN : 0;
    out.push({
      x: Math.round(r.left - m),
      y: Math.round(r.top - m),
      w: Math.round(r.width + 2 * m),
      h: Math.round(r.height + 2 * m),
    });
  });
  return out;
};

export const rectsKey = (rects, vw, vh) => `${vw}x${vh}:${rects.map((r) => `${r.x},${r.y},${r.w},${r.h}`).join(';')}`;
