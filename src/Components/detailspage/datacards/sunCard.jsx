import React, { useId } from 'react';
import PropTypes from 'prop-types';
import { Sunrise, Sunset } from 'lucide-react';
import StatCard from './genericCard';
import useNow from '../../../hooks/useNow';
import {
  DAY, formatMinutes, formatSpan, sunPath, toMinutes,
} from './sunPath';

const W = 440;
const H = 100;
const PAD = 10; // room for the sun's glow at the top and bottom
const yOf = (h) => H / 2 - h * (H / 2 - PAD);
const xOf = (t) => (t / DAY) * W;

// The day as a wave: bright above the horizon, faint below it, solid up to
// now and lighter after. The dot is the sun at the city's local time,
// gliding forward from the clock reading taken when the data was fetched.
const SunCard = ({
  sunrise, sunset, localTime = '', fetchedAt = null, sunUp = false,
}) => {
  const id = useId().replace(/:/g, '');
  const clock = useNow(10000);
  const fetchedMinutes = toMinutes(localTime.split(' ').pop());
  const elapsed = fetchedAt ? Math.max(0, clock - fetchedAt) / 60000 : 0;
  const sun = sunPath({
    sunrise, sunset, now: fetchedMinutes + elapsed, sunUp,
  });

  const points = Array.from({ length: 97 }, (_, i) => {
    const t = (i / 96) * DAY;
    return `${xOf(t).toFixed(1)},${yOf(sun.height(t)).toFixed(1)}`;
  }).join(' ');
  const horizonY = yOf(sun.horizon);
  const hasNow = !Number.isNaN(sun.now);
  const nowX = hasNow ? xOf(sun.now) : 0;
  const nowY = hasNow ? yOf(sun.height(sun.now)) : 0;

  const nextIsSet = sun.next?.event === 'sunset';
  let value = sunUp ? 'Up all day' : 'Down all day';
  let note = 'No sunrise or sunset today.';
  if (sun.next) {
    value = formatMinutes(sun.next.time);
    note = `${nextIsSet ? 'Sets' : 'Rises'} in ${formatSpan(sun.next.in)} · ${formatSpan(sun.daylight)} of daylight`;
  }
  const label = sun.polar
    ? `Sun path: ${value.toLowerCase()}.`
    : `Sun path: sunrise ${formatMinutes(sun.rise)}, sunset ${formatMinutes(sun.set)}${hasNow ? `, now ${formatMinutes(sun.now)}, sun ${sun.up ? 'up' : 'down'}` : ''}.`;

  return (
    <StatCard
      icon={nextIsSet ? Sunset : Sunrise}
      title={nextIsSet ? 'Sunset' : 'Sunrise'}
      className="span-2 sun-card"
    >
      <div className="sun-head">
        <span className="stat-value mono">{value}</span>
        <p className="stat-note">{note}</p>
      </div>
      <svg className="sun-path" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <defs>
          <clipPath id={`${id}-sky`}><rect x="0" y="0" width={W} height={horizonY} /></clipPath>
          <clipPath id={`${id}-ground`}><rect x="0" y={horizonY} width={W} height={H - horizonY} /></clipPath>
          <clipPath id={`${id}-past`}><rect x="0" y="0" width={hasNow ? nowX : 0} height={H} /></clipPath>
          <linearGradient id={`${id}-glow`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--wx-sun)" stopOpacity="0.28" />
            <stop offset="1" stopColor="var(--wx-sun)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* daylight so far, washed in under the curve */}
        <g clipPath={`url(#${id}-sky)`}>
          <polygon
            className="sun-fill"
            points={`0,${horizonY} ${points} ${W},${horizonY}`}
            fill={`url(#${id}-glow)`}
            clipPath={`url(#${id}-past)`}
          />
          <polyline className="sun-curve is-day is-ahead" points={points} />
          <polyline className="sun-curve is-day" points={points} clipPath={`url(#${id}-past)`} />
        </g>
        <polyline className="sun-curve is-night" points={points} clipPath={`url(#${id}-ground)`} />
        <line className="sun-horizon" x1="0" x2={W} y1={horizonY} y2={horizonY} />
        {!sun.polar && [sun.rise, sun.set].map((t) => (
          <circle key={t} className="sun-mark" cx={xOf(t)} cy={horizonY} r="2.5" />
        ))}

        {hasNow && (
          <g
            className={`sun-dot ${sun.up ? 'is-up' : 'is-down'}`}
            style={{ transform: `translate(${nowX}px, ${nowY}px)` }}
          >
            <circle className="sun-halo" r="9" />
            <circle className="sun-core" r="4.5" />
          </g>
        )}
      </svg>
      {!sun.polar && (
        <div className="sun-times" aria-hidden="true">
          <span style={{ '--at': sun.rise / DAY }}>
            <Sunrise />
            {formatMinutes(sun.rise)}
          </span>
          <span style={{ '--at': sun.set / DAY }}>
            <Sunset />
            {formatMinutes(sun.set)}
          </span>
        </div>
      )}
    </StatCard>
  );
};

SunCard.propTypes = {
  sunrise: PropTypes.string.isRequired,
  sunset: PropTypes.string.isRequired,
  localTime: PropTypes.string,
  fetchedAt: PropTypes.number,
  sunUp: PropTypes.bool,
};

export default SunCard;
