import { createColorScheme, createLocalStorage } from '@ui-sdk/core';

// One shared light/dark/system choice, stored across visits and
// applied to <html data-color-scheme="..."> by <Preferences>.
const colorScheme = createColorScheme({
  storage: createLocalStorage('weather-report-color-scheme'),
  global: true,
});

export default colorScheme;
