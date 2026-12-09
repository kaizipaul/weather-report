import {
  useCallback, useEffect, useRef, useState,
} from 'react';
import settings, { useSetting } from '../../lib/settings';

// how long one hour of the day takes to play, by the Playback speed setting
export const HOUR_MS = { slow: 2000, normal: 1000, fast: 500 };
// through an eclipse's peak it crawls, so the bite can be watched
const CRAWL = 0.15;
const NEAR_PEAK = 15;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// how fast to go at minute `v` (1 is the setting's pace)
export const paceAt = (v, eclipses = []) => (
  eclipses.some((e) => Math.abs(v - e.at) < NEAR_PEAK) ? CRAWL : 1
);

/**
 * Plays Scrub the day: moves the scrubbed minute from where it is to the
 * end of the day, calling `onAt(minute)` as it goes, then stops there.
 * Played again from the end, it starts over from now. With reduced motion
 * it steps an hour a beat instead of sweeping. Returns { playing, play,
 * pause, toggle }; the scrubber pauses it when a person takes hold.
 */
const useScrubPlay = ({
  value, length, now, eclipses = [], onAt,
}) => {
  const pace = useSetting(settings.scrubPace);
  const [playing, setPlaying] = useState(false);
  const live = useRef({});
  live.current = {
    value, length, now, eclipses, onAt, hourMs: HOUR_MS[pace] ?? HOUR_MS.normal,
  };
  const frame = useRef(0);
  const timer = useRef(0);

  const pause = useCallback(() => {
    cancelAnimationFrame(frame.current);
    clearInterval(timer.current);
    frame.current = 0;
    timer.current = 0;
    setPlaying(false);
  }, []);

  const play = useCallback(() => {
    pause();
    const start = live.current;
    let v = start.value >= start.length - 1 ? start.now : start.value;
    setPlaying(true);

    if (reducedMotion()) {
      timer.current = setInterval(() => {
        const l = live.current;
        v = Math.min(l.length, (Math.floor(v / 60) + 1) * 60);
        l.onAt(v);
        if (v >= l.length) pause();
      }, live.current.hourMs);
      return;
    }

    let last = 0;
    let shown = Math.round(v);
    const tick = (t) => {
      const l = live.current;
      const dt = last ? Math.min(100, t - last) : 0;
      last = t;
      v = Math.min(l.length, v + (dt / l.hourMs) * 60 * paceAt(v, l.eclipses));
      const minute = Math.round(v);
      if (minute !== shown) {
        shown = minute;
        l.onAt(minute);
      }
      if (v >= l.length) pause();
      else frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [pause]);

  const toggle = useCallback(
    () => (frame.current || timer.current ? pause() : play()),
    [pause, play],
  );

  useEffect(() => pause, [pause]);

  return {
    playing, play, pause, toggle,
  };
};

export default useScrubPlay;
