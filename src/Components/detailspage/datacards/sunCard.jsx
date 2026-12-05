import React, { useId } from 'react';
import PropTypes from 'prop-types';
import { Sunrise, Sunset } from 'lucide-react';
import StatCard from './genericCard';
import useNow from '../../../hooks/useNow';
import useIntro from '../../../hooks/useIntro';
import {
  DAY, formatMinutes, formatSpan, sunPath, toMinutes,
} from './sunPath';

const W = 440;
const H = 100;
const PAD = 22; // room for the sun and its rays at the top and bottom
const yOf = (h) => H / 2 - h * (H / 2 - PAD);
const xOf = (t) => (t / DAY) * W;

// The app's sun icon (ICONS.md), drawn for the path at 2.4× its size: a
// full orange disc and eight rays in the 0.4 sheet tone with round caps,
// in the icon's proportions (disc 4.25, rays 6.25 to 8.75, width 1.5).
// The curve stops short of the disc (CUT), so the sun sits on the path
// rather than over it. Below the horizon the rays go and the disc greys.
const SUN_SCALE = 2.4;
const SUN_R = 4.25 * SUN_SCALE;
const RAY_IN = 6.25 * SUN_SCALE;
const RAY_OUT = 8.75 * SUN_SCALE;
const RAY_W = 1.5 * SUN_SCALE;
const CUT = SUN_R + 2.5;
const RAYS = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
});

const SunMarker = ({ up }) => (
  <>
    {up && (
      <g className="sun-rays">
        {RAYS.map(([x, y]) => (
          <line key={`${x},${y}`} x1={x * RAY_IN} y1={y * RAY_IN} x2={x * RAY_OUT} y2={y * RAY_OUT} strokeWidth={RAY_W} />
        ))}
      </g>
    )}
    {/* the icon set's edge: a rim underneath on light, a glint on top on dark */}
    <circle className="sun-rim" cy="1.2" r={SUN_R + 0.6} />
    <circle className="sun-gloss" cy="-1.2" r={SUN_R + 0.3} />
    <circle className="sun-core" r={SUN_R} />
  </>
);

SunMarker.propTypes = { up: PropTypes.bool.isRequired };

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
  const intro = useIntro(1400);
  const live = fetchedMinutes + elapsed;
  // On first appearance the sun glides along the curve from sunrise (or
  // from midnight, before sunrise) to where it is now.
  const sunriseAt = sunPath({ sunrise, sunset, now: 0 }).rise;
  const liveOfDay = ((live % DAY) + DAY) % DAY;
  const from = !Number.isNaN(sunriseAt) && liveOfDay >= sunriseAt ? sunriseAt : 0;
  const shown = intro < 1 && !Number.isNaN(live) ? from + (liveOfDay - from) * intro : live;
  const sun = sunPath({
    sunrise, sunset, now: shown, sunUp,
  });
  // the header and note always describe the real time
  const real = intro < 1 ? sunPath({
    sunrise, sunset, now: live, sunUp,
  }) : sun;

  const points = Array.from({ length: 97 }, (_, i) => {
    const t = (i / 96) * DAY;
    return `${xOf(t).toFixed(1)},${yOf(sun.height(t)).toFixed(1)}`;
  }).join(' ');
  const horizonY = yOf(sun.horizon);
  const hasNow = !Number.isNaN(sun.now);
  const nowX = hasNow ? xOf(sun.now) : 0;
  const nowY = hasNow ? yOf(sun.height(sun.now)) : 0;

  const nextIsSet = real.next?.event === 'sunset';
  let value = sunUp ? 'Up all day' : 'Down all day';
  let sub = null;
  let footer = 'No sunrise or sunset today.';
  if (real.next) {
    value = formatMinutes(real.next.time);
    sub = `in ${formatSpan(real.next.in)}`;
    // the footer names the other event, like a dial's second hand
    footer = nextIsSet
      ? `Sunrise ${formatMinutes(real.rise)} · ${formatSpan(real.daylight)} of daylight`
      : `Sunset ${formatMinutes(real.set)} · ${formatSpan(real.daylight)} of daylight`;
  }
  const label = real.polar
    ? `Sun path: ${value.toLowerCase()}.`
    : `Sun path: sunrise ${formatMinutes(real.rise)}, sunset ${formatMinutes(real.set)}${hasNow ? `, now ${formatMinutes(real.now)}, sun ${real.up ? 'up' : 'down'}` : ''}.`;

  return (
    <StatCard
      icon={nextIsSet ? Sunset : Sunrise}
      title={nextIsSet ? 'Sunset' : 'Sunrise'}
      className="sun-card"
      value={<span className="mono">{value}</span>}
      sub={sub}
      note={footer}
    >
      <svg className="sun-path" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <defs>
          <clipPath id={`${id}-sky`}><rect x="0" y="0" width={W} height={horizonY} /></clipPath>
          <clipPath id={`${id}-ground`}><rect x="0" y={horizonY} width={W} height={H - horizonY} /></clipPath>
          <clipPath id={`${id}-past`}><rect x="0" y="0" width={hasNow ? nowX : 0} height={H} /></clipPath>
          {/* a gap in the curve around the sun */}
          <mask id={`${id}-cut`} maskUnits="userSpaceOnUse" x="-20" y="-20" width={W + 40} height={H + 40}>
            <rect x="-20" y="-20" width={W + 40} height={H + 40} fill="#fff" />
            {hasNow && <circle cx={nowX} cy={nowY} r={CUT} fill="#000" />}
          </mask>
          <linearGradient id={`${id}-glow`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--wx-sun)" stopOpacity="0.28" />
            <stop offset="1" stopColor="var(--wx-sun)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* daylight so far, washed in under the curve */}
        <g mask={`url(#${id}-cut)`}>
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
        </g>
        {!sun.polar && [sun.rise, sun.set].map((t) => (
          <circle key={t} className="sun-mark" cx={xOf(t)} cy={horizonY} r="2.5" />
        ))}

        {hasNow && (
          <g
            className={`sun-dot ${sun.up ? 'is-up' : 'is-down'}`}
            style={{ transform: `translate(${nowX}px, ${nowY}px)` }}
          >
            <SunMarker up={sun.up} />
          </g>
        )}
      </svg>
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
