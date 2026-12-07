import React from 'react';
import PropTypes from 'prop-types';
import './odometer.css';

const FACES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

// A number whose digits roll to a new value on a wheel, like an odometer.
// Inspired by Rare UI's animated counter; CSS transitions only, and
// prefers-reduced-motion turns the roll into an instant swap.
// arrive: on mount the digits roll in from a dash (the details' loading
// placeholder) rather than standing still.
const Odometer = ({
  value, suffix = null, className = '', arrive = false,
}) => {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const text = String(Math.abs(rounded));
  // keyed by place from the right, so gaining a digit adds a column instead of remounting
  const cells = text.split('').map((char, i) => ({ place: text.length - i, digit: Number(char) }));

  return (
    <span className={`odometer${arrive ? ' odometer-arrive' : ''} ${className}`}>
      <span className="sr-only">{`${rounded}${typeof suffix === 'string' ? suffix : ''}`}</span>
      <span className="odometer-track" aria-hidden="true">
        {rounded < 0 && <span className="odometer-mark">−</span>}
        {cells.map(({ place, digit }) => (
          <span key={place} className="odometer-digit">
            <span className="odometer-sizer">0</span>
            <span
              className="odometer-wheel"
              style={{ '--digit': digit }}
            >
              {arrive && <span className="odometer-dash" />}
              {FACES.map((face) => <span key={face}>{face}</span>)}
            </span>
          </span>
        ))}
        {suffix !== null && <span className="odometer-mark">{suffix}</span>}
      </span>
    </span>
  );
};

Odometer.propTypes = {
  value: PropTypes.number.isRequired,
  suffix: PropTypes.node,
  className: PropTypes.string,
  arrive: PropTypes.bool,
};

export default Odometer;
