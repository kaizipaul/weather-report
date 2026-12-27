import { useEffect, useLayoutEffect, useRef } from 'react';

// The phone sheet's hero folds into its header as the details scroll: the
// city's name rides up with the page until it reaches the header and stays
// there, while the big temperature shrinks and fades away beneath it and a
// small "26° | Drizzle" takes its place. The cards then slide away under
// the header (see .sheet-scroll).
//
// The name is drawn once, in the header, for the whole way: at rest it lies
// just over the hero's own (which keeps its room, unseen), so there is
// nothing to cross-fade.

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ramp = (x, from, to) => clamp01((x - from) / (to - from));

// how far scrolled (px) each part starts and finishes going, from the foot
// up, so the cards never run into them; and the small line's arrival
const FADES = {
  hiLo: [8, 44],
  words: [24, 66],
  temp: [48, 112],
  // (with reduced motion it moves with the page: gone before the header)
  tempStill: [0, 40],
  line: [92, 132],
};
// the temperature rises slower than the page (it is left behind, not
// pushed out) and shrinks this much
const TEMP_LAG = 0.55;
const TEMP_SHRINK = 0.22;
// the name's size once folded, and the room kept for the header's buttons
const NAME_FOLDED = 0.92;
const NAME_TOP = 4;
const BUTTONS = 104;

/**
 * Where everything stands, `y` px down the page. restY: the name's place in
 * the hero, from the header's top; nameWidth, room: its natural width and
 * the header's (px), so that a long name shrinks to fit rather than wraps.
 * still: reduced motion, the temperature only fades.
 */
export const foldAt = (y, {
  restY = 0, nameWidth = 0, room = Infinity, still = false,
} = {}) => {
  const nameY = Math.max(NAME_TOP, restY - y);
  const folded = restY > NAME_TOP ? clamp01((restY - nameY) / (restY - NAME_TOP)) : 1;
  const fit = (width, most) => (nameWidth > 0 ? Math.min(most, width / nameWidth) : most);
  const atRest = fit(room, 1);
  const inHeader = fit(room - BUTTONS, NAME_FOLDED);
  return {
    nameY,
    nameScale: atRest + (inHeader - atRest) * folded,
    hiLo: 1 - ramp(y, ...FADES.hiLo),
    words: 1 - ramp(y, ...FADES.words),
    temp: 1 - ramp(y, ...(still ? FADES.tempStill : FADES.temp)),
    // (pulled down past the top, it moves with the page)
    tempY: still ? 0 : Math.min(Math.max(y, 0), FADES.temp[1]) * TEMP_LAG,
    tempScale: still ? 1 : 1 - TEMP_SHRINK * ramp(y, 0, FADES.temp[1]),
    line: ramp(y, ...FADES.line),
  };
};

/**
 * heroRef: the hero; foldRef: its folded form in the header (a name and a
 * line). `name` measures it again when the city changes.
 */
export default function useHeroFold(heroRef, foldRef, slot, name) {
  const update = useRef(() => {});

  useLayoutEffect(() => {
    const hero = heroRef.current;
    const fold = foldRef.current;
    const scroller = hero?.closest('.sheet-scroll');
    if (!slot || !fold || !scroller) return undefined;
    const [heading, temp, words, hiLo] = hero.children;
    const [title, line] = fold.children;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let size = {};
    let frame = 0;

    // (straight onto the few elements that move: a variable on the sheet
    // would restyle every card on every frame)
    const draw = () => {
      frame = 0;
      const at = foldAt(scroller.scrollTop, size);
      title.style.transform = `translateY(${at.nameY}px) scale(${at.nameScale})`;
      line.style.opacity = at.line;
      hiLo.style.opacity = at.hiLo;
      words.style.opacity = at.words;
      temp.style.opacity = at.temp;
      temp.style.transform = `translateY(${at.tempY}px) scale(${at.tempScale})`;
    };
    const measure = () => {
      size = {
        restY: heading.getBoundingClientRect().top + scroller.scrollTop
          - fold.getBoundingClientRect().top,
        nameWidth: title.offsetWidth,
        room: fold.offsetWidth,
        still,
      };
      draw();
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(draw); };

    update.current = measure;
    measure();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(hero);
    watch?.observe(title);
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      watch?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [heroRef, foldRef, slot, name]);

  // the web font can land after the first measure
  useEffect(() => { document.fonts?.ready.then(() => update.current()); }, []);
}
