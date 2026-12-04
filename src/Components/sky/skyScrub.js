import { useSyncExternalStore } from 'react';

// A moment the sky is asked to show instead of now: the time scrubber on the
// details page sets it while its thumb is away from now ({ code, isDay,
// localTime, temperature }), and clears it otherwise. The rest of the
// city's weather (wind, air, sun times) stays as it is.
let moment = null;
const listeners = new Set();

export const skyScrub = {
  get: () => moment,
  subscribe: (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  set(next) {
    if (next === moment) return;
    moment = next;
    listeners.forEach((l) => l());
  },
};

export const useSkyScrub = () => useSyncExternalStore(
  skyScrub.subscribe, skyScrub.get, skyScrub.get,
);
