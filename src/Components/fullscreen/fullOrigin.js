import { EASE, inset, makeGhost } from '../citydrawer/growFrom';

// The panel's glass opening out to the window and closing back into it.
// Each move runs on its own: the view is mounted (hidden) before the glass
// starts to open, and unmounted only once it has closed, so React and
// whole-page paints happen while the glass stands still, never mid-move.

export const GROW_MS = 560;
const SHRINK_MS = 580;

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const twoFrames = () => new Promise((r) => {
  requestAnimationFrame(() => requestAnimationFrame(r));
});
const whole = () => {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  return {
    vw,
    vh,
    box: {
      left: 0, top: 0, right: vw, bottom: vh,
    },
  };
};

// The panel the view was opened from, for a moment only.
let origin = null;

// `ready` resolves once the window is ready for it (in full screen, say).
export const setFullOrigin = (el, ready = Promise.resolve()) => {
  origin = el ? { el, ready, at: performance.now() } : null;
};

export const takeFullOrigin = () => {
  const o = origin;
  origin = null;
  if (!o || !o.el.isConnected || performance.now() - o.at > 3000 || reduced()) return null;
  return o;
};

// Opens a copy of the panel's glass out to the window, its contents fading
// as it goes: once `ready`, from the frame after next (so the view mounting
// beneath has painted, and the panel is measured in the window as it now
// is). `landed` resolves once it fills the window; `done` then melts it
// away over the view.
export default function growToScreen(panel, ready = Promise.resolve()) {
  let ghost = null;
  let gone = false;
  const landed = ready.then(twoFrames).then(() => {
    if (gone || !panel.isConnected) return;
    const from = panel.getBoundingClientRect();
    const made = makeGhost(panel, from);
    if (!made) return;
    ghost = made.ghost;
    const { vw, vh, box } = whole();
    const r = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 16;
    panel.classList.add('sheet-origin');
    made.copy.animate([
      { opacity: 1, scale: 1 },
      { opacity: 0, scale: 1.03 },
    ], { duration: GROW_MS * 0.55, easing: EASE, fill: 'forwards' });
    // eslint-disable-next-line consistent-return
    return ghost.animate([
      { clipPath: inset(from, vw, vh, `${r}px`) },
      { clipPath: inset(box, vw, vh, '0px') },
    ], { duration: GROW_MS, easing: EASE, fill: 'forwards' }).finished.catch(() => {});
  // whatever goes wrong, the view still arrives (and the panel shows again)
  }).catch(() => panel.classList.remove('sheet-origin'));
  const done = () => {
    if (gone) return;
    gone = true;
    panel.classList.remove('sheet-origin');
    if (!ghost) return;
    const g = ghost;
    // a frame later still: the view's own first frame is the heavy one
    twoFrames().then(() => g.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 420, easing: 'ease-out', fill: 'forwards',
    }).finished.catch(() => {}).then(() => g.remove()));
  };
  return { landed, done };
}

// The way back. The glass condenses over the view; the view is hidden
// beneath it and the page drawn there instead while it stands still; then
// it closes into the panel, the panel's contents settling back in.
// `landed` resolves once it sits on the panel: unmount the view then, and
// call `remove` once that's done.
export function shrinkToPanel(panel, view) {
  if (reduced()) return null;
  const made = makeGhost(panel, panel.getBoundingClientRect());
  if (!made) return null;
  const { ghost, copy } = made;
  copy.style.opacity = '0';
  panel.classList.add('sheet-origin');

  const landed = ghost.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 180, easing: 'ease-out', fill: 'forwards',
  }).finished.catch(() => {}).then(() => {
    view?.setAttribute('data-leaving', '');
    delete document.documentElement.dataset.fullView;
    return twoFrames();
  }).then(() => {
    // measured now: the window may have just left full screen
    const to = panel.getBoundingClientRect();
    Object.assign(copy.style, {
      left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`,
    });
    const { vw, vh, box } = whole();
    const r = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 16;
    copy.animate([
      { opacity: 0, scale: 1.03 },
      { opacity: 1, scale: 1 },
    ], {
      duration: SHRINK_MS * 0.55, delay: SHRINK_MS * 0.45, easing: EASE, fill: 'forwards',
    });
    return ghost.animate([
      { clipPath: inset(box, vw, vh, '0px') },
      { clipPath: inset(to, vw, vh, `${r}px`) },
    ], { duration: SHRINK_MS, easing: EASE, fill: 'forwards' }).finished.catch(() => {});
  // whatever goes wrong, the view still closes
  }).catch(() => {});
  const remove = () => {
    panel.classList.remove('sheet-origin');
    ghost.remove();
  };
  return { landed, remove };
}
