import React from 'react';
import PropTypes from 'prop-types';
import { useSelector } from 'react-redux';
import { NavLink, useLocation, useSearchParams } from 'react-router-dom';
import {
  SegmentedControl, SegmentedControlIndicator, SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Monitor, Moon, Sun } from 'lucide-react';
import colorScheme from '../../lib/colorScheme';
import useColorScheme from '../../lib/useColorScheme';
import './sidebar.css';

const SavedCity = ({ city }) => {
  const weather = useSelector((state) => state.cities.weather[city.id]);
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const active = pathname === '/' && params.get('city') === String(city.id);
  const temp = weather && weather.temperature !== undefined
    ? `${Math.round(weather.temperature)}°` : '–';

  return (
    <li>
      <NavLink
        to={`/?city=${city.id}`}
        className={`rail-item rail-city${active ? ' is-active' : ''}`}
        aria-current={active ? 'page' : undefined}
      >
        <span className="rail-city-name">{city.name}</span>
        <span className="rail-city-temp">{temp}</span>
      </NavLink>
    </li>
  );
};

SavedCity.propTypes = {
  city: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    name: PropTypes.string.isRequired,
  }).isRequired,
};

const Sidebar = () => {
  const cities = useSelector((state) => state.cities.items);
  const { value: scheme } = useColorScheme();
  const navClass = ({ isActive }) => `rail-item${isActive ? ' is-active' : ''}`;

  return (
    <aside className="sidebar">
      <NavLink to="/" className="sidebar-brand">
        <span className="brand-dot" aria-hidden="true" />
        Weather Report
      </NavLink>

      <nav aria-label="Main" className="sidebar-section">
        <p className="eyebrow sidebar-label">Navigate</p>
        <ul className="rail">
          <li><NavLink to="/" end className={navClass}>My Cities</NavLink></li>
          <li><NavLink to="/search" className={navClass}>Search</NavLink></li>
        </ul>
      </nav>

      {cities.length > 0 && (
        <nav aria-label="Saved cities" className="sidebar-section sidebar-cities">
          <p className="eyebrow sidebar-label">
            Saved
            <span className="count">{cities.length}</span>
          </p>
          <ul className="rail">
            {cities.map((city) => <SavedCity key={city.id} city={city} />)}
          </ul>
        </nav>
      )}

      <div className="sidebar-foot">
        <SegmentedControl
          aria-label="Theme"
          value={scheme}
          onValueChange={(next) => { if (next) colorScheme.set(next, { reason: 'press' }); }}
          className="theme-control"
        >
          <SegmentedControlIndicator className="theme-indicator" />
          <SegmentedControlItem value="system" aria-label="System theme"><Monitor aria-hidden="true" /></SegmentedControlItem>
          <SegmentedControlItem value="light" aria-label="Light theme"><Sun aria-hidden="true" /></SegmentedControlItem>
          <SegmentedControlItem value="dark" aria-label="Dark theme"><Moon aria-hidden="true" /></SegmentedControlItem>
        </SegmentedControl>
        <p className="sidebar-credits">
          <a href="https://www.weatherapi.com/" target="_blank" rel="noreferrer">WeatherAPI</a>
          {' · '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
          {' · '}
          <a href="https://github.com/kaizipaul/weather-report" target="_blank" rel="noreferrer">Source</a>
        </p>
      </div>
    </aside>
  );
};

export default Sidebar;
