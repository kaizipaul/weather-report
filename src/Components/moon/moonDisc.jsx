import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { drawMoon } from './drawMoon';

// The textured moon on a canvas (drawMoon.js draws it). The colour map is
// the sky's own (public/sky/moon.jpg), read once for every disc on the
// page; until it arrives the disc is drawn plain, in the right phase.
let mapPromise = null;
const loadMap = () => {
  if (mapPromise) return mapPromise;
  mapPromise = new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(ctx.getImageData(0, 0, c.width, c.height));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = `${import.meta.env.BASE_URL}sky/moon.jpg`;
  });
  return mapPromise;
};

// (the least time between quick draws, ms)
const QUICK_MS = 33;

// (jsdom has no 2D canvas, and says so loudly)
const canDraw = typeof navigator === 'undefined' || !/jsdom/i.test(navigator.userAgent);

const MoonDisc = ({
  size, phase, north = 0, lit = null, libration = null, label, className = '', quick = false,
}) => {
  const ref = useRef(null);
  const drawnAt = useRef(0);
  const [map, setMap] = useState(null);
  useEffect(() => {
    if (!canDraw) return undefined;
    let on = true;
    loadMap().then((m) => { if (on && m) setMap(m); });
    return () => { on = false; };
  }, []);

  const l = libration?.l ?? 0;
  const b = libration?.b ?? 0;
  useEffect(() => {
    const canvas = ref.current;
    if (!canDraw || !canvas) return undefined;
    // Once a frame at most, however fast a drag changes the day; and while
    // it is on the move (quick), at three quarters of a pixel per CSS pixel
    // and 30 times a second at most: a phone then keeps the tape at 60
    // frames a second. Sharp again the moment it stops.
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(() => {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const px = Math.round(size * (quick ? 0.75 : Math.min(2, window.devicePixelRatio || 1)));
        if (canvas.width !== px) {
          canvas.width = px;
          canvas.height = px;
        }
        const img = ctx.createImageData(px, px);
        drawMoon(img.data, px, {
          tex: map, phase, north, lit, l, b,
        });
        ctx.putImageData(img, 0, 0);
        drawnAt.current = performance.now();
      });
    };
    const wait = quick ? Math.max(0, QUICK_MS - (performance.now() - drawnAt.current)) : 0;
    const timer = setTimeout(draw, wait);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [size, map, phase, north, lit, l, b, quick]);

  return (
    <canvas
      ref={ref}
      className={`moon-disc ${className}`}
      style={{ width: size, height: size }}
      // (a picture, drawn: nothing in it to press)
      // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
      role="img"
      aria-label={label}
    />
  );
};

MoonDisc.propTypes = {
  // CSS pixels across
  size: PropTypes.number.isRequired,
  phase: PropTypes.number.isRequired,
  // radians: its north on the screen, its lit edge in its own frame
  north: PropTypes.number,
  lit: PropTypes.number,
  libration: PropTypes.shape({ l: PropTypes.number, b: PropTypes.number }),
  label: PropTypes.string.isRequired,
  className: PropTypes.string,
  quick: PropTypes.bool,
};

export default MoonDisc;
