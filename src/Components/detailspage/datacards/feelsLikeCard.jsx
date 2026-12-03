import React from 'react';
import PropTypes from 'prop-types';
import { Thermometer } from 'lucide-react';
import StatCard from './genericCard';
import Odometer from '../../odometer/odometer';
import { feelsReason, thermoRange } from './instruments';
import './instruments.css';

const TUBE_TOP = 10;
const TUBE_BOTTOM = 90;

// A thermometer reading the actual temperature, with a bracket beside the
// column reaching to where it feels like, blue when colder, amber when warmer.
const ThermometerDial = ({ actual, feels }) => {
  const [lo, hi] = thermoRange(actual, feels);
  const yOf = (t) => TUBE_BOTTOM - ((t - lo) / (hi - lo)) * (TUBE_BOTTOM - TUBE_TOP);
  const step = hi - lo > 30 ? 2 : 1;
  const ya = yOf(actual);
  const yf = yOf(feels);
  const gap = Math.abs(ya - yf) >= 1.5;
  const tone = feels < actual ? 'cooler' : 'warmer';
  const ticks = [];
  for (let t = lo; t <= hi; t += step) ticks.push(t);

  return (
    <svg className="thermo" viewBox="0 0 76 116" aria-hidden="true">
      {ticks.map((t) => {
        const major = t % 5 === 0;
        return (
          <g key={t}>
            <line className={`thermo-tick${major ? ' is-major' : ''}`} x1={major ? 15 : 18} x2="21" y1={yOf(t)} y2={yOf(t)} />
            {major && <text className="thermo-label" x="12" y={yOf(t)}>{t}</text>}
          </g>
        );
      })}
      {/* glass */}
      <rect className="thermo-glass" x="24" y={TUBE_TOP - 6} width="12" height={TUBE_BOTTOM - TUBE_TOP + 14} rx="6" />
      <circle className="thermo-glass" cx="30" cy="101" r="10" />
      {/* mercury: the actual temperature */}
      <rect className="thermo-mercury" x="27" y={ya} width="6" height={101 - ya} rx="3" />
      <circle className="thermo-mercury" cx="30" cy="101" r="7" />
      <line className="thermo-level" x1="24" x2="36" y1={ya} y2={ya} />
      {/* feels like: a bracket from the actual level to the felt level */}
      {gap && (
        <path className={`thermo-gap is-${tone}`} d={`M 39 ${ya} H 42 V ${yf} H 39`} />
      )}
      <path
        className={`thermo-feels is-${gap ? tone : 'same'}`}
        d={`M 42 ${yf} l 5 -3.5 v 7 Z`}
      />
      <text className="thermo-feels-label" x="50" y={yf}>{`${Math.round(feels)}°`}</text>
    </svg>
  );
};

ThermometerDial.propTypes = {
  actual: PropTypes.number.isRequired,
  feels: PropTypes.number.isRequired,
};

const FeelsLikeCard = ({ actual, feels }) => (
  <StatCard icon={Thermometer} title="Feels like" className="feels-card">
    <div className="instrument-layout">
      <div className="instrument-text">
        <span className="stat-value"><Odometer value={Math.round(feels)} suffix="°" /></span>
        <span className="instrument-caption">{`Actual ${Math.round(actual)}°`}</span>
        <p className="stat-note">{feelsReason(actual, feels)}</p>
      </div>
      <div role="img" aria-label={`Thermometer at ${Math.round(actual)} degrees, feels like ${Math.round(feels)} degrees`}>
        <ThermometerDial actual={actual} feels={feels} />
      </div>
    </div>
  </StatCard>
);

FeelsLikeCard.propTypes = {
  actual: PropTypes.number.isRequired,
  feels: PropTypes.number.isRequired,
};

export default FeelsLikeCard;
