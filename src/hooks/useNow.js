import { useEffect, useState } from 'react';

// The current time, updated every `intervalMs` while the tab is visible
// and straight away when it becomes visible again.
const useNow = (intervalMs = 10000) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let timer = null;
    const tick = () => setNow(Date.now());
    const start = () => {
      clearInterval(timer);
      timer = document.hidden ? null : setInterval(tick, intervalMs);
    };
    const onVisibility = () => {
      if (!document.hidden) tick();
      start();
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs]);

  return now;
};

export default useNow;
