import { useLayoutEffect } from 'react';

// In the phone sheet a card's title stays at the header's edge while the
// rest of the card slides away beneath it, until the card's own end pushes
// it out. The title is held there by position: sticky (cityDrawer.css), so
// it never lags the finger. The cards are glass, though: what slides under
// the title would show through it, so this cuts it off just below.
// The card itself is cut at the edge too, to its own rounded corners.

const GAP = 4;
// (what hangs out of a card's parts, like a dial's glow, is left whole)
const OVERHANG = 24;

/**
 * How far into a card (px from its top) its content is cut, 0 for not at all.
 * past: how much of the card has gone under the header; titleEnd: where its
 * title ends at rest; foot: the padding under its content.
 */
export const cutAt = ({
  past, height, titleEnd, titleHeight, foot,
}) => {
  if (past <= 0 || past >= height) return 0;
  const start = titleEnd - titleHeight;
  // sticky lets go of the title at the end of the card's content
  const moved = Math.min(past, Math.max(0, height - foot - titleHeight - start));
  return titleEnd + moved + GAP;
};

/**
 * A card's outline with `past` px gone from its top: round corners there,
 * and room left at the sides and below for its shadow.
 */
export const outlineAt = ({
  past, width, height, radius,
}) => {
  if (past <= 0 || past >= height) return '';
  const r = Math.min(radius, height - past);
  const [left, right, foot] = [-OVERHANG, width + OVERHANG, height + OVERHANG];
  return `path("M0 ${past + r}A${r} ${r} 0 0 1 ${r} ${past}H${width - r}A${r} ${r} 0 0 1 ${width} ${past + r}H${right}V${foot}H${left}V${past + r}Z")`;
};

const setClip = (el, clipPath) => {
  if (el.style.clipPath !== clipPath) Object.assign(el.style, { clipPath });
};

const topIn = (el, scroller) => {
  let top = 0;
  for (let at = el; at && at !== scroller; at = at.offsetParent) {
    if (at.contains(scroller)) return top - scroller.offsetTop;
    top += at.offsetTop;
  }
  return top;
};

export default function usePinnedTitles(heroRef, on) {
  useLayoutEffect(() => {
    const details = heroRef.current?.parentElement;
    const scroller = details?.closest('.sheet-scroll');
    if (!on || !scroller) return undefined;
    let frame = 0;
    const cut = new Set();

    const clip = (card, y) => {
      const [title, ...parts] = card.children;
      const { paddingTop, paddingBottom, borderTopLeftRadius } = getComputedStyle(card);
      const cardTop = topIn(card, scroller);
      const past = y - cardTop;
      const height = card.offsetHeight;
      const outline = outlineAt({
        past, height, width: card.offsetWidth, radius: parseFloat(borderTopLeftRadius) || 0,
      });
      const at = cutAt({
        past,
        height,
        titleEnd: parseFloat(paddingTop) + title.offsetHeight,
        titleHeight: title.offsetHeight,
        foot: parseFloat(paddingBottom),
      });
      // (every read first, so the writes don't make it lay out again)
      const tops = parts.map((part) => topIn(part, scroller) - cardTop);
      setClip(card, outline);
      parts.forEach((part, i) => {
        const off = at - tops[i];
        setClip(part, at && off > 0 ? `inset(${off}px -${OVERHANG}px -${OVERHANG}px)` : '');
      });
      if (at) cut.add(card);
      else cut.delete(card);
    };
    const draw = () => {
      frame = 0;
      const y = scroller.scrollTop;
      // only the one or two at the edge, and those that just left it
      const atEdge = [...details.querySelectorAll('.card')].filter((card) => {
        const top = topIn(card, scroller);
        return cut.has(card) || (top < y && top + card.offsetHeight > y);
      });
      atEdge.forEach((card) => clip(card, y));
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(draw); };

    draw();
    scroller.addEventListener('scroll', queue, { passive: true });
    // (a day opening or closing moves the cards without a scroll)
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(queue);
    watch?.observe(details);
    return () => {
      scroller.removeEventListener('scroll', queue);
      watch?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [heroRef, on]);
}
