// Which saved city the sky shows away from the details page:
//   1. no saved cities          → none (the ambient sky)
//   2. a city has been opened   → that one, until another is opened
//   3. otherwise                → whichever city is first right now
// The selection is dropped when its city is removed (cities.js), so this
// falls back to the first.
export const sceneCity = (items, selectedId) => {
  if (!items.length) return null;
  const selected = selectedId === null || selectedId === undefined ? null
    : items.find((c) => String(c.id) === String(selectedId));
  return selected || items[0];
};

// The chip on My Cities explains a sky that isn't the first city's.
export const showSceneChip = (items, selectedId) => {
  const city = sceneCity(items, selectedId);
  return Boolean(city && items[0] && city.id !== items[0].id);
};

const pad = (n) => String(n).padStart(2, '0');

// Before any city is saved: a clear sky at the viewer's own local time. With
// no location known it is drawn on the equator, so the sun rises at six and
// sets at six all year (no hemisphere's season is assumed), with a light
// breeze and no air readings, so the glass stays clear.
export const ambientWeather = (now = new Date()) => {
  const hour = now.getHours();
  return {
    code: 1000,
    isDay: hour >= 6 && hour < 18,
    lat: 0,
    localTime: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(hour)}:${pad(now.getMinutes())}`,
    sunrise: '06:00 AM',
    sunset: '06:00 PM',
    wind: 6,
    gusts: 10,
    windDeg: 270,
  };
};
