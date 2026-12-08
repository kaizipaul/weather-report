import { useSyncExternalStore } from 'react';

// The sky's latest GPU timings, for the Sky lab: { times, tier } where
// times is null on a browser that can't time the GPU.
let state = { times: null, tier: null };
const listeners = new Set();

export const skyPerf = {
  get: () => state,
  set(next) {
    state = next;
    listeners.forEach((l) => l());
  },
  subscribe(l) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export const useSkyPerf = () => useSyncExternalStore(skyPerf.subscribe, skyPerf.get, skyPerf.get);
