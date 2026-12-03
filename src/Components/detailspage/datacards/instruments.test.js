import {
  visibilityOf, visibilityAt, pressureAt, gaugeMax, feelsReason,
  focusRange, tubeRange, loupeScale, spreadLabels,
} from './instruments';

test('labels visibility', () => {
  expect(visibilityOf(0.4).label).toBe('Fog');
  expect(visibilityOf(1.5).label).toBe('Mist');
  expect(visibilityOf(2).label).toBe('Haze');
  expect(visibilityOf(10).label).toBe('Clear');
  expect(visibilityAt(1)).toBeCloseTo(0.5);
  expect(visibilityAt(25)).toBe(1);
});

test('places pressure on the dial', () => {
  expect(pressureAt(1010)).toBeCloseTo(0.5);
  expect(pressureAt(900)).toBe(0);
});

test('picks a gauge scale with headroom', () => {
  expect(gaugeMax(0, 0)).toBe(1);
  expect(gaugeMax(0.4, 2.3)).toBe(5);
  expect(gaugeMax(9.5)).toBe(20);
  expect(gaugeMax(NaN, 0.2)).toBe(1);
});

test('frames the thermometer and explains the difference', () => {
  const win = focusRange({
    actual: 14.2, feels: 12.6, low: 9, high: 16,
  });
  expect(win).toEqual([8, 17]);
  expect(tubeRange(win)).toEqual([-20, 40]);
  expect(tubeRange([-31, -20])).toEqual([-40, 40]);
  const at = loupeScale([-20, 40], win);
  expect(at(-20)).toBe(0);
  expect(at(40)).toBeCloseTo(1);
  expect(at(17) - at(8)).toBeCloseTo(0.55);
  expect(spreadLabels([50, 52], 8)).toEqual([47, 55]);
  expect(spreadLabels([10, 60], 8)).toEqual([10, 60]);
  expect(feelsReason(14.2, 13.1)).toBe('Wind makes it feel 1° colder.');
  expect(feelsReason(30, 34)).toBe('Humidity makes it feel 4° warmer.');
  expect(feelsReason(10, 10.2)).toBe('Same as the actual temperature.');
});

test('names UV levels', () => {
  const { uvLevel, uvAt } = jest.requireActual('./instruments');
  expect(uvLevel(0)).toBe('Low');
  expect(uvLevel(5.4)).toBe('Moderate');
  expect(uvLevel(7)).toBe('High');
  expect(uvLevel(12)).toBe('Extreme');
  expect(uvAt(22)).toBe(1);
});
