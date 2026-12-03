import React, { useRef } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import CityCard from './cityCard';
import { SortableList } from './sortable';
import useFlip from '../../hooks/useFlip';
import { reorderCities } from '../../Redux/cities/cities';
import { cityShape } from '../citydrawer/saveCityButton';
import RefreshStatus from './refreshStatus';
import CityDrawer, { CityPanel } from '../citydrawer/cityDrawer';
import useMediaQuery, { DESKTOP } from '../../hooks/useMediaQuery';
import './myCities.css';

// Renders the cards in the list's current (possibly mid-drag) order.
const Cards = ({
  order, cities, listRef, selectedId, onOpen,
}) => {
  useFlip(listRef, order.join(','));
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

  const open = (city) => setParams({ city: String(city.id) }, { replace: isDesktop });
  const close = () => setParams({}, { replace: true });

  return (
    <section className="my-cities">
      <div className="page-header">
        <h1 className="page-title">My Cities</h1>
        {cities.length > 0 && (
          <div className="page-actions">
            <RefreshStatus />
            <Link to="/search" className="pill-link">
              <Plus aria-hidden="true" />
              Add city
            </Link>
          </div>
        )}
      </div>

      {cities.length === 0 ? (
        <div className="card empty-state">
          <p className="empty-title">No cities added yet</p>
          <p className="muted">Search for a city, then choose “Add to My Cities”.</p>
          <Link to="/search" className="pill-button is-primary empty-cta">
            <Search aria-hidden="true" />
            Find a city
          </Link>
        </div>
      ) : (
        <div className="split">
          <SortableList
            ref={listRef}
            className="city-grid"
            aria-label="Saved cities"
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
              <CityPanel key={selected.id} city={selected} />
            </div>
          )}
        </div>
      )}

      {!isDesktop && <CityDrawer city={selected} onClose={close} />}
    </section>
  );
};

export default MyCities;
