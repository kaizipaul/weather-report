import React from 'react';
import PropTypes from 'prop-types';
import { Separator } from '@ui-sdk/react/separator';
import { Wind } from 'lucide-react';
import StatCard from './genericCard';
import { beaufort, directionWords } from './windInfo';
import './instruments.css';

const Reading = ({ value, unit = '', label }) => (
  <div className="wind-reading">
    <span className="stat-value">{value}</span>
    <span className="stat-unit">
      {unit}
      <span className="stat-label">{label}</span>
    </span>
  </div>
);

Reading.propTypes = {
  value: PropTypes.node.isRequired,
  unit: PropTypes.string,
  label: PropTypes.string.isRequired,
};

const R = 56; // dial radius in the SVG's units
const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);
const CARDINALS = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];

// The dial: ticks every 5°, longer every 30°, and N/E/S/W. The arrow runs
// through the middle the way the wind blows, its tail on the side the wind
// comes from (WeatherAPI's degree), its head downwind.
const Compass = ({ degree, direction, calm }) => (
  <div className="compass">
    <svg viewBox="-60 -60 120 120" aria-hidden="true">
      <circle className="compass-face" r={R} />
      {TICKS.filter((d) => d % 90).map((d) => (
        <line
          key={d}
          className={d % 30 ? 'compass-tick' : 'compass-tick is-major'}
          y1={-R + 3}
          y2={-R + (d % 30 ? 6 : 9)}
          transform={`rotate(${d})`}
        />
      ))}
      {CARDINALS.map(([letter, d]) => {
        const rad = (d * Math.PI) / 180;
        return (
          <text
            key={letter}
            className={`compass-letter${letter === 'N' ? ' is-north' : ''}`}
            x={Math.sin(rad) * (R - 9)}
            y={-Math.cos(rad) * (R - 9)}
          >
            {letter}
          </text>
        );
      })}
      {!calm && (
        <g className="compass-arrow" style={{ transform: `rotate(${degree}deg)` }}>
          <circle className="arrow-tail" cy={-40} r={3} />
          <line className="arrow-shaft" y1={-37} y2={-19} />
          <line className="arrow-shaft" y1={19} y2={33} />
          <path className="arrow-head" d="M -6 31 L 0 42 L 6 31 Z" />
        </g>
      )}
    </svg>
    <span className="compass-label">
      <strong>{calm ? 'Calm' : direction}</strong>
      {!calm && <span>{`${degree}°`}</span>}
    </span>
  </div>
);

Compass.propTypes = {
  degree: PropTypes.number.isRequired,
  direction: PropTypes.string.isRequired,
  calm: PropTypes.bool.isRequired,
};

const WindSpeedCard = ({
  speed, gusts, degree, direction,
}) => {
  const { force, name } = beaufort(speed);
  const calm = force === 0;
  const from = directionWords(direction);
  return (
    <StatCard icon={Wind} title="Wind" className="span-2 wind-card">
      <div className="wind-layout">
        <div className="wind-readings">
          <Reading value={Math.round(speed)} unit="km/h" label="Wind" />
          <Separator className="h-sep" />
          <Reading value={Math.round(gusts)} unit="km/h" label="Gusts" />
          <p className="stat-note wind-note">
            {calm ? 'Calm' : `${name} from the ${from}`}
            <span className="wind-force">{`Force ${force}`}</span>
          </p>
        </div>
        <div
          role="img"
          aria-label={calm ? 'Calm, no wind direction' : `Wind from the ${from}, ${degree} degrees`}
        >
          <Compass degree={degree} direction={direction} calm={calm} />
        </div>
      </div>
    </StatCard>
  );
};

WindSpeedCard.propTypes = {
  speed: PropTypes.number.isRequired,
  gusts: PropTypes.number.isRequired,
  degree: PropTypes.number.isRequired,
  direction: PropTypes.string.isRequired,
};

export default WindSpeedCard;
