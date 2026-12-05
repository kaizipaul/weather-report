import React, { useId } from 'react';
import PropTypes from 'prop-types';
import {
  ScrollArea, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport,
} from '@ui-sdk/react/scroll-area';
import { Clock, Sunrise, Sunset } from 'lucide-react';
import WeatherIcon from '../weathericon/weatherIcon';

// A smooth path through points (Catmull-Rom as cubic Béziers).
const smoothPath = (pts) => pts.reduce((d, [x, y], i) => {
  if (i === 0) return `M ${x} ${y}`;
  const [x0, y0] = pts[i - 2] || pts[i - 1];
  const [x1, y1] = pts[i - 1];
  const [x3, y3] = pts[i + 1] || [x, y];
  const c1 = [x1 + (x - x0) / 6, y1 + (y - y0) / 6];
  const c2 = [x - (x3 - x1) / 6, y - (y3 - y1) / 6];
  return `${d} C ${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${x} ${y}`;
}, '');

// Slot sunrises and sunsets in between the hours, giving each a temperature
// interpolated from its neighbours so the curve runs straight through.
export const mergeColumns = (hours, events = []) => {
  const cols = [
    ...hours.map((h) => ({ ...h, type: 'hour' })),
    ...events.map((e) => ({ ...e, type: 'event' })),
  ].sort((a, b) => a.epoch - b.epoch);
  return cols.map((col, i) => {
    if (col.type === 'hour') return col;
    const before = cols.slice(0, i).reverse().find((c) => c.type === 'hour');
    const after = cols.slice(i + 1).find((c) => c.type === 'hour');
    if (!before || !after) return { ...col, temp: (before || after).temp };
    const f = (col.epoch - before.epoch) / (after.epoch - before.epoch);
    return { ...col, temp: before.temp + (after.temp - before.temp) * f };
  });
};

const COL = 100; // svg units per column
const BAND = 100;

// The next 24 hours as a tape: time, sky and chance of rain per column,
// and one temperature curve running under them all, coloured by warmth.
const HourlyStrip = ({ hours, events = [] }) => {
  const id = useId().replace(/:/g, '');
  if (!hours.length) return null;
  const cols = mergeColumns(hours, events);
  const temps = cols.map((c) => c.temp);
  const min = Math.min(...temps);
  const span = Math.max(1, Math.max(...temps) - min);
  const level = (t) => (t - min) / span; // 0 coldest .. 1 warmest
  const yOf = (t) => 12 + (1 - level(t)) * (BAND - 24);
  const pts = cols.map((c, i) => [i * COL + COL / 2, yOf(c.temp)]);
  const line = smoothPath(pts);
  const width = cols.length * COL;

  return (
    <section className="card hourly" aria-label="Hourly forecast">
      <h3 className="stat-card-title">
        <Clock size={13} aria-hidden="true" />
        Next 24 hours
      </h3>
      <ScrollArea className="hourly-scroll">
        <ScrollAreaViewport className="hourly-viewport" role="region" aria-label="Hourly forecast, scrollable" tabIndex={0}>
          <ScrollAreaContent>
            <ol className="hourly-list" style={{ '--cols': cols.length }}>
              <svg className="hourly-curve" viewBox={`0 0 ${width} ${BAND}`} preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id={`${id}-warmth`} x1="0" y1="0" x2="0" y2={BAND} gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="var(--accent)" />
                    <stop offset="0.45" stopColor="var(--wx-sun)" />
                    <stop offset="1" stopColor="var(--wx-rain)" />
                  </linearGradient>
                  <linearGradient id={`${id}-wash`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="var(--wx-sun)" stopOpacity="0.18" />
                    <stop offset="1" stopColor="var(--wx-sun)" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path className="hourly-wash" d={`${line} L ${pts[pts.length - 1][0]} ${BAND} L ${pts[0][0]} ${BAND} Z`} fill={`url(#${id}-wash)`} />
                <path className="hourly-line" d={line} stroke={`url(#${id}-warmth)`} />
              </svg>
              {cols.map((col) => {
                const point = { '--y': yOf(col.temp) / BAND };
                if (col.type === 'event') {
                  const Icon = col.kind === 'sunrise' ? Sunrise : Sunset;
                  return (
                    <li key={`${col.kind}-${col.epoch}`} className="hour is-event" style={point}>
                      <span className="hour-time">{col.time}</span>
                      <Icon aria-hidden="true" className="hour-event-icon" />
                      <span className="hour-rain" />
                      <span className="hour-point" aria-hidden="true" />
                      <span className="hour-temp">{col.kind === 'sunrise' ? 'Sunrise' : 'Sunset'}</span>
                    </li>
                  );
                }
                const classes = ['hour'];
                if (col.time === 'Now') classes.push('is-now');
                if (col.day) classes.push('is-new-day');
                return (
                  <li key={col.epoch} className={classes.join(' ')} style={point}>
                    <span className="hour-time">{col.day || col.time}</span>
                    <WeatherIcon
                      code={col.code}
                      isDay={col.isDay}
                      moonPhase={col.moonPhase}
                      size={20}
                    />
                    <span className="hour-rain" aria-label={`${col.rain}% chance of precipitation`}>
                      {col.rain >= 20 ? `${col.rain}%` : ''}
                    </span>
                    <span className="hour-point" aria-hidden="true" />
                    <span className="hour-temp">{`${Math.round(col.temp)}°`}</span>
                  </li>
                );
              })}
            </ol>
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <ScrollAreaScrollbar orientation="horizontal" className="hourly-bar">
          <ScrollAreaThumb className="hourly-thumb" />
        </ScrollAreaScrollbar>
      </ScrollArea>
    </section>
  );
};

HourlyStrip.propTypes = {
  hours: PropTypes.arrayOf(PropTypes.shape({
    epoch: PropTypes.number.isRequired,
    time: PropTypes.string.isRequired,
    day: PropTypes.string,
    temp: PropTypes.number.isRequired,
    code: PropTypes.number,
    isDay: PropTypes.bool,
    rain: PropTypes.number,
  })).isRequired,
  events: PropTypes.arrayOf(PropTypes.shape({
    kind: PropTypes.oneOf(['sunrise', 'sunset']).isRequired,
    epoch: PropTypes.number.isRequired,
    time: PropTypes.string.isRequired,
  })),
};

export default HourlyStrip;
