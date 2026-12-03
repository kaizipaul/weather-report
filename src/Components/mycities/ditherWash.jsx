import React, { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';

// 8×8 Bayer matrix: each cell's threshold, so a smooth amount turns into an
// ordered pattern of on/off pixels.
const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64);

const CELL = 3; // CSS px per dither pixel

const clamp = (v) => Math.min(1, Math.max(0, v));

// The two washes the cards used to paint as gradients, as 0–1 amounts.
// tint: a glow from the top-right corner; wash: night shading from the top-left.
const tintAt = (x, y) => clamp(1 - Math.hypot((1 - x) / 1.2, y / 1.4) / 0.62) ** 1.35;
const washAt = (x, y) => clamp(1 - (x * 0.34 + y * 0.94) / 0.75);

const rgba = (color) => {
  const m = /rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?/.exec(color);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
};

// Paints the card's weather wash as a low-res ordered dither. Colours and
// strengths come from CSS (color, outline-color, --dither-*), so themes
// stay in the stylesheet.
const DitherWash = ({ tone = undefined, night = false }) => {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let frame = 0;
    const draw = () => {
      frame = 0;
      const { width, height } = canvas.parentElement.getBoundingClientRect();
      // snap the cell to whole device pixels so every dot is the same size
      const dpr = window.devicePixelRatio || 1;
      const cell = Math.max(1, Math.round(CELL * dpr)) / dpr;
      const w = Math.ceil(width / cell);
      const h = Math.ceil(height / cell);
      if (!w || !h) return;
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w * cell}px`;
      canvas.style.height = `${h * cell}px`;

      const style = getComputedStyle(canvas);
      const tint = rgba(style.color);
      const wash = night ? rgba(style.outlineColor) : null;
      const tintMax = Number(style.getPropertyValue('--dither-tint')) || 0.5;
      const tintAlpha = Number(style.getPropertyValue('--dither-tint-alpha')) || 0.3;
      const washMax = Number(style.getPropertyValue('--dither-wash')) || 0.6;

      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const t = BAYER[(y % 8) * 8 + (x % 8)];
          const u = (x + 0.5) / w;
          const v = (y + 0.5) / h;
          let px = null;
          let alpha = 0;
          if (tint && tintAt(u, v) * tintMax > t) {
            px = tint;
            alpha = tintAlpha;
          } else if (wash && washAt(u, v) * washMax > t) {
            px = wash;
            alpha = 1;
          }
          if (px) {
            const i = (y * w + x) * 4;
            [img.data[i], img.data[i + 1], img.data[i + 2]] = px;
            img.data[i + 3] = Math.round(255 * alpha * px[3]);
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    schedule();
    const resize = new ResizeObserver(schedule);
    resize.observe(canvas.parentElement);
    // colours are light-dark() tokens: redraw when the scheme flips
    const scheme = new MutationObserver(schedule);
    scheme.observe(document.documentElement, { attributes: true });
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener?.('change', schedule);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      scheme.disconnect();
      media?.removeEventListener?.('change', schedule);
    };
  }, [tone, night]);

  return <canvas ref={ref} className="dither-wash" aria-hidden="true" />;
};

DitherWash.propTypes = {
  tone: PropTypes.string,
  night: PropTypes.bool,
};

export default DitherWash;
