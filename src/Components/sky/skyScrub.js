import { useSyncExternalStore } from 'react';

// A moment the sky is asked to show instead of now ({ code, isDay,
// localTime, temperature, and optionally that day's sunrise and sunset }).
// The rest of the city's weather (wind, air) stays as it is. Three sources
// can ask: the time scrubber ('scrub', while its thumb is away from now),
// the full screen's ruler ('full', over the page's scrubber while it's up)
// and a day's time-lapse ('play', while it runs). A playing day wins; when
// it stops, the scrubbed moment (if any) shows again.
const sources = { scrub: null, full: null, play: null };
let moment = null;
const listeners = new Set();

const emit = () => {
  const next = sources.play || sources.full || sources.scrub;
  if (next === moment) return;
  moment = next;
  listeners.forEach((l) => l());
};

export const skyScrub = {
  get: () => moment,
  subscribe: (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  // the scrubber's moment, or null
  set(next) {
    sources.scrub = next;
    emit();
  },
  // the full screen ruler's moment, or null
  full(next) {
    sources.full = next;
    emit();
  },
  // the playing day's moment, or null when it stops
  play(next) {
    sources.play = next;
    emit();
  },
};

export const useSkyScrub = () => useSyncExternalStore(
  skyScrub.subscribe, skyScrub.get, skyScrub.get,
);
