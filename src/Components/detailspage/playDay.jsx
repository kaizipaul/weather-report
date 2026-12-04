import React, {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import PropTypes from 'prop-types';
import { Play, Square } from 'lucide-react';
import { buildDayLapse, LAPSE_SECONDS } from './dayLapse';
import { skyScrub } from '../sky/skyScrub';
import conditionText from '../weathericon/conditionText';

// only one day plays at a time: starting one stops the other
let stopCurrent = null;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Plays `day` on the page's sky. Returns { playing, moment, progress,
 * start, stop }. The sky follows the played moment, in 5-minute steps
 * (enough for its own easing to smooth); with reduced motion it steps
 * through the day every three hours instead of sweeping.
 */
export const useDayLapse = (day) => {
  const lapse = useMemo(() => buildDayLapse(day), [day]);
  const [state, setState] = useState({ playing: false, moment: null, progress: 0 });
  const frame = useRef(0);
  const timer = useRef(0);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    clearInterval(timer.current);
    frame.current = 0;
    timer.current = 0;
    if (stopCurrent === stop) stopCurrent = null;
    skyScrub.play(null);
    setState({ playing: false, moment: null, progress: 0 });
  }, []);

  const show = useCallback((minute) => {
    const m = lapse.at(minute);
    skyScrub.play({
      code: m.code,
      isDay: m.isDay,
      localTime: m.localTime,
      temperature: m.temp,
      ...(m.sunrise ? { sunrise: m.sunrise, sunset: m.sunset } : {}),
    });
    const progress = (minute - lapse.from) / (lapse.to - lapse.from);
    setState({ playing: true, moment: m, progress });
  }, [lapse]);

  const start = useCallback(() => {
    if (stopCurrent) stopCurrent();
    stopCurrent = stop;
    const { from, to } = lapse;

    if (reducedMotion()) {
      // a still for every three hours, held a moment each
      let minute = from;
      show(minute);
      timer.current = setInterval(() => {
        minute += 180;
        if (minute > to) stop();
        else show(minute);
      }, 1500);
      return;
    }

    let begun = 0;
    let shown = -1;
    const tick = (ms) => {
      if (!begun) begun = ms;
      const p = Math.min(1, (ms - begun) / (LAPSE_SECONDS * 1000));
      const minute = from + (to - from) * p;
      const step = Math.floor(minute / 5);
      if (step !== shown) {
        shown = step;
        show(minute);
      }
      if (p < 1) frame.current = requestAnimationFrame(tick);
      // hold the last frame a beat, then back to now
      else timer.current = setTimeout(stop, 1200);
    };
    frame.current = requestAnimationFrame(tick);
  }, [lapse, show, stop]);

  // never leave the sky on a stopped player's moment
  useEffect(() => () => {
    if (frame.current || timer.current) stop();
  }, [stop]);

  return { ...state, start, stop };
};

// "Play day": a pill that sweeps the sky through the day, then a stop
// button with the played time and a progress line while it runs.
const PlayDay = ({ day, label, active = true }) => {
  const {
    playing, moment, progress, start, stop,
  } = useDayLapse(day);

  // a day whose panel closes stops playing
  useEffect(() => {
    if (!active && playing) stop();
  }, [active, playing, stop]);

  if (!playing) {
    return (
      <button
        type="button"
        className="pill-button is-compact play-day"
        onClick={start}
        aria-label={`Play ${label} on the sky, sunrise to sunset`}
      >
        <Play aria-hidden="true" />
        {`Play ${label}`}
      </button>
    );
  }

  const text = conditionText(moment?.code, moment?.isDay);
  return (
    <div className="play-day is-playing" style={{ '--p': progress }}>
      <button type="button" className="pill-button is-compact is-round" onClick={stop} aria-label="Stop playing">
        <Square aria-hidden="true" />
      </button>
      <span className="play-day-now" aria-live="off">
        <b>{moment?.clock}</b>
        {text && <span>{text}</span>}
        {moment && <span>{`${Math.round(moment.temp)}°`}</span>}
      </span>
      <span className="play-day-progress" aria-hidden="true" />
    </div>
  );
};

PlayDay.propTypes = {
  day: PropTypes.shape({
    date: PropTypes.string.isRequired,
    high: PropTypes.number.isRequired,
    low: PropTypes.number.isRequired,
    code: PropTypes.number,
    details: PropTypes.shape({}),
  }).isRequired,
  label: PropTypes.string.isRequired,
  active: PropTypes.bool,
};

PlayDay.defaultProps = undefined;

export default PlayDay;
