import React from 'react';
import PropTypes from 'prop-types';
import { Eye } from 'lucide-react';
import StatCard from './genericCard';
import { visibilityAt, visibilityOf } from './instruments';
import './instruments.css';

// Bands on a log scale from 100 m to 10 km, so fog and mist get room.
const BANDS = [
  ['Fog', 0.1, 1, 'harsh'],
  ['Mist', 1, 2, 'humid'],
  ['Haze', 2, 5, 'humid'],
  ['Clear', 5, 10, 'ok'],
];
const MARKS = [0.1, 1, 2, 5, 10];

const VisibilityCard = ({ km }) => {
  const { label, tone } = visibilityOf(km);
  return (
    <StatCard icon={Eye} title="Visibility" className="visibility-card">
      <div className="visibility-layout">
        <div className="instrument-text">
          <span className="stat-value">
            {km}
            <span className="stat-suffix">km</span>
            <span className="tone-tag" data-tone={tone}>{label}</span>
          </span>
          <p className="stat-note">
            {km >= 10 ? 'You can see for 10 km or more.' : `You can see about ${km} km.`}
          </p>
        </div>
        <div className="vis-scale" aria-hidden="true">
          <div className="vis-bands">
            {BANDS.map(([name, from, to, bandTone]) => (
              <span
                key={name}
                className="vis-band"
                data-tone={bandTone}
                data-active={name === label || (name === 'Clear' && label === 'Fair') || undefined}
                style={{ '--from': visibilityAt(from), '--to': visibilityAt(to) }}
              >
                {name}
              </span>
            ))}
            <span className="vis-marker" style={{ '--at': Math.min(0.99, Math.max(0.01, visibilityAt(km))) }} />
          </div>
          <div className="vis-marks">
            {MARKS.map((m) => (
              <span key={m} style={{ '--at': visibilityAt(m) }}>{m < 1 ? `${m * 1000} m` : `${m} km`}</span>
            ))}
          </div>
        </div>
      </div>
    </StatCard>
  );
};

VisibilityCard.propTypes = { km: PropTypes.number.isRequired };

export default VisibilityCard;
