import { useEffect, useState } from 'react';

const easeOut = (t) => 1 - (1 - t) ** 3;

// Progress from 0 to 1 over `duration` ms after mount, eased; 1 straight
// away when the user prefers reduced motion.
const useIntro = (duration = 1200) => {
  const [progress, setProgress] = useState(() => (
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 1 : 0
  ));

  useEffect(() => {
    if (progress === 1) return undefined;
    let frame;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      setProgress(easeOut(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // runs once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return progress;
};

export default useIntro;
