import React from 'react';
import PropTypes from 'prop-types';
import { Separator } from '@ui-sdk/react/separator';
import { PiWind } from 'react-icons/pi';
import StatCard from './genericCard';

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

const WindSpeedCard = ({
  speed, gusts, degree, direction,
}) => (
  <StatCard icon={PiWind} title="Wind" className="span-2 wind-card">
    <div className="wind-layout">
      <div className="wind-readings">
        <Reading value={Math.round(speed)} unit="km/h" label="Wind" />
        <Separator className="h-sep" />
        <Reading value={Math.round(gusts)} unit="km/h" label="Gusts" />
      </div>
      <div className="compass" aria-label={`Wind from ${direction}, ${degree} degrees`}>
        <span
          className="compass-needle"
          style={{ transform: `rotate(${degree}deg)` }}
          aria-hidden="true"
        />
        <span className="compass-label">
          <strong>{direction}</strong>
          <span>
            {degree}
            °
          </span>
        </span>
      </div>
    </div>
  </StatCard>
);

WindSpeedCard.propTypes = {
  speed: PropTypes.number.isRequired,
  gusts: PropTypes.number.isRequired,
  degree: PropTypes.number.isRequired,
  direction: PropTypes.string.isRequired,
};

export default WindSpeedCard;
