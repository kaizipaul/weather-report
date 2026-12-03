import React, {
  useEffect, useMemo, useRef, useState,
} from 'react';
import PropTypes from 'prop-types';
import { Ascii } from 'ascii.rest/react';
import { skyFor } from './asciiSky';

// One character cell in CSS px: the font is 10px monospace (about 0.6em
// wide) on a 12px line, so a cell is twice as tall as it is wide.
const CELL_W = 6;
const CELL_H = 12;

// An animated ascii sky behind a city card, sized to the card in whole
// characters and kept off the card's bottom row of text.
const AsciiWash = ({ code, isDay = true, seed = 1 }) => {
  const ref = useRef(null);
  const [grid, setGrid] = useState(null);

  useEffect(() => {
    const el = ref.current;
    const card = el?.parentElement;
    if (!card || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const { width, height } = card.getBoundingClientRect();
      const row = card.querySelector('.city-card-bottom');
      const cols = Math.floor(width / CELL_W);
      const rows = Math.ceil(height / CELL_H);
      const bottom = row ? Math.floor(row.offsetTop / CELL_H) : rows - 3;
      if (!cols || !rows) return;
      setGrid((g) => (g && g.cols === cols && g.rows === rows && g.bottom === bottom
        ? g : { cols, rows, bottom }));
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(card);
    return () => resize.disconnect();
  }, []);

  // ids can be strings: fold them into a small number for the sky's seed
  const n = Number.isFinite(Number(seed)) ? Math.abs(Number(seed)) % 997
    : [...String(seed)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7);
  const piece = useMemo(() => (grid ? skyFor({
    code, isDay, seed: n, ...grid,
  }) : null), [code, isDay, n, grid]);

  // ascii.rest pauses off-screen with IntersectionObserver (missing in jsdom)
  const canPlay = typeof IntersectionObserver !== 'undefined';
  return (
    <div ref={ref} className="ascii-wash" aria-hidden="true">
      {piece && canPlay && <Ascii piece={piece} mono label="" options={{ fps: 10 }} />}
    </div>
  );
};

AsciiWash.propTypes = {
  code: PropTypes.number.isRequired,
  isDay: PropTypes.bool,
  seed: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
};

export default AsciiWash;
