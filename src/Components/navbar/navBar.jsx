import './navbar.css';
import React, { useSyncExternalStore } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger,
} from '@ui-sdk/react/menu';
import { Button } from '@ui-sdk/react/button';
import { BsSunFill, BsMoonStarsFill } from 'react-icons/bs';
import { FiMenu, FiStar, FiSearch } from 'react-icons/fi';
import { FaGithub } from 'react-icons/fa6';
import colorScheme from '../../lib/colorScheme';

const useColorScheme = () => useSyncExternalStore(
  colorScheme.subscribe,
  colorScheme.get,
  colorScheme.get,
);

const NavBar = () => {
  const { resolved, system } = useColorScheme();
  const isDark = resolved === 'dark';

  const toggleTheme = (event) => {
    const next = isDark ? 'light' : 'dark';
    // Fall back to "system" when the choice matches the device again.
    colorScheme.set(next === system ? 'system' : next, {
      reason: 'toggle-press',
      event: event.nativeEvent,
    });
  };

  return (
    <header className="navigation">
      <div className="nav-inner">
        <Menu>
          <MenuTrigger className="icon-button" aria-label="Open menu">
            <FiMenu aria-hidden="true" />
          </MenuTrigger>
          <MenuContent className="nav-menu">
            <MenuItem render={<NavLink to="/" />}>
              <FiStar aria-hidden="true" />
              My Cities
            </MenuItem>
            <MenuItem render={<NavLink to="/search" />}>
              <FiSearch aria-hidden="true" />
              Search
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              render={(
                // Content comes from MenuItem children.
                // eslint-disable-next-line max-len
                // eslint-disable-next-line jsx-a11y/anchor-has-content, jsx-a11y/control-has-associated-label
                <a
                  href="https://github.com/kaizipaul/weather-report"
                  target="_blank"
                  rel="noreferrer"
                />
              )}
            >
              <FaGithub aria-hidden="true" />
              View source code
            </MenuItem>
          </MenuContent>
        </Menu>

        <Link to="/" className="brand">Weather Report</Link>

        <Button
          className="icon-button"
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={toggleTheme}
        >
          {isDark ? <BsSunFill aria-hidden="true" /> : <BsMoonStarsFill aria-hidden="true" />}
        </Button>
      </div>
    </header>
  );
};

export default NavBar;
