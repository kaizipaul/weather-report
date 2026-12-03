import React from 'react';
import PropTypes from 'prop-types';
import {
  ArrowDown, ArrowUp, Gauge, Minus,
} from 'lucide-react';
import StatCard from './genericCard';
import { pressureAt, PRESSURE_STANDARD } from './instruments';
import './instruments.css';

const SWEEP = 240; // degrees of dial, open at the bottom
const TICKS = 49;
const angleAt = (f) => -SWEEP / 2 + f * SWEEP;
const ARROWS = { rising: ArrowUp, falling: ArrowDown, steady: Minus };

// A dial of ticks from low to high. Ticks between standard pressure and the
// reading are lit, brightest next to the reading, so the swing reads at a glance.
const PressureCard = ({ pressure, trend = null }) => {
  const at = pressureAt(pressure);
  const std = pressureAt(PRESSURE_STANDARD);
  const [from, to] = at < std ? [at, std] : [std, at];
  const Arrow = ARROWS[trend?.direction] || null;
  let note = '';
  if (trend) {
    const change = `${trend.change > 0 ? '+' : ''}${trend.change} hPa`;
    const window = trend.ahead ? 'next 3h' : 'last 3h';
    note = trend.direction === 'steady'
      ? `Steady over the ${window}`
      : `${trend.direction === 'rising' ? 'Rising' : 'Falling'} ${change} over the ${window}`;
  }
  const value = Math.round(pressure).toLocaleString();

  return (
    <StatCard icon={Gauge} title="Pressure" className="pressure-card">
      <div
        className="pressure-dial"
        role="img"
        aria-label={`Pressure ${value} hectopascals${note ? `, ${note.toLowerCase()}` : ''}`}
      >
        <svg viewBox="-60 -60 120 104" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, i) => {
            const f = i / (TICKS - 1);
            const lit = f >= from - 0.001 && f <= to + 0.001;
            // fade the lit trail away from the reading
            const away = Math.abs(f - at) / Math.max(0.05, to - from);
            const strength = lit ? 1 - Math.min(1, away) * 0.7 : 0;
            return (
              <line
                // eslint-disable-next-line react/no-array-index-key
                key={i}
                className={lit ? 'dial-tick is-lit' : 'dial-tick'}
                style={lit ? { opacity: strength, '--i': Math.round(Math.abs(f - std) * (TICKS - 1)) } : undefined}
                y1={-52}
                y2={-43}
                transform={`rotate(${angleAt(f)})`}
              />
            );
          })}
          <line className="dial-marker" y1={-56} y2={-39} style={{ transform: `rotate(${angleAt(at)}deg)` }} />
        </svg>
        <div className="dial-readout">
          {Arrow && <Arrow aria-hidden="true" className="dial-trend" />}
          <span className="dial-value">{value}</span>
          <span className="dial-unit">hPa</span>
        </div>
      </div>
      <div className="dial-ends" aria-hidden="true">
        <span>Low</span>
        <span>High</span>
      </div>
      {note && <p className="stat-note dial-note">{note}</p>}
    </StatCard>
  );
};

PressureCard.propTypes = {
  pressure: PropTypes.number.isRequired,
  trend: PropTypes.shape({
    change: PropTypes.number,
    direction: PropTypes.oneOf(['rising', 'falling', 'steady']),
    ahead: PropTypes.bool,
  }),
};

export default PressureCard;
