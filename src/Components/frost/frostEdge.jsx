import React from 'react';
import PropTypes from 'prop-types';
import './frostEdge.css';

// A frosted edge for a pinned header: content scrolling up under it blurs
// away in steps instead of meeting a hard line (see frostEdge.css). The
// parent sizes and places it, and sets --frost-run.
const FrostEdge = ({ className = '' }) => (
  <div className={`frost-edge ${className}`} aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
    <i />
  </div>
);

FrostEdge.propTypes = {
  className: PropTypes.string,
};

export default FrostEdge;
