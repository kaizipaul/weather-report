import './navbar.css';
import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Menu, MenuContent, MenuGroupLabel, MenuItem, MenuItemIndicator, MenuRadioGroup, MenuRadioItem,
  MenuSeparator, MenuTrigger,
} from '@ui-sdk/react/menu';
import { Button } from '@ui-sdk/react/button';
import {
  Check, CodeXml, Ellipsis, FlaskConical, Info, Moon, Search, Settings2, Star, Sun,
} from 'lucide-react';
import colorScheme from '../../lib/colorScheme';
import useColorScheme from '../../lib/useColorScheme';
import { skyLab } from '../sky/weatherState';
import { skyStyle, useSkyStyle } from '../sky/skyStyle';
import settings, { useFlag } from '../../lib/settings';

const NavBar = () => {
  const { resolved, system } = useColorScheme();
  const isDark = resolved === 'dark';
  const style = useSkyStyle();
  const labOn = useFlag(settings.skyLab);

  const toggleTheme = (event) => {
    const next = isDark ? 'light' : 'dark';
    // Fall back to "system" when the choice matches the device again.
    colorScheme.set(next === system ? 'system' : next, {
      reason: 'toggle-press',
      event: event.nativeEvent,
    });
  };

  // Clear over the page at the top; frosted once content scrolls under it.
  const [scrolled, setScrolled] = React.useState(false);
  React.useEffect(() => {
    const check = () => setScrolled(window.scrollY > 4);
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, []);

  return (
    <header className="navigation" data-scrolled={scrolled || undefined}>
      <div className="nav-inner">
        <Link to="/" className="brand">Weather Report</Link>

        <div className="nav-actions">
          <Button
            className="icon-button nav-round"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
          >
            {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>

          <Menu>
            <MenuTrigger className="icon-button nav-round more-button" aria-label="Open menu">
              <Ellipsis aria-hidden="true" />
            </MenuTrigger>
            <MenuContent className="pop-menu" align="end">
              <MenuItem render={<NavLink to="/" />}>
                <Star aria-hidden="true" />
                My Locations
              </MenuItem>
              <MenuItem render={<NavLink to="/search" />}>
                <Search aria-hidden="true" />
                Search
              </MenuItem>
              <MenuItem render={<NavLink to="/about" />}>
                <Info aria-hidden="true" />
                About
              </MenuItem>
              <MenuItem render={<NavLink to="/settings" />}>
                <Settings2 aria-hidden="true" />
                Settings
              </MenuItem>
              {labOn && (
                <MenuItem onClick={() => skyLab.setOpen(true)}>
                  <FlaskConical aria-hidden="true" />
                  Sky lab
                </MenuItem>
              )}
              <MenuSeparator />
              <MenuRadioGroup
                name="sky-style"
                value={style}
                onValueChange={(next) => skyStyle.set(next)}
              >
                <MenuGroupLabel>Sky style</MenuGroupLabel>
                {[['clean', 'Clean'], ['film', 'Film grain'], ['halftone', 'Halftone']].map(([v, label]) => (
                  <MenuRadioItem key={v} value={v}>
                    <MenuItemIndicator keepMounted>
                      <Check aria-hidden="true" />
                    </MenuItemIndicator>
                    {label}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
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
      </div>
    </header>
  );
};

export default NavBar;
