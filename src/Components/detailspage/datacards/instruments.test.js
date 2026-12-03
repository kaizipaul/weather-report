import {
  visibilityOf, visibilityAt, pressureAt, gaugeMax, thermoRange, feelsReason,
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
  expect(thermoRange(14, 13)).toEqual([5, 20]);
  expect(feelsReason(14.2, 13.1)).toBe('Wind makes it feel 1° colder.');
  expect(feelsReason(30, 34)).toBe('Humidity makes it feel 4° warmer.');
  expect(feelsReason(10, 10.2)).toBe('Same as the actual temperature.');
});
