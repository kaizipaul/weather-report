// The city's wind as the sky shows it. The sky's camera faces the sun (or
// where it would be), a little to its left, so which way the wind blows
// across the screen follows from the sun's compass bearing at that solar
// hour: east in the morning, west in the evening, south at noon north of
// the tropics (north south of the equator).
//   kph, gustKph   wind and gust speed (km/h)
//   fromDeg        the compass bearing it blows from (meteorological)
//   hour           local solar hour (0–24), lat latitude (degrees)
// Returns { mean, gust } in m/s, how much of it blows across the screen
// (side, + to the right) and away from the viewer (along), and how fast
// the clouds drift (cloud, 0–1).
const CAMERA_LEFT_OF_SUN = 20; // degrees

export const cameraBearing = (hour, lat) => {
  const fromNoon = (hour - 12) * 15;
  const sun = lat >= 0 ? 180 + fromNoon : -fromNoon;
  return (((sun - CAMERA_LEFT_OF_SUN) % 360) + 360) % 360;
};

export const windOnScreen = ({
  kph, gustKph, fromDeg, hour = 12, lat = 0,
}) => {
  if (!Number.isFinite(kph)) return null;
  const mean = Math.max(0, kph) / 3.6;
  const gust = Math.max(mean, Number.isFinite(gustKph) ? gustKph / 3.6 : mean * 1.4);
  // the air moves toward the opposite of where it comes from
  const toward = ((Number.isFinite(fromDeg) ? fromDeg : 270) + 180) * (Math.PI / 180);
  const rel = toward - cameraBearing(hour, lat) * (Math.PI / 180);
  return {
    mean,
    gust,
    side: Math.sin(rel),
    along: Math.cos(rel),
    cloud: Math.min(1, kph / 50),
  };
};

export default windOnScreen;
