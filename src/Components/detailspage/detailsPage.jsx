import React, { useEffect, useRef, useState } from 'react';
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
import MoonCard from '../moon/moonCard';
import Odometer from '../odometer/odometer';
import HourlyStrip from './hourlyStrip';
import TimeScrubber from './timeScrubber';
import conditionText from '../weathericon/conditionText';
import DailyForecast from './dailyForecast';
import { clock24, getWeatherDetails } from '../../Redux/weatherdetails/detailsPage';
import Loading from './detailsSkeleton';
import './detailspage.css';

// deferReveal: while true, keep showing the skeleton rather than swapping in
// the details. A sheet passes it while sliding in, because building every
// card mid-slide makes the slide stutter on phones. Details already loaded
// when the sheet opened show at once.
const WeatherDetails = ({ id, deferReveal = false }) => {
  const {
    id: loadedId, data: details, status, updatedAt,
  } = useSelector((state) => state.details);
  const dispatch = useDispatch();
  // the moment the time scrubber points to, or null for now
  const [moment, setMoment] = useState(null);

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

  // (the scrubbed moment's words, if a time is picked)
  let momentText = null;
  if (moment) {
    const words = conditionText(moment.code, moment.isDay);
    momentText = words ? `${words} at ${moment.clock}` : `Forecast for ${moment.clock}`;
  }
  return (
    <div className="details details-surfacing">
      <section className="hero">
        <h2 className="city-heading">{current.name}</h2>
        <p className="temperature-main">
          <Odometer value={moment ? Math.round(moment.temp) : current.temperature} suffix="°" arrive />
        </p>
        <p className="conditions">
          {momentText || current.conditions}
        </p>
        <p className="hi-lo">
          {`H:${Math.round(current.temp_high)}°  L:${Math.round(current.temp_low)}°`}
        </p>
      </section>

      <TimeScrubber
        key={current.id ?? id}
        hours={current.hourly || []}
        events={current.sunEvents || []}
        localTime={current.localTime}
        sunrise={clock24(current.sunrise) || ''}
        sunset={clock24(current.sunset) || ''}
        lat={current.lat ?? 0}
        lon={current.lon ?? 0}
        onMoment={setMoment}
      />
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
        {Number.isFinite(current.lat) && Number.isFinite(current.lon) && (
          <MoonCard
            place={current.name}
            lat={current.lat}
            lon={current.lon}
            utcOffset={current.utcOffset ?? 0}
          />
        )}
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
