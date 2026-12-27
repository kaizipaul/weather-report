import kilimanjaro from './skylines/kilimanjaro.json';

// Landmarks: a few places whose sky stands over a real skyline, not the
// hills made up for every other city (landKind.js). Each is the horizon as
// seen from a town, cast over elevation data (scripts/sky/bake-skyline.cjs:
// the tangent of its elevation, how far off it is and how high above the
// sea, a quarter degree of bearing at a time), drawn behind the made-up
// rows in front, and lit by the sky as it is now: the real sun from where
// it truly stands, the snow down to the freezing level, the clouds round it.
// The camera turns to face it, as anyone there would.
//
//   from      the town it is seen from [lat, lon]
//   radiusKm  how near a city must be to share the view
//   land      the land in front of it (landKind.js kinds)
//   focus     the bearing (degrees) to keep in view, a little left of
//             the middle of the screen
//   skyline   the baked horizon, if a mountain
//   coast     a beach to stand on (land/coast.js), if by the sea: out,
//             the bearing straight out to sea (degrees)
export const LANDMARKS = [
  {
    id: 'kilimanjaro',
    name: 'Kilimanjaro, from Moshi',
    from: [-3.3349, 37.3404],
    radiusKm: 25,
    land: 'plain',
    // (Kibo, the summit, at 3.5°; Mawenzi to its right)
    focus: 10,
    skyline: kilimanjaro,
  },
  {
    id: 'dar-es-salaam',
    name: 'Dar es Salaam, from Coco Beach',
    from: [-6.7745, 39.284],
    radiusKm: 30,
    land: 'sea',
    // (east-north-east over the Indian Ocean: the sun rises out of it)
    focus: 78,
    coast: { out: 78 },
  },
];

const byId = new Map(LANDMARKS.map((m) => [m.id, m]));
export const landmarkById = (id) => byId.get(id) ?? null;

// (great-circle distance, km)
const kmBetween = (lat1, lon1, lat2, lon2) => {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2
    + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
};

// the landmark a city looks out on, if any
export const landmarkFor = (lat, lon) => {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return LANDMARKS.find((m) => kmBetween(lat, lon, m.from[0], m.from[1]) <= m.radiusKm) ?? null;
};

// The skyline as texture rows: for each bearing, its tangent of elevation,
// distance (km) and height above the sea (km); with the first bearing and
// the step between them (degrees)
export const skylineData = (m) => {
  const { tan, km, m: metres } = m.skyline;
  const n = tan.length;
  const data = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    data[i * 4] = tan[i] / 1e5;
    data[i * 4 + 1] = km[i] / 10;
    data[i * 4 + 2] = metres[i] / 1000;
    data[i * 4 + 3] = 1;
  }
  const half = ((n - 1) * m.skyline.step) / 2;
  return {
    data, n, first: m.skyline.bearing - half, step: m.skyline.step, eye: m.skyline.eye,
  };
};

// the snow line on a tropical mountain (m): about where the air freezes,
// from the town's temperature, the air cooling ~5.5 °C a kilometre up
// (the moist tropical lapse rate), a little above it; never below the
// heath nor above the summit's ice
export const snowLine = (tempC, eyeM) => {
  if (!Number.isFinite(tempC)) return 5000;
  const freeze = eyeM + (tempC / 5.5) * 1000;
  return Math.round(Math.min(5700, Math.max(4700, freeze + 200)));
};
