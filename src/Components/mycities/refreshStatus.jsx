import React, {
  useEffect, useLayoutEffect, useRef, useState,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button } from '@ui-sdk/react/button';
import { RefreshCw } from 'lucide-react';
import { getCityWeather } from '../../Redux/cities/cities';
import { REFRESH_MS } from '../../hooks/useAutoRefresh';

// How old the readings are, short: "just now", "2 min", "1 hr", "3 days"
export const age = (ms) => {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr`;
  const days = Math.floor(hr / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
};

// spelled out, for screen readers and the tooltip
export const ageInFull = (ms) => {
  const short = age(ms);
  return short === 'just now' ? 'Updated just now' : `Updated ${short} ago`;
};

// how long "Updated" stays after fresh readings, before it folds away
export const SPELLED_MS = 5000;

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

// "Updated just now" as fresh readings land; after a few seconds the word
// folds away to leave "just now", which then counts on: "2 min", "1 hr".
const RefreshStatus = () => {
  const updatedAt = useSelector((state) => Math.max(
    0,
    ...Object.values(state.cities.weather).map((w) => w.updatedAt || 0),
  ));
  const [now, setNow] = useState(Date.now());
  const [spelled, setSpelled] = useState(true);
  // the word's own width, which its box opens to and closes from (a grid
  // column going 0fr to 1fr stuck part-way in Safari: "Updajust now")
  const wordRef = useRef(null);
  const [wordWidth, setWordWidth] = useState(null);
  useLayoutEffect(() => {
    const w = wordRef.current?.scrollWidth;
    if (w && w !== wordWidth) setWordWidth(w);
  });

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!updatedAt) return undefined;
    setNow(Date.now());
    setSpelled(true);
    const fold = setTimeout(() => setSpelled(false), SPELLED_MS);
    return () => clearTimeout(fold);
  }, [updatedAt]);

  if (!updatedAt) return null;
  const since = Math.max(0, now - updatedAt);
  const short = age(since);
  return (
    <span
      className="refresh-status muted"
      data-spelled={spelled || undefined}
      title={`${ageInFull(since)} · refreshes every ${REFRESH_MS / 60000} minutes`}
    >
      <span key={updatedAt} className="live-dot" aria-hidden="true" />
      <span className="sr-only">{ageInFull(since)}</span>
      <span className="refresh-text" aria-hidden="true">
        <span
          className="refresh-word"
          style={wordWidth ? { '--refresh-word-width': `${wordWidth}px` } : undefined}
        >
          <span ref={wordRef}>{'Updated\u00a0'}</span>
        </span>
        <span key={short} className="refresh-age">{short}</span>
      </span>
    </span>
  );
};

export default RefreshStatus;
