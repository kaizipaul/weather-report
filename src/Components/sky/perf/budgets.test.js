import { checkBudgets } from './budgets';

test('each pass against the tier budget, then the total', () => {
  const rows = checkBudgets({
    atmosphere: 0.3, clouds: 2.6, sky: 1.2, post: 1.1, weather: 0.4,
  }, 'mid');
  expect(rows.map((r) => r.pass)).toEqual(['atmosphere', 'clouds', 'sky', 'post', 'weather', 'total']);
  expect(rows.find((r) => r.pass === 'clouds')).toMatchObject({ budget: 2, over: true });
  expect(rows.find((r) => r.pass === 'sky').over).toBe(false);
  expect(rows.at(-1)).toMatchObject({ budget: 6.7, over: false });
  expect(rows.at(-1).ms).toBeCloseTo(5.6);
});

test('the high tier is allowed more (4K)', () => {
  const [clouds] = checkBudgets({ clouds: 3.5 }, 'high');
  expect(clouds).toMatchObject({ pass: 'clouds', budget: 4, over: false });
});

test('nothing measured (no timer queries): nothing to show', () => {
  expect(checkBudgets({}, 'mid')).toEqual([]);
  expect(checkBudgets(null, 'mid')).toEqual([]);
});
