import React, {
  useEffect, useLayoutEffect, useRef, useState,
} from 'react';
import PropTypes from 'prop-types';
import {
  Drawer, DrawerBackdrop, DrawerContent, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { ScrollArea, ScrollAreaContent, ScrollAreaViewport } from '@ui-sdk/react/scroll-area';
import { ChevronDown, X } from 'lucide-react';
import WeatherDetails from '../detailspage/lazyDetails';
import SaveCityButton, { cityShape } from './saveCityButton';
import { regionOf } from './cityPanel';
import growFrom, { cardFor, shrinkInto, takeSheetOrigin } from './growFrom';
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

// On phones ui-sdk would hand the sheet to native scroll snapping, which
// lands hard at the top and won't follow a finger back down; its own spring
// does both. A slower spring with less overshoot eases into the top.
const PHYSICS = { response: 0.42, momentumDampingRatio: 0.95 };

// how long the cards keep their frost after the sheet leaves the top: its
// blur follows the spring down to nothing first (see sky.css)
const UNFROST_AFTER_MS = 500;

const CityDrawer = ({ city = null, onClose }) => {
  const cityId = city ? city.id : null;
  const [revealedId, setRevealedId] = useState(null);
  const [snapPoint, setSnapPoint] = useState(SNAP_POINTS[0]);
  const scrollRef = useRef(null);
  const sheetRef = useRef(null);
  // opened from a card: the card grows into the sheet, which stays hidden
  // as it slides in beneath until the card has landed in its place
  const [growing, setGrowing] = useState(null);
  // closing into its card: hidden from the first frame, as the card's
  // copy shrinks from where it was
  const [shrinking, setShrinking] = useState(false);
  const full = snapPoint === SNAP_POINTS[1];
  const [frosted, setFrosted] = useState(false);
  const unfrost = useRef(0);

  // counted from when the finger lifts, as a drag down can outlast it
  const settleFrost = () => {
    clearTimeout(unfrost.current);
    if (full) setFrosted(true);
    else unfrost.current = setTimeout(() => setFrosted(false), UNFROST_AFTER_MS);
  };
  useEffect(settleFrost, [full]);
  useEffect(() => () => clearTimeout(unfrost.current), []);

  // (layout effects run first, so the reveal below knows it's growing)
  const grows = useRef(false);
  const openId = useRef(null);
  useLayoutEffect(() => {
    openId.current = cityId;
    if (cityId === null) return;
    setShrinking(false);
    const card = takeSheetOrigin();
    grows.current = Boolean(card) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (grows.current) setGrowing({ card, id: cityId });
  }, [cityId]);

  // Each city opens at the lower point. Growing from a card, the details
  // wait until it has landed (below): building them while it grows makes
  // it stutter.
  useEffect(() => {
    if (cityId === null) return undefined;
    setSnapPoint(SNAP_POINTS[0]);
    if (grows.current) return undefined;
    const timer = setTimeout(() => setRevealedId(cityId), REVEAL_AFTER_MS);
    return () => clearTimeout(timer);
  }, [cityId]);

  useEffect(() => {
    if (!growing) return undefined;
    // only while the city it grew for is still the one open
    const reveal = () => {
      if (openId.current === growing.id) setRevealedId(growing.id);
    };
    const grow = sheetRef.current && growFrom(growing.card, sheetRef.current, SNAP_POINTS[0]);
    if (!grow) {
      setGrowing(null);
      reveal();
      return undefined;
    }
    let live = true;
    grow.landed.then(() => {
      if (live) setGrowing(null);
      grow.done();
      // landing clears `growing`, and with it this effect: the reveal can't
      // be its to cancel
      setTimeout(reveal, 60);
    });
    return () => {
      live = false;
    };
  }, [growing]);

  // Mirrors the sheet's --drawer-expand onto the page beneath it (see
  // sky.css), each frame while it's open and for a moment after it closes
  // (one loop at a time: a city opened meanwhile takes it over)
  const mirror = useRef({ frame: 0, stopAt: Infinity, last: -1 });
  useEffect(() => {
    if (cityId === null) return undefined;
    const m = mirror.current;
    const write = (e) => {
      if (e === m.last) return;
      m.last = e;
      document.querySelectorAll('.app-shell > :not(.sky), .sheet-backdrop')
        .forEach((el) => el.style.setProperty('--sheet-expand', e));
    };
    const tick = (now) => {
      const sheet = sheetRef.current;
      const raw = sheet ? parseFloat(getComputedStyle(sheet).getPropertyValue('--drawer-expand')) : 0;
      write(Math.round(Math.min(1, (raw || 0) * 1.1) * 1000) / 1000);
      if (now < m.stopAt) m.frame = requestAnimationFrame(tick);
      else write(0);
    };
    cancelAnimationFrame(m.frame);
    m.stopAt = Infinity;
    m.frame = requestAnimationFrame(tick);
    return () => { m.stopAt = performance.now() + 800; };
  }, [cityId]);
  useEffect(() => () => cancelAnimationFrame(mirror.current.frame), []);

  const close = () => {
    const card = cardFor(cityId);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shrink = card && !still && sheetRef.current && shrinkInto(card, sheetRef.current);
    if (shrink) setShrinking(true);
    onClose();
  };

  const lower = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    setSnapPoint(SNAP_POINTS[0]);
  };

  return (
    <Drawer
      open={city !== null}
      onOpenChange={(open) => { if (!open) close(); }}
      snapPoints={SNAP_POINTS}
      snapPoint={snapPoint}
      onSnapPointChange={setSnapPoint}
      expandOnScroll
      driver="pointer"
      physics={PHYSICS}
    >
      <DrawerBackdrop className="sheet-backdrop" />
      <DrawerContent
        className="sheet"
        initialFocus="content"
        ref={sheetRef}
        data-ghosted={growing || shrinking ? '' : undefined}
        data-frosted={frosted || undefined}
        onPointerUp={settleFrost}
        onTouchEnd={settleFrost}
      >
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
              <button type="button" className="icon-button sheet-close" aria-label="Close" onClick={close}>
                <X className="sheet-close-x" aria-hidden="true" />
                <ChevronDown className="sheet-close-down" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {/* The scroll area marks when the details have scrolled up under
            the header (it drops data-at-y-start), and the header turns to
            glass from that in CSS, with no re-render per scroll. */}
        <ScrollArea className="sheet-scroll-area">
          <ScrollAreaViewport className="sheet-scroll" ref={scrollRef}>
            <ScrollAreaContent>
              {city && <WeatherDetails id={city.id} deferReveal={revealedId !== cityId} />}
            </ScrollAreaContent>
          </ScrollAreaViewport>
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
