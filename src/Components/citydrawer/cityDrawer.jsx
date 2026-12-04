import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { X } from 'lucide-react';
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
export const CityPanel = ({ city }) => (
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

// The sheet opens just short of the top. Scrolling the details up first lifts
// it to full screen, where it sticks; scrolling back to the top and pulling
// down lowers it again, and a further pull (or the X) closes it.
const SNAP_POINTS = [0.93, 1];

// Building every card while the sheet slides in makes the slide stutter on
// phones, so details that arrive mid-slide wait until it's nearly in place
// (the spring's tail after this is a few pixels; its settle event comes
// much later, and not at all when the page loads with the sheet open).
const REVEAL_AFTER_MS = 400;

// Phone and tablet: details open in a bottom sheet.
const CityDrawer = ({ city = null, onClose }) => {
  const cityId = city ? city.id : null;
  const [revealedId, setRevealedId] = useState(null);

  useEffect(() => {
    if (cityId === null) return undefined;
    const timer = setTimeout(() => setRevealedId(cityId), REVEAL_AFTER_MS);
    return () => clearTimeout(timer);
  }, [cityId]);

  return (
    <Drawer
      open={city !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      snapPoints={SNAP_POINTS}
      defaultSnapPoint={SNAP_POINTS[0]}
      expandOnScroll
    >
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
          {city && <WeatherDetails id={city.id} deferReveal={revealedId !== cityId} />}
        </div>
      </DrawerContent>
    </Drawer>
  );
};

CityDrawer.propTypes = {
  city: cityShape,
  onClose: PropTypes.func.isRequired,
};

export default CityDrawer;
