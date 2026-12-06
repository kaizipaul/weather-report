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

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const GROW_MS = 480;

// Grows a copy of `card` into the place where `sheet` comes to rest (its
// top at `snap` of the screen's height), in the top layer over the drawer,
// which slides in hidden beneath it. Resolves when it has landed; call the
// returned `done` to fade the copy away once the sheet shows.
export default function growFrom(card, sheet, snap) {
  const ghost = document.createElement('div');
  if (typeof ghost.showPopover !== 'function') return null;

  const from = card.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const w = Math.min(vw, sheet.offsetWidth || vw);
  const left = (vw - w) / 2;
  const top = Math.round(vh * (1 - snap));
  const h = vh - top;

  ghost.className = 'sheet-ghost';
  ghost.popover = 'manual';
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px`,
  });

  const copy = card.cloneNode(true);
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  copy.classList.add('sheet-ghost-card');
  Object.assign(copy.style, {
    left: `${from.left - left}px`,
    top: `${from.top - top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
  });
  ghost.append(copy);
  document.body.append(ghost);
  ghost.showPopover();

  const r = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 12;
  const inset = (t, rr, b, l, rad) => `inset(${t}px ${rr}px ${b}px ${l}px round ${rad}px)`;
  const start = inset(
    from.top - top,
    left + w - from.right,
    top + h - from.bottom,
    from.left - left,
    r,
  );
  const shape = ghost.animate([
    { clipPath: start },
    { clipPath: 'inset(0px 0px 0px 0px round 24px 24px 0px 0px)' },
  ], { duration: GROW_MS, easing: EASE, fill: 'forwards' });
  // the card's contents rise toward the sheet's header and fade as it opens
  copy.animate([
    { translate: '0 0', opacity: 1 },
    { translate: `0 ${-(from.top - top) * 0.85}px`, opacity: 0 },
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
