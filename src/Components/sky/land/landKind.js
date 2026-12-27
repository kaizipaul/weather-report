import { useEffect, useState } from 'react';
import { openMeteoElevationApi } from '../../../api/api';
import { landmarkFor } from './landmarks';

// What lies around a city, for the land under its sky: 'sea' on a coast,
// 'hills' where the ground rises and falls, else 'plain'. Read from the
// ground's height at the city and at sixteen points around it (two rings,
// 6 and 18 km out), from Open-Meteo's elevation data (Copernicus DEM, where
// the sea reads 0 m). A city's land never changes, so each is looked up
// once and kept on this device.

export const LAND_KINDS = ['sea', 'hills', 'plain'];

const STORAGE_KEY = 'weather-report-land';
const RINGS_KM = [6, 18];
const DIRECTIONS = 8;
// how many points around must be sea for a coast, and how much the ground
// must rise and fall (m) for hills
const SEA_POINTS = 2;
const HILL_RELIEF = 120;

const key = (lat, lon) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

// the city, then the rings around it
export const samplePoints = (lat, lon) => {
  const points = [{ lat, lon }];
  const cosLat = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  RINGS_KM.forEach((km) => {
    for (let i = 0; i < DIRECTIONS; i += 1) {
      const a = (i / DIRECTIONS) * 2 * Math.PI;
      points.push({
        lat: lat + (km / 111.2) * Math.cos(a),
        lon: lon + (km / (111.2 * cosLat)) * Math.sin(a),
      });
    }
  });
  return points;
};

export const classify = (elevations) => {
  if (!Array.isArray(elevations) || elevations.length < 2) return null;
  const valid = elevations.filter(Number.isFinite);
  if (valid.length < 2) return null;
  // (polders sit below sea level, but never at exactly nothing)
  const sea = valid.filter((e) => Math.abs(e) < 0.5).length;
  if (sea >= SEA_POINTS) return 'sea';
  const land = valid.filter((e) => Math.abs(e) >= 0.5);
  const relief = Math.max(...land) - Math.min(...land);
  return relief >= HILL_RELIEF ? 'hills' : 'plain';
};

// which hills: the same city always gets the same skyline
export const landSeed = (lat, lon) => {
  const x = Math.sin(lat * 12.9898 + lon * 78.233) * 43758.5453;
  return Math.round((x - Math.floor(x)) * 1000) / 10;
};

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
};

const save = (k, kind) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...load(), [k]: kind }));
  } catch {
    // blocked storage: it is looked up again next visit
  }
};

const pending = new Map();

export const lookupLand = (lat, lon) => {
  const k = key(lat, lon);
  const known = load()[k];
  if (LAND_KINDS.includes(known)) return Promise.resolve(known);
  if (pending.has(k)) return pending.get(k);
  const points = samplePoints(lat, lon);
  const fixed = (v) => v.toFixed(3);
  const url = `${openMeteoElevationApi}?latitude=${points.map((p) => fixed(p.lat)).join(',')}`
    + `&longitude=${points.map((p) => fixed(p.lon)).join(',')}`;
  const job = fetch(url)
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => {
      const kind = classify(json?.elevation);
      if (kind) save(k, kind);
      return kind;
    })
    .catch(() => null)
    .finally(() => pending.delete(k));
  pending.set(k, job);
  return job;
};

/**
 * The land around a place: { kind, seed }, or null until it is known (or
 * for no place). Pass null coordinates to look nothing up.
 */
// (a landmark's town: its land as the landmark sets it, and the landmark)
export const useLand = (lat, lon) => {
  const mark = landmarkFor(lat, lon);
  const ok = Number.isFinite(lat) && Number.isFinite(lon) && !mark;
  const k = ok ? key(lat, lon) : '';
  const [found, setFound] = useState(() => (ok ? { k, kind: load()[k] } : null));
  useEffect(() => {
    if (!ok) return undefined;
    let alive = true;
    lookupLand(lat, lon).then((kind) => { if (alive) setFound({ k, kind }); });
    return () => { alive = false; };
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  if (mark) return { kind: mark.land, seed: landSeed(lat, lon), landmark: mark.id };
  if (!ok || !found || found.k !== k || !LAND_KINDS.includes(found.kind)) return null;
  return { kind: found.kind, seed: landSeed(lat, lon) };
};
