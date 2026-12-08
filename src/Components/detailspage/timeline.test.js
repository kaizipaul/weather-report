import { buildTimeline, clockOf, sampleAt } from './timeline';

// 24 hours from 16:00 on 4 Dec (epochs in seconds), sun sets 17:22, rises 07:21
const T0 = 1764864000;
const hours = Array.from({ length: 24 }, (_, i) => ({
  epoch: T0 + i * 3600,
  temp: 10 + i,
  code: i < 6 ? 1000 : 1183,
  isDay: i < 2 || i >= 16,
}));
const events = [
  { kind: 'sunset', epoch: T0 + 82 * 60 },
  { kind: 'sunrise', epoch: T0 + (15 * 60 + 21) * 60 },
];
const tl = buildTimeline(hours, events, '2026-12-04 16:20');

test('a scale of minutes from the start of this hour', () => {
  expect(tl.length).toBe(23 * 60);
  expect(tl.now).toBe(20);
  expect(tl.hours[0].clock).toBe('16:00');
  expect(tl.hours[8].clock).toBe('00:00');
});

test('daylight runs until sunset and again from sunrise', () => {
  expect(tl.daylight).toEqual([
    { from: 0, to: 82 },
    { from: 15 * 60 + 21, to: 23 * 60 },
  ]);
});

test('a moment: temperature eased, sky of its hour, clock moving past midnight', () => {
  const m = sampleAt(tl, 90);
  expect(m.temp).toBeCloseTo(11.5);
  expect(m.code).toBe(1000);
  expect(m.clock).toBe('17:30');
  expect(m.localTime).toBe('2026-12-04 17:30');
  const late = sampleAt(tl, 8 * 60 + 15);
  expect(late.localTime).toBe('2026-12-05 00:15');
  expect(late.code).toBe(1183);
  expect(sampleAt(tl, tl.length).temp).toBe(33);
});

test('nothing to scrub without hours or a clock', () => {
  expect(buildTimeline([], [], '2026-12-04 16:20')).toBeNull();
  expect(buildTimeline(hours, [], '')).toBeNull();
  expect(clockOf(1445)).toBe('00:05');
});
