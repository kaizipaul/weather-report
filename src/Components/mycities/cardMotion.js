import { useEffect, useLayoutEffect, useRef } from 'react';

// A city card surfacing into the list, or sinking out of it; the cards
// around it glide into place on their own (useFlip).

const SINK_MS = 240;
const SURFACE_MS = 520;
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const onScreen = (el) => {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
};

// Resolves once the card is gone from view (at once if it isn't in view).
export const sinkCard = (id) => {
  const card = document.querySelector(`.city-card[data-key="${CSS.escape(String(id))}"]`);
  if (!card?.animate || still() || !onScreen(card)) return Promise.resolve();
  return card.animate(
    [
      { opacity: 1, scale: 1, filter: 'blur(0)' },
      { opacity: 0, scale: 0.9, filter: 'blur(6px)' },
    ],
    { duration: SINK_MS, easing: EASE_IN, fill: 'forwards' },
  ).finished.catch(() => {});
};

export const surfaceCard = (card) => {
  if (!card.animate || still()) return;
  card.animate(
    [
      {
        opacity: 0, scale: 0.94, translate: '0 14px', filter: 'blur(8px) brightness(1.15)',
      },
      {
        opacity: 1, scale: 1, translate: '0 0', filter: 'blur(0) brightness(1)',
      },
    ],
    {
      duration: SURFACE_MS, delay: 120, easing: EASE_OUT, fill: 'backwards',
    },
  );
};

// Cities any list has shown, so a card already there doesn't surface again
// when the page comes back; only one added since does.
const seen = new Set();
let primed = false;

export const useSurfacing = (keys) => {
  useLayoutEffect(() => {
    keys.split(',').filter(Boolean).forEach((key) => {
      if (seen.has(key)) return;
      seen.add(key);
      const card = primed && document.querySelector(`.city-card[data-key="${CSS.escape(key)}"]`);
      if (card) surfaceCard(card);
    });
    primed = true;
  }, [keys]);
};

// Fresh readings landing: a band of light sweeps across the card and it
// lifts a touch, each card a beat after the one before, so a refresh rolls
// down the list like a wave. `updatedAt` is the card's reading's time; the
// first reading doesn't ripple, only a newer one.
const RIPPLE_MS = 900;
const RIPPLE_STEP = 90;

export const useRipple = (updatedAt) => {
  const ref = useRef(null);
  const seenAt = useRef(updatedAt);
  useEffect(() => {
    const before = seenAt.current;
    seenAt.current = updatedAt;
    const band = ref.current;
    if (!before || !updatedAt || updatedAt === before || !band?.animate || still()) return;
    const card = band.closest('.city-card');
    if (!card || !onScreen(card)) return;
    const delay = Math.min([...card.parentElement.children].indexOf(card), 8) * RIPPLE_STEP;
    band.animate(
      [
        { opacity: 0, backgroundPosition: '150% 0' },
        { opacity: 1, offset: 0.25 },
        { opacity: 0, backgroundPosition: '-50% 0' },
      ],
      {
        duration: RIPPLE_MS, delay, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'backwards',
      },
    );
    card.animate(
      [{ scale: 1 }, { scale: 1.012, offset: 0.35 }, { scale: 1 }],
      { duration: RIPPLE_MS * 0.8, delay, easing: 'ease-in-out' },
    );
  }, [updatedAt]);
  return ref;
};
