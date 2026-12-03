import React, { useEffect } from 'react';
import PropTypes from 'prop-types';
import { useSelector, useDispatch } from 'react-redux';
import {
  Meter, MeterIndicator, MeterTrack, MeterValue,
} from '@ui-sdk/react/meter';
import {
  Droplet, Droplets, Eye, Thermometer,
} from 'lucide-react';
import StatCard from './datacards/genericCard';
import WindSpeedCard from './datacards/windSpeedCard';
import SunCard from './datacards/sunCard';
import { comfortOf, dewPointOf } from './datacards/dewPoint';
import Odometer from '../odometer/odometer';
import WeatherIcon from '../weathericon/weatherIcon';
import HourlyStrip from './hourlyStrip';
import DailyForecast from './dailyForecast';
import { getWeatherDetails } from '../../Redux/weatherdetails/detailsPage';
import './detailspage.css';

const Loading = () => (
  <div className="details" aria-busy="true" aria-label="Loading weather">
    <div className="skeleton skeleton-hero" />
    <div className="skeleton skeleton-hourly" />
    <div className="skeleton skeleton-daily" />
    <div className="stat-grid">
      <div className="skeleton skeleton-card span-2" />
      <div className="skeleton skeleton-card" />
      <div className="skeleton skeleton-card" />
      <div className="skeleton skeleton-card" />
      <div className="skeleton skeleton-card" />
    </div>
  </div>
);

const WeatherDetails = ({ id }) => {
  const {
    id: loadedId, data: details, status, updatedAt,
  } = useSelector((state) => state.details);
  const dispatch = useDispatch();

  useEffect(() => {
    if (id) dispatch(getWeatherDetails(id));
  }, [dispatch, id]);

  const current = loadedId === String(id) ? details : null;
  if (!current) {
    if (status === 'error' && loadedId === String(id)) {
      return <p className="card muted">Couldn’t load weather for this place. Try again later.</p>;
    }
    return <Loading />;
  }

  const sunUp = current.is_sun_up === 1;
  const temp = Math.round(current.temperature);
  const feels = Math.round(current.heatindex);
  const dewExact = current.dewpoint ?? dewPointOf(current.temperature, current.humidity);
  const dew = Math.round(dewExact);
  const comfort = comfortOf(dewExact);

  return (
    <div className="details">
      <section className="hero">
        <h2 className="city-heading">{current.name}</h2>
        <p className="temperature-main">
          <Odometer value={current.temperature} suffix="°" />
        </p>
        <p className="conditions">
          <WeatherIcon code={current.code} isDay={current.isDay} size={22} />
          {current.conditions}
        </p>
        <p className="hi-lo">
          {`H ${Math.round(current.temp_high)}°  ·  L ${Math.round(current.temp_low)}°`}
        </p>
      </section>

      <HourlyStrip hours={current.hourly || []} />
      <DailyForecast days={current.daily || []} current={current.temperature} />

      <div className="stat-grid">
        <WindSpeedCard
          speed={current.wind}
          gusts={current.gusts}
          degree={current.wind_deg}
          direction={current.wind_dir}
        />

        <StatCard icon={Thermometer} title="Feels like">
          <span className="stat-value"><Odometer value={feels} suffix="°" /></span>
          <p className="stat-note">
            {feels === temp ? 'Same as the actual temperature.' : `Actual temperature is ${temp}°.`}
          </p>
        </StatCard>

        <StatCard icon={Eye} title="Visibility">
          <span className="stat-value">
            {current.visibility}
            <span className="stat-suffix">km</span>
          </span>
        </StatCard>

        <SunCard
          sunrise={current.sunrise}
          sunset={current.sunset}
          localTime={current.localTime}
          fetchedAt={updatedAt}
          sunUp={sunUp}
        />

        <StatCard icon={Droplet} title="Precipitation">
          <span className="stat-value">
            {current.precipitation}
            <span className="stat-suffix">mm</span>
          </span>
          <p className="stat-note">In the last hour.</p>
        </StatCard>

        <StatCard icon={Droplets} title="Humidity" className="humidity-card">
          <Meter value={current.humidity} className="humidity-meter" aria-label="Humidity">
            <MeterValue className="stat-value" />
            <MeterTrack className="meter-track">
              <MeterIndicator className="meter-fill" />
            </MeterTrack>
          </Meter>
          <p className="stat-note dew-note">
            <span>{`Dew point ${dew}°`}</span>
            <span className="comfort-tag" data-tone={comfort.tone}>{comfort.label}</span>
          </p>
        </StatCard>
      </div>
    </div>
  );
};

WeatherDetails.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
};

export default WeatherDetails;
