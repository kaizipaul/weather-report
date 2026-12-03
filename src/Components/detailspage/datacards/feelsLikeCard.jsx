import React, { useId } from 'react';
import PropTypes from 'prop-types';
import { Thermometer } from 'lucide-react';
import StatCard from './genericCard';
import Odometer from '../../odometer/odometer';
import {
  feelsReason, focusRange, loupeScale, spreadLabels, tubeRange,
} from './instruments';
import './instruments.css';

// Tube geometry, in the SVG's units
const CX = 60; // tube centre
const TOP = 8;
const BOTTOM = 150;
const THIN = 4; // tube half-width outside the lens
const WIDE = 8; // magnified half-width inside the lens
const LABEL_GAP = 10;

// A tall thermometer over the whole scale, with a lens magnifying today's
// range. Inside the lens: today's low and high on the right, the actual
// temperature and how it feels on the left, the gap between them hatched.
const Loupe = ({
  actual, feels, low = null, high = null,
}) => {
  const id = useId().replace(/:/g, '');
  const win = focusRange({
    actual, feels, low: low ?? actual, high: high ?? actual,
  });
  const tube = tubeRange(win);
  const at = loupeScale(tube, win);
  const y = (t) => BOTTOM - at(t) * (BOTTOM - TOP);
  const [lensBottom, lensTop] = [y(win[0]), y(win[1])];
  const tone = Math.round(feels) < Math.round(actual) ? 'cooler' : 'warmer';
  const differs = Math.round(feels) !== Math.round(actual);

  const ya = y(actual);
  const yf = y(feels);
  const [la, lf] = spreadLabels([ya, yf], LABEL_GAP);
  const right = [low, high].filter((t) => t !== null);
  const rightYs = spreadLabels(right.map(y), LABEL_GAP);

  const outerTicks = [];
  for (let t = tube[0]; t <= tube[1]; t += 5) if (t < win[0] || t > win[1]) outerTicks.push(t);
  const innerTicks = [];
  for (let t = win[0]; t <= win[1]; t += 1) innerTicks.push(t);

  return (
    <svg className="loupe" viewBox="-14 0 148 158" aria-hidden="true">
      <defs>
        <pattern id={`${id}-hatch`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line className={`loupe-hatch is-${tone}`} x1="0" y1="0" x2="0" y2="3" />
        </pattern>
        <clipPath id={`${id}-lens`}>
          <rect x={CX - WIDE} y={lensTop} width={WIDE * 2} height={lensBottom - lensTop} />
        </clipPath>
      </defs>

      {/* the full tube, thin, with a 5° scale and its ends labelled */}
      <rect className="loupe-tube" x={CX - THIN} y={TOP - 3} width={THIN * 2} height={BOTTOM - TOP + 6} rx={THIN} />
      <rect className="loupe-mercury" x={CX - 1.5} y={ya} width="3" height={BOTTOM - ya + 2} rx="1.5" />
      {outerTicks.map((t) => (
        <line key={t} className="loupe-tick" x1={CX - THIN - 4} x2={CX - THIN - 1} y1={y(t)} y2={y(t)} />
      ))}
      <text className="loupe-end" x={CX + THIN + 3} y={y(tube[1])}>{`${tube[1]}°`}</text>
      <text className="loupe-end" x={CX + THIN + 3} y={y(tube[0])}>{`${tube[0]}°`}</text>

      {/* the lens over today's range */}
      <rect className="loupe-lens" x={CX - 22} y={lensTop - 5} width="44" height={lensBottom - lensTop + 10} rx="9" />
      <rect className="loupe-tube is-magnified" x={CX - WIDE} y={lensTop} width={WIDE * 2} height={lensBottom - lensTop} />
      {innerTicks.map((t) => (
        <line key={t} className="loupe-tick is-fine" x1={CX - WIDE} x2={CX - WIDE + (t % 5 ? 3 : 5)} y1={y(t)} y2={y(t)} />
      ))}
      <g clipPath={`url(#${id}-lens)`}>
        <rect className="loupe-mercury is-magnified" x={CX - 2.5} y={ya} width="5" height={lensBottom - ya + 1} />
        {differs && (
          <rect x={CX - WIDE} y={Math.min(ya, yf)} width={WIDE * 2} height={Math.abs(ya - yf)} fill={`url(#${id}-hatch)`} className={`loupe-gap is-${tone}`} />
        )}
      </g>

      {/* marks: actual and feels on the left, low and high on the right */}
      <line className="loupe-mark is-actual" x1={CX - WIDE - 6} x2={CX + WIDE} y1={ya} y2={ya} />
      <text className="loupe-label is-left is-actual" x={CX - 26} y={la}>{`Now ${Math.round(actual)}°`}</text>
      {differs && (
        <>
          <line className={`loupe-mark is-${tone}`} x1={CX - WIDE - 6} x2={CX + WIDE} y1={yf} y2={yf} />
          <text className={`loupe-label is-left is-${tone}`} x={CX - 26} y={lf}>{`Feels ${Math.round(feels)}°`}</text>
        </>
      )}
      {right.map((t, i) => (
        <g key={t === low ? 'low' : 'high'}>
          <line className="loupe-mark is-range" x1={CX - WIDE} x2={CX + WIDE + 6} y1={y(t)} y2={y(t)} />
          <text className="loupe-label" x={CX + 26} y={rightYs[i]}>
            {`${t === low && i === 0 ? 'L' : 'H'} ${Math.round(t)}°`}
          </text>
        </g>
      ))}
    </svg>
  );
};

Loupe.propTypes = {
  actual: PropTypes.number.isRequired,
  feels: PropTypes.number.isRequired,
  low: PropTypes.number,
  high: PropTypes.number,
};

const FeelsLikeCard = ({
  actual, feels, low = null, high = null,
}) => (
  <StatCard icon={Thermometer} title="Feels like" className="feels-card">
    <div className="instrument-layout">
      <div className="instrument-text">
        <span className="stat-value"><Odometer value={Math.round(feels)} suffix="°" /></span>
        <span className="instrument-caption">{`Actual ${Math.round(actual)}°`}</span>
        <p className="stat-note">{feelsReason(actual, feels)}</p>
      </div>
      <div
        role="img"
        aria-label={`Thermometer at ${Math.round(actual)} degrees, feels like ${Math.round(feels)} degrees${low !== null ? `, today ${Math.round(low)} to ${Math.round(high)}` : ''}`}
      >
        <Loupe actual={actual} feels={feels} low={low} high={high} />
      </div>
    </div>
  </StatCard>
);

FeelsLikeCard.propTypes = {
  actual: PropTypes.number.isRequired,
  feels: PropTypes.number.isRequired,
  low: PropTypes.number,
  high: PropTypes.number,
};

export default FeelsLikeCard;
