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
import Odometer from '../odometer/odometer';
import { getWeatherDetails } from '../../Redux/weatherdetails/detailsPage';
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
  const { id: loadedId, data: details, status } = useSelector((state) => state.details);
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

  return (
    <div className="details">
      <section className="hero">
        <h2 className="city-heading">{current.name}</h2>
        <p className="temperature-main">
          <Odometer value={current.temperature} suffix="°" />
        </p>
        <p className="conditions">{current.conditions}</p>
        <p className="hi-lo">
          {`H ${Math.round(current.temp_high)}°  ·  L ${Math.round(current.temp_low)}°`}
        </p>
      </section>

      <div className="stat-grid">
        <WindSpeedCard
          speed={current.wind}
          gusts={current.gusts}
          degree={current.wind_deg}
          direction={current.wind_dir}
        />

        <StatCard icon={PiThermometerHotDuotone} title="Feels like">
          <span className="stat-value"><Odometer value={feels} suffix="°" /></span>
          <p className="stat-note">
            {feels === temp ? 'Same as the actual temperature.' : `Actual temperature is ${temp}°.`}
          </p>
        </StatCard>

        <StatCard
          icon={sunUp ? BsFillSunsetFill : BsFillSunriseFill}
          title={sunUp ? 'Sunset' : 'Sunrise'}
        >
          <span className="stat-value mono">
            {convertTo24(sunUp ? current.sunset : current.sunrise)}
          </span>
          <p className="stat-note">
            {`${sunUp ? 'Sunrise' : 'Sunset'} ${convertTo24(sunUp ? current.sunrise : current.sunset)}`}
          </p>
        </StatCard>

        <StatCard icon={FaEye} title="Visibility">
          <span className="stat-value">
            {current.visibility}
            <span className="stat-suffix">km</span>
          </span>
        </StatCard>

        <StatCard icon={FaDroplet} title="Precipitation">
          <span className="stat-value">
            {current.precipitation}
            <span className="stat-suffix">mm</span>
          </span>
          <p className="stat-note">In the last hour.</p>
        </StatCard>

        <StatCard icon={WiHumidity} title="Humidity" className="span-2 humidity-card">
          <Meter value={current.humidity} className="humidity-meter" aria-label="Humidity">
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
