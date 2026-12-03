import React, { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { useSelector, useDispatch } from 'react-redux';
import WindSpeedCard from './datacards/windSpeedCard';
import SunCard from './datacards/sunCard';
import FeelsLikeCard from './datacards/feelsLikeCard';
import PressureCard from './datacards/pressureCard';
import PrecipCard from './datacards/precipCard';
import VisibilityCard from './datacards/visibilityCard';
import HumidityCard from './datacards/humidityCard';
import UvCard from './datacards/uvCard';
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
      {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton skeleton-card" />)}
    </div>
  </div>
);

// deferReveal: while true, keep showing the skeleton rather than swapping in
// the details. A sheet passes it while sliding in, because building every
// card mid-slide makes the slide stutter on phones. Details already loaded
// when the sheet opened show at once.
const WeatherDetails = ({ id, deferReveal = false }) => {
  const {
    id: loadedId, data: details, status, updatedAt,
  } = useSelector((state) => state.details);
  const dispatch = useDispatch();

  useEffect(() => {
    if (id) dispatch(getWeatherDetails(id));
  }, [dispatch, id]);

  const current = loadedId === String(id) ? details : null;
  const loadedAtMount = useRef(current !== null).current;
  if (!current || (deferReveal && !loadedAtMount)) {
    if (status === 'error' && loadedId === String(id)) {
      return <p className="card muted">Couldn’t load weather for this place. Try again later.</p>;
    }
    return <Loading />;
  }

  const sunUp = current.is_sun_up === 1;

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

      <HourlyStrip hours={current.hourly || []} events={current.sunEvents || []} />
      <DailyForecast days={current.daily || []} current={current.temperature} />

      <div className="stat-grid">
        <FeelsLikeCard
          actual={current.temperature}
          feels={current.heatindex}
          low={current.temp_low}
          high={current.temp_high}
        />
        {Number.isFinite(current.uv) && <UvCard uv={current.uv} peak={current.uvPeak} />}
        <WindSpeedCard
          speed={current.wind}
          gusts={current.gusts}
          degree={current.wind_deg}
          direction={current.wind_dir}
        />
        <SunCard
          sunrise={current.sunrise}
          sunset={current.sunset}
          localTime={current.localTime}
          fetchedAt={updatedAt}
          sunUp={sunUp}
        />
        <PrecipCard
          lastHour={current.precipitation}
          soFar={current.precipToday ?? current.precipitation}
          total={current.precipDayTotal}
        />
        <VisibilityCard km={current.visibility} />
        <HumidityCard
          humidity={current.humidity}
          temperature={current.temperature}
          dewPoint={current.dewpoint}
        />
        {Number.isFinite(current.pressure) && (
          <PressureCard pressure={current.pressure} trend={current.pressureTrend} />
        )}
      </div>
    </div>
  );
};

WeatherDetails.propTypes = {
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  deferReveal: PropTypes.bool,
};

export default WeatherDetails;
