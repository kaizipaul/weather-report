import {
  startTransition, useLayoutEffect, useRef, useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import { loadPage } from '../lazyPages';

// The pages in the order the sidebar lists them: moving down the list, the
// old page lifts away and the new one rises from below; moving up, the reverse.
const ORDER = ['/', '/details', '/search', '/about', '/settings'];

export const rankOf = (path) => {
  const at = ORDER.findIndex((p) => p !== '/' && (path === p || path.startsWith(`${p}/`)));
  return at === -1 ? 0 : at;
};

const glassy = (el) => {
  const style = getComputedStyle(el);
  return (style.backdropFilter || style.webkitBackdropFilter || 'none') !== 'none';
};

// What to fade. Opacity on an ancestor stops a backdrop-filter from seeing
// the sky behind it, so the glass would go clear mid-fade: fade the glass
// itself, and the largest pieces that hold none, never a box around glass.
export const fadeTargets = (root, isGlass = glassy) => {
  const out = [];
  const walk = (el) => {
    [...el.children].forEach((child) => {
      const holdsGlass = [...child.querySelectorAll('*')].some(isGlass);
      if (isGlass(child) || !holdsGlass) out.push(child);
      else walk(child);
    });
  };
  walk(root);
  return out;
};

const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const OUT_MS = 150;
const IN_MS = 420;

// Plays the routed page out and the next one in, vertically. Returns the
// location the routes should show, which lags the real one while the old
// page leaves.
export default function usePageTransition(pageRef) {
  const location = useLocation();
  const [shown, setShown] = useState(location);
  const leaving = useRef(null);
  const left = useRef([]);
  const latest = useRef(location);
  latest.current = location;
  const arriving = useRef(0);

  useLayoutEffect(() => {
    if (location.pathname === shown.pathname) {
      // same page (a new ?city): nothing to animate
      if (location !== shown && !leaving.current) setShown(location);
      return;
    }
    const page = pageRef.current;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!page?.animate || reduce) {
      setShown(location);
      return;
    }
    const dir = Math.sign(rankOf(location.pathname) - rankOf(shown.pathname)) || 1;
    arriving.current = dir;
    if (leaving.current) return; // already on its way out; the swap takes the latest location
    const go = () => {
      leaving.current = null;
      // as a transition, a page still loading keeps the old (faded) one up
      // rather than blanking, and arrives only once it's whole
      startTransition(() => setShown(latest.current));
    };
    const opts = { duration: OUT_MS, easing: EASE_IN, fill: 'forwards' };
    const moves = [
      page.animate([{ transform: 'none' }, { transform: `translateY(${-dir * 14}px)` }], opts),
      ...fadeTargets(page).map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], opts)),
    ];
    leaving.current = moves;
    left.current = moves;
    // the next page's code loads while this one leaves, so it arrives whole
    Promise.all([moves[0].finished, loadPage(location.pathname)]).then(go, () => {});
  }, [location, shown, pageRef]);

  // the new page, on its first frame
  useLayoutEffect(() => {
    const dir = arriving.current;
    const page = pageRef.current;
    if (!dir || !page?.animate) return;
    arriving.current = 0;
    // (the same page for another city keeps its elements: show them again)
    left.current.forEach((a) => a.cancel());
    left.current = [];
    window.scrollTo(0, 0);
    page.animate(
      [{ transform: `translateY(${dir * 28}px)` }, { transform: 'none' }],
      { duration: IN_MS, easing: EASE_OUT },
    );
    fadeTargets(page).forEach((el, i) => el.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      {
        duration: IN_MS * 0.7, delay: Math.min(i, 6) * 30, easing: EASE_OUT, fill: 'backwards',
      },
    ));
  }, [shown, pageRef]);

  return shown;
}
