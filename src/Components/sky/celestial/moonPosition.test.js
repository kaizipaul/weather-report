import { moonEphemeris, moonSky } from './moonPosition';

const RAD = Math.PI / 180;

describe('moonEphemeris', () => {
  it('puts the moon on the sun at the eclipse of 8 April 2024', () => {
    const m = moonEphemeris(Date.UTC(2024, 3, 8, 18, 18));
    const elong = Math.min(m.phase, 1 - m.phase) * 360;
    expect(elong).toBeLessThan(1.5);
    expect(Math.abs(m.beta) / RAD).toBeLessThan(1);
  });

  it('puts it opposite at the full moon of 13 January 2025', () => {
    const m = moonEphemeris(Date.UTC(2025, 0, 13, 22, 27));
    expect(Math.abs(m.phase - 0.5) * 360).toBeLessThan(1.5);
  });

  it('swings it up to about 5° off the sun\'s path', () => {
    let most = 0;
    for (let d = 0; d < 28; d += 0.25) {
      most = Math.max(most, Math.abs(moonEphemeris(Date.UTC(2026, 0, 1) + d * 86400000).beta));
    }
    expect(most / RAD).toBeGreaterThan(4.8);
    expect(most / RAD).toBeLessThan(5.5);
  });
});

describe('moonSky', () => {
  // (hour: the sun's hour angle, 0 at solar noon)
  const at = (phase, hours, lat = -6.8) => moonSky({
    phase, hour: hours * 15 * RAD, day: 80, lat,
  });

  it('raises a full moon in the east as the sun sets', () => {
    const m = at(0.5, 6);
    expect(Math.abs(m.alt) / RAD).toBeLessThan(3);
    expect(m.az / RAD).toBeGreaterThan(60);
    expect(m.az / RAD).toBeLessThan(120);
    expect(Math.abs(Math.abs(m.rel) - Math.PI)).toBeLessThan(0.2);
  });

  it('has it high at midnight, near the zenith in the tropics', () => {
    expect(at(0.5, 12).alt / RAD).toBeGreaterThan(70);
  });

  it('hangs an evening crescent low in the west, near the sun', () => {
    const m = at(0.1, 7);
    expect(m.alt / RAD).toBeGreaterThan(5);
    expect(m.alt / RAD).toBeLessThan(35);
    expect(Math.abs(m.rel) / RAD).toBeLessThan(45);
  });
});
