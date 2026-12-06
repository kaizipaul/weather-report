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

export const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
// the way back starts gently, as it turns round from the swipe that let go
export const BACK_EASE = 'cubic-bezier(0.45, 0, 0.15, 1)';
export const GROW_MS = 480;
export const BACK_MS = 520;

export const inset = (box, vw, vh, r) => `inset(${box.top}px ${vw - box.right}px ${vh - box.bottom}px ${box.left}px round ${r})`;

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
  const r = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 12;

  const shape = ghost.animate([
    { clipPath: inset(from, vw, vh, `${r}px`) },
    { clipPath: inset(rest, vw, vh, '24px 24px 0px 0px') },
  ], { duration: GROW_MS, easing: EASE, fill: 'forwards' });
  // the card's contents rise toward the sheet's header and fade as it opens
  copy.animate([
    { translate: '0 0', opacity: 1 },
    { translate: `0 ${(rest.top - from.top) * 0.85}px`, opacity: 0 },
  ], { duration: GROW_MS * 0.7, easing: EASE, fill: 'forwards' });

  card.classList.add('sheet-origin');
  const landed = shape.finished.catch(() => {});
  const done = () => {
    card.classList.remove('sheet-origin');
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' })
      .finished.catch(() => {}).then(() => ghost.remove());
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
  const radius = parseFloat(getComputedStyle(sheet).borderTopLeftRadius) || 0;
  const r = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 12;
  const shape = ghost.animate([
    { clipPath: inset(from, vw, vh, `${radius}px ${radius}px 0px 0px`) },
    { clipPath: inset(to, vw, vh, `${r}px`) },
  ], { duration: BACK_MS, easing: BACK_EASE, fill: 'forwards' });
  // the contents come down from the sheet's top edge as the glass closes in
  copy.animate([
    { translate: `0 ${(from.top - to.top) * 0.85}px`, opacity: 0 },
    { translate: '0 0', opacity: 1 },
  ], {
    duration: BACK_MS * 0.7, delay: BACK_MS * 0.3, easing: EASE, fill: 'backwards',
  });

  card.classList.add('sheet-origin');
  return shape.finished.catch(() => {}).then(() => {
    card.classList.remove('sheet-origin');
    ghost.remove();
  });
}
