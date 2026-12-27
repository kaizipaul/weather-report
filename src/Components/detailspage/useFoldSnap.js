import { useEffect } from 'react';

// The hero folds as the page scrolls (useHeroFold.js). Let go halfway and
// it finishes by itself: open again, or shut with the first card up against
// the header, whichever is nearer. Past the fold, scrolling is left alone.

// still for this long is stopped: longer than between a wheel's ticks
const IDLE_MS = 140;
const CLOSE_ENOUGH = 2;

/**
 * Where to settle from `y`, or null to stay. shut: how far down the fold is
 * done; end: as far as the page scrolls.
 */
export const settleTo = (y, shut, end) => {
  if (end < shut || y <= CLOSE_ENOUGH || y >= shut - CLOSE_ENOUGH) return null;
  return y < shut / 2 ? 0 : shut;
};

export default function useFoldSnap(heroRef, on) {
  useEffect(() => {
    const hero = heroRef.current;
    const scroller = hero?.closest('.sheet-scroll');
    // (reduced motion: the page only moves when the finger does)
    if (!on || !scroller || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let timer = 0;
    let held = false;

    const settle = () => {
      const card = hero.nextElementSibling;
      if (held || !card) return;
      const shut = Math.round(card.getBoundingClientRect().top
        - scroller.getBoundingClientRect().top + scroller.scrollTop);
      const top = settleTo(scroller.scrollTop, shut, scroller.scrollHeight - scroller.clientHeight);
      if (top !== null) scroller.scrollTo({ top, behavior: 'smooth' });
    };
    const wait = () => {
      clearTimeout(timer);
      if (!held) timer = setTimeout(settle, IDLE_MS);
    };
    const hold = () => { held = true; clearTimeout(timer); };
    const release = (e) => { held = e.touches.length > 0; wait(); };

    scroller.addEventListener('scroll', wait, { passive: true });
    scroller.addEventListener('touchstart', hold, { passive: true });
    scroller.addEventListener('touchend', release, { passive: true });
    scroller.addEventListener('touchcancel', release, { passive: true });
    return () => {
      clearTimeout(timer);
      scroller.removeEventListener('scroll', wait);
      scroller.removeEventListener('touchstart', hold);
      scroller.removeEventListener('touchend', release);
      scroller.removeEventListener('touchcancel', release);
    };
  }, [heroRef, on]);
}
