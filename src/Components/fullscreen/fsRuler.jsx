import React, {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
} from 'react';
import PropTypes from 'prop-types';
import {
  Slider, SliderControl, SliderThumb, SliderTrack,
} from '@ui-sdk/react/slider';
import {
  Pause, Play, RotateCcw, Sunrise, Sunset,
} from 'lucide-react';
import { clockOf, sampleAt } from '../detailspage/timeline';
import conditionText from '../weathericon/conditionText';
import EclipseIcon from '../sky/celestial/eclipseIcon';
import { eclipseName, eclipseShare } from '../sky/celestial/eclipses';
import Surface from './surface';
import useScrubPlay from '../detailspage/useScrubPlay';
import './fsRuler.css';

// the tape moves under a still needle: this many pixels to an hour
const PX_MIN = 44 / 60;
const FOLD_MS = 2200;
// a flick keeps the tape going, slowing by this much a millisecond
const FRICTION = 0.0035;
// an eclipse's peak holds the needle: a step or flick across it lands on it,
// and a drag sticks to it within the detent (totality can last a minute)
const SNAP = 2;
const DETENT = 10;

export const snapTo = (eclipses, from, to, detent = 0) => {
  const peak = eclipses.find((e) => (detent && Math.abs(to - e.at) < detent)
    || (Math.abs(from - e.at) >= SNAP
      && (Math.abs(to - e.at) < SNAP || (from - e.at) * (to - e.at) < 0)));
  return peak ? peak.at : to;
};

const weekdayOf = (date, days) => {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' }).toUpperCase();
};

const Tape = ({ timeline, eclipses, value }) => {
  const { length, start, date } = timeline;
  const near = (m) => timeline.events.concat(eclipses).some((e) => Math.abs(e.at - m) < 40);
  const marks = [];
  for (let m = 0; m <= length; m += 15) {
    const minute = start + m;
    const hour = minute % 60 === 0;
    let label = null;
    if (minute % 1440 === 0) label = weekdayOf(date, minute / 1440);
    else if (minute % 120 === 0 && !near(m)) label = clockOf(minute).slice(0, 2);
    marks.push(
      <i key={m} className="fsr-tick" data-hour={hour || undefined} style={{ left: m * PX_MIN }} />,
    );
    if (label) {
      marks.push(
        <span key={`l${m}`} className="fsr-label" data-day={minute % 1440 === 0 || undefined} style={{ left: m * PX_MIN }}>
          {label}
        </span>,
      );
    }
  }
  return (
    <span className="fsr-strip">
      {timeline.daylight.map((d) => (
        <i
          key={d.from}
          className="fsr-day"
          style={{ left: d.from * PX_MIN, width: (d.to - d.from) * PX_MIN }}
        />
      ))}
      {eclipses.map((e) => (
        <i
          key={`span-${e.peak}`}
          className="fsr-eclipse-span"
          data-body={e.body}
          style={{
            left: Math.max(0, e.from ?? e.at) * PX_MIN,
            width: (Math.min(length, e.to ?? e.at) - Math.max(0, e.from ?? e.at)) * PX_MIN,
          }}
        />
      ))}
      {marks}
      {timeline.events
        .filter((e) => !eclipses.some((x) => Math.abs(x.at - e.at) < 25))
        .map((e) => {
          const Icon = e.kind === 'sunrise' ? Sunrise : Sunset;
          return <Icon key={`${e.kind}-${e.at}`} className="fsr-sun" style={{ left: e.at * PX_MIN }} />;
        })}
      {eclipses.map((e) => (
        <span
          key={e.peak}
          className="fsr-eclipse"
          data-body={e.body}
          data-covered={Math.abs(value - e.at) < 25 || undefined}
          style={{ left: e.at * PX_MIN }}
        >
          <EclipseIcon body={e.body} />
          {eclipseShare(e)}
        </span>
      ))}
    </span>
  );
};

const num = PropTypes.number;
const timelineShape = PropTypes.shape({
  length: num,
  now: num,
  start: num,
  t0: num,
  date: PropTypes.string,
  events: PropTypes.arrayOf(PropTypes.shape({ kind: PropTypes.string, at: num })),
  daylight: PropTypes.arrayOf(PropTypes.shape({ from: num, to: num })),
});

const eclipseShape = PropTypes.shape({
  body: PropTypes.string,
  kind: PropTypes.string,
  cover: num,
  peak: num,
  at: num,
  from: num,
  to: num,
});

Tape.propTypes = {
  timeline: timelineShape.isRequired,
  eclipses: PropTypes.arrayOf(eclipseShape).isRequired,
  value: num.isRequired,
};

// Scrub the day, full screen: a clock chip beside the controls that unrolls
// into a ruler when grabbed, and folds back up when left alone
const FsRuler = ({
  timeline, at = null, onAt, clock = null, eclipses = [],
}) => {
  const { length, now } = timeline;
  const value = at ?? now;
  const valueRef = useRef(value);
  valueRef.current = value;
  const player = useScrubPlay({
    value, length, now, eclipses, onAt,
  });
  const { pause } = player;
  // another city's day stops it
  useEffect(() => pause, [timeline.t0, pause]);

  // back on now's own minute counts as now again. Returns whether it
  // landed on an eclipse's peak.
  const set = useCallback((v, detent = 0) => {
    pause();
    const to = Math.max(0, Math.min(length, v));
    const snapped = snapTo(eclipses, valueRef.current, to, detent);
    const next = Math.round(snapped);
    onAt(Math.abs(next - now) < 3 ? null : next);
    valueRef.current = next;
    return snapped !== to;
  }, [length, now, onAt, eclipses, pause]);

  const [open, setOpen] = useState(false);
  const holds = useRef({
    hover: false, press: false, focus: false, play: false,
  });
  const folding = useRef(0);
  const hold = useCallback((why, on) => {
    holds.current[why] = on;
    clearTimeout(folding.current);
    if (Object.values(holds.current).some(Boolean)) setOpen(true);
    else folding.current = setTimeout(() => setOpen(false), FOLD_MS);
  }, []);
  useEffect(() => () => clearTimeout(folding.current), []);
  // unrolled while it plays; folds a beat after it stops
  useEffect(() => hold('play', player.playing), [hold, player.playing]);

  // Space plays and pauses (a focused button keeps Space for itself)
  const { toggle } = player;
  useEffect(() => {
    const key = (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      if (e.target.closest?.('button, input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [toggle]);

  const [dragging, setDragging] = useState(false);
  const glide = useRef(0);
  useEffect(() => () => cancelAnimationFrame(glide.current), []);

  const press = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    pause();
    cancelAnimationFrame(glide.current);
    hold('press', true);
    setDragging(true);
    const x0 = e.clientX;
    const v0 = valueRef.current;
    let last = { x: x0, t: performance.now() };
    let speed = 0; // minutes a millisecond
    const move = (m) => {
      const t = performance.now();
      const dt = Math.max(1, t - last.t);
      speed = 0.6 * speed + 0.4 * (-(m.clientX - last.x) / PX_MIN / dt);
      last = { x: m.clientX, t };
      set(v0 - (m.clientX - x0) / PX_MIN, DETENT);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      hold('press', false);
      if (performance.now() - last.t > 80) speed = 0;
      let v = valueRef.current;
      let t0 = performance.now();
      const step = (t) => {
        const dt = t - t0;
        t0 = t;
        v += speed * dt;
        speed *= Math.max(0, 1 - FRICTION * dt);
        const held = set(v, DETENT);
        if (!held && Math.abs(speed) > 0.002 && v > 0 && v < length) {
          glide.current = requestAnimationFrame(step);
        } else setDragging(false);
      };
      glide.current = requestAnimationFrame(step);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // a trackpad's sideways swipe (or a wheel) moves the tape too
  const root = useRef(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const wheel = (e) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      e.preventDefault();
      hold('hover', true);
      set(valueRef.current + d / PX_MIN / 2);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [hold, set]);

  const shown = sampleAt(timeline, value);
  const days = Math.floor((timeline.start + value) / 1440);
  let tag = 'Now';
  if (at !== null) tag = days > 0 ? weekdayOf(timeline.date, days) : 'Today';
  const happening = eclipses.find((e) => value >= (e.from ?? e.at) && value <= (e.to ?? e.at));

  // folded, the chip fits what's on it, with the controls' own padding
  const face = useRef(null);
  const [faceWidth, setFaceWidth] = useState(null);
  useLayoutEffect(() => {
    const el = face.current;
    if (!el) return undefined;
    const measure = () => setFaceWidth(el.offsetWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <div className="fsr-wrap" data-scrubbed={at !== null || undefined}>
      <Surface className="fsr-now" data-shown={at !== null || undefined}>
        <button
          type="button"
          className="fsr-now-button"
          onClick={() => {
            pause();
            onAt(null);
          }}
          disabled={at === null}
          aria-label="Back to now"
        >
          <RotateCcw aria-hidden="true" />
          Now
        </button>
      </Surface>
      <Surface
        ref={root}
        className="fsr"
        data-eclipse={happening?.body}
        data-open={open || undefined}
        data-dragging={dragging || undefined}
        data-playing={player.playing || undefined}
        style={{
          '--at': value * PX_MIN,
          '--fsr-face': faceWidth ? `${faceWidth}px` : undefined,
        }}
        onPointerDown={press}
        onPointerEnter={(e) => e.pointerType === 'mouse' && hold('hover', true)}
        onPointerLeave={() => hold('hover', false)}
        onFocus={(e) => e.target.matches?.(':focus-visible') && hold('focus', true)}
        onBlur={() => hold('focus', false)}
      >
        <button
          type="button"
          className="fsr-play"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={toggle}
          aria-label={player.playing ? 'Pause' : 'Play the day'}
        >
          {player.playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </button>
        <span className="fsr-chip" aria-hidden="true">
          <span className="fsr-face" ref={face}>
            <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
              <path d="M2 12.5h14M4.5 12.5V9.5M7.25 12.5v-2M10.75 12.5v-2M13.5 12.5V9.5M9 4v5" />
            </svg>
            <span className="fsr-clock">{at === null ? (clock || shown.clock) : shown.clock}</span>
            {happening && <EclipseIcon body={happening.body} className="fsr-chip-eclipse" />}
            <span className="fsr-tag">{tag}</span>
          </span>
        </span>
        <span className="fsr-tape" aria-hidden="true">
          <Tape timeline={timeline} eclipses={eclipses} value={value} />
        </span>
        <span className="fsr-needle" aria-hidden="true" />
        <Slider
          className="fsr-slider"
          value={value}
          onValueChange={(v) => set(v)}
          min={0}
          max={length}
          step={5}
          largeStep={60}
          format={(v) => {
            const m = sampleAt(timeline, v);
            const t = conditionText(m.code, m.isDay);
            const e = eclipses.find((x) => v >= (x.from ?? x.at) && v <= (x.to ?? x.at));
            return `${clockOf(timeline.start + v)}, ${Math.round(m.temp)} degrees${t ? `, ${t.toLowerCase()}` : ''}`
              + `${e ? `, ${eclipseName(e).toLowerCase()}` : ''}`;
          }}
        >
          <SliderControl className="fsr-control">
            <SliderTrack className="fsr-track">
              <SliderThumb className="fsr-thumb" aria-label="Scrub the day" />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </Surface>
    </div>
  );
};

FsRuler.propTypes = {
  timeline: timelineShape.isRequired,
  at: PropTypes.number,
  onAt: PropTypes.func.isRequired,
  clock: PropTypes.string,
  eclipses: PropTypes.arrayOf(eclipseShape),
};

export default FsRuler;
