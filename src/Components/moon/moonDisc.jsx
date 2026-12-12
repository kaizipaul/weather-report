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

// (jsdom has no 2D canvas, and says so loudly)
const canDraw = typeof navigator === 'undefined' || !/jsdom/i.test(navigator.userAgent);

const MoonDisc = ({
  size, phase, north = 0, lit = null, libration = null, label, className = '',
}) => {
  const ref = useRef(null);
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
    // (once a frame at most, however fast a drag changes the day)
    const frame = requestAnimationFrame(() => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
      if (canvas.width !== px) {
        canvas.width = px;
        canvas.height = px;
      }
      const img = ctx.createImageData(px, px);
      drawMoon(img.data, px, {
        tex: map, phase, north, lit, l, b,
      });
      ctx.putImageData(img, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [size, map, phase, north, lit, l, b]);

  return (
    <canvas
      ref={ref}
      className={`moon-disc ${className}`}
      style={{ width: size, height: size }}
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
};

export default MoonDisc;
