import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { FiSearch, FiPlus } from 'react-icons/fi';
import CityCard from './cityCard';
import CityDrawer from '../citydrawer/cityDrawer';
import './myCities.css';

const MyCities = () => {
  const cities = useSelector((state) => state.cities.items);
  const [openCity, setOpenCity] = useState(null);

  return (
    <section>
      <div className="page-header">
        <h1 className="page-title">My Cities</h1>
        {cities.length > 0 && (
          <Link to="/search" className="pill-link">
            <FiPlus aria-hidden="true" />
            Add city
          </Link>
        )}
      </div>

      {cities.length === 0 ? (
        <div className="card empty-state">
          <p className="empty-title">No cities added yet</p>
          <p className="muted">Search for a city, then tap “Add to My Cities”.</p>
          <Link to="/search" className="primary-link">
            <FiSearch aria-hidden="true" />
            Find a city
          </Link>
        </div>
      ) : (
        <ul className="city-grid">
          {cities.map((city) => (
            <CityCard key={city.id} city={city} onOpen={setOpenCity} />
          ))}
        </ul>
      )}

      <CityDrawer city={openCity} onClose={() => setOpenCity(null)} />
    </section>
  );
};

export default MyCities;
