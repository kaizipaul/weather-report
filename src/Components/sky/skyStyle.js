import { useSyncExternalStore } from 'react';

// How the sky is printed: 'clean'; 'film', the grain and matte print of a
// photograph on film; or 'halftone', one ink in dots on cream paper, as a
// magazine plate (post/shaders.js FILM_GLSL). Kept on this device.
export const SKY_STYLES = ['clean', 'film', 'halftone'];
const STORAGE_KEY = 'weather-report-sky-style';

const read = () => {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return SKY_STYLES.includes(v) ? v : 'clean';
  } catch {
    return 'clean';
  }
};

let style = read();
const listeners = new Set();

export const skyStyle = {
  get: () => style,
  subscribe: (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  set(next) {
    if (!SKY_STYLES.includes(next) || next === style) return;
    style = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // blocked storage: kept for this visit only
    }
    listeners.forEach((l) => l());
  },
};

export const useSkyStyle = () => useSyncExternalStore(
  skyStyle.subscribe,
  skyStyle.get,
  skyStyle.get,
);
