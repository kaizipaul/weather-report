// Beaufort force from km/h, with the WMO description.
const BEAUFORT = [
  [1, 'Calm'], [6, 'Light air'], [12, 'Light breeze'], [20, 'Gentle breeze'],
  [29, 'Moderate breeze'], [39, 'Fresh breeze'], [50, 'Strong breeze'],
  [62, 'Near gale'], [75, 'Gale'], [89, 'Strong gale'], [103, 'Storm'],
  [118, 'Violent storm'], [Infinity, 'Hurricane force'],
];

export const beaufort = (kph) => {
  const force = BEAUFORT.findIndex(([below]) => Math.round(kph) < below);
  return { force, name: BEAUFORT[force][1] };
};

const WORDS = {
  N: 'north', E: 'east', S: 'south', W: 'west',
};

// WeatherAPI's 16-point code ("WSW") as words ("west-southwest").
export const directionWords = (code = '') => {
  const words = code.toUpperCase().split('').map((c) => WORDS[c]);
  if (!words.length || words.includes(undefined)) return code;
  if (words.length === 3) return `${words[0]}-${words[1]}${words[2]}`;
  return words.join('');
};
