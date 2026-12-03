import { useEffect, useRef } from 'react';

export const REFRESH_MS = 5 * 60 * 1000;

// Calls `refresh` every `interval` ms while the tab is visible, and right
// away when the tab comes back after being hidden for longer than that.
export default function useAutoRefresh(refresh, interval = REFRESH_MS) {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    let timer = null;
    let last = Date.now();

    const run = () => {
      last = Date.now();
      latest.current();
    };
    const start = () => {
      clearInterval(timer);
      timer = setInterval(run, interval);
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearInterval(timer);
        return;
      }
      if (Date.now() - last >= interval) run();
      start();
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [interval]);
}
