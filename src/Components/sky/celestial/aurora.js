// How active the aurora is tonight, 0 quiet to 1 a great storm. With no
// space-weather feed, a stand-in that changes from night to night: most
// nights quiet or modest, now and then a strong display.
export const auroraTonight = (day) => {
  const d = Math.floor(day);
  const h = Math.abs(Math.sin(d * 12.9898 + 78.233) * 43758.5453) % 1;
  return Math.round((0.12 + 0.88 * h * h) * 100) / 100;
};

export default auroraTonight;
