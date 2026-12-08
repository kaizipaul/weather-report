import React from 'react';
import PropTypes from 'prop-types';
import {
  Droplets, Sun, Sunrise, Sunset, Umbrella, Wind,
} from 'lucide-react';
import WeatherIcon from '../weathericon/weatherIcon';
import { uvLevel } from './datacards/instruments';
import PlayDay from './playDay';

const Stat = ({ icon: Icon, label, value }) => (
  <div className="day-stat">
    <span className="day-stat-label">
      <Icon aria-hidden="true" />
      {label}
    </span>
    <span className="day-stat-value">{value}</span>
  </div>
);

Stat.propTypes = {
  icon: PropTypes.elementType.isRequired,
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
};

// What opens under a day: its conditions in words, a few hours across the
// day (when the source has them), and the day's key numbers.
const DayDetails = ({ day, label = 'this day', open = true }) => {
  const d = day.details || {};
  // say snow when the day's conditions are wintry
  const wet = /snow|sleet|ice|blizzard/i.test(d.text || '') ? 'snow' : 'rain';
  const stats = [];
  if (d.precip !== null && d.precip !== undefined) {
    stats.push({ icon: Umbrella, label: wet === 'snow' ? 'Snow' : 'Rain', value: `${d.precip.toFixed(d.precip < 10 ? 1 : 0)} mm` });
  }
  if (d.wind !== null && d.wind !== undefined) {
    stats.push({ icon: Wind, label: 'Wind', value: `${Math.round(d.wind)} km/h` });
  }
  if (d.uv !== null && d.uv !== undefined) {
    stats.push({ icon: Sun, label: 'UV', value: `${Math.round(d.uv)} ${uvLevel(d.uv)}` });
  }
  if (d.humidity !== null && d.humidity !== undefined) {
    stats.push({ icon: Droplets, label: 'Humidity', value: `${Math.round(d.humidity)}%` });
  }
  if (d.sunrise) stats.push({ icon: Sunrise, label: 'Sunrise', value: d.sunrise });
  if (d.sunset) stats.push({ icon: Sunset, label: 'Sunset', value: d.sunset });

  const summary = [d.text, day.rain >= 10 ? `${day.rain}% chance of ${wet}` : null]
    .filter(Boolean).join(' · ');

  return (
    <div className="day-details-body">
      <div className="day-details-top">
        {summary && <p className="day-summary">{summary}</p>}
        <PlayDay day={day} label={label} active={open} />
      </div>

      {d.hours && d.hours.length > 0 && (
        <ol className="day-hours" aria-label="Through the day">
          {d.hours.map((hour) => (
            <li key={hour.time} className="day-hour">
              <span className="day-hour-time">{hour.time.slice(0, 2)}</span>
              <WeatherIcon
                code={hour.code}
                isDay={hour.isDay}
                moonPhase={hour.moonPhase}
                size={18}
              />
              <span className="day-hour-temp">{`${Math.round(hour.temp)}°`}</span>
            </li>
          ))}
        </ol>
      )}

      {stats.length > 0 && (
        <div className="day-stats">
          {stats.map(({ icon, label, value }) => (
            <Stat key={label} icon={icon} label={label} value={value} />
          ))}
        </div>
      )}
    </div>
  );
};

DayDetails.propTypes = {
  day: PropTypes.shape({
    rain: PropTypes.number,
    details: PropTypes.shape({
      text: PropTypes.string,
      precip: PropTypes.number,
      wind: PropTypes.number,
      uv: PropTypes.number,
      humidity: PropTypes.number,
      sunrise: PropTypes.string,
      sunset: PropTypes.string,
      hours: PropTypes.arrayOf(PropTypes.shape({
        time: PropTypes.string.isRequired,
        temp: PropTypes.number.isRequired,
        code: PropTypes.number,
        isDay: PropTypes.bool,
      })),
    }),
  }).isRequired,
  label: PropTypes.string,
  open: PropTypes.bool,
};

export default DayDetails;
