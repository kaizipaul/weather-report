import React, { useEffect } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import {
  Menu, MenuContent, MenuItem, MenuTrigger,
} from '@ui-sdk/react/menu';
import { FiMoreHorizontal, FiTrash2, FiMaximize2 } from 'react-icons/fi';
import { getCityWeather, removeCity } from '../../Redux/cities/cities';

const CityCard = ({ city, onOpen }) => {
  const dispatch = useDispatch();
  const weather = useSelector((state) => state.cities.weather[city.id]);

  useEffect(() => {
    dispatch(getCityWeather(city.id));
  }, [dispatch, city.id]);

  const ready = weather && weather.temperature !== undefined;
  // Country only: regions can be long and would push the local time out of view.
  const place = city.country || city.region;

  return (
    <li className={`card city-card${ready && !weather.isDay ? ' is-night' : ''}`}>
      {/* The whole card opens the details; the menu sits above this layer. */}
      <button
        type="button"
        className="city-card-open"
        onClick={() => onOpen(city)}
        aria-label={`Open weather for ${city.name}`}
      />

      <div className="city-card-top">
        <div className="city-card-place">
          <h2 className="city-name">{city.name}</h2>
          <p className="city-meta" title={[city.region, city.country].filter(Boolean).join(', ')}>
            {place}
            {ready && (
              <>
                <span aria-hidden="true"> · </span>
                <time>{weather.localTime}</time>
              </>
            )}
          </p>
        </div>
        <p className="city-temp">
          {ready ? `${Math.round(weather.temperature)}°` : <span className="skeleton temp-skeleton" />}
        </p>
      </div>

      <div className="city-card-bottom">
        {ready && (
          <>
            <p className="city-conditions">
              <img src={weather.icon} alt="" width="28" height="28" />
              {weather.conditions}
            </p>
            <p className="city-hilo">
              {`H ${Math.round(weather.high)}°  L ${Math.round(weather.low)}°`}
            </p>
          </>
        )}
        {weather && weather.status === 'error' && (
          <p className="muted">Couldn’t load the weather.</p>
        )}
        {!ready && (!weather || weather.status === 'loading') && (
          <span className="skeleton line-skeleton" />
        )}
      </div>

      <Menu
        onAction={(value) => {
          if (value === 'open') onOpen(city);
          if (value === 'remove') dispatch(removeCity(city.id));
        }}
      >
        <MenuTrigger className="icon-button city-card-menu" aria-label={`More options for ${city.name}`}>
          <FiMoreHorizontal aria-hidden="true" />
        </MenuTrigger>
        <MenuContent className="nav-menu">
          <MenuItem value="open">
            <FiMaximize2 aria-hidden="true" />
            Show details
          </MenuItem>
          <MenuItem value="remove" className="danger">
            <FiTrash2 aria-hidden="true" />
            Remove
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );
};

CityCard.propTypes = {
  city: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    name: PropTypes.string.isRequired,
    region: PropTypes.string,
    country: PropTypes.string,
  }).isRequired,
  onOpen: PropTypes.func.isRequired,
};

export default CityCard;
