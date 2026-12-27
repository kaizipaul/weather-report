import { moonOrientation } from './moonTilt';

// the screen angle of a direction, degrees clockwise from straight up
const angle = ([x, y]) => (Math.atan2(x, y) * 180) / Math.PI;
// the lit edge's direction on the screen
const litOnScreen = ({ north, lit }) => {
  const west = [north[1], -north[0]];
  return [lit[0] * west[0] + lit[1] * north[0], lit[0] * west[1] + lit[1] * north[1]];
};
const RAD = Math.PI / 180;
const at = (lat, phase, hours) => moonOrientation({
  phase, hour: hours * 15 * RAD, day: 80, lat,
});

describe('moonOrientation', () => {
  it('lays an evening crescent on its back at the equator', () => {
    const a = angle(litOnScreen(at(0, 0.12, 6.8)));
    expect(Math.abs(Math.abs(a) - 180)).toBeLessThan(30);
  });

  it('stands it up, lit low on the right, far north', () => {
    const a = angle(litOnScreen(at(60, 0.12, 6.8)));
    expect(a).toBeGreaterThan(90);
    expect(a).toBeLessThan(150);
  });

  it('mirrors it, lit low on the left, in the south', () => {
    const a = angle(litOnScreen(at(-35, 0.12, 6.8)));
    expect(a).toBeLessThan(-90);
    expect(a).toBeGreaterThan(-150);
  });

  it('turns the face over south of the equator', () => {
    expect(at(52, 0.5, 12).north[1]).toBeGreaterThan(0.5);
    expect(at(-34, 0.5, 12).north[1]).toBeLessThan(-0.5);
  });

  it('falls back to upright with no data', () => {
    expect(moonOrientation({ phase: 0.3 }).north).toEqual([0, 1]);
  });
});
