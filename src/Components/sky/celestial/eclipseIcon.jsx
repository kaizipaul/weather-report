import React from 'react';
import PropTypes from 'prop-types';

// A ring with the sun bitten by the moon, or the moon with the shadow on it
const EclipseIcon = ({ body, className = undefined }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    {body === 'sun'
      ? <circle cx="15" cy="10" r="6" fill="currentColor" stroke="none" />
      : <path d="M12 3a9 9 0 0 0 0 18a5 9 0 0 0 0-18z" fill="currentColor" stroke="none" />}
  </svg>
);

EclipseIcon.propTypes = {
  body: PropTypes.string.isRequired,
  className: PropTypes.string,
};

export default EclipseIcon;
