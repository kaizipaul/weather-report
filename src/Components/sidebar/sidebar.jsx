import React from 'react';
import PropTypes from 'prop-types';
import { useSelector } from 'react-redux';
import { NavLink, useLocation, useSearchParams } from 'react-router-dom';
import {
  SegmentedControl, SegmentedControlIndicator, SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Monitor, Moon, Sun } from 'lucide-react';
import settings, { useFlag } from '../../lib/settings';
import { skyLab } from '../sky/weatherState';
import colorScheme from '../../lib/colorScheme';
import useColorScheme from '../../lib/useColorScheme';
import './sidebar.css';
import BrandSun from '../brand/brandSun';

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
  const labOn = useFlag(settings.skyLab);
  const navClass = ({ isActive }) => `rail-item${isActive ? ' is-active' : ''}`;

  return (
    <aside className="sidebar">
      <NavLink to="/" className="sidebar-brand">
        <BrandSun />
        Weather Report
      </NavLink>

      <nav aria-label="Main" className="sidebar-section">
        <p className="eyebrow sidebar-label">Navigate</p>
        <ul className="rail">
          <li><NavLink to="/" end className={navClass}>My Locations</NavLink></li>
          <li><NavLink to="/search" className={navClass}>Search</NavLink></li>
          <li><NavLink to="/about" className={navClass}>About</NavLink></li>
          <li><NavLink to="/settings" className={navClass}>Settings</NavLink></li>
          {labOn && (
            <li>
              <button type="button" className="rail-item rail-button" onClick={() => skyLab.setOpen(true)}>
                Sky lab
              </button>
            </li>
          )}
        </ul>
      </nav>

      {cities.length > 0 && (
        <nav aria-label="Saved locations" className="sidebar-section sidebar-cities">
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
      </div>
    </aside>
  );
};

export default Sidebar;
