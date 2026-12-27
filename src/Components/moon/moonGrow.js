import {
  BACK_EASE, BACK_MS, EASE, GROW_MS,
} from '../citydrawer/growFrom';

// The moon flies between its card and its drawer: a copy of the disc, in
// the top layer over both, grows from the one into the other's place while
// the drawer slides in under it, and shrinks back as it closes.

const AWAY = 'moon-away';
// the one in the air, if any: a second takes over from it
let landNow = null;

// the drawer's spring can settle a little after the moon arrives: it waits
// there for the drawer, this long at most
const SETTLE_MS = 400;

const still = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** The transform that puts a box of `size` px, at the screen's corner, over `rect`. */
export const over = (rect, size) => `translate(${rect.left}px, ${rect.top}px) scale(${rect.width / size})`;

/**
 * Where `rect`, measured in a drawer still on its way in, will be once the
 * drawer rests against its edge.
 */
export const atRest = (rect, sheet, side, vw, vh) => {
  const dx = side === 'bottom' ? 0 : vw - sheet.width - sheet.left;
  const dy = side === 'bottom' ? vh - sheet.height - sheet.top : 0;
  return { left: rect.left + dx, top: rect.top + dy, width: rect.width };
};

// (a canvas not drawn on yet is 300 by 150)
const drawn = (canvas) => canvas.width > 0 && canvas.width === canvas.height;

// Flies a copy of the disc from one place to another, both `hidden` ends
// out of sight meanwhile. `source` is the canvas it shows, sharp as soon as
// that one is drawn.
const fly = ({
  from, to, first, source, hidden, duration, easing, settles = false, onLand = () => {},
}) => {
  landNow?.();
  const ghost = document.createElement('canvas');
  if (typeof ghost.showPopover !== 'function' || !from.width || !to.width) return;
  const size = Math.max(from.width, to.width);
  const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
  ghost.className = 'moon-flight';
  ghost.popover = 'manual';
  ghost.width = px;
  ghost.height = px;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { width: `${size}px`, height: `${size}px` });
  const ctx = ghost.getContext('2d');
  const paint = (canvas) => {
    ctx.clearRect(0, 0, px, px);
    ctx.drawImage(canvas, 0, 0, px, px);
  };
  if (drawn(first)) paint(first);
  let frame = 0;
  const sharpen = () => {
    if (drawn(source)) paint(source);
    else frame = requestAnimationFrame(sharpen);
  };
  sharpen();

  document.body.append(ghost);
  ghost.showPopover();
  hidden.forEach((el) => el.classList.add(AWAY));
  const flight = ghost.animate(
    [{ transform: over(from, size) }, { transform: over(to, size) }],
    { duration, easing, fill: 'both' },
  );
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    if (landNow === land) landNow = null;
    cancelAnimationFrame(frame);
    hidden.forEach((el) => el.classList.remove(AWAY));
    ghost.remove();
    onLand();
  };
  landNow = land;
  const settle = (since) => {
    if (landed) return;
    const at = source.getBoundingClientRect();
    const off = Math.abs(at.top - to.top) + Math.abs(at.left - to.left);
    if (off < 0.75 || performance.now() - since > SETTLE_MS) land();
    else requestAnimationFrame(() => settle(since));
  };
  flight.finished.then(() => (settles ? settle(performance.now()) : land()), land);
};

/** Out of the card's disc (a canvas) into `hero`, the disc in the drawer. */
export function growMoon(card, hero, sheet, side) {
  const canvas = hero.querySelector('canvas');
  if (still() || !card || !canvas) return;
  const to = atRest(
    canvas.getBoundingClientRect(),
    sheet.getBoundingClientRect(),
    side,
    document.documentElement.clientWidth,
    window.innerHeight,
  );
  // a finger on the drawer takes the moon with it
  const grab = () => landNow?.();
  sheet.addEventListener('pointerdown', grab, { once: true });
  fly({
    from: card.getBoundingClientRect(),
    to,
    first: card,
    source: canvas,
    hidden: [card, hero],
    duration: GROW_MS,
    easing: EASE,
    settles: true,
    onLand: () => {
      sheet.removeEventListener('pointerdown', grab);
      // its glow comes up once it is there
      hero.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, pseudoElement: '::before' });
    },
  });
}

const middleIn = (rect, box) => {
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return x > box.left && x < box.right && y > box.top && y < box.bottom;
};

/** The way back, from wherever the drawer is; nothing if either end is out of view. */
export function shrinkMoon(card, hero) {
  const canvas = hero?.querySelector('canvas');
  landNow?.();
  if (still() || !card || !canvas) return;
  const from = canvas.getBoundingClientRect();
  const to = card.getBoundingClientRect();
  const page = {
    left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight,
  };
  const scroller = card.closest('.sheet-scroll')?.getBoundingClientRect() ?? page;
  const body = hero.closest('.moon-body')?.getBoundingClientRect() ?? page;
  const seen = middleIn(from, page) && middleIn(from, body)
    && middleIn(to, page) && middleIn(to, scroller);
  if (!seen) return;
  fly({
    from,
    to,
    first: canvas,
    source: canvas,
    hidden: [card, hero],
    duration: BACK_MS,
    easing: BACK_EASE,
  });
}
