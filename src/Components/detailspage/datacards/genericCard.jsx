import React from 'react';
import PropTypes from 'prop-types';

// Shared shell for every metric card on the details page:
// a small labelled header with an icon, then the card's content.
const StatCard = ({
  icon: Icon, title, className = '', children,
}) => (
  <article className={`card stat-card ${className}`}>
    <h3 className="stat-card-title">
      <Icon aria-hidden="true" />
      {title}
    </h3>
    <div className="stat-card-body">{children}</div>
  </article>
);

StatCard.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  className: PropTypes.string,
  children: PropTypes.node.isRequired,
};

export default StatCard;
