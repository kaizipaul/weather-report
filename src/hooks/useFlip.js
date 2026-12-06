import { useLayoutEffect, useRef } from 'react';

// Slides list items from their old spot to their new one when the order
// changes (FLIP), so cards glide aside during a drag instead of jumping.
export default function useFlip(listRef, orderKey) {
  const positions = useRef(new Map());

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) {
      // on mount the list's ref is attached after this runs: note where
      // everything starts a frame later, so the first change can glide too
      const frame = requestAnimationFrame(() => {
        const at = listRef.current;
        if (!at) return;
        const origin = at.getBoundingClientRect();
        positions.current = new Map([...at.querySelectorAll(':scope > [data-key]')].map((el) => {
          const rect = el.getBoundingClientRect();
          return [el.dataset.key, { left: rect.left - origin.left, top: rect.top - origin.top }];
        }));
      });
      return () => cancelAnimationFrame(frame);
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const origin = list.getBoundingClientRect();
    const items = [...list.querySelectorAll(':scope > [data-key]')];
    const next = new Map();

    items.forEach((el) => {
      const rect = el.getBoundingClientRect();
      // relative to the list, so page scrolling doesn't read as movement
      const box = { left: rect.left - origin.left, top: rect.top - origin.top };
      next.set(el.dataset.key, box);
      const prev = positions.current.get(el.dataset.key);
      // the dragged card follows the pointer on its own
      if (!prev || reduce || el.hasAttribute('data-dragging') || !el.animate) return;
      const dx = prev.left - box.left;
      const dy = prev.top - box.top;
      if (dx || dy) {
        el.animate(
          [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }],
          { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      }
    });
    positions.current = next;
    return undefined;
  }, [listRef, orderKey]);
}
