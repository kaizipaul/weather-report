import { useEffect, useState } from 'react';
import { openMeteoApi } from '../../../api/api';

// The snow lying on the land around a city, built up over time from the
// weather itself: Open-Meteo's modelled snow depth on the ground (which
// carries every snowfall and thaw of the past days), the snow fallen in
// the last 24 hours (fresh snow clings to the trees; older snow has slid
// off or melted from them) and the air's temperature now (a thaw).
//
// Looked up for a saved city only, as the land is (land/landKind.js): the
// viewer's own location goes to the weather API and nowhere else.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// from an Open-Meteo response: { depth (m), fresh (cm in the last 24 h),
// tempC }, or null
export const snowStateFrom = (json) => {
  const cur = json?.current;
  if (!cur || !Number.isFinite(cur.snow_depth)) return null;
  const times = json.hourly?.time || [];
  const falls = json.hourly?.snowfall || [];
  const nowAt = cur.time || '';
  // (the 24 hours up to now; the times are ISO, in one zone, so they sort
  // as text)
  const upTo = times.filter((t) => t <= nowAt);
  const from = upTo.length > 24 ? upTo[upTo.length - 24] : upTo[0];
  const fresh = times.reduce((sum, t, i) => (
    t >= from && t <= nowAt ? sum + (Number(falls[i]) || 0) : sum), 0);
  return {
    depth: Math.max(0, cur.snow_depth),
    fresh: Math.round(fresh * 10) / 10,
    tempC: Number.isFinite(cur.temperature_2m) ? cur.temperature_2m : null,
  };
};

// how the land looks under it, 0–1: cover (a dusting at a centimetre, the
// grass's tips showing through; white over at ten), trees (fresh snow on
// the crowns, but none under a deep build-up), thaw (warm air: it lies in
// patches, the sunny slopes bare first), deep (drifts by the hedgerows)
export const snowLook = (state) => {
  if (!state) {
    return {
      cover: 0, trees: 0, thaw: 0, deep: 0, most: 0, cold: 0,
    };
  }
  const cm = state.depth * 100;
  const thaw = state.tempC === null ? 0 : smooth(0, 4, state.tempC);
  const cover = cm <= 0 ? 0 : clamp01(0.15 + 0.85 * smooth(0, 10, cm) ** 0.7);
  return {
    cover: Math.round(cover * (1 - 0.35 * thaw) * 100) / 100,
    // (where it has built up deep, past ~30 cm, the trees and hedgerows
    // stay dark: lines and blocks drawn across the white)
    trees: Math.round(smooth(0, 3, state.fresh) * (1 - thaw) * Math.min(1, cover * 2)
      * (1 - smooth(20, 40, cm)) * 100) / 100,
    thaw: Math.round(thaw * 100) / 100,
    // how deep it has built up (15–50 cm): the drifts banked against the
    // hedgerows
    deep: Math.round(smooth(15, 50, cm) * (1 - 0.5 * thaw) * 100) / 100,
    // the most it builds up (0.6–2 m, a mountain winter): the land buried
    // and reshaped, gullies filled, hedges to their tops, cornices on the
    // crests, the open snow carved by the wind
    most: Math.round(smooth(60, 200, cm) * 100) / 100,
    // how hard the cold (-5 to -25 °C): dry, crisp air, the shadows on the
    // snow a deeper blue
    cold: state.tempC === null ? 0 : Math.round(smooth(-5, -25, state.tempC) * 100) / 100,
  };
};

const TTL = 30 * 60 * 1000;
const cache = new Map();

export const lookupSnow = (lat, lon) => {
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < TTL) return hit.job;
  const params = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    current: 'snow_depth,temperature_2m',
    hourly: 'snowfall',
    past_days: '1',
    forecast_days: '1',
  });
  const job = fetch(`${openMeteoApi}?${params}`)
    .then((r) => (r.ok ? r.json() : null))
    .then(snowStateFrom)
    .catch(() => null);
  cache.set(k, { at: Date.now(), job });
  return job;
};

/** The snow on the land around a place ({ depth, fresh, tempC }), or null:
 *  unknown yet, not a city, or no data. Rechecked every half hour. */
export const useSnowCover = (lat, lon) => {
  const ok = Number.isFinite(lat) && Number.isFinite(lon);
  const k = ok ? `${lat.toFixed(2)},${lon.toFixed(2)}` : '';
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!ok) return undefined;
    let alive = true;
    const look = () => lookupSnow(lat, lon).then((s) => { if (alive) setFound({ k, s }); });
    look();
    const timer = setInterval(look, TTL);
    return () => { alive = false; clearInterval(timer); };
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return found && found.k === k ? found.s : null;
};
