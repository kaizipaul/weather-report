import React from 'react';
import { Link } from 'react-router-dom';
import { FiSearch } from 'react-icons/fi';
import './myCities.css';

const MyCities = () => (
  <section>
    <h1 className="page-title">My Cities</h1>
    <div className="card empty-state">
      <p className="empty-title">No cities added yet</p>
      <p className="muted">Search for a city to see its current weather.</p>
      <Link to="/search" className="primary-link">
        <FiSearch aria-hidden="true" />
        Find a city
      </Link>
    </div>
  </section>
);

export default MyCities;
