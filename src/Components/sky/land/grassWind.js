// The wind in the grass (land/shaders.js), from the city's wind.
//
// mean, gust: the wind and its gusts (m/s); now: how much of a gust is
// passing at this moment (0 a lull, 1 a full gust: skyScene.js gustAt).
// Returns { strength 0..1, how hard the grass is pushed over; gust 0..1,
// how many gust patches cross the field now }.
//
// A light breeze barely stirs it, with the odd gust now and then; a strong
// wind ripples the whole field; a gusty day (gusts well above the mean)
// sends patch after patch across it as each gust comes through, and a
// steady one fewer.
const clamp01 = (v) => Math.min(1, Math.max(0, v));

const grassWindFor = ({ mean, gust }, now) => {
  const m = Number.isFinite(mean) ? Math.max(0, mean) : 0;
  const g = Number.isFinite(gust) ? Math.max(m, gust) : m * 1.4;
  // (a gentle curve: a breeze of 2-3 m/s already shows, faintly)
  const strength = clamp01((m - 0.5) / 11.5) ** 0.7;
  // gusts 40% over the mean are an ordinary day; 80% a gusty one
  const gustiness = clamp01((g / Math.max(m, 0.5) - 1) / 0.8);
  return { strength, gust: clamp01(now) * (0.3 + 0.7 * gustiness) };
};

export default grassWindFor;
