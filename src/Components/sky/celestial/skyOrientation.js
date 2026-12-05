// Where the stars are: the rotation from the celestial sphere (equatorial
// coordinates) to the sky renderer's world, for a city's latitude and local
// solar time.
//
// The sky knows the sun's hour angle (from solar noon, see sunPosition.js);
// with the sun's right ascension for the date, that gives the local
// sidereal time, LST = RA(sun) + H(sun), and so every star's hour angle.
// No longitude or clock zone is needed, and ?time= moves the stars too.
//
// World frame (see atmosphere/view.js): y up, the camera turned to face the
// sun's azimuth, which is -z; +x is to the right (further round from north
// through east).
const RAD = Math.PI / 180;
const OBLIQUITY = 23.44 * RAD;

// the sun's right ascension and declination (radians) on a day of the year,
// from its ecliptic longitude (0 at the March equinox, ~day 80); within
// about a degree, plenty for a sky
export const sunEquatorial = (day) => {
  const lambda = ((2 * Math.PI) / 365.2422) * (day - 80);
  return {
    ra: Math.atan2(Math.cos(OBLIQUITY) * Math.sin(lambda), Math.cos(lambda)),
    dec: Math.asin(Math.sin(OBLIQUITY) * Math.sin(lambda)),
  };
};

// altitude and azimuth (from north, through east) of a body at hour angle
// `hour` and declination `dec`, seen from latitude `lat` (all radians)
export const horizontal = (hour, dec, lat) => {
  const alt = Math.asin(Math.sin(lat) * Math.sin(dec)
    + Math.cos(lat) * Math.cos(dec) * Math.cos(hour));
  const az = Math.atan2(
    -Math.cos(dec) * Math.sin(hour),
    Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(hour) * Math.sin(lat),
  );
  return { alt, az };
};

// a unit vector on the celestial sphere: x toward RA 0h, y toward 6h, z
// toward the north celestial pole
export const equatorialVector = (ra, dec) => [
  Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec),
];

/**
 * The 3×3 rotation (column-major, for a mat3 uniform) taking equatorial
 * unit vectors into the world, given the sun's hour angle (radians, 0 at
 * solar noon), the day of the year and the latitude (degrees).
 */
export const skyOrientation = ({ hour, day, lat }) => {
  const phi = lat * RAD;
  const sun = sunEquatorial(day);
  const lst = sun.ra + hour;
  const sunAz = horizontal(hour, sun.dec, phi).az;
  const toWorld = ([x, y, z]) => {
    const ra = Math.atan2(y, x);
    const dec = Math.asin(Math.max(-1, Math.min(1, z)));
    const { alt, az } = horizontal(lst - ra, dec, phi);
    const rel = az - sunAz;
    return [Math.sin(rel) * Math.cos(alt), Math.sin(alt), -Math.cos(rel) * Math.cos(alt)];
  };
  // a rotation is fixed by where it sends the three axes
  return [...toWorld([1, 0, 0]), ...toWorld([0, 1, 0]), ...toWorld([0, 0, 1])];
};

export default skyOrientation;
