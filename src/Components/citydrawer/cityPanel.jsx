import React from 'react';
import PropTypes from 'prop-types';
import { Button } from '@ui-sdk/react/button';
import { Maximize } from 'lucide-react';
import WeatherDetails from '../detailspage/lazyDetails';
import SaveCityButton, { cityShape } from './saveCityButton';
import './cityDrawer.css';

// The hero below already shows the city name, so headers name the
// region and country instead (screen readers still hear the city first).
// WeatherAPI regions can nest ("City of London, Greater London"); keep the broadest part.
export const regionOf = (city) => [city.region?.split(',').pop().trim(), city.country]
  .filter((part, i, all) => part && all.indexOf(part) === i && part !== city.name)
  .join(' · ') || city.name;

// Desktop: details sit in a panel beside the list.
const CityPanel = ({ city, onFullScreen = null }) => (
  <section className="city-panel" aria-label={`Weather for ${city.name}`}>
    <header className="panel-header">
      <p className="eyebrow panel-place">
        <span className="sr-only">{`${city.name}, `}</span>
        {regionOf(city)}
      </p>
      <div className="panel-actions">
        {onFullScreen && (
          <Button
            className="pill-button is-round"
            aria-label="Full screen"
            title="Full screen (F)"
            onClick={onFullScreen}
          >
            <Maximize aria-hidden="true" />
          </Button>
        )}
        <SaveCityButton city={city} />
      </div>
    </header>
    <WeatherDetails id={city.id} />
  </section>
);

CityPanel.propTypes = {
  city: cityShape.isRequired,
  onFullScreen: PropTypes.func,
};

export default CityPanel;
