import React, {
  useCallback, useEffect, useId, useMemo, useRef, useState,
} from 'react';
import PropTypes from 'prop-types';
import {
  Slider, SliderControl, SliderThumb, SliderTrack,
} from '@ui-sdk/react/slider';
import {
  Pause, Play, RotateCcw, Sunrise, Sunset,
} from 'lucide-react';
import { buildTimeline, clockOf, sampleAt } from './timeline';
import skyBand from './skyBand';
import scrubSky, { moonLitPath, moonMirrored, skyAt } from './scrubSky';
import {
  eclipseName, eclipseNow, eclipseShare, findEclipses, loadEngine,
} from '../sky/celestial/eclipses';
import { trackSky } from '../sky/celestial/skyTrack';
import EclipseIcon from '../sky/celestial/eclipseIcon';
import { skyScrub } from '../sky/skyScrub';
import conditionText from '../weathericon/conditionText';
import useScrubPlay from './useScrubPlay';
import './scrubber.css';

const pct = (at, length) => `${(at / length) * 100}%`;

// every third hour is labelled; on narrow screens only every sixth (major)
const labelOf = (i) => {
  if (i % 3) return undefined;
  return i % 6 === 0 ? 'major' : 'minor';
};

// "−6°", and "+2°" on a day that crosses zero
const degrees = (t, signed) => {
  const n = Math.round(t);
  if (n < 0) return `−${-n}°`;
  return `${signed && n > 0 ? '+' : ''}${n}°`;
};

// the scrubbing ruler's marks: every quarter hour, taller on the half and the hour
const rankOf = (minute) => {
  if (minute % 60 === 0) return 'hour';
  return minute % 30 === 0 ? 'half' : 'quarter';
};

// how long the loupe stays open after the pointer or a drag lets go
const CLOSE_MS = 300;
// how near (minutes) a scrub comes to an eclipse's peak to land on it
const SNAP = 2;
// how near (minutes) two pins can stand on one row
const CROWD = 160;

const Moon = ({ moon, left, top }) => (
  <svg
    className="scrubber-moon"
    viewBox="-8 -8 16 16"
    style={{ left, top, '--lit': moon.lit }}
    data-day={moon.day || undefined}
    data-dark={moon.dark || undefined}
    data-eclipse={moon.eclipse?.kind}
  >
    <circle className="scrubber-moon-disc" r="7" />
    {!moon.dark && moon.eclipse?.kind !== 'total' && (
      <path
        className="scrubber-moon-lit"
        d={moonLitPath(moon.phase, 7)}
        transform={moonMirrored(moon) ? 'scale(-1 1)' : undefined}
      />
    )}
    {moon.eclipse?.umbra && (
      <path
        className="scrubber-moon-umbra"
        d={moon.eclipse.umbra}
        transform={`rotate(${moon.eclipse.turn})`}
      />
    )}
  </svg>
);

Moon.propTypes = {
  moon: PropTypes.shape({
    y: PropTypes.number,
    lit: PropTypes.number,
    phase: PropTypes.number,
    day: PropTypes.bool,
    dark: PropTypes.bool,
    eclipse: PropTypes.shape({
      kind: PropTypes.string, umbra: PropTypes.string, turn: PropTypes.number,
    }),
  }).isRequired,
  left: PropTypes.string.isRequired,
  top: PropTypes.string.isRequired,
};

// the sun with the moon across it: a bite, a ring, or a black disc in its corona
const EclipsedSun = ({ sun, left, top }) => {
  const {
    kind, dx, dy, size,
  } = sun.eclipse;
  return (
    <svg
      className="scrubber-eclipse"
      viewBox="-8 -8 16 16"
      data-kind={kind}
      style={{ left, top }}
    >
      <circle className="scrubber-eclipse-sun" r="7" />
      <circle className="scrubber-eclipse-moon" cx={dx * 7} cy={-dy * 7} r={7 * size} />
    </svg>
  );
};

EclipsedSun.propTypes = {
  sun: PropTypes.shape({
    y: PropTypes.number,
    eclipse: PropTypes.shape({
      kind: PropTypes.string, dx: PropTypes.number, dy: PropTypes.number, size: PropTypes.number,
    }),
  }).isRequired,
  left: PropTypes.string.isRequired,
  top: PropTypes.string.isRequired,
};

// The sun and the moon at the scrubbed minute; `top` places a height (a
// percentage of the window) in whatever holds them.
const Bodies = ({ bodies, left, top }) => (
  <>
    {bodies.moon && <Moon moon={bodies.moon} left={left} top={top(bodies.moon.y)} />}
    {bodies.sun && (bodies.sun.eclipse
      ? <EclipsedSun sun={bodies.sun} left={left} top={top(bodies.sun.y)} />
      : <i className="scrubber-sun-disc" style={{ left, top: top(bodies.sun.y) }} />
    )}
  </>
);

Bodies.propTypes = {
  bodies: PropTypes.shape({
    sun: PropTypes.shape({ y: PropTypes.number, eclipse: PropTypes.shape({}) }),
    moon: PropTypes.shape({ y: PropTypes.number }),
  }).isRequired,
  left: PropTypes.string.isRequired,
  top: PropTypes.func.isRequired,
};

const percent = (y) => `${y}%`;
// in the loupe, from the top of the window as the glass shows it
const inGlass = (y) => `calc(${y / 100} * var(--win-h) + 0.125rem)`;

// in the style of the lucide icons beside it
// The sky through the day ahead: the band's colours, stars, the paths of
// the sun and moon (each where it is at the scrubbed minute), midnight, and
// the temperature line. The loupe holds a second, wider copy, with fine
// ticks every quarter hour.
const SkyLayer = ({
  sky, bodies = null, at, band = '', length, clipId, zoomed = false,
}) => {
  const signed = sky.zero !== null;
  const ticks = [];
  if (zoomed) for (let m = 15; m < length; m += 15) ticks.push(m);
  return (
    <span
      className="scrubber-sky"
      data-zoomed={zoomed || undefined}
      style={{ background: [sky.dim, band].filter(Boolean).join(', ') }}
    >
      {sky.stars.map((s) => (
        <i
          key={`${s.at.toFixed(2)}-${s.top.toFixed(2)}`}
          className="scrubber-star"
          style={{ left: pct(s.at, length), top: `${s.top}%`, opacity: s.o }}
        />
      ))}
      <svg className="scrubber-lines" viewBox={`0 0 ${length} 100`} preserveAspectRatio="none">
        {sky.sunPath && <path className="scrubber-arc" d={sky.sunPath} />}
        {sky.moonPath && <path className="scrubber-arc is-moon" d={sky.moonPath} />}
        {ticks.map((m) => (
          <line key={m} className="scrubber-fine" x1={m} x2={m} y1={m % 60 ? 95 : 90} y2={100} />
        ))}
        <path className="scrubber-temp-shade" d={sky.line} />
        <path className="scrubber-temp" data-frozen={sky.frozen || undefined} d={sky.line} />
        {signed && (
          <>
            <clipPath id={clipId}>
              <rect x="0" y={sky.zero} width={length} height={100 - sky.zero} />
            </clipPath>
            <path className="scrubber-temp" data-frozen d={sky.line} clipPath={`url(#${clipId})`} />
            <line className="scrubber-zero" x1="0" x2={length} y1={sky.zero} y2={sky.zero} />
          </>
        )}
      </svg>
      {sky.midnight && (
        <i className="scrubber-midnight" style={{ left: pct(sky.midnight.at, length) }}>
          {!zoomed && <b>{sky.midnight.label}</b>}
        </i>
      )}
      {/* (kept inside the window's rounded ends) */}
      {bodies && (
        <Bodies
          bodies={bodies}
          left={`clamp(0.75rem, ${pct(at, length)}, calc(100% - 0.75rem))`}
          top={percent}
        />
      )}
      {!zoomed && signed && <b className="scrubber-zero-label" style={{ top: `${sky.zero}%` }}>0°</b>}
      {!zoomed && [sky.low, sky.high].filter(Boolean).map((e) => (
        <b
          key={e === sky.low ? 'low' : 'high'}
          className="scrubber-extreme"
          data-end={e === sky.low ? 'low' : 'high'}
          data-cold={e.temp < 0 || undefined}
          style={{ left: pct(Math.min(Math.max(e.at, 75), length - 75), length), top: `${e.y}%` }}
        >
          {degrees(e.temp, signed)}
        </b>
      ))}
    </span>
  );
};

const num = PropTypes.number;
const extreme = PropTypes.shape({ at: num, y: num, temp: num });

SkyLayer.propTypes = {
  sky: PropTypes.shape({
    line: PropTypes.string,
    zero: num,
    frozen: PropTypes.bool,
    low: extreme,
    high: extreme,
    sunPath: PropTypes.string,
    moonPath: PropTypes.string,
    stars: PropTypes.arrayOf(PropTypes.shape({ at: num, top: num, o: num })),
    midnight: PropTypes.shape({ at: num, label: PropTypes.string }),
    dim: PropTypes.string,
  }).isRequired,
  bodies: PropTypes.shape({}),
  at: num.isRequired,
  band: PropTypes.string,
  length: PropTypes.number.isRequired,
  clipId: PropTypes.string.isRequired,
  zoomed: PropTypes.bool,
};

// Drag through the next 24 hours: the sky behind the page plays the
// forecast, and the hero above reads the moment under the thumb. Let go
// anywhere; "Now" brings it back. On wide screens the rail is a window on
// the day's sky, and the thumb, a pill riding the temperature line, opens
// into a loupe while it's hovered, held or focused.
const TimeScrubber = ({
  hours, events = [], localTime = '', sunrise = '', sunset = '', lat = 0, lon = 0,
  onMoment = () => {},
}) => {
  const id = useId().replace(/:/g, '');
  const timeline = useMemo(
    () => buildTimeline(hours, events, localTime),
    [hours, events, localTime],
  );
  // the rail painted with the sky through the day ahead
  const band = useMemo(() => skyBand(timeline), [timeline]);
  // the real sun and moon over the day ahead, and the eclipses seen from
  // here, partial ones too
  const [real, setReal] = useState({ eclipses: [], track: null });
  const from = timeline?.t0;
  const until = timeline ? timeline.t0 + timeline.length * 60 : null;
  useEffect(() => {
    let live = true;
    setReal({ eclipses: [], track: null });
    if (!Number.isFinite(from)) return undefined;
    loadEngine()
      .then((engine) => {
        if (!live) return;
        setReal({
          eclipses: findEclipses(engine, from * 1000, until * 1000, lat, lon),
          track: trackSky(engine, from * 1000, (until - from) / 60, lat, lon),
        });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [from, until, lat, lon]);
  const sky = useMemo(
    () => scrubSky(timeline, {
      sunrise, sunset, lat, eclipses: real.eclipses, track: real.track,
    }),
    [timeline, sunrise, sunset, lat, real],
  );
  const eclipseAt = (v) => sky?.eclipses.find((e) => v >= e.from && v <= e.to);
  const [at, setAt] = useState(null); // null: following now
  const value = at ?? timeline?.now ?? 0;
  const moment = timeline && at !== null ? sampleAt(timeline, value) : null;
  const player = useScrubPlay({
    value,
    length: timeline?.length ?? 0,
    now: timeline?.now ?? 0,
    eclipses: sky?.eclipses,
    onAt: setAt,
  });
  const { pause } = player;
  // a new day ahead (another city, or the next hour) stops it
  useEffect(() => pause, [from, pause]);

  // the loupe: open while hovered, pressed or keyboard-focused, and a beat after
  const [open, setOpen] = useState(false);
  const holds = useRef({
    hover: false, press: false, focus: false, play: false,
  });
  const closing = useRef(0);
  const hold = useCallback((why, on) => {
    holds.current[why] = on;
    clearTimeout(closing.current);
    if (Object.values(holds.current).some(Boolean)) setOpen(true);
    else closing.current = setTimeout(() => setOpen(false), CLOSE_MS);
  }, []);
  useEffect(() => () => clearTimeout(closing.current), []);
  // the loupe rides along while it plays
  useEffect(() => hold('play', player.playing), [hold, player.playing]);
  const press = () => {
    pause();
    hold('press', true);
    const up = () => {
      hold('press', false);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // tell the hero and the sky; let go of the sky on the way out
  const key = moment ? `${moment.localTime}|${moment.code}|${moment.temp.toFixed(1)}` : '';
  useEffect(() => {
    onMoment(moment);
    skyScrub.set(moment ? {
      code: moment.code,
      isDay: moment.isDay,
      localTime: moment.localTime,
      temperature: moment.temp,
    } : null);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => skyScrub.set(null), []);

  if (!timeline) return null;
  const { length, now } = timeline;
  const shown = sampleAt(timeline, value);
  const near = (h) => Math.abs(value - h.at) <= 90;
  const ruler = [];
  for (let m = 15; m < length; m += 15) ruler.push(m);
  const time = at === null ? 'Now' : shown.clock;
  const nextDay = Math.floor((timeline.start + value) / 1440) > 0 ? sky.midnight?.label : '';
  const text = conditionText(shown.code, shown.isDay);
  const happening = eclipseAt(value);
  const bodies = skyAt(sky, value, lat);
  // an eclipse's pin too near sunrise or sunset drops to a row of its own
  const lifted = sky.eclipses
    .filter((e) => timeline.events.some((s) => Math.abs(s.at - e.at) < CROWD));
  const lineY = sky.y(sky.tempAt(value)) / 100;

  return (
    <section
      className="card scrubber"
      aria-label="Forecast through the day"
      data-scrubbed={at !== null || undefined}
      data-scrubbing={open || undefined}
      data-playing={player.playing || undefined}
      style={{ '--x': value / length, '--y': lineY }}
      onFocus={(e) => e.target.matches?.(':focus-visible') && hold('focus', true)}
      onBlur={() => hold('focus', false)}
    >
      <div className="scrubber-head">
        <h3 className="stat-card-title">Scrub the day</h3>
        <div className="scrubber-head-end">
          <p className="scrubber-read" aria-hidden="true">
            <span>{at === null ? 'Now' : `${nextDay ? `${nextDay} ` : ''}${shown.clock}`}</span>
            <span>{`${Math.round(shown.temp)}°`}</span>
            {happening && (
              <span className="scrubber-read-event">
                {eclipseNow(happening, happening.body === 'sun' ? bodies.sun : bodies.moon)}
              </span>
            )}
            {!happening && text && <span>{text}</span>}
          </p>
          <button
            type="button"
            className="pill-button is-compact is-round scrubber-play"
            onClick={player.toggle}
            aria-label={player.playing ? 'Pause' : 'Play the day'}
          >
            {player.playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="pill-button is-compact scrubber-now"
            onClick={() => {
              pause();
              setAt(null);
            }}
            disabled={at === null}
            aria-label="Back to now"
          >
            <RotateCcw aria-hidden="true" />
            Now
          </button>
        </div>
      </div>

      <Slider
        className="scrubber-slider"
        value={value}
        onValueChange={(v) => {
          pause();
          // back on now's own minute counts as now again; a scrub across an
          // eclipse's peak, or nearly onto it, lands on it (totality can
          // last a minute, under one step)
          const peak = sky.eclipses.find((e) => Math.abs(value - e.at) >= SNAP
            && (Math.abs(v - e.at) < SNAP || (value - e.at) * (v - e.at) < 0));
          const next = Math.round(peak ? peak.at : v);
          setAt(Math.abs(next - now) < 3 ? null : next);
        }}
        min={0}
        max={length}
        step={5}
        largeStep={60}
        format={(v) => {
          const m = sampleAt(timeline, v);
          const t = conditionText(m.code, m.isDay);
          const e = eclipseAt(v);
          return `${clockOf(timeline.start + v)}, ${Math.round(m.temp)} degrees${t ? `, ${t.toLowerCase()}` : ''}`
            + `${e ? `, ${eclipseName(e).toLowerCase()}` : ''}`;
        }}
      >
        <SliderControl className="scrubber-control" onPointerDown={press}>
          <SliderTrack className="scrubber-track">
            <span className="scrubber-window" aria-hidden="true">
              <SkyLayer
                sky={sky}
                bodies={bodies}
                at={value}
                band={band?.css}
                length={length}
                clipId={`${id}-frost`}
              />
              <span className="scrubber-ruler">
                {ruler.map((m) => (
                  <i
                    key={m}
                    className="scrubber-mark"
                    data-rank={rankOf(m)}
                    style={{ left: pct(m, length), '--at': m / length }}
                  />
                ))}
                {ruler.filter((m) => (timeline.start + m) % 180 === 0).map((m) => (
                  <b
                    key={`label-${m}`}
                    className="scrubber-mark-label"
                    style={{ left: pct(m, length), '--at': m / length }}
                  >
                    {clockOf(timeline.start + m).slice(0, 2)}
                  </b>
                ))}
              </span>
            </span>
            <i className="scrubber-now-mark" style={{ left: pct(now, length) }} />
            {/* phones: where an eclipse falls, a dot over the rail */}
            {sky.eclipses.map((e) => (
              <i
                key={`dot-${e.peak}`}
                className="scrubber-rail-eclipse"
                data-body={e.body}
                style={{ left: pct(e.at, length) }}
              />
            ))}
            <SliderThumb
              className="scrubber-thumb"
              aria-label="Forecast time"
              data-open={open || undefined}
            >
              <span
                className="scrubber-lens"
                onPointerEnter={(e) => e.pointerType === 'mouse' && hold('hover', true)}
                onPointerLeave={(e) => e.pointerType === 'mouse' && hold('hover', false)}
              >
                <span className="scrubber-glass" aria-hidden="true">
                  <span className="scrubber-zoom">
                    <SkyLayer
                      sky={sky}
                      at={value}
                      band={band?.css}
                      length={length}
                      clipId={`${id}-frost-zoom`}
                      zoomed
                    />
                  </span>
                  <i className="scrubber-cross" />
                  {/* over the cross-hair: a low sun or moon hides it, not it them */}
                  <span className="scrubber-glass-bodies">
                    <Bodies bodies={bodies} left="calc(50% - var(--dx))" top={inGlass} />
                  </span>
                  <i className="scrubber-dot" />
                </span>
                <span className="scrubber-time">{time}</span>
                <span className="scrubber-lens-time" aria-hidden="true">{time}</span>
              </span>
            </SliderThumb>
          </SliderTrack>
        </SliderControl>
      </Slider>

      {timeline.events.length + sky.eclipses.length > 0 && (
        <div
          className="scrubber-pins"
          aria-hidden="true"
          data-rows={lifted.length ? 2 : undefined}
        >
          {sky.eclipses.map((e) => (
            <span
              key={`eclipse-${e.peak}`}
              className="scrubber-pin"
              data-lift={lifted.includes(e) || undefined}
              data-covered={(open && Math.abs(e.at - value) < 100) || undefined}
              style={{ left: pct(e.at, length) }}
            >
              <EclipseIcon body={e.body} />
              {`${clockOf(timeline.start + e.at)} · ${eclipseShare(e)}`}
            </span>
          ))}
          {timeline.events.map((e) => {
            const Icon = e.kind === 'sunrise' ? Sunrise : Sunset;
            let edge;
            if (e.at / length > 0.94) edge = 'end';
            else if (e.at / length < 0.06) edge = 'start';
            return (
              <span
                key={`${e.kind}-${e.at}`}
                className="scrubber-pin"
                data-edge={edge}
                data-covered={(open && Math.abs(e.at - value) < 100) || undefined}
                style={{ left: pct(e.at, length) }}
              >
                <Icon />
                {e.clock}
              </span>
            );
          })}
        </div>
      )}

      <div className="scrubber-scale" aria-hidden="true">
        <div className="scrubber-hours">
          {timeline.hours.map((h, i) => (
            <span
              key={h.at}
              className="scrubber-hour"
              style={{ left: pct(h.at, length) }}
              data-label={labelOf(i)}
              data-near={i % 3 === 0 && near(h) ? '' : undefined}
            >
              <i />
              {i % 3 === 0 && (
              <>
                <b>{`${Math.round(h.temp)}°`}</b>
                <em>{h.clock}</em>
              </>
              )}
            </span>
          ))}
        </div>
      </div>

      {(sunrise || sunset) && (
        <div className="scrubber-sun">
          {sunrise && (
            <span>
              <Sunrise aria-hidden="true" />
              <span className="sr-only">Sunrise</span>
              {sunrise}
            </span>
          )}
          {sky.eclipses.map((e) => (
            <button
              key={`eclipse-${e.peak}`}
              type="button"
              className="scrubber-sun-eclipse"
              onClick={() => setAt(Math.round(e.at))}
            >
              <EclipseIcon body={e.body} />
              <span className="sr-only">{eclipseName(e)}</span>
              {`${clockOf(timeline.start + e.at)} · ${eclipseShare(e)}`}
            </button>
          ))}
          {sunset && (
            <span>
              <Sunset aria-hidden="true" />
              <span className="sr-only">Sunset</span>
              {sunset}
            </span>
          )}
        </div>
      )}
    </section>
  );
};

TimeScrubber.propTypes = {
  hours: PropTypes.arrayOf(PropTypes.shape({
    epoch: PropTypes.number.isRequired,
    temp: PropTypes.number.isRequired,
    code: PropTypes.number,
    isDay: PropTypes.bool,
  })).isRequired,
  events: PropTypes.arrayOf(PropTypes.shape({
    kind: PropTypes.string.isRequired,
    epoch: PropTypes.number.isRequired,
  })),
  localTime: PropTypes.string,
  sunrise: PropTypes.string,
  sunset: PropTypes.string,
  lat: PropTypes.number,
  lon: PropTypes.number,
  onMoment: PropTypes.func,
};

TimeScrubber.defaultProps = undefined;

export default TimeScrubber;
