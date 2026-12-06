import { EASE, inset, makeGhost } from '../citydrawer/growFrom';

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
  const done = () => {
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
