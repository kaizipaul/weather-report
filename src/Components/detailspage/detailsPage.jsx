import React, { useEffect } from 'react';
import PropTypes from 'prop-types';
import { useSelector, useDispatch } from 'react-redux';
import {
  Meter, MeterIndicator, MeterTrack, MeterValue,
} from '@ui-sdk/react/meter';
import { BsFillSunriseFill, BsFillSunsetFill } from 'react-icons/bs';
import { PiThermometerHotDuotone } from 'react-icons/pi';
import { FaEye } from 'react-icons/fa';
import { FaDroplet } from 'react-icons/fa6';
import { WiHumidity } from 'react-icons/wi';
import convertTo24 from './timeConversion';
import StatCard from './datacards/genericCard';
import WindSpeedCard from './datacards/windSpeedCard';
import { getWeatherDetails, initialState } from '../../Redux/weatherdetails/detailsPage';
import './detailspage.css';

const Loading = () => (
  <div className="details" aria-busy="true" aria-label="Loading weather">
    <div className="skeleton skeleton-hero" />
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
  const details = useSelector((state) => state.details);
  const dispatch = useDispatch();

  useEffect(() => {
    if (id) dispatch(getWeatherDetails(id));
  }, [dispatch, id]);

  if (details === initialState) return <Loading />;
  if (!details.name) {
    return <p className="card muted">Couldn’t load weather for this place. Try again later.</p>;
  }

  const sunUp = details.is_sun_up === 1;

  return (
    <div className="details">
      <section className="hero">
        <h2 className="city-heading">{details.name}</h2>
        <p className="temperature-main">
          {Math.round(details.temperature)}
          <span className="deg">°</span>
        </p>
        <p className="conditions">{details.conditions}</p>
        <p className="hi-lo muted">
          {`H: ${Math.round(details.temp_high)}°  ·  L: ${Math.round(details.temp_low)}°`}
        </p>
      </section>

      <div className="stat-grid">
        <WindSpeedCard
          speed={details.wind}
          gusts={details.gusts}
          degree={details.wind_deg}
          direction={details.wind_dir}
        />

        <StatCard icon={PiThermometerHotDuotone} title="Feels like">
          <span className="stat-value">
            {Math.round(details.heatindex)}
            °
          </span>
          <p className="stat-note">
            {Math.round(details.heatindex) === Math.round(details.temperature)
              ? 'Same as the actual temperature.'
              : `Actual temperature is ${Math.round(details.temperature)}°.`}
          </p>
        </StatCard>

        <StatCard
          icon={sunUp ? BsFillSunsetFill : BsFillSunriseFill}
          title={sunUp ? 'Sunset' : 'Sunrise'}
        >
          <span className="stat-value">
            {convertTo24(sunUp ? details.sunset : details.sunrise)}
          </span>
          <p className="stat-note">
            {`${sunUp ? 'Sunrise' : 'Sunset'}: ${convertTo24(sunUp ? details.sunrise : details.sunset)}`}
          </p>
        </StatCard>

        <StatCard icon={FaEye} title="Visibility">
          <span className="stat-value">
            {details.visibility}
            <span className="stat-suffix">km</span>
          </span>
        </StatCard>

        <StatCard icon={FaDroplet} title="Precipitation">
          <span className="stat-value">
            {details.precipitation}
            <span className="stat-suffix">mm</span>
          </span>
          <p className="stat-note">In the last hour.</p>
        </StatCard>

        <StatCard icon={WiHumidity} title="Humidity" className="span-2">
          <Meter value={details.humidity} className="humidity-meter" aria-label="Humidity">
            <MeterValue className="stat-value" />
            <MeterTrack className="meter-track">
              <MeterIndicator className="meter-fill" />
            </MeterTrack>
          </Meter>
        </StatCard>
      </div>
    </div>
  );
};

WeatherDetails.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
};

export default WeatherDetails;
