import React from 'react';
import { Link } from 'react-router-dom';
import {
  CloudRain, Search, Snowflake, Sun,
} from 'lucide-react';
import HereControl from './hereControl';

// Three faint cards fanned out: a preview of what the list will hold.
const GHOSTS = [
  {
    icon: Sun, tone: 'sun', name: 'Lisbon', temp: 19,
  },
  {
    icon: CloudRain, tone: 'rain', name: 'London', temp: 11,
  },
  {
    icon: Snowflake, tone: 'snow', name: 'Oslo', temp: -2,
  },
];

const STARTERS = ['London', 'New York', 'Tokyo', 'Nairobi', 'Sydney'];

const EmptyCities = () => (
  <div className="empty-cities">
    <div className="ghost-stack" aria-hidden="true">
      {GHOSTS.map(({
        icon: Icon, tone, name, temp,
      }, i) => (
        <div key={name} className="ghost-card" data-tone={tone} style={{ '--i': i }}>
          <span className="ghost-text">
            <span className="ghost-name">{name}</span>
            <span className="ghost-line" />
          </span>
          <Icon className="ghost-icon" />
          <span className="ghost-temp">{`${temp}°`}</span>
        </div>
      ))}
    </div>

    <h2 className="empty-title">Your cities will live here</h2>
    <p className="muted empty-copy">
      Add the places you care about to see their weather at a glance,
      kept fresh every five minutes.
    </p>
    <Link to="/search" className="pill-button is-primary empty-cta">
      <Search aria-hidden="true" />
      Find a city
    </Link>

    <div className="starter-row">
      <span className="eyebrow">Or start with</span>
      <ul className="starter-chips">
        {STARTERS.map((name) => (
          <li key={name}>
            <Link className="example-chip" to={`/search?q=${encodeURIComponent(name)}`}>
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </div>

    <HereControl />
  </div>
);

export default EmptyCities;
