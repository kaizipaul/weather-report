import React from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import {
  Menu, MenuContent, MenuItem, MenuTrigger,
} from '@ui-sdk/react/menu';
import {
  EllipsisVertical, GripVertical, Maximize2, Trash2,
} from 'lucide-react';
import Odometer from '../odometer/odometer';
import WeatherIcon from '../weathericon/weatherIcon';
import { SortableItem, SortableHandle } from './sortable';
import { cityShape } from '../citydrawer/saveCityButton';
import { removeCity } from '../../Redux/cities/cities';
import tempGradient from '../../lib/tempScale';
import { setSheetOrigin } from '../citydrawer/growFrom';
import { sinkCard, useRipple } from './cardMotion';

// Today's low-high as a bar on a scale shared by all the cards, with a dot
// at the current temperature.
const RangeBar = ({
  low, high, now, scale,
}) => {
  const [min, max] = scale;
  const span = Math.max(1, max - min);
  const at = (t) => Math.min(1, Math.max(0, (t - min) / span));
  return (
    <span className="city-range" aria-label={`Low ${Math.round(low)}°, high ${Math.round(high)}°`}>
      <span className="range-value">{`${Math.round(low)}°`}</span>
      <span className="range-track" aria-hidden="true" style={{ '--temp-gradient': tempGradient(min, max) }}>
        <span className="range-bar" style={{ '--from': at(low), '--to': at(high) }} />
        <span className="range-now" style={{ '--at': at(now) }} />
      </span>
      <span className="range-value is-high">{`${Math.round(high)}°`}</span>
    </span>
  );
};

RangeBar.propTypes = {
  low: PropTypes.number.isRequired,
  high: PropTypes.number.isRequired,
  now: PropTypes.number.isRequired,
  scale: PropTypes.arrayOf(PropTypes.number).isRequired,
};

const CityCard = ({
  city, selected = false, scale = null, onOpen,
}) => {
  const dispatch = useDispatch();
  const weather = useSelector((state) => state.cities.weather[city.id]);

  const ripple = useRipple(weather?.updatedAt);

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
        onClick={(e) => {
          setSheetOrigin(e.currentTarget.closest('.city-card'));
          onOpen(city);
        }}
        aria-current={selected ? 'true' : undefined}
        aria-label={`Open weather for ${city.name}`}
      />

      <span className="city-card-ripple" aria-hidden="true" ref={ripple} />

      <div className="city-card-top">
        <div className="city-card-place">
          <h2 className="city-name">{city.name}</h2>
          <p className="city-meta" title={[city.region, city.country].filter(Boolean).join(', ')}>
            {ready && <time>{weather.localTime}</time>}
            <span>{city.country || city.region}</span>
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
              <WeatherIcon
                code={weather.code}
                isDay={weather.isDay}
                moonPhase={weather.moonPhase}
                size={18}
              />
              <span>{weather.conditions}</span>
            </p>
            <RangeBar
              low={weather.low}
              high={weather.high}
              now={weather.temperature}
              scale={scale || [weather.low, weather.high]}
            />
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
          if (value === 'remove') sinkCard(city.id).then(() => dispatch(removeCity(city.id)));
        }}
      >
        <MenuTrigger className="icon-button city-card-menu" aria-label={`More options for ${city.name}`}>
          <EllipsisVertical aria-hidden="true" />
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
  scale: PropTypes.arrayOf(PropTypes.number),
  onOpen: PropTypes.func.isRequired,
};

export default CityCard;
