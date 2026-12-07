import React, { lazy, Suspense } from 'react';
import DetailsSkeleton from './detailsSkeleton';

// The details load on demand (only once a city is opened), so My Cities
// starts sooner. Kept apart from lazyPages so the sheet can use it without
// an import cycle through the pages.
export const loadDetails = () => import('./detailsPage');

const Details = lazy(loadDetails);

// Weather details for one city, with the usual skeleton while the code loads.
const WeatherDetails = (props) => (
  <Suspense fallback={<DetailsSkeleton />}>
    {/* eslint-disable-next-line react/jsx-props-no-spreading */}
    <Details {...props} />
  </Suspense>
);

export default WeatherDetails;
