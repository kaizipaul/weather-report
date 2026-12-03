import React from 'react';
import PropTypes from 'prop-types';

// Every tile on the details page has the same anatomy, top to bottom:
// a small labelled header, the reading and an optional bold line under it,
// the instrument filling the middle, and a note pinned to the bottom.
// All text is left-aligned.
const StatCard = ({
  icon: Icon, title, className = '', value = null, sub = null, subTone = null,
  note = null, aside = false, children = null,
}) => (
  <article className={`card stat-card ${aside ? 'has-aside ' : ''}${className}`}>
    <h3 className="stat-card-title">
      <Icon aria-hidden="true" />
      {title}
    </h3>
    {value !== null && <div className="tile-value stat-value">{value}</div>}
    {sub !== null && <p className="tile-sub" data-tone={subTone || undefined}>{sub}</p>}
    {children && <div className="tile-figure">{children}</div>}
    {note !== null && <p className="tile-note stat-note">{note}</p>}
  </article>
);

StatCard.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  className: PropTypes.string,
  value: PropTypes.node,
  sub: PropTypes.node,
  subTone: PropTypes.string,
  note: PropTypes.node,
  // put the instrument beside the reading rather than below it
  aside: PropTypes.bool,
  children: PropTypes.node,
};

export default StatCard;
