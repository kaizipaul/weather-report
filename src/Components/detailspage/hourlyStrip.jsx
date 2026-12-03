import React from 'react';
import PropTypes from 'prop-types';
import {
  ScrollArea, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport,
} from '@ui-sdk/react/scroll-area';
import { Clock } from 'lucide-react';
import WeatherIcon from '../weathericon/weatherIcon';

// Each hour's temperature as a dot on a shared scale, so the row reads as a curve.
const HourlyStrip = ({ hours }) => {
  if (!hours.length) return null;
  const temps = hours.map((h) => h.temp);
  const min = Math.min(...temps);
  const span = Math.max(1, Math.max(...temps) - min);

  return (
    <section className="card hourly" aria-label="Hourly forecast">
      <h3 className="stat-card-title">
        <Clock size={13} aria-hidden="true" />
        Next 24 hours
      </h3>
      <ScrollArea className="hourly-scroll">
        <ScrollAreaViewport className="hourly-viewport" role="region" aria-label="Hourly forecast, scrollable" tabIndex={0}>
          <ScrollAreaContent>
            <ol className="hourly-list">
              {hours.map((hour) => (
                <li key={hour.epoch} className={`hour${hour.time === 'Now' ? ' is-now' : ''}`}>
                  <span className="hour-time">{hour.time}</span>
                  <WeatherIcon code={hour.code} isDay={hour.isDay} size={20} />
                  <span className="hour-rain" aria-label={`${hour.rain}% chance of precipitation`}>
                    {hour.rain >= 20 ? `${hour.rain}%` : ''}
                  </span>
                  <span
                    className="hour-scale"
                    style={{ '--t': (hour.temp - min) / span }}
                    aria-hidden="true"
                  />
                  <span className="hour-temp">{`${Math.round(hour.temp)}°`}</span>
                </li>
              ))}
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
    temp: PropTypes.number.isRequired,
    code: PropTypes.number,
    isDay: PropTypes.bool,
    rain: PropTypes.number,
  })).isRequired,
};

export default HourlyStrip;
