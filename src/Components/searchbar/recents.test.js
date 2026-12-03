import {
  clearRecents, pushRecent, readRecents, splitMatch,
} from './recents';

test('keeps the five most recent places, newest first, without repeats', () => {
  clearRecents();
  [1, 2, 3, 4, 5, 6, 2].forEach((id) => pushRecent({ id, name: `C${id}`, lat: 1 }));
  expect(readRecents().map((c) => c.id)).toEqual([2, 6, 5, 4, 3]);
  expect(readRecents()[0]).toEqual({
    id: 2, name: 'C2', region: undefined, country: undefined,
  });
});

test('survives corrupt storage', () => {
  localStorage.setItem('weather-report-recent-searches', '{oops');
  expect(readRecents()).toEqual([]);
});

test('splits a name around the matched part', () => {
  expect(splitMatch('Londonderry', 'LON')).toEqual(['', 'Lon', 'donderry']);
  expect(splitMatch('New London', 'lon')).toEqual(['New ', 'Lon', 'don']);
  expect(splitMatch('Paris', 'x')).toEqual(['Paris', '', '']);
});
