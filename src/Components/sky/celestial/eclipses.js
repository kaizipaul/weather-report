// The eclipses a place sees between two moments, partial ones included:
// solar while the sun is up there, lunar while the moon is. `Astronomy` is
// the astronomy-engine module, passed in so it can load on demand (it's big).
// Penumbral lunar eclipses are left out: the eye barely sees them.

const MINUTE = 60000;

const ms = (time) => time.date.getTime();

export const findEclipses = (Astronomy, fromMs, toMs, lat, lon) => {
  const observer = new Astronomy.Observer(lat, lon, 0);
  const found = [];
  const inside = (t) => t >= fromMs && t <= toMs;

  const solar = Astronomy.SearchLocalSolarEclipse(new Date(fromMs), observer);
  const sunUp = [solar.partial_begin, solar.peak, solar.partial_end]
    .some((e) => e && e.altitude > 0);
  if (inside(ms(solar.peak.time)) && sunUp) {
    found.push({
      body: 'sun',
      kind: solar.kind,
      cover: solar.obscuration,
      peak: ms(solar.peak.time),
      begin: ms(solar.partial_begin.time),
      end: ms(solar.partial_end.time),
    });
  }

  const lunar = Astronomy.SearchLunarEclipse(new Date(fromMs));
  const peak = ms(lunar.peak);
  if (lunar.kind !== 'penumbral' && inside(peak)) {
    const moonUp = (t) => {
      const time = Astronomy.MakeTime(new Date(t));
      const eq = Astronomy.Equator(Astronomy.Body.Moon, time, observer, true, true);
      return Astronomy.Horizon(time, observer, eq.ra, eq.dec, 'normal').altitude > 0;
    };
    const half = lunar.sd_partial * MINUTE;
    if ([peak - half, peak, peak + half].some(moonUp)) {
      found.push({
        body: 'moon',
        kind: lunar.kind,
        cover: lunar.obscuration,
        peak,
        begin: peak - half,
        end: peak + half,
      });
    }
  }
  return found;
};

export const eclipseName = (e) => {
  if (e.body === 'moon') return e.kind === 'total' ? 'Blood moon' : 'Partial lunar eclipse';
  if (e.kind === 'total') return 'Total solar eclipse';
  return e.kind === 'annular' ? 'Annular eclipse' : 'Partial solar eclipse';
};

// "total", or how much is covered: "91%"
export const eclipseShare = (e) => {
  if (e.kind === 'total' || e.kind === 'annular') return e.kind;
  return `${Math.round(e.cover * 100)}%`;
};

// Loaded on demand, and only once.
let engine;
export const loadEngine = () => {
  engine = engine || import('astronomy-engine');
  return engine;
};
