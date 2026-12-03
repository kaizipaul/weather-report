// Recently opened places, kept per browser. Storage can be missing or
// blocked (private windows), so every access is guarded.
const KEY = 'weather-report-recent-searches';
const MAX = 5;

export const readRecents = () => {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((c) => c && c.id !== undefined) : [];
  } catch (e) {
    return [];
  }
};

export const pushRecent = (city) => {
  const entry = {
    id: city.id, name: city.name, region: city.region, country: city.country,
  };
  const others = readRecents().filter((c) => c.id !== entry.id);
  const next = [entry, ...others].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (e) { /* not stored: fine */ }
  return next;
};

export const clearRecents = () => {
  try {
    localStorage.removeItem(KEY);
  } catch (e) { /* nothing to clear */ }
  return [];
};

// Split a name around the first case-insensitive match of the query.
export const splitMatch = (name, query) => {
  const q = query.trim().toLowerCase();
  const at = q ? name.toLowerCase().indexOf(q) : -1;
  if (at < 0) return [name, '', ''];
  return [name.slice(0, at), name.slice(at, at + q.length), name.slice(at + q.length)];
};
