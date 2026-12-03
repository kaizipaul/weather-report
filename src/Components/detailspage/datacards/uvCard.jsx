import React from 'react';
import PropTypes from 'prop-types';
import { Sun } from 'lucide-react';
import StatCard from './genericCard';
import { uvAt, uvLevel } from './instruments';
import './instruments.css';

// UV index on a 0-11+ bar, coloured from low to extreme.
const UvCard = ({ uv, peak = null }) => {
  const level = uvLevel(uv);
  let note = `${level} for the rest of the day.`;
  if (peak && Math.round(peak.uv) > Math.round(uv)) {
    note = `Peaks at ${Math.round(peak.uv)} (${uvLevel(peak.uv).toLowerCase()}) around ${peak.time}.`;
  }
  return (
    <StatCard
      icon={Sun}
      title="UV index"
      className="uv-card"
      value={Math.round(uv)}
      sub={level}
      note={note}
    >
      <div className="uv-bar" role="img" aria-label={`UV index ${Math.round(uv)}, ${level.toLowerCase()}`}>
        <span className="uv-dot" style={{ '--at': uvAt(uv) }} />
      </div>
    </StatCard>
  );
};

UvCard.propTypes = {
  uv: PropTypes.number.isRequired,
  peak: PropTypes.shape({ uv: PropTypes.number, time: PropTypes.string }),
};

export default UvCard;
