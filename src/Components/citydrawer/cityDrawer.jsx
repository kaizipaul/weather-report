import React from 'react';
import PropTypes from 'prop-types';
import {
  Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { ChevronDown, X } from 'lucide-react';
import WeatherDetails from '../detailspage/detailsPage';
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

// Phone and tablet: details open in a bottom sheet. At full screen the
// header goes compact: the place and save button fade away and the X turns
// into a chevron that lowers the sheet again, bringing them back.
const CityDrawer = ({ city = null, onClose }) => {
  const [snapPoint, setSnapPoint] = React.useState(SNAP_POINTS[0]);
  const scrollRef = React.useRef(null);
  const full = snapPoint === SNAP_POINTS[1];

  // each city opens at the lower point
  const cityId = city?.id;
  React.useEffect(() => { if (cityId != null) setSnapPoint(SNAP_POINTS[0]); }, [cityId]);

  const lower = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    setSnapPoint(SNAP_POINTS[0]);
  };

  return (
    <Drawer
      open={city !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      snapPoints={SNAP_POINTS}
      snapPoint={snapPoint}
      onSnapPointChange={setSnapPoint}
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
            {city && (
              <div className="sheet-save" inert={full}>
                <SaveCityButton city={city} compact />
              </div>
            )}
            {full ? (
              <button type="button" className="icon-button sheet-close" aria-label="Lower details" onClick={lower}>
                <X className="sheet-close-x" aria-hidden="true" />
                <ChevronDown className="sheet-close-down" aria-hidden="true" />
              </button>
            ) : (
              <DrawerClose className="icon-button sheet-close" aria-label="Close">
                <X className="sheet-close-x" aria-hidden="true" />
                <ChevronDown className="sheet-close-down" aria-hidden="true" />
              </DrawerClose>
            )}
          </div>
        </div>
        <div className="sheet-scroll" ref={scrollRef}>
          {city && <WeatherDetails id={city.id} />}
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
