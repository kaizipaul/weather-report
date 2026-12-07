import React from 'react';
import './detailspage.css';

// The details' placeholder, kept apart from the details themselves so it can
// show while their code is still downloading: just the sky (or the page) and
// two quiet dashes where the temperature will be, no shimmering boxes.
const DetailsSkeleton = () => (
  <div className="details details-pending" aria-busy="true" aria-label="Loading weather">
    <section className="hero" aria-hidden="true">
      <h2 className="city-heading">&nbsp;</h2>
      <p className="temperature-main">
        <span className="pending-temperature">
          <span />
          <span />
        </span>
      </p>
    </section>
  </div>
);

export default DetailsSkeleton;
