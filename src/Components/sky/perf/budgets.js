// The GPU time each pass may take per frame (ms), from the sky briefs:
// atmosphere ≤ 0.5 at T2; clouds ≤ 2 at T2, ≤ 4 at T4; night ≤ 0.5 and
// composite + bloom ≤ 1.5 at T2, ≤ 2.5 at T4; weather ≤ 1 at T2, ≤ 2 at
// T4; and the land ≤ 0.7 (ours). Our tiers map onto theirs: lite ≈ T1,
// mid ≈ T2, high ≈ T3–T4 (budgets at 4K). The sky pass holds the
// per-pixel atmosphere, the night sky and the land together.
export const PASSES = ['atmosphere', 'clouds', 'sky', 'post', 'weather'];

export const PASS_LABELS = {
  atmosphere: 'Atmosphere tables',
  clouds: 'Clouds',
  sky: 'Sky, night, land',
  post: 'Bloom, grade',
  weather: 'Rain, snow, glass',
};

const MID = {
  atmosphere: 0.5, clouds: 2, sky: 1.7, post: 1.5, weather: 1,
};
export const BUDGETS = {
  low: {
    atmosphere: 0, clouds: 0, sky: 1, post: 0, weather: 1,
  },
  lite: MID,
  mid: MID,
  high: {
    atmosphere: 0.5, clouds: 4, sky: 2.5, post: 2.5, weather: 2,
  },
};

/**
 * Each measured pass against its budget for `tier`:
 * [{ pass, ms, budget, over }], in pipeline order, then the total.
 */
export const checkBudgets = (times, tier) => {
  const budget = BUDGETS[tier] || MID;
  const rows = PASSES.filter((p) => Number.isFinite(times?.[p])).map((pass) => ({
    pass,
    ms: times[pass],
    budget: budget[pass],
    over: times[pass] > budget[pass] + 1e-6,
  }));
  if (!rows.length) return [];
  const ms = rows.reduce((s, r) => s + r.ms, 0);
  const total = rows.reduce((s, r) => s + r.budget, 0);
  return [...rows, {
    pass: 'total', ms, budget: total, over: ms > total + 1e-6,
  }];
};
