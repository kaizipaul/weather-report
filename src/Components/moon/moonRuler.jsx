import React, { useRef, useState } from 'react';
import PropTypes from 'prop-types';

// Days in the Moon drawer: a tape that slides under a still needle, as the
// full-screen ruler does for hours (fullscreen/fsRuler.jsx). A silver
// thread along the bottom shows how much moon each night has; small moons
// mark the new, the quarters and the full.
export const PX_DAY = 28;
export const SPAN = 14;

const clamp = (v) => Math.max(-SPAN, Math.min(SPAN, v));

const MoonRuler = ({
  value, onChange, days, marks, valueText, onDragChange = null,
}) => {
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);

  const down = (e) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, from: value, moved: 0 };
    setDragging(true);
    onDragChange?.(true);
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    d.moved = Math.max(d.moved, Math.abs(e.clientX - d.x));
    onChange(clamp(d.from - (e.clientX - d.x) / PX_DAY));
  };
  // let go: settle on the nearest day; a tap goes to the day tapped
  const up = (e) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    onDragChange?.(false);
    if (d.moved < 4 && e.type === 'pointerup') {
      const box = e.currentTarget.getBoundingClientRect();
      onChange(clamp(Math.round(d.from + (e.clientX - box.left - box.width / 2) / PX_DAY)));
    } else {
      onChange(clamp(Math.round(value)));
    }
  };

  return (
    <div
      className="moon-ruler"
      // (the sheet leaves this drag to the tape)
      data-drawer-no-drag=""
      data-dragging={dragging || undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {/* for keys and screen readers; the tape takes the pointer */}
      <input
        className="moon-ruler-keys"
        type="range"
        min={-SPAN}
        max={SPAN}
        step={1}
        value={Math.round(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Day"
        aria-valuetext={valueText}
      />
      <span className="moon-ruler-tape" aria-hidden="true">
        <span className="moon-ruler-strip" style={{ '--at': value * PX_DAY }}>
          {days.map((d, i) => {
            const left = (i - SPAN) * PX_DAY;
            return (
              <React.Fragment key={d.key}>
                <i className="moon-ruler-thread" style={{ left, opacity: 0.08 + 0.9 * d.lit }} />
                <i className="moon-ruler-tick" data-major={d.major || undefined} style={{ left }} />
                {d.label && (
                  <span className="moon-ruler-label" data-bold={d.major || undefined} style={{ left }}>
                    {d.label}
                  </span>
                )}
              </React.Fragment>
            );
          })}
          {marks.map((m) => (
            <span
              key={m.at}
              className="moon-ruler-phase"
              data-quarter={m.quarter}
              style={{ left: m.at * PX_DAY }}
            />
          ))}
        </span>
      </span>
      <span className="moon-ruler-needle" aria-hidden="true" />
    </div>
  );
};

MoonRuler.propTypes = {
  // days from today, fractional while dragged
  value: PropTypes.number.isRequired,
  onChange: PropTypes.func.isRequired,
  days: PropTypes.arrayOf(PropTypes.shape({
    key: PropTypes.string,
    label: PropTypes.string,
    major: PropTypes.bool,
    lit: PropTypes.number,
  })).isRequired,
  // where the phase turns a quarter (days from today) and which (0 new,
  // 1 first quarter, 2 full, 3 last quarter)
  marks: PropTypes.arrayOf(PropTypes.shape({
    at: PropTypes.number,
    quarter: PropTypes.number,
  })).isRequired,
  valueText: PropTypes.string.isRequired,
  // told when a drag starts and ends
  onDragChange: PropTypes.func,
};

export default MoonRuler;
