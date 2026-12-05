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

const settings = {
  // Labs: adds Sky lab to the menus and turns on its Shift+L shortcut
  skyLab: pref('sky-lab', ['off', 'on'], 'off'),
  // How one city looks in full screen: A · Ambient or B · Studio
  fullscreenStyle: pref('fullscreen-style', ['ambient', 'studio'], 'ambient'),
  // Seconds before the slideshow moves on to the next city
  slideshowEvery: pref('slideshow-every', ['30', '60', '300'], '60'),
  // Big screens: these apply to full screen and to the slideshow
  dimAtNight: pref('dim-at-night', ['on', 'off'], 'on'),
  protectScreen: pref('protect-screen', ['on', 'off'], 'on'),
  hideIdle: pref('hide-idle', ['on', 'off'], 'on'),
  // the glass bends the sky; off, it only frosts (lighter on slow machines)
  bendSky: pref('bend-sky', ['on', 'off'], 'on'),
};

export const useSetting = (preference) => useSyncExternalStore(
  preference.subscribe,
  () => preference.get().value,
  () => preference.get().value,
);

export const useFlag = (preference) => useSetting(preference) === 'on';

export default settings;
