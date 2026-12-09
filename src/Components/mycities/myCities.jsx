import React, { useEffect, useLayoutEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import CityCard from './cityCard';
import { SortableList } from './sortable';
import useFlip from '../../hooks/useFlip';
import { useSurfacing } from './cardMotion';
import { reorderCities, selectCity } from '../../Redux/cities/cities';
import SceneChip from '../sky/sceneChip';
import { cityShape } from '../citydrawer/saveCityButton';
import RefreshStatus from './refreshStatus';
import { LocationsMenu, LocationsPill } from './locationControls';
import FullScreen, { loadFullScreen } from '../fullscreen/lazyFullScreen';
import { enterFullscreen, isBrowserFullscreen, leaveFullscreen } from '../../lib/fullscreen';
import { setFullOrigin, shrinkToPanel } from '../fullscreen/fullOrigin';
import EmptyCities from './emptyCities';
import CityDrawer from '../citydrawer/lazyCityDrawer';
import CityPanel from '../citydrawer/cityPanel';
import useMediaQuery, { DESKTOP } from '../../hooks/useMediaQuery';
import './myCities.css';

// Renders the cards in the list's current (possibly mid-drag) order.
const Cards = ({
  order, cities, listRef, selectedId, onOpen,
}) => {
  useFlip(listRef, order.join(','));
  useSurfacing(order.join(','));
  const byId = new Map(cities.map((c) => [String(c.id), c]));
  // one temperature scale for every card, so the range bars line up
  const weather = useSelector((state) => state.cities.weather);
  const ranges = cities.map((c) => weather[c.id]).filter((w) => w && w.low !== undefined);
  const scale = ranges.length
    ? [Math.min(...ranges.map((w) => w.low)), Math.max(...ranges.map((w) => w.high))]
    : null;
  return order.map((key) => byId.get(key)).filter(Boolean).map((city) => (
    <CityCard
      key={city.id}
      city={city}
      selected={selectedId === city.id}
      scale={scale}
      onOpen={onOpen}
    />
  ));
};

Cards.propTypes = {
  order: PropTypes.arrayOf(PropTypes.string).isRequired,
  cities: PropTypes.arrayOf(cityShape).isRequired,
  // eslint-disable-next-line react/forbid-prop-types
  listRef: PropTypes.object.isRequired,
  selectedId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onOpen: PropTypes.func.isRequired,
};

const MyCities = () => {
  const dispatch = useDispatch();
  const listRef = useRef(null);
  const cities = useSelector((state) => state.cities.items);
  const isDesktop = useMediaQuery(DESKTOP);
  const [params, setParams] = useSearchParams();

  // the open city lives in the url (?city=id), so it survives reloads and back works
  const fromUrl = cities.find((c) => String(c.id) === params.get('city')) || null;
  // on desktop the panel always shows something: default to the first city
  const selected = fromUrl || (isDesktop ? cities[0] || null : null);

  // tapping a card is an explicit pick too: the sky follows it
  const open = (city) => {
    dispatch(selectCity(city.id));
    setParams({ city: String(city.id) }, { replace: isDesktop });
  };
  const close = () => setParams({}, { replace: true });

  // Full screen (desktop): ?full=1 shows the open city in the style chosen
  // in Settings; ?full=window the same within the window (Expand), without
  // the browser's full screen; ?full=show is the slideshow, which moves
  // ?city along. `from` is the panel it grows out of, if any.
  const full = isDesktop && cities.length > 0 ? params.get('full') : null;
  // a city opened by its link (the sidebar's saved cities, back and
  // forward, a reload) is a pick too: the sky follows it as from a card
  // (the slideshow moves ?city along without picking)
  const openId = fromUrl?.id;
  useEffect(() => {
    if (openId !== undefined && full !== 'show') dispatch(selectCity(openId));
  }, [openId, full, dispatch]);
  const openFull = (mode, city = selected || cities[0], from = null) => {
    if (!city) return;
    // the window fills the screen first; then the panel opens out
    setFullOrigin(from, mode === 'window' ? undefined : enterFullscreen());
    setParams({ city: String(city.id), full: mode });
  };
  // Leaving: out of the browser's full screen first, then the view's glass
  // closes into the panel; the view unmounts only once it sits there.
  const closing = useRef(false);
  const shrink = useRef(null);
  const exitFull = () => {
    if (closing.current) return;
    closing.current = true;
    const city = selected;
    const close = () => {
      closing.current = false;
      setParams(city ? { city: String(city.id) } : {}, { replace: true });
    };
    leaveFullscreen().then(() => {
      const panel = document.querySelector('.split-detail .city-panel');
      const back = panel && shrinkToPanel(panel, document.querySelector('.fs'));
      if (!back) {
        close();
        return;
      }
      back.landed.then(() => {
        shrink.current = back;
        close();
      });
    });
  };
  useLayoutEffect(() => {
    if (full || !shrink.current) return;
    shrink.current.remove();
    shrink.current = null;
  }, [full]);

  // fetched ahead, so opening it doesn't wait on the network
  useEffect(() => {
    if (!isDesktop) return undefined;
    const timer = setTimeout(() => loadFullScreen().catch(() => {}), 2000);
    return () => clearTimeout(timer);
  }, [isDesktop]);

  // F opens the city full screen, Shift+F the slideshow, E expands it to
  // the window (not while typing)
  const shortcut = useRef(openFull);
  shortcut.current = openFull;
  useEffect(() => {
    if (!isDesktop) return undefined;
    const key = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !['KeyF', 'KeyE'].includes(e.code)) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      if (new URLSearchParams(window.location.search).get('full')) return;
      if (e.code === 'KeyE' && (e.shiftKey || isBrowserFullscreen())) return;
      e.preventDefault();
      const panel = document.querySelector('.split-detail .city-panel');
      if (e.code === 'KeyE') shortcut.current('window', undefined, panel);
      else if (e.shiftKey) shortcut.current('show');
      else shortcut.current('1', undefined, panel);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [isDesktop]);

  return (
    <section className="my-cities">
      <div className="page-header">
        <div className="page-heading">
          <h1 className="page-title">My Locations</h1>
          <SceneChip />
        </div>
        {cities.length > 0 && (
          <div className="page-actions">
            <RefreshStatus />
            {isDesktop && <LocationsMenu onSlideshow={() => openFull('show')} />}
          </div>
        )}
      </div>
      {cities.length > 0 && !isDesktop && <LocationsPill />}

      {cities.length === 0 ? (
        <EmptyCities />
      ) : (
        <div className="split">
          <SortableList
            ref={listRef}
            className="city-grid"
            aria-label="Saved locations"
            value={cities.map((c) => String(c.id))}
            onValueChange={(order) => dispatch(reorderCities(order))}
            label={(key) => (cities.find((c) => String(c.id) === key) || {}).name}
          >
            {({ order }) => (
              <Cards
                order={order}
                cities={cities}
                listRef={listRef}
                selectedId={isDesktop && selected ? selected.id : null}
                onOpen={open}
              />
            )}
          </SortableList>
          <p id="reorder-help" className="sr-only">
            Press Space to pick up a city, the arrow keys to move it, and Space again to drop it.
          </p>
          {isDesktop && selected && (
            <div className="split-detail">
              <CityPanel
                key={selected.id}
                city={selected}
                onFullScreen={(panel) => openFull('1', selected, panel)}
                onExpand={(panel) => openFull('window', selected, panel)}
              />
            </div>
          )}
        </div>
      )}

      {!isDesktop && <CityDrawer city={selected} onClose={close} />}
      {full && selected && (
        <FullScreen
          slideshow={full === 'show'}
          windowed={full === 'window'}
          city={selected}
          cities={cities}
          onPick={(city) => {
            // (the slideshow's next city isn't picked on the way out)
            if (closing.current) return;
            // a city chosen from the menu is the sky's city after, as a tap
            // on its card is; the slideshow only passes through
            if (full !== 'show') dispatch(selectCity(city.id));
            setParams({ city: String(city.id), full }, { replace: true });
          }}
          onExit={exitFull}
        />
      )}
    </section>
  );
};

export default MyCities;
