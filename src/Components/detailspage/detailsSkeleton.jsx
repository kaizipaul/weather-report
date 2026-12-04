import React from 'react';
import './detailspage.css';

// The details' placeholder, kept apart from the details themselves so it can
// show while their code is still downloading.
const DetailsSkeleton = () => (
  <div className="details" aria-busy="true" aria-label="Loading weather">
    <div className="skeleton skeleton-hero" />
    <div className="skeleton skeleton-hourly" />
    <div className="skeleton skeleton-daily" />
    <div className="stat-grid">
      {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton skeleton-card" />)}
    </div>
  </div>
);

export default DetailsSkeleton;
