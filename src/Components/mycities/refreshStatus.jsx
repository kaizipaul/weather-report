import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button } from '@ui-sdk/react/button';
import { RefreshCw } from 'lucide-react';
import { getCityWeather } from '../../Redux/cities/cities';
import { REFRESH_MS } from '../../hooks/useAutoRefresh';

const ago = (ms) => {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'just now';
  return `${min} min ago`;
};

// Refreshes every saved location now; auto-refresh also runs app-wide.
// Resolves once every one has answered.
export const useRefreshAll = () => {
  const dispatch = useDispatch();
  const items = useSelector((state) => state.cities.items);
  return () => Promise.all(items.map((c) => dispatch(getCityWeather(c.id))));
};

export const RefreshButton = () => {
  // returning the promise keeps the ui-sdk Button pending until all finish
  const refresh = useRefreshAll();

  return (
    <Button
      className="pill-button is-round refresh-button"
      aria-label="Refresh weather"
      pendingAnnouncement="Refreshing"
      onClick={refresh}
    >
      <RefreshCw aria-hidden="true" />
    </Button>
  );
};

// "Updated 2 min ago"
const RefreshStatus = () => {
  const updatedAt = useSelector((state) => Math.max(
    0,
    ...Object.values(state.cities.weather).map((w) => w.updatedAt || 0),
  ));
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(tick);
  }, []);

  if (!updatedAt) return null;
  return (
    <span className="refresh-status muted" title={`Refreshes every ${REFRESH_MS / 60000} minutes`}>
      <span key={updatedAt} className="live-dot" aria-hidden="true" />
      {`Updated ${ago(Math.max(0, now - updatedAt))}`}
    </span>
  );
};

export default RefreshStatus;
