import {
  BACK_EASE, BACK_MS, EASE, inset, makeGhost,
} from '../citydrawer/growFrom';

// The panel's glass starts opening out on the click itself, while the view's
// code may still be loading; the view picks it up when it mounts and waits
// for it to land. One nobody picks up is cleared away.
let pending = null;

export const takeFullOrigin = () => {
  const g = pending;
  pending = null;
  if (g) clearTimeout(g.unclaimed);
  return g;
};

export const GROW_MS = 560;

// A copy of the panel's glass opens out to the edges of the window, its
// contents fading as it goes. `landed` resolves once it fills the window;
// `done` then melts it away over the view beneath.
export default function growToScreen(panel) {
  const from = panel.getBoundingClientRect();
  const made = makeGhost(panel, from);
  if (!made) return null;
  const { ghost, copy } = made;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const r = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 16;
  const whole = {
    left: 0, top: 0, right: vw, bottom: vh,
  };

  const shape = ghost.animate([
    { clipPath: inset(from, vw, vh, `${r}px`) },
    { clipPath: inset(whole, vw, vh, '0px') },
  ], { duration: GROW_MS, easing: EASE, fill: 'forwards' });
  copy.animate([
    { opacity: 1, scale: 1 },
    { opacity: 0, scale: 1.04 },
  ], { duration: GROW_MS * 0.55, easing: EASE, fill: 'forwards' });

  panel.classList.add('sheet-origin');
  const landed = shape.finished.catch(() => {});
  let gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    panel.classList.remove('sheet-origin');
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' })
      .finished.catch(() => {}).then(() => ghost.remove());
  };
  return { landed, done };
}

export const setFullOrigin = (panel) => {
  takeFullOrigin()?.done();
  if (!panel || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const g = growToScreen(panel);
  if (!g) return;
  g.unclaimed = setTimeout(() => { if (pending === g) takeFullOrigin().done(); }, 3000);
  pending = g;
};

// The way back. The glass condenses over the whole window (`covered`), so the
// view can go from beneath it; then `start` closes it into the panel, the
// panel's contents settling back in as it lands. Resolves once the panel
// shows again.
export function shrinkToPanel(panel) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;
  const made = makeGhost(panel, panel.getBoundingClientRect());
  if (!made) return null;
  const { ghost, copy } = made;
  copy.style.opacity = '0';
  panel.classList.add('sheet-origin');
  const covered = ghost.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 200, easing: 'ease-out', fill: 'forwards',
  }).finished.catch(() => {});

  const start = () => {
    // measured now: the window may have just left full screen
    const to = panel.getBoundingClientRect();
    Object.assign(copy.style, {
      left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`,
    });
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const r = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 16;
    const whole = {
      left: 0, top: 0, right: vw, bottom: vh,
    };
    const shape = ghost.animate([
      { clipPath: inset(whole, vw, vh, '0px') },
      { clipPath: inset(to, vw, vh, `${r}px`) },
    ], { duration: BACK_MS, easing: BACK_EASE, fill: 'forwards' });
    copy.animate([
      { opacity: 0, scale: 1.04 },
      { opacity: 1, scale: 1 },
    ], {
      duration: BACK_MS * 0.6, delay: BACK_MS * 0.4, easing: EASE, fill: 'forwards',
    });
    return shape.finished.catch(() => {}).then(() => {
      panel.classList.remove('sheet-origin');
      ghost.remove();
    });
  };
  return { covered, start };
}
