import React from 'react';
import PropTypes from 'prop-types';
import './brandSun.css';

// The logo's sun (the Weather Report logo sheet, W2/W4): a disc with eight
// flat-cut rays, on a 16-unit grid so the rays stay open at small sizes.
const BrandSun = ({ className = '' }) => (
  <svg
    className={`brand-sun ${className}`.trim()}
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="8" cy="8" r="3.6" fill="currentColor" />
    <path
      d="M8 2.6V0.4M11.82 4.18L13.37 2.63M13.4 8H15.6M11.82 11.82L13.37 13.37M8 13.4V15.6M4.18 11.82L2.63 13.37M2.6 8H0.4M4.18 4.18L2.63 2.63"
      stroke="currentColor"
      strokeWidth="1.6"
    />
  </svg>
);

BrandSun.propTypes = {
  className: PropTypes.string,
};

export default BrandSun;
