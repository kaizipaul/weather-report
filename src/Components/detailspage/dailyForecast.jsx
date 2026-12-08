import React, { useId, useState } from 'react';
import PropTypes from 'prop-types';
import { CalendarDays, ChevronDown } from 'lucide-react';
import WeatherIcon from '../weathericon/weatherIcon';
import tempGradient from '../../lib/tempScale';
import DayDetails from './dayDetails';

const dayName = (date, index) => {
  if (index === 0) return 'Today';
  // dates are the city's local calendar days; read them as UTC so the
  // viewer's own timezone can't shift them
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'short', timeZone: 'UTC',
  });
};

// One row per day. Each bar spans that day's low to high on a scale shared
// by the whole forecast, so warmer and cooler days line up at a glance.
const DailyForecast = ({ days, current = null }) => {
  // one day open at a time; tapping it again closes it
  const [open, setOpen] = useState(null);
  const baseId = useId().replace(/:/g, '');
  if (!days.length) return null;

  const min = Math.min(...days.map((d) => d.low));
  const max = Math.max(...days.map((d) => d.high));
  const span = Math.max(1, max - min);
  const at = (t) => (t - min) / span;

  return (
    <section
      className="card daily"
      aria-label={`${days.length}-day forecast`}
      style={{ '--temp-gradient': tempGradient(min, max) }}
    >
      <h3 className="stat-card-title">
        <CalendarDays size={13} aria-hidden="true" />
        {`${days.length}-day forecast`}
      </h3>
      <ol className="daily-list">
        {days.map((day, index) => {
          const isOpen = open === day.date;
          const panelId = `${baseId}-${day.date}`;
          const classes = ['day'];
          if (day.source === 'open-meteo' && days[index - 1]?.source !== 'open-meteo') classes.push('source-break');
          if (isOpen) classes.push('is-open');
          return (
            <li
              key={day.date}
              className={classes.join(' ')}
              data-source={day.source}
              data-revealed={isOpen || undefined}
            >
              <button
                type="button"
                className="day-row"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? null : day.date)}
              >
                <span className="day-name">{dayName(day.date, index)}</span>
                <span className="day-icon">
                  <WeatherIcon code={day.code} size={22} />
                  {day.rain >= 20 && (
                    <span className="day-rain" aria-label={`${day.rain}% chance of precipitation`}>
                      {`${day.rain}%`}
                    </span>
                  )}
                </span>
                <span className="day-low">{`${Math.round(day.low)}°`}</span>
                <span
                  className="day-range"
                  aria-label={`Low ${Math.round(day.low)}°, high ${Math.round(day.high)}°`}
                  role="img"
                >
                  <span
                    className="day-bar"
                    style={{ '--from': at(day.low), '--to': at(day.high) }}
                  />
                  {index === 0 && current !== null && (
                    <span className="day-now" style={{ '--at': at(current) }} title="Now" />
                  )}
                </span>
                <span className="day-high">{`${Math.round(day.high)}°`}</span>
                <ChevronDown aria-hidden="true" className="day-chevron" />
              </button>
              <div
                id={panelId}
                className="day-details"
                role="region"
                aria-label={`${dayName(day.date, index)} details`}
                inert={!isOpen}
              >
                <div className="day-details-clip">
                  <DayDetails day={day} label={dayName(day.date, index)} open={isOpen} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {days.some((d) => d.source === 'open-meteo') && (
        <p className="daily-source">
          {'Days after '}
          {dayName(days.filter((d) => d.source !== 'open-meteo').pop()?.date || days[0].date, 1)}
          {' from '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
          , a different forecast model.
        </p>
      )}
    </section>
  );
};

DailyForecast.propTypes = {
  days: PropTypes.arrayOf(PropTypes.shape({
    date: PropTypes.string.isRequired,
    high: PropTypes.number.isRequired,
    low: PropTypes.number.isRequired,
    code: PropTypes.number,
    rain: PropTypes.number,
    source: PropTypes.oneOf(['weatherapi', 'open-meteo']),
    // eslint-disable-next-line react/forbid-prop-types -- shape lives in DayDetails
    details: PropTypes.object,
  })).isRequired,
  current: PropTypes.number,
};

export default DailyForecast;
