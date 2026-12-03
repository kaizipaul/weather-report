import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button } from '@ui-sdk/react/button';
import { FiRefreshCw } from 'react-icons/fi';
import { getCityWeather } from '../../Redux/cities/cities';
import { REFRESH_MS } from '../../hooks/useAutoRefresh';

const ago = (ms) => {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'just now';
  return `${min} min ago`;
};

// "Updated 2 min ago" plus a manual refresh; auto-refresh runs app-wide.
const RefreshStatus = () => {
  const dispatch = useDispatch();
  const items = useSelector((state) => state.cities.items);
  const updatedAt = useSelector((state) => Math.max(
    0,
    ...Object.values(state.cities.weather).map((w) => w.updatedAt || 0),
  ));
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(tick);
  }, []);

  // returning the promise keeps the ui-sdk Button pending until all finish
  const refresh = () => Promise.all(items.map((c) => dispatch(getCityWeather(c.id))))
    .then(() => setNow(Date.now()));

  return (
    <div className="refresh-status">
      {updatedAt > 0 && (
        <span className="muted" title={`Refreshes every ${REFRESH_MS / 60000} minutes`}>
          <span className="live-dot" aria-hidden="true" />
          {`Updated ${ago(Math.max(0, now - updatedAt))}`}
        </span>
      )}
      <Button
        className="icon-button"
        aria-label="Refresh weather"
        pendingAnnouncement="Refreshing"
        onClick={refresh}
      >
        <FiRefreshCw aria-hidden="true" />
      </Button>
    </div>
  );
};

export default RefreshStatus;
