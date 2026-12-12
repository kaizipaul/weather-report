import { nightCamera } from './nightCamera';
import { moonSky } from './moonPosition';

const RAD = Math.PI / 180;
// local solar time (hours) to the sun's hour angle
const at = ({
  lat, day = 79, phase, time,
}) => {
  const hour = (time - 12) * 15 * RAD;
  const moon = moonSky({
    phase, hour, day, lat,
  });
  return {
    moon,
    cam: nightCamera({
      hour, day, lat, moon, phase,
    }),
  };
};

describe('nightCamera', () => {
  it('keeps to the sun by day', () => {
    const { cam } = at({ lat: -6.8, phase: 0.47, time: 14 });
    expect(cam.look.w).toBe(0);
  });

  it('turns to a near-full moon up in the east once it is dark', () => {
    const { cam, moon } = at({ lat: -6.8, phase: 0.47, time: 19.2 });
    expect(cam.look.w).toBeGreaterThan(0.9);
    expect(cam.look.az).toBeCloseTo(moon.rel, 5);
    expect(Math.abs(moon.rel)).toBeGreaterThan(150 * RAD);
    expect(cam.lift.w).toBeGreaterThan(0.9);
  });

  it('lets the tilt go after a few hours, still facing the moon', () => {
    const { cam } = at({ lat: -6.8, phase: 0.47, time: 23.5 });
    expect(cam.look.w).toBeGreaterThan(0.9);
    expect(cam.lift.w).toBeLessThan(0.05);
  });

  it('turns to a waning gibbous a few minutes before it rises', () => {
    // (two nights after full: up some 1.5 hours after sunset)
    let rise = null;
    for (let t = 18; t < 23 && rise === null; t += 1 / 60) {
      if (at({ lat: -6.8, phase: 0.57, time: t }).moon.alt > 0) rise = t;
    }
    expect(rise).not.toBeNull();
    expect(at({ lat: -6.8, phase: 0.57, time: rise - 0.5 }).cam.look.w).toBeLessThan(0.05);
    expect(at({ lat: -6.8, phase: 0.57, time: rise - 0.05 }).cam.look.w).toBeGreaterThan(0.7);
  });

  it('turns back for the dawn', () => {
    const { cam } = at({ lat: -6.8, phase: 0.53, time: 5.7 });
    expect(cam.look.w).toBeLessThan(0.05);
  });

  it('frames an evening crescent with the sunset', () => {
    const { cam, moon } = at({ lat: -6.8, phase: 0.12, time: 18.45 });
    expect(cam.look.w).toBeGreaterThan(0.5);
    expect(cam.look.az).toBeCloseTo(moon.rel / 2, 5);
  });

  it('leaves a crescent alone on an even night once twilight is over', () => {
    const { cam } = at({ lat: -6.8, phase: 0.12, time: 20.5 });
    expect(cam.look.w).toBeLessThan(0.05);
  });

  it('turns to any moon on a long winter night', () => {
    const { cam, moon } = at({
      lat: 60, day: 355, phase: 0.2, time: 17.5,
    });
    expect(moon.alt).toBeGreaterThan(0);
    expect(cam.look.w).toBeGreaterThan(0.9);
  });
});
