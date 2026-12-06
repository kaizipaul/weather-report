import React from 'react';
import PropTypes from 'prop-types';
import { Wind } from 'lucide-react';
import StatCard from './genericCard';
import { beaufort, directionWords } from './windInfo';
import './instruments.css';

const R = 56; // dial radius in the SVG's units
const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);
const CARDINALS = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];

// The dial: ticks every 5°, longer every 30°, and N/E/S/W. The arrow runs
// through the middle the way the wind blows, its tail on the side the wind
// comes from (WeatherAPI's degree), its head downwind.
const Compass = ({
  degree, speed, calm, direction, reading,
}) => (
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
          {/* one shaft right through the middle, under the frosted disc;
              a triangle at the tail, pointing the way the wind blows */}
          {/* mirror images about the centre: same size, same distance out */}
          <line className="arrow-shaft" y1={-33} y2={33} />
          <path className="arrow-tail" d="M -6 -45 L 6 -45 L 0 -33 Z" />
          <path className="arrow-head" d="M -6 33 L 0 45 L 6 33 Z" />
        </g>
      )}
    </svg>
    {/* the middle names the speed, or, when the tile already leads with
        the speed, where the wind comes from, on a frosted disc that the
        arrow runs under */}
    {reading ? (
      <span className="compass-label is-direction">
        {calm ? <strong>Calm</strong> : (
          <>
            <span>from</span>
            {/* the longer the bearing, the smaller it's set, to stay on the disc */}
            <strong style={{ '--chars': `${Math.round(degree)}°${direction}`.length }}>
              {`${Math.round(degree)}°${direction}`}
            </strong>
          </>
        )}
      </span>
    ) : (
      <span className="compass-label">
        <strong>{Math.round(speed)}</strong>
        <span>km/h</span>
      </span>
    )}
  </div>
);

Compass.propTypes = {
  degree: PropTypes.number.isRequired,
  speed: PropTypes.number.isRequired,
  calm: PropTypes.bool.isRequired,
  direction: PropTypes.string.isRequired,
  reading: PropTypes.bool.isRequired,
};

// `reading` lays the tile out like its neighbours on a big screen: the speed
// as the tile's reading, the breeze under it, and the dial beside them.
const WindSpeedCard = ({
  speed, gusts, degree, direction, reading = false,
}) => {
  const { force, name } = beaufort(speed);
  const calm = force === 0;
  const from = directionWords(direction);
  const breeze = calm ? 'Calm' : `${name} from the ${direction}`;
  return (
    <StatCard
      icon={Wind}
      title="Wind"
      className="wind-card"
      value={reading ? (
        <>
          {Math.round(speed)}
          <span className="stat-suffix">km/h</span>
        </>
      ) : null}
      sub={reading ? name : null}
      aside={reading}
      note={reading
        ? `Gusts up to ${Math.round(gusts)}\u00a0km/h`
        : `${breeze} · gusts ${Math.round(gusts)} km/h`}
    >
      <div
        className="compass-wrap"
        role="img"
        aria-label={calm ? 'Calm, no wind direction' : `Wind ${Math.round(speed)} km/h from the ${from}, ${degree} degrees, force ${force}`}
      >
        <Compass
          degree={degree}
          speed={speed}
          calm={calm}
          direction={direction}
          reading={reading}
        />
      </div>
    </StatCard>
  );
};

WindSpeedCard.propTypes = {
  speed: PropTypes.number.isRequired,
  gusts: PropTypes.number.isRequired,
  degree: PropTypes.number.isRequired,
  direction: PropTypes.string.isRequired,
  reading: PropTypes.bool,
};

export default WindSpeedCard;
