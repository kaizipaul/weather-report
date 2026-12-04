import React, { lazy, Suspense } from 'react';
import PropTypes from 'prop-types';
import { cityShape } from './saveCityButton';

// The phone sheet's code (and the parts of ui-sdk only it uses) stays out of
// the first download: it loads just after the page shows, and never on
// desktops, which don't render the sheet. It mounts closed as soon as it
// arrives (rather than on the first tap) so that opening slides it in:
// a sheet created already open skips its slide.
const CityDrawer = lazy(() => import('./cityDrawer'));

const LazyCityDrawer = ({ city = null, onClose }) => (
  <Suspense fallback={null}>
    <CityDrawer city={city} onClose={onClose} />
  </Suspense>
);

LazyCityDrawer.propTypes = {
  city: cityShape,
  onClose: PropTypes.func.isRequired,
};

export default LazyCityDrawer;
