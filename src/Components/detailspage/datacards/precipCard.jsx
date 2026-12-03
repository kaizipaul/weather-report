import React from 'react';
import PropTypes from 'prop-types';
import { Droplet } from 'lucide-react';
import StatCard from './genericCard';
import { gaugeMax } from './instruments';
import './instruments.css';

// A graduated rain gauge. Water fills to today's rain so far; a dashed
// line marks the day's forecast total when more is on the way.
const TOP = 16; // inner top of the cylinder (y)
const BASE = 100; // inner floor (y)
const yOf = (mm, max) => BASE - (Math.min(mm, max) / max) * (BASE - TOP);
const fmt = (mm) => (mm < 10 ? mm.toFixed(1) : String(Math.round(mm)));

const RainGauge = ({ soFar, total = null }) => {
  const max = gaugeMax(soFar, total);
  const minor = max / 10;
  const water = yOf(soFar, max);
  const showTotal = total !== null && total - soFar >= 0.05;
  return (
    <svg className="gauge" viewBox="0 0 64 112" aria-hidden="true">
      {/* water, with a slight meniscus */}
      {soFar > 0 && (
        <path
          className="gauge-water"
          d={`M 15 ${water} Q 30 ${water + 2.5} 45 ${water} L 45 ${BASE} L 15 ${BASE} Z`}
        />
      )}
      {showTotal && (
        <line className="gauge-expected" x1="15" x2="45" y1={yOf(total, max)} y2={yOf(total, max)} />
      )}
      {/* graduations: 10 steps, labelled at half and full */}
      {Array.from({ length: 11 }, (_, i) => {
        const y = yOf(i * minor, max);
        const major = i % 5 === 0;
        return (
          <g key={i}>
            <line className={`gauge-tick${major ? ' is-major' : ''}`} x1={major ? 35 : 39} x2="45" y1={y} y2={y} />
            {major && i > 0 && (
              <text className="gauge-label" x="49" y={y}>{fmt(i * minor)}</text>
            )}
          </g>
        );
      })}
      {/* the glass: lip with a pouring spout, straight walls, a foot */}
      <path className="gauge-glass" d={`M 11 ${TOP - 6} Q 13 ${TOP - 4} 15 ${TOP - 3} L 15 ${BASE + 2} Q 15 ${BASE + 4} 17 ${BASE + 4} L 43 ${BASE + 4} Q 45 ${BASE + 4} 45 ${BASE + 2} L 45 ${TOP - 4} L 47 ${TOP - 6}`} />
      <rect className="gauge-foot" x="9" y={BASE + 4} width="42" height="4" rx="2" />
    </svg>
  );
};

RainGauge.propTypes = { soFar: PropTypes.number.isRequired, total: PropTypes.number };

const PrecipCard = ({ lastHour, soFar, total = null }) => {
  const more = total !== null ? Math.max(0, total - soFar) : 0;
  let note = `${fmt(lastHour)} mm in the last hour`;
  if (more >= 0.05) note += ` · ${fmt(more)} mm more expected`;
  if (soFar === 0 && more < 0.05) note = 'No rain so far today';
  return (
    <StatCard icon={Droplet} title="Precipitation" className="precip-card">
      <div className="instrument-layout">
        <div className="instrument-text">
          <span className="stat-value">
            {fmt(soFar)}
            <span className="stat-suffix">mm</span>
          </span>
          <span className="instrument-caption">Today so far</span>
          <p className="stat-note">{note}</p>
        </div>
        <div role="img" aria-label={`Rain gauge: ${fmt(soFar)} millimetres so far today${more >= 0.05 ? `, ${fmt(total)} expected in total` : ''}`}>
          <RainGauge soFar={soFar} total={total} />
        </div>
      </div>
    </StatCard>
  );
};

PrecipCard.propTypes = {
  lastHour: PropTypes.number.isRequired,
  soFar: PropTypes.number.isRequired,
  total: PropTypes.number,
};

export default PrecipCard;
