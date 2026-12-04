import React, { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Slider, SliderControl, SliderThumb, SliderTrack,
} from '@ui-sdk/react/slider';
import { RotateCcw, Sunrise, Sunset } from 'lucide-react';
import { buildTimeline, clockOf, sampleAt } from './timeline';
import { skyScrub } from '../sky/skyScrub';
import conditionText from '../weathericon/conditionText';
import './scrubber.css';

const pct = (at, length) => `${(at / length) * 100}%`;

// every third hour is labelled; on narrow screens only every sixth (major)
const labelOf = (i) => {
  if (i % 3) return undefined;
  return i % 6 === 0 ? 'major' : 'minor';
};

// Drag through the next 24 hours: the sky behind the page plays the
// forecast, and the hero above reads the moment under the thumb. Let go
// anywhere; "Now" brings it back.
const TimeScrubber = ({
  hours, events = [], localTime = '', sunrise = '', sunset = '', onMoment = () => {},
}) => {
  const timeline = useMemo(
    () => buildTimeline(hours, events, localTime),
    [hours, events, localTime],
  );
  const [at, setAt] = useState(null); // null: following now
  const value = at ?? timeline?.now ?? 0;
  const moment = timeline && at !== null ? sampleAt(timeline, at) : null;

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

  return (
    <section
      className="card scrubber"
      aria-label="Forecast through the day"
      data-scrubbed={at !== null || undefined}
    >
      <div className="scrubber-head">
        <h3 className="stat-card-title">Scrub the day</h3>
        <button
          type="button"
          className="pill-button is-compact scrubber-now"
          onClick={() => setAt(null)}
          disabled={at === null}
          aria-label="Back to now"
        >
          <RotateCcw aria-hidden="true" />
          Now
        </button>
      </div>

      <Slider
        className="scrubber-slider"
        value={value}
        onValueChange={(v) => {
          // back on now's own minute counts as now again
          const next = Math.round(v);
          setAt(Math.abs(next - now) < 3 ? null : next);
        }}
        min={0}
        max={length}
        step={5}
        largeStep={60}
        format={(v) => {
          const m = sampleAt(timeline, v);
          const text = conditionText(m.code, m.isDay);
          return `${clockOf(timeline.start + v)}, ${Math.round(m.temp)} degrees${text ? `, ${text.toLowerCase()}` : ''}`;
        }}
      >
        <SliderControl className="scrubber-control">
          <SliderTrack className="scrubber-track">
            {timeline.daylight.map((d) => (
              <i
                key={d.from}
                className="scrubber-daylight"
                style={{ left: pct(d.from, length), right: `calc(100% - ${pct(d.to, length)})` }}
              />
            ))}
            <i className="scrubber-now-mark" style={{ left: pct(now, length) }} />
            <SliderThumb className="scrubber-thumb" aria-label="Forecast time">
              <span className="scrubber-time">{at === null ? 'Now' : shown.clock}</span>
            </SliderThumb>
          </SliderTrack>
        </SliderControl>
      </Slider>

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
  onMoment: PropTypes.func,
};

TimeScrubber.defaultProps = undefined;

export default TimeScrubber;
