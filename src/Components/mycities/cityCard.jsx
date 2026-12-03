import React from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import {
  Menu, MenuContent, MenuItem, MenuTrigger,
} from '@ui-sdk/react/menu';
import { FiMoreHorizontal, FiTrash2, FiMaximize2 } from 'react-icons/fi';
import Odometer from '../odometer/odometer';
import { cityShape } from '../citydrawer/saveCityButton';
import { removeCity } from '../../Redux/cities/cities';

const CityCard = ({ city, selected = false, onOpen }) => {
  const dispatch = useDispatch();
  const weather = useSelector((state) => state.cities.weather[city.id]);

  const ready = weather && weather.temperature !== undefined;
  const classes = ['card', 'city-card'];
  if (ready && !weather.isDay) classes.push('is-night');
  if (selected) classes.push('is-selected');

  return (
    <li className={classes.join(' ')}>
      {/* the whole card opens the details; the menu sits above this layer */}
      <button
        type="button"
        className="city-card-open"
        onClick={() => onOpen(city)}
        aria-current={selected ? 'true' : undefined}
        aria-label={`Open weather for ${city.name}`}
      />

      <div className="city-card-top">
        <div className="city-card-place">
          <h2 className="city-name">{city.name}</h2>
          <p className="city-meta" title={[city.region, city.country].filter(Boolean).join(', ')}>
            {city.country || city.region}
            {ready && (
              <>
                <span aria-hidden="true"> · </span>
                <time>{weather.localTime}</time>
              </>
            )}
          </p>
        </div>
        <p className="city-temp">
          {ready
            ? <Odometer value={weather.temperature} suffix="°" />
            : <span className="skeleton temp-skeleton" />}
        </p>
      </div>

      <div className="city-card-bottom">
        {ready && (
          <>
            <p className="city-conditions">
              <img
                src={weather.icon}
                alt=""
                width="24"
                height="24"
                onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
              />
              <span>{weather.conditions}</span>
            </p>
            <p className="city-hilo">
              {`H ${Math.round(weather.high)}°  L ${Math.round(weather.low)}°`}
            </p>
          </>
        )}
        {!ready && weather && weather.status === 'error' && (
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
        <MenuContent className="pop-menu">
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
  city: cityShape.isRequired,
  selected: PropTypes.bool,
  onOpen: PropTypes.func.isRequired,
};

export default CityCard;
