import { dayOfYear, sunPosition } from './sunPosition';

const deg = (rad) => (rad * 180) / Math.PI;

describe('sunPosition', () => {
  it('reads the day of the year from WeatherAPI local time', () => {
    expect(dayOfYear('2026-01-01 10:00')).toBe(1);
    expect(dayOfYear('2026-12-03 15:20')).toBe(337);
  });

  it('puts the sun high at noon near the equator and on the horizon at sunrise', () => {
    // Dar es Salaam, early December: the sun is ~22° south, so ~74° up at noon
    const noon = sunPosition('2026-12-03 12:15', '05:56 AM', '06:34 PM', -6.8);
    expect(deg(noon.elevation)).toBeGreaterThan(72);
    const dawn = sunPosition('2026-12-03 05:56', '05:56 AM', '06:34 PM', -6.8);
    expect(Math.abs(deg(dawn.elevation))).toBeLessThan(3);
    expect(dawn.morning).toBe(true);
  });

  it('keeps the winter sun low in the north and sinks it below the horizon at night', () => {
    const london = sunPosition('2026-12-03 11:50', '07:41 AM', '03:52 PM', 51.5);
    expect(deg(london.elevation)).toBeGreaterThan(12);
    expect(deg(london.elevation)).toBeLessThan(18);
    const night = sunPosition('2026-12-03 22:00', '07:41 AM', '03:52 PM', 51.5);
    expect(deg(night.elevation)).toBeLessThan(-30);
  });

  it('gives null without sun times', () => {
    expect(sunPosition('12:00', null, '18:00', 0)).toBeNull();
  });
});
