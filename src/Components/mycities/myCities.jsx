import React from 'react';
import { useSelector } from 'react-redux';
import { Link, useSearchParams } from 'react-router-dom';
import { FiSearch, FiPlus } from 'react-icons/fi';
import CityCard from './cityCard';
import RefreshStatus from './refreshStatus';
import CityDrawer, { CityPanel } from '../citydrawer/cityDrawer';
import useMediaQuery, { DESKTOP } from '../../hooks/useMediaQuery';
import './myCities.css';

const MyCities = () => {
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
              <FiPlus aria-hidden="true" />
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
            <FiSearch aria-hidden="true" />
            Find a city
          </Link>
        </div>
      ) : (
        <div className="split">
          <ul className="city-grid" aria-label="Saved cities">
            {cities.map((city) => (
              <CityCard
                key={city.id}
                city={city}
                selected={isDesktop && selected !== null && selected.id === city.id}
                onOpen={open}
              />
            ))}
          </ul>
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
