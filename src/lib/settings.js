import { useSyncExternalStore } from 'react';
import { createLocalStorage, createPreference } from '@ui-sdk/core';

// The choices on the Settings page. Each one is saved on this device and
// shared with every part of the app that reads it.
const pref = (key, values, defaultValue) => createPreference({
  values,
  defaultValue,
  attribute: `data-${key}`,
  storage: createLocalStorage(`weather-report-${key}`),
});

// Off, Min, Medium, Max: the steps of each Liquid Glass setting
export const LEVELS = ['off', 'min', 'medium', 'max'];

const settings = {
  // Labs: adds Sky lab to the menus and turns on its Shift+L shortcut
  skyLab: pref('sky-lab', ['off', 'on'], 'off'),
  // What the sky scene shows: the sky alone, the camera raised so the
  // horizon sits just under the screen, or (experimental, from Sky lab) the
  // sky over the land and water around the city
  skyScene: pref('sky-scene', ['sky', 'land'], 'sky'),
  // Light pollution at night (no weather service reports it): how much,
  // from a dark-sky site to a city centre, and the street lamps' colour
  // (Components/sky/celestial/skyGlow.js)
  skyGlow: pref('sky-glow', ['dark', 'rural', 'suburb', 'city'], 'dark'),
  skyLamps: pref('sky-lamps', ['sodium', 'mixed', 'led'], 'mixed'),
  // Thunder after each lightning flash, made on the device (Components/sky/
  // sound/thunder.js); off unless chosen
  skySound: pref('sky-sound', ['off', 'on'], 'off'),
  // How one city looks in full screen: A · Ambient or B · Studio
  fullscreenStyle: pref('fullscreen-style', ['ambient', 'studio'], 'ambient'),
  // Seconds before the slideshow moves on to the next city
  slideshowEvery: pref('slideshow-every', ['30', '60', '300'], '60'),
  scrubPace: pref('scrub-pace', ['slow', 'normal', 'fast'], 'normal'),
  // Big screens: these apply to full screen and to the slideshow
  dimAtNight: pref('dim-at-night', ['on', 'off'], 'on'),
  protectScreen: pref('protect-screen', ['on', 'off'], 'on'),
  hideIdle: pref('hide-idle', ['on', 'off'], 'on'),
  // What full screen's panels are made of: the app's frosted cards, which
  // follow light and dark and run anywhere, or glisse's Liquid Glass
  fsSurface: pref('fs-surface', ['frosted', 'glass'], 'frosted'),
  // Liquid Glass, tuned to the device and browser. Everyone starts on the
  // Balanced preset; bend off also stops copying the sky every frame.
  glassBend: pref('glass-bend', LEVELS, 'medium'),
  glassFrost: pref('glass-frost', LEVELS, 'min'),
  glassDispersion: pref('glass-dispersion', LEVELS, 'medium'),
  glassZoom: pref('glass-zoom', LEVELS, 'medium'),
  // clear grey glass in either theme, or white on light and smoke on dark
  glassTint: pref('glass-tint', ['glass', 'theme'], 'glass'),
  // who draws the bent glass: the sky's own WebGL pass (smooth on GPUs
  // that stutter under backdrop filters), or the browser through glisse
  glassEngine: pref('glass-engine', ['sky', 'browser'], 'sky'),
};

// One tap sets the four lens settings; tint is a matter of taste, not speed
export const GLASS_PRESETS = [
  {
    id: 'best',
    name: 'Best look',
    detail: 'Full bend, colour and zoom. Fast computers.',
    values: {
      glassBend: 'max', glassFrost: 'min', glassDispersion: 'max', glassZoom: 'max',
    },
  },
  {
    id: 'balanced',
    name: 'Balanced',
    detail: 'Most laptops.',
    values: {
      glassBend: 'medium', glassFrost: 'min', glassDispersion: 'medium', glassZoom: 'medium',
    },
  },
  {
    id: 'saver',
    name: 'Battery saver',
    detail: 'No bending; frost does the work.',
    values: {
      glassBend: 'off', glassFrost: 'medium', glassDispersion: 'off', glassZoom: 'off',
    },
  },
];

export const useSetting = (preference) => useSyncExternalStore(
  preference.subscribe,
  () => preference.get().value,
  () => preference.get().value,
);

export const useFlag = (preference) => useSetting(preference) === 'on';

export default settings;
