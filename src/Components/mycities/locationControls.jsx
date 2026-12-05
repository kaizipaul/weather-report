import React from 'react';
import PropTypes from 'prop-types';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@ui-sdk/react/button';
import {
  Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger,
} from '@ui-sdk/react/menu';
import {
  Ellipsis, Plus, Presentation, RefreshCw,
} from 'lucide-react';
import { useRefreshAll } from './refreshStatus';

// Phones: Add and Refresh as one pill split by a hairline, each with its label.
export const LocationsPill = () => {
  const refresh = useRefreshAll();
  return (
    <div className="joined-pill" role="group" aria-label="Locations">
      <Link to="/search" className="joined-pill-part">
        <Plus aria-hidden="true" />
        Add location
      </Link>
      <span className="joined-pill-divider" aria-hidden="true" />
      <Button
        className="joined-pill-part refresh-button"
        pendingAnnouncement="Refreshing"
        onClick={refresh}
      >
        <RefreshCw aria-hidden="true" />
        Refresh
      </Button>
    </div>
  );
};

// Desktop: one ⋯ menu beside the title, with the slideshow between Add and Refresh.
export const LocationsMenu = ({ onSlideshow }) => {
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const [busy, setBusy] = React.useState(false);
  const refreshNow = () => {
    setBusy(true);
    refresh().finally(() => setBusy(false));
  };

  return (
    <Menu>
      <MenuTrigger
        className="pill-button is-round locations-more refresh-button"
        aria-label="Location actions"
        data-pending={busy || undefined}
      >
        {busy ? <RefreshCw aria-hidden="true" /> : <Ellipsis aria-hidden="true" />}
      </MenuTrigger>
      <MenuContent className="pop-menu" align="end">
        <MenuItem onClick={() => navigate('/search')}>
          <Plus aria-hidden="true" />
          Add location
        </MenuItem>
        <MenuItem onClick={onSlideshow}>
          <Presentation aria-hidden="true" />
          Full screen slideshow
          <kbd className="menu-shortcut" aria-label="Shift F">⇧F</kbd>
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={refreshNow}>
          <RefreshCw aria-hidden="true" />
          Refresh
        </MenuItem>
      </MenuContent>
    </Menu>
  );
};

LocationsMenu.propTypes = { onSlideshow: PropTypes.func.isRequired };
