// Where the sun and moon are over the day ahead, every few minutes: their
// heights above the horizon, and where the moon stands against the sun (in
// sun radii, right is east of it as seen facing it, up is up), which is all
// a solar eclipse needs. `Astronomy` is the astronomy-engine module.

export const STEP = 5;

// the sun's apparent radius in degrees (it varies under 2% through the year)
const SUN_RADIUS = 0.2666;

const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
const round = (v, k = 100) => Math.round(v * k) / k;

export const trackSky = (Astronomy, fromMs, minutes, lat, lon) => {
  const observer = new Astronomy.Observer(lat, lon, 0);
  const place = (body, time) => {
    const eq = Astronomy.Equator(body, time, observer, true, true);
    return Astronomy.Horizon(time, observer, eq.ra, eq.dec, 'normal');
  };
  const sun = [];
  const moon = [];
  const beside = [];
  for (let m = 0; m <= minutes; m += STEP) {
    const time = Astronomy.MakeTime(new Date(fromMs + m * 60000));
    const s = place(Astronomy.Body.Sun, time);
    const o = place(Astronomy.Body.Moon, time);
    sun.push(round(s.altitude));
    moon.push(round(o.altitude));
    const across = wrap(o.azimuth - s.azimuth) * Math.cos((s.altitude * Math.PI) / 180);
    beside.push([round(across / SUN_RADIUS), round((o.altitude - s.altitude) / SUN_RADIUS)]);
  }
  const middle = new Date(fromMs + minutes * 30000);
  return {
    step: STEP,
    sun,
    moon,
    beside,
    moonPhase: Astronomy.MoonPhase(middle) / 360,
    moonLit: Astronomy.Illumination(Astronomy.Body.Moon, middle).phase_fraction,
  };
};
