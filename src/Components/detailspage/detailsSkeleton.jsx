import React from 'react';
import './detailspage.css';

// The details' placeholder, kept apart from the details themselves so it can
// show while their code is still downloading: just the sky (or the page) and
// two quiet dashes where the temperature will be, no shimmering boxes.
const DetailsSkeleton = () => (
  <div className="details details-pending" aria-busy="true" aria-label="Loading weather">
    <div className="pending-temperature" aria-hidden="true">
      <span />
      <span />
    </div>
  </div>
);

export default DetailsSkeleton;
