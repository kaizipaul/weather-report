import { buildDayLapse } from './dayLapse';

const withHours = {
  date: '2026-12-06',
  high: 16,
  low: 8,
  code: 1063,
  details: {
    sunrise: '07:30',
    sunset: '17:20',
    hours: [0, 3, 6, 9, 12, 15, 18, 21].map((h) => ({
      time: `${String(h).padStart(2, '0')}:00`,
      temp: 8 + (h >= 6 && h <= 15 ? h - 6 : 0),
      code: h < 12 ? 1000 : 1183,
      isDay: h >= 9 && h <= 15,
    })),
  },
};

const withoutHours = {
  date: '2026-12-10', high: 20, low: 10, code: 1003, details: { sunrise: '06:00', sunset: '18:00', hours: [] },
};

test('runs an hour either side of the sun', () => {
  const lapse = buildDayLapse(withHours);
  expect(lapse.from).toBe(6 * 60 + 30);
  expect(lapse.to).toBe(18 * 60 + 20);
  const noSun = buildDayLapse({ ...withoutHours, details: {} });
  expect([noSun.from, noSun.to]).toEqual([300, 1260]);
});

test('follows the forecast hours when the day has them', () => {
  const lapse = buildDayLapse(withHours);
  const morning = lapse.at(10 * 60 + 30);
  expect(morning.code).toBe(1000);
  expect(morning.temp).toBeCloseTo(12.5); // 11° at 09:00 easing to 14° at 12:00
  expect(morning.isDay).toBe(true);
  expect(morning.localTime).toBe('2026-12-06 10:30');
  expect(morning.sunset).toBe('17:20');
  const evening = lapse.at(17 * 60 + 40);
  expect(evening.code).toBe(1183);
  expect(evening.isDay).toBe(false);
});

test('without hours: the day\'s condition, coldest at sunrise, warmest mid-afternoon', () => {
  const lapse = buildDayLapse(withoutHours);
  expect(lapse.at(360).temp).toBe(10);
  expect(lapse.at(900).temp).toBe(20);
  expect(lapse.at(600).temp).toBeGreaterThan(10);
  expect(lapse.at(600).temp).toBeLessThan(20);
  expect(lapse.at(1080).temp).toBeLessThan(20);
  expect(lapse.at(600).code).toBe(1003);
  expect(buildDayLapse({ ...withoutHours, details: {} }).at(600).sunrise).toBeUndefined();
});
