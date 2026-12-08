// The light the page's glass catches from the sky: the sun, or the moon at
// night, where it is on screen and how strongly it shines through the
// cloud. The cards' rims brighten on the side facing it (sky.css), so the
// glass sits in the same light as the scene behind it.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mixRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

const NOON = [255, 250, 240];
const GOLDEN = [255, 186, 120];
const MOON = [196, 212, 255];

/**
 * { x, y } the light's place as fractions of the viewport (y down; can be
 * off screen), strength 0..1 and an [r, g, b] colour. Inputs: the sun's and
 * moon's places as uv (y up), and the sky's day, glow (golden hour), cover,
 * dark, and the moon's lit share and whether it is up.
 */
export const lightFor = ({
  sunUv, moonUv, day = 1, glow = 0, cover = 0, dark = 0, moonLit = 0, moonUp = 0,
}) => {
  const sun = clamp01(Math.max(day, glow * 0.8)) * (1 - 0.75 * cover) * (1 - 0.8 * dark);
  const moon = clamp01(moonLit) * clamp01(moonUp) * (1 - day) * (1 - 0.85 * cover) * 0.55;
  const useMoon = moon > sun;
  const [u, v] = useMoon ? moonUv : sunUv;
  const clampPos = (p) => Math.min(3, Math.max(-2, p));
  return {
    x: clampPos(u),
    y: clampPos(1 - v),
    strength: clamp01(useMoon ? moon : sun),
    color: useMoon ? MOON : mixRgb(NOON, GOLDEN, clamp01(glow)),
  };
};

// has it moved enough to tell the page again?
export const lightMoved = (a, b) => !a || !b
  || Math.abs(a.x - b.x) > 0.01 || Math.abs(a.y - b.y) > 0.01
  || Math.abs(a.strength - b.strength) > 0.02
  || a.color.some((c, i) => Math.abs(c - b.color[i]) > 4);

// the direction (CSS gradient degrees: 0 up, 90 right) from a box's centre
// toward the light
export const rimAngle = (rect, light, vw, vh) => {
  const dx = light.x * vw - (rect.left + rect.width / 2);
  const dy = light.y * vh - (rect.top + rect.height / 2);
  return Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360);
};

export const applyLight = (light, root = document.documentElement) => {
  root.style.setProperty('--sky-light', light.strength.toFixed(2));
  root.style.setProperty('--sky-light-color', `rgb(${light.color.join(' ')})`);
};

export const applyFlash = (flash, root = document.documentElement) => {
  root.style.setProperty('--sky-flash', flash.toFixed(2));
};

export const clearLight = (root = document.documentElement) => {
  ['--sky-light', '--sky-light-color', '--sky-flash'].forEach((p) => root.style.removeProperty(p));
};
