// What the sky behind the app should look like for a weather condition
// (a WeatherAPI condition code) by day or night. Every value runs 0 to 1:
//   cover  how much of the sky is cloud     dark   how heavy the clouds are
//   rain   how hard it rains                snow   how hard it snows
//   fog    how thick the mist is            storm  how often lightning strikes
//   wind   how fast the clouds drift        day    daylight (1) or night (0)
// (and elev, the sun's elevation in radians, which can go below 0)
// and the kind of cloud (clouds/genus.js): flat, ci, cc, cs, ac, as
import { genusFor } from './clouds/genus';

const KEYS = ['cover', 'dark', 'rain', 'snow', 'fog', 'storm', 'wind'];

/* eslint-disable no-multi-spaces, array-bracket-spacing */
const LOOKS = [
  //  codes                                  cover dark  rain  snow  fog   storm wind
  [[1000],                                   0.05, 0,    0,    0,    0,    0,    0.25],
  [[1003],                                   0.6,  0.05, 0,    0,    0,    0,    0.25],
  [[1006],                                   0.8,  0.25, 0,    0,    0,    0,    0.35],
  [[1009],                                   0.95, 0.5,  0,    0,    0,    0,    0.3 ],
  [[1030],                                   0.45, 0.1,  0,    0,    0.45, 0,    0.25],
  [[1135, 1147],                             0.3,  0.1,  0,    0,    0.85, 0,    0.15],
  [[1063, 1150, 1153, 1180, 1183, 1240],     0.75, 0.45, 0.3,  0,    0,    0,    0.25],
  [[1072, 1168, 1171],                       0.8,  0.45, 0.25, 0.1,  0,    0,    0.25],
  [[1186, 1189, 1198],                       0.88, 0.6,  0.6,  0,    0,    0,    0.45],
  // (heavy rain: a distant storm's flashes, now and then)
  [[1192, 1195, 1201, 1243, 1246],           0.97, 0.75, 1,    0,    0,    0.12, 0.6 ],
  [[1069, 1204, 1207, 1249, 1252],           0.88, 0.55, 0.4,  0.45, 0,    0,    0.25],
  [[1237, 1261, 1264],                       0.88, 0.55, 0.2,  0.6,  0,    0,    0.25],
  [[1066, 1210, 1213, 1255],                 0.78, 0.35, 0,    0.4,  0,    0,    0.2 ],
  [[1114, 1216, 1219, 1258],                 0.9,  0.45, 0,    0.7,  0,    0,    0.3 ],
  [[1117, 1222, 1225],                       0.98, 0.6,  0,    1,    0,    0,    0.65],
  [[1087],                                   0.85, 0.7,  0,    0,    0,    0.35, 0.5 ],
  [[1273, 1279],                             0.92, 0.8,  0.55, 0,    0,    0.6,  0.55],
  [[1276, 1282],                             1,    0.92, 1,    0,    0,    1,    0.75],
];
/* eslint-enable no-multi-spaces, array-bracket-spacing */

// anything unknown gets a plain grey sky
const GREY = [null, 0.7, 0.25, 0, 0, 0, 0, 0.3];

// (hour: the local time, which picks the moment's clouds)
export const skyFor = (code, isDay = true, hour = undefined) => {
  const [, ...values] = LOOKS.find(([codes]) => codes.includes(code)) || GREY;
  const sky = Object.fromEntries(KEYS.map((key, i) => [key, values[i]]));
  return {
    ...sky,
    ...genusFor(code, hour),
    day: isDay ? 1 : 0,
    glow: 0,
    height: isDay ? 0.8 : 0,
    rising: 0,
    // the sun's elevation in radians, for the physical sky: a guess until
    // the city's own clock and sun times give the real one
    elev: isDay ? 0.8 : -0.6,
    // before solar noon (1) or after (0): picks dawn or golden-hour grading
    morning: 0,
  };
};

// the sky with nothing in it, before any weather has loaded
export const EMPTY_SKY = skyFor(1000, true);

export default skyFor;
