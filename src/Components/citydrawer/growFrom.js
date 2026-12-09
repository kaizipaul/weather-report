import { animate, createTimeline, cubicBezier } from 'animejs';

// The card a sheet was opened from, so the sheet can grow out of it. Kept
// for a moment only: a tap that doesn't open the sheet leaves nothing behind.
let origin = null;

export const setSheetOrigin = (el) => {
  origin = el ? { el, at: performance.now() } : null;
};

export const takeSheetOrigin = () => {
  const o = origin;
  origin = null;
  if (!o || !o.el.isConnected || performance.now() - o.at > 1000) return null;
  return o.el;
};

export const cardFor = (id) => (id === null ? null
  : document.querySelector(`.city-card[data-key="${CSS.escape(String(id))}"]`));

// The sheet's own curve, which the full screen panel shares (fullOrigin.js).
// The grow and the way back below write theirs into their timelines, where
// the animation editor can tune them.
export const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

export const inset = (box, vw, vh, r) => `inset(${box.top}px ${vw - box.right}px ${vh - box.bottom}px ${box.left}px round ${r})`;

// The ghost's clip-path from one box to another, `progress` from 0 to 1
// (each corner's radius blends along with its edges). The timeline writes
// `progress` on every frame, the editor's seeks included.
const glassMove = (ghost, a, b, vw, vh) => {
  let p = 0;
  const at = (k) => a[k] + (b[k] - a[k]) * p;
  return {
    get progress() { return p; },
    set progress(v) {
      p = v;
      const box = {
        top: at('top'), right: at('right'), bottom: at('bottom'), left: at('left'),
      };
      const r = a.radii.map((x, i) => `${x + (b.radii[i] - x) * p}px`).join(' ');
      Object.assign(ghost.style, { clipPath: inset(box, vw, vh, r) });
    },
  };
};

// The card's contents in the copy: `rise` is how far toward `dy` they've
// moved (1 is all the way), and they fade with `opacity`.
const contentsMove = (copy, dy) => {
  let rise = 0;
  let opacity = 1;
  return {
    get rise() { return rise; },
    set rise(v) {
      rise = v;
      Object.assign(copy.style, { translate: `0 ${rise * dy}px` });
    },
    get opacity() { return opacity; },
    set opacity(v) {
      opacity = v;
      Object.assign(copy.style, { opacity: String(opacity) });
    },
  };
};

const radiusOf = (el, fallback) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || fallback;

// a box's edges with its corners' radii (a DOMRect's edges are getters,
// which a spread leaves behind)
const shapeOf = (box, radii) => ({
  top: box.top, right: box.right, bottom: box.bottom, left: box.left, radii,
});

// A copy of the sheet's glass over the whole screen, in the top layer over
// the drawer, with a copy of `card` where the card is. Its clip-path draws
// the moving shape, so it can reach anywhere on screen.
export const makeGhost = (card, to) => {
  const ghost = document.createElement('div');
  if (typeof ghost.showPopover !== 'function') return null;
  ghost.className = 'sheet-ghost';
  ghost.popover = 'manual';
  ghost.setAttribute('aria-hidden', 'true');
  const copy = card.cloneNode(true);
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  copy.classList.add('sheet-ghost-card');
  Object.assign(copy.style, {
    left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`,
  });
  ghost.append(copy);
  document.body.append(ghost);
  ghost.showPopover();
  // a copy is a still: its own arrival (rolling digits, surfacing cards)
  // would replay from the start. An endless one (the sun breathing by day)
  // has no end to skip to, and finish() throws: stop it instead.
  copy.getAnimations({ subtree: true }).forEach((a) => {
    try {
      a.finish();
    } catch {
      a.cancel();
    }
  });
  return { ghost, copy };
};

// Grows a copy of `card` into the place where `sheet` comes to rest (its
// top at `snap` of the screen's height), while the drawer slides in hidden
// beneath it. `landed` resolves when it has; call `done` to fade the copy
// away once the sheet shows.
export default function growFrom(card, sheet, snap) {
  const from = card.getBoundingClientRect();
  const made = makeGhost(card, from);
  if (!made) return null;
  const { ghost, copy } = made;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const w = Math.min(vw, sheet.offsetWidth || vw);
  const rest = {
    left: (vw - w) / 2, right: (vw + w) / 2, top: Math.round(vh * (1 - snap)), bottom: vh,
  };
  const r = radiusOf(card, 12);

  const grow = createTimeline({ id: 'Sheet grow' });
  const glass = glassMove(
    ghost, shapeOf(from, [r, r, r, r]), shapeOf(rest, [24, 24, 0, 0]),
    vw, vh,
  );
  grow.add(glass, {
    id: 'Glass grow',
    progress: { from: 0, to: 1 },
    duration: 480,
    ease: cubicBezier(0.32, 0.72, 0, 1),
  }, 0);
  // the card's contents rise toward the sheet's header and fade as it opens
  grow.add(contentsMove(copy, rest.top - from.top), {
    id: 'Contents rise',
    rise: { from: 0, to: 0.85 },
    opacity: { from: 1, to: 0 },
    duration: 336,
    ease: cubicBezier(0.32, 0.72, 0, 1),
  }, 0);
  grow.init();

  card.classList.add('sheet-origin');
  const landed = grow.then(() => {});
  const done = () => {
    card.classList.remove('sheet-origin');
    animate(ghost, {
      id: 'Sheet ghost fade',
      opacity: { from: 1, to: 0 },
      duration: 160,
      ease: 'linear',
    }).then(() => ghost.remove());
  };
  return { landed, done };
}

// The way back: from where the sheet is now (where a swipe let go of it,
// or at rest for the X), a copy of its glass shrinks into `card`, with the
// card's contents settling back in as it lands. The sheet itself is hidden
// by then and slides away beneath. Resolves once the card shows again.
export function shrinkInto(card, sheet) {
  const to = card.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  if (to.bottom < 0 || to.top > vh) return null;
  const at = sheet.getBoundingClientRect();
  // already swiped out of sight: nothing left to shrink
  if (at.top > vh - 48) return null;
  const made = makeGhost(card, to);
  if (!made) return null;
  const { ghost, copy } = made;

  const from = {
    left: at.left, right: at.right, top: Math.max(0, at.top), bottom: vh,
  };
  const radius = radiusOf(sheet, 0);
  const r = radiusOf(card, 12);

  const back = createTimeline({ id: 'Sheet shrink' });
  const glass = glassMove(
    ghost, shapeOf(from, [radius, radius, 0, 0]), shapeOf(to, [r, r, r, r]),
    vw, vh,
  );
  back.add(glass, {
    id: 'Glass shrink',
    progress: { from: 0, to: 1 },
    duration: 520,
    // starts gently, as it turns round from the swipe that let go
    ease: cubicBezier(0.45, 0, 0.15, 1),
  }, 0);
  // the contents come down from the sheet's top edge as the glass closes in
  back.add(contentsMove(copy, from.top - to.top), {
    id: 'Contents settle',
    rise: { from: 0.85, to: 0 },
    opacity: { from: 0, to: 1 },
    duration: 364,
    ease: cubicBezier(0.32, 0.72, 0, 1),
  }, 156);
  back.init();

  card.classList.add('sheet-origin');
  return back.then(() => {
    card.classList.remove('sheet-origin');
    ghost.remove();
  });
}
