import React from 'react';
import PropTypes from 'prop-types';
import {
  Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { X } from 'lucide-react';
import WeatherDetails from '../detailspage/detailsPage';
import SaveCityButton, { cityShape } from './saveCityButton';
import './cityDrawer.css';

const placeOf = (city) => [city.name, city.country].filter(Boolean).join(', ');
// The sheet's hero already shows the city name, so its header names the
// region and country instead.
const regionOf = (city) => [city.region, city.country]
  .filter((part, i, all) => part && all.indexOf(part) === i && part !== city.name)
  .join(' · ') || city.name;

// Desktop: details sit in a panel beside the list.
export const CityPanel = ({ city }) => (
  <section className="city-panel" aria-label={`Weather for ${city.name}`}>
    <header className="panel-header">
      <p className="eyebrow panel-place">{placeOf(city)}</p>
      <SaveCityButton city={city} />
    </header>
    <WeatherDetails id={city.id} />
  </section>
);

CityPanel.propTypes = { city: cityShape.isRequired };

// Phone and tablet: details open in a bottom sheet.
const CityDrawer = ({ city = null, onClose }) => (
  <Drawer open={city !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DrawerBackdrop className="sheet-backdrop" />
    <DrawerContent className="sheet" initialFocus="content">
      <div className="sheet-grip" aria-hidden="true" />
      <div className="sheet-header">
        <DrawerTitle className="eyebrow sheet-title">
          {city && <span className="sr-only">{`${city.name}, `}</span>}
          {city ? regionOf(city) : ''}
        </DrawerTitle>
        <div className="sheet-actions">
          {city && <SaveCityButton city={city} compact />}
          <DrawerClose className="icon-button sheet-close" aria-label="Close">
            <X aria-hidden="true" />
          </DrawerClose>
        </div>
      </div>
      <div className="sheet-scroll">
        {city && <WeatherDetails id={city.id} />}
      </div>
    </DrawerContent>
  </Drawer>
);

CityDrawer.propTypes = {
  city: cityShape,
  onClose: PropTypes.func.isRequired,
};

export default CityDrawer;
