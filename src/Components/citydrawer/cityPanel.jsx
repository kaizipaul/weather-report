import React, { useSyncExternalStore } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@ui-sdk/react/button';
import { Expand, Maximize } from 'lucide-react';
import { isBrowserFullscreen, subscribeFullscreen } from '../../lib/fullscreen';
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
// Expand fills the window with the full screen view; once the browser
// already fills the screen, that's the same as Full screen, so it steps aside.
const CityPanel = ({ city, onFullScreen = null, onExpand = null }) => {
  const browserFull = useSyncExternalStore(subscribeFullscreen, isBrowserFullscreen, () => false);
  return (
    <section className="city-panel" aria-label={`Weather for ${city.name}`}>
      <header className="panel-header">
        <p className="eyebrow panel-place">
          <span className="sr-only">{`${city.name}, `}</span>
          {regionOf(city)}
        </p>
        <div className="panel-actions">
          {onExpand && !browserFull && (
          <Button
            className="pill-button is-round"
            aria-label="Expand"
            title="Expand to the window (E)"
            onClick={(e) => onExpand(e.currentTarget.closest('.city-panel'))}
          >
            <Expand aria-hidden="true" />
          </Button>
          )}
          {onFullScreen && (
          <Button
            className="pill-button is-round"
            aria-label="Full screen"
            title="Full screen (F)"
            onClick={(e) => onFullScreen(e.currentTarget.closest('.city-panel'))}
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
};

CityPanel.propTypes = {
  city: cityShape.isRequired,
  onFullScreen: PropTypes.func,
  onExpand: PropTypes.func,
};

export default CityPanel;
