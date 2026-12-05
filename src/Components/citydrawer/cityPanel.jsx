import React from 'react';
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
const CityPanel = ({ city }) => (
  <section className="city-panel" aria-label={`Weather for ${city.name}`}>
    <header className="panel-header">
      <p className="eyebrow panel-place">
        <span className="sr-only">{`${city.name}, `}</span>
        {regionOf(city)}
      </p>
      <SaveCityButton city={city} />
    </header>
    <WeatherDetails id={city.id} />
  </section>
);

CityPanel.propTypes = { city: cityShape.isRequired };

export default CityPanel;
