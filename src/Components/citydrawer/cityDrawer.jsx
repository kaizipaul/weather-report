import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { ScrollArea, ScrollAreaContent, ScrollAreaViewport } from '@ui-sdk/react/scroll-area';
import { ChevronDown, X } from 'lucide-react';
import WeatherDetails from '../detailspage/lazyDetails';
import SaveCityButton, { cityShape } from './saveCityButton';
import { regionOf } from './cityPanel';
import './cityDrawer.css';

// The sheet opens just short of the top. Scrolling the details up first lifts
// it to full screen, where it sticks; scrolling back to the top and pulling
// down lowers it again, and a further pull (or the X) closes it.
const SNAP_POINTS = [0.93, 1];

// Building every card while the sheet slides in makes the slide stutter on
// phones, so details that arrive mid-slide wait until it's nearly in place
// (the spring's tail after this is a few pixels; its settle event comes
// much later, and not at all when the page loads with the sheet open).
const REVEAL_AFTER_MS = 400;

const CityDrawer = ({ city = null, onClose }) => {
  const cityId = city ? city.id : null;
  const [revealedId, setRevealedId] = useState(null);
  const [snapPoint, setSnapPoint] = useState(SNAP_POINTS[0]);
  const scrollRef = useRef(null);
  const full = snapPoint === SNAP_POINTS[1];

  // each city opens at the lower point
  useEffect(() => {
    if (cityId === null) return undefined;
    setSnapPoint(SNAP_POINTS[0]);
    const timer = setTimeout(() => setRevealedId(cityId), REVEAL_AFTER_MS);
    return () => clearTimeout(timer);
  }, [cityId]);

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
        {/* The scroll area tracks how far the details have scrolled up
            under the header (--scroll-area-overflow-y-start), and the
            frosted edge grows from it in CSS, with no re-render per scroll. */}
        <ScrollArea className="sheet-scroll-area">
          <ScrollAreaViewport className="sheet-scroll" ref={scrollRef}>
            <ScrollAreaContent>
              {city && <WeatherDetails id={city.id} deferReveal={revealedId !== cityId} />}
            </ScrollAreaContent>
          </ScrollAreaViewport>
          <div className="sheet-frost" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </ScrollArea>
      </DrawerContent>
    </Drawer>
  );
};

CityDrawer.propTypes = {
  city: cityShape,
  onClose: PropTypes.func.isRequired,
};

export default CityDrawer;
