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

const VisibilityCard = ({ km }) => {
  const { label, tone } = visibilityOf(km);
  return (
    <StatCard
      icon={Eye}
      title="Visibility"
      className="visibility-card"
      value={(
        <>
          {km}
          <span className="stat-suffix">km</span>
        </>
      )}
      sub={label}
      subTone={tone}
      note={km >= 10 ? 'You can see for 10 km or more.' : `You can see about ${km} km.`}
    >
      <div className="vis-scale" aria-hidden="true">
        <div className="vis-bands">
          {BANDS.map(([name, from, to, bandTone]) => (
            <span
              key={name}
              className="vis-band"
              data-tone={bandTone}
              data-active={name === label || (name === 'Clear' && label === 'Fair') || undefined}
              style={{ '--from': visibilityAt(from), '--to': visibilityAt(to) }}
              title={name}
            />
          ))}
          <span className="vis-marker" style={{ '--at': Math.min(0.99, Math.max(0.01, visibilityAt(km))) }} />
        </div>
        <div className="vis-ends">
          <span>100 m</span>
          <span>10 km</span>
        </div>
      </div>
    </StatCard>
  );
};

VisibilityCard.propTypes = { km: PropTypes.number.isRequired };

export default VisibilityCard;
