import React from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import {
  Menu, MenuContent, MenuItem, MenuTrigger,
} from '@ui-sdk/react/menu';
import {
  Ellipsis, GripVertical, Maximize2, Trash2,
} from 'lucide-react';
import Odometer from '../odometer/odometer';
import WeatherIcon from '../weathericon/weatherIcon';
import { SortableItem, SortableHandle } from './sortable';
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
    <SortableItem value={String(city.id)} className={classes.join(' ')}>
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
              <WeatherIcon code={weather.code} isDay={weather.isDay} size={18} />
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

      <SortableHandle className="icon-button city-card-grip" aria-label={`Reorder ${city.name}`}>
        <GripVertical aria-hidden="true" />
      </SortableHandle>

      <Menu
        onAction={(value) => {
          if (value === 'open') onOpen(city);
          if (value === 'remove') dispatch(removeCity(city.id));
        }}
      >
        <MenuTrigger className="icon-button city-card-menu" aria-label={`More options for ${city.name}`}>
          <Ellipsis aria-hidden="true" />
        </MenuTrigger>
        <MenuContent className="pop-menu">
          <MenuItem value="open">
            <Maximize2 aria-hidden="true" />
            Show details
          </MenuItem>
          <MenuItem value="remove" className="danger">
            <Trash2 aria-hidden="true" />
            Remove
          </MenuItem>
        </MenuContent>
      </Menu>
    </SortableItem>
  );
};

CityCard.propTypes = {
  city: cityShape.isRequired,
  selected: PropTypes.bool,
  onOpen: PropTypes.func.isRequired,
};

export default CityCard;
