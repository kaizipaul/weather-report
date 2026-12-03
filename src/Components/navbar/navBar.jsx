import './navbar.css';
import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger,
} from '@ui-sdk/react/menu';
import { Button } from '@ui-sdk/react/button';
import {
  CodeXml, Ellipsis, Info, Moon, Search, Star, Sun,
} from 'lucide-react';
import colorScheme from '../../lib/colorScheme';
import useColorScheme from '../../lib/useColorScheme';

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
        <Button
          className="icon-button"
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={toggleTheme}
        >
          {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        </Button>

        <Link to="/" className="brand">Weather Report</Link>

        <Menu>
          <MenuTrigger className="icon-button more-button" aria-label="Open menu">
            <Ellipsis aria-hidden="true" />
          </MenuTrigger>
          <MenuContent className="pop-menu" align="end">
            <MenuItem render={<NavLink to="/" />}>
              <Star aria-hidden="true" />
              My Cities
            </MenuItem>
            <MenuItem render={<NavLink to="/search" />}>
              <Search aria-hidden="true" />
              Search
            </MenuItem>
            <MenuItem render={<NavLink to="/about" />}>
              <Info aria-hidden="true" />
              About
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
              <CodeXml aria-hidden="true" />
              View source code
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </header>
  );
};

export default NavBar;
