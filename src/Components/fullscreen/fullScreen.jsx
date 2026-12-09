import React, {
  useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import {
  Button, Glass, Menu, Progress,
} from 'glisse';
import {
  Check, ChevronsUpDown, Minimize, Pause, Play,
} from 'lucide-react';
import WeatherIcon from '../weathericon/weatherIcon';
import Odometer from '../odometer/odometer';
import growToScreen, { takeFullOrigin } from './fullOrigin';
import FsRuler from './fsRuler';
import { buildTimeline, sampleAt } from '../detailspage/timeline';
import { skyScrub } from '../sky/skyScrub';
import { eclipseName, findEclipses, loadEngine } from '../sky/celestial/eclipses';
import { withEclipses } from '../detailspage/scrubSky';
import conditionText from '../weathericon/conditionText';
import WindSpeedCard from '../detailspage/datacards/windSpeedCard';
import SunCard from '../detailspage/datacards/sunCard';
import HumidityCard from '../detailspage/datacards/humidityCard';
import UvCard from '../detailspage/datacards/uvCard';
import { regionOf } from '../citydrawer/cityPanel';
import { cityShape } from '../citydrawer/saveCityButton';
import { getWeatherDetails } from '../../Redux/weatherdetails/detailsPage';
import settings, { useFlag, useSetting } from '../../lib/settings';
import useColorScheme from '../../lib/useColorScheme';
import { exitFullscreen } from '../../lib/fullscreen';
import {
  addLens, lensEngine, setLensLook, subscribeLensEngine,
} from '../sky/lenses';
import '../detailspage/detailspage.css';
import './fullScreen.css';

// Whether the sky draws the glass: glass chosen, the sky engine chosen,
// and a sky running that can (lenses.js); otherwise glisse does
const useSkyGlass = () => {
  const glass = useSetting(settings.fsSurface) === 'glass';
  const engine = useSetting(settings.glassEngine);
  const running = useSyncExternalStore(subscribeLensEngine, lensEngine, () => false);
  return glass && engine === 'sky' && running;
};

// A panel: Liquid Glass, or the app's frosted card with full screen corners.
// Glass the sky draws is a plain tinted box with a lens under it.
const Surface = ({
  className, children, role = undefined, label = undefined, labelledBy = undefined,
}) => {
  const glass = useSetting(settings.fsSurface) === 'glass';
  const skyGlass = useSkyGlass();
  const ref = useRef(null);
  useEffect(() => (skyGlass && ref.current ? addLens(ref.current) : undefined), [skyGlass]);
  const Tag = glass && !skyGlass ? Glass : 'div';
  return (
    <Tag
      ref={Tag === 'div' ? ref : undefined}
      className={`${className} fs-surface${skyGlass ? ' fs-lens' : ''}`}
      role={role}
      aria-label={label}
      aria-labelledby={labelledBy}
    >
      {children}
    </Tag>
  );
};

Surface.propTypes = {
  className: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
  role: PropTypes.string,
  label: PropTypes.string,
  labelledBy: PropTypes.string,
};

const deg = (t) => (Number.isFinite(t) ? `${Math.round(t)}°` : '–');

// "14:32" at fetch time, moved on by the time since, so the clock keeps going
const useLocalClock = (localTime, updatedAt) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(tick);
  }, []);
  const m = /^(\d{1,2}):(\d{2})/.exec(localTime || '');
  if (!m) return null;
  const since = updatedAt ? Math.max(0, Math.floor((now - updatedAt) / 60000)) : 0;
  const minutes = (Number(m[1]) * 60 + Number(m[2]) + since) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};

// "2026-12-05" → "Saturday 5 December" (the city's own date)
const longDate = (date) => {
  if (!date) return null;
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  });
};

const weekday = (date) => new Date(`${date}T12:00:00Z`)
  .toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });

// Big screens: fade the controls (and the pointer) when the mouse rests,
// nudge everything a few pixels now and then so nothing burns in.
const useBigScreen = () => {
  const hideIdle = useFlag(settings.hideIdle);
  const protect = useFlag(settings.protectScreen);
  const [idle, setIdle] = useState(false);
  const [drift, setDrift] = useState([0, 0]);

  useEffect(() => {
    if (!hideIdle) {
      setIdle(false);
      return undefined;
    }
    let timer;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 3000);
    };
    wake();
    const events = ['mousemove', 'pointerdown', 'keydown'];
    events.forEach((e) => window.addEventListener(e, wake));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, [hideIdle]);

  useEffect(() => {
    if (!protect) {
      setDrift([0, 0]);
      return undefined;
    }
    const shift = () => setDrift([
      Math.round(Math.random() * 16 - 8),
      Math.round(Math.random() * 16 - 8),
    ]);
    const timer = setInterval(shift, 60000);
    return () => clearInterval(timer);
  }, [protect]);

  return { idle, drift };
};

const HourColumns = ({ hours }) => (
  <ol className="fs-hours">
    {hours.map((h) => (
      <li key={h.epoch}>
        <span className="fs-hour-time">{h.time}</span>
        <WeatherIcon code={h.code} isDay={h.isDay} moonPhase={h.moonPhase} size={30} className="fs-icon" />
        <span className="fs-hour-temp">{deg(h.temp)}</span>
      </li>
    ))}
  </ol>
);

HourColumns.propTypes = {
  hours: PropTypes.arrayOf(PropTypes.shape({
    epoch: PropTypes.number,
    time: PropTypes.string,
    temp: PropTypes.number,
    code: PropTypes.number,
    isDay: PropTypes.bool,
    moonPhase: PropTypes.string,
  })).isRequired,
};

const DayColumns = ({ days }) => (
  <ol className="fs-days">
    {days.map((d, i) => (
      <li key={d.date}>
        <span className="fs-hour-time">{i === 0 ? 'Today' : weekday(d.date)}</span>
        <WeatherIcon code={d.code} size={30} className="fs-icon" />
        <span className="fs-day-temps">
          <span>{deg(d.high)}</span>
          <span className="fs-dim">{deg(d.low)}</span>
        </span>
      </li>
    ))}
  </ol>
);

DayColumns.propTypes = {
  days: PropTypes.arrayOf(PropTypes.shape({
    date: PropTypes.string,
    high: PropTypes.number,
    low: PropTypes.number,
    code: PropTypes.number,
  })).isRequired,
};

// The city, its date and its time, top left
const Place = ({
  city, clock = null, date = null, scrubbed = false,
}) => (
  <div className="fs-place">
    <span className="fs-region">{regionOf(city)}</span>
    <h1 className="fs-city">{city.name}</h1>
    {(date || clock) && (
      <span className="fs-when">
        {[date, clock].filter(Boolean).join(' · ')}
        {scrubbed && <span className="fs-scrubbed">Scrubbed</span>}
      </span>
    )}
  </div>
);

Place.propTypes = {
  city: cityShape.isRequired,
  clock: PropTypes.string,
  date: PropTypes.string,
  scrubbed: PropTypes.bool,
};

// The big reading: temperature, conditions, high and low. The temperature
// rolls up from the dashes as the view arrives.
const Reading = ({
  weather = null, feels = null, compact = false, ready = true,
}) => (
  <div className={`fs-reading${compact ? ' is-compact' : ''}`}>
    <p className="fs-temp">
      {ready && Number.isFinite(weather?.temperature)
        ? <Odometer value={weather.temperature} suffix="°" arrive />
        : deg(weather?.temperature)}
    </p>
    <p className="fs-conditions">{weather?.conditions || ' '}</p>
    <p className="fs-hilo">
      {`H:${deg(weather?.high)}  L:${deg(weather?.low)}`}
      {Number.isFinite(feels) && ` · Feels like ${deg(feels)}`}
    </p>
  </div>
);

Reading.propTypes = {
  // eslint-disable-next-line react/forbid-prop-types
  weather: PropTypes.object,
  feels: PropTypes.number,
  compact: PropTypes.bool,
  ready: PropTypes.bool,
};

// Opened from the details panel, the panel's glass first opens out to the
// window, and the view arrives beneath it once it has.
const useArrival = () => {
  const grow = useRef(null);
  const alive = useRef(false);
  const [arrived, setArrived] = useState(false);
  useLayoutEffect(() => {
    alive.current = true;
    if (!grow.current) {
      const from = takeFullOrigin();
      grow.current = from ? growToScreen(from.el, from.ready)
        : { landed: Promise.resolve(), done: () => {} };
    }
    grow.current.landed.then(() => { if (alive.current) setArrived(true); });
    return () => {
      alive.current = false;
      // (left before it landed: don't leave the glass behind; StrictMode's
      // trial unmount comes straight back, so wait a tick to tell)
      setTimeout(() => { if (!alive.current) grow.current.done(); }, 0);
    };
  }, []);
  useEffect(() => {
    if (arrived) grow.current.done();
  }, [arrived]);
  return arrived;
};

const FullScreen = ({
  slideshow = false, windowed = false, city, cities, onPick, onExit,
}) => {
  const arrived = useArrival();
  const dispatch = useDispatch();
  const style = useSetting(settings.fullscreenStyle);
  const every = Number(useSetting(settings.slideshowEvery));
  const dimAtNight = useFlag(settings.dimAtNight);
  const glass = useSetting(settings.fsSurface) === 'glass';
  const bend = useSetting(settings.glassBend);
  const frost = useSetting(settings.glassFrost);
  const dispersion = useSetting(settings.glassDispersion);
  const zoom = useSetting(settings.glassZoom);
  const tint = useSetting(settings.glassTint);
  const { resolved: scheme } = useColorScheme();
  const skyGlass = useSkyGlass();
  // glisse bends only when it's glass, bend isn't off, and the sky isn't
  // drawing the glass itself
  const bendSky = glass && !skyGlass && bend !== 'off';
  const allWeather = useSelector((state) => state.cities.weather);
  const weather = allWeather[city.id];
  const details = useSelector((state) => (
    state.details.id === String(city.id) ? state.details.data : null
  ));
  const { idle, drift } = useBigScreen();
  const liveClock = useLocalClock(weather?.localTime, weather?.updatedAt);

  // the ruler: a day from this hour; the view shows the time it points to.
  // Hours past the day keep the hour panels full at its far end.
  const ahead = useMemo(() => (details?.hoursAhead?.length
    ? details.hoursAhead : (details?.hourly || [])), [details]);
  const timeline = useMemo(() => buildTimeline(
    ahead.slice(0, 25),
    details?.sunEventsAhead || details?.sunEvents || [],
    details?.localTime,
  ), [ahead, details]);
  // the eclipses seen from here over the ruler's day, partial ones too
  const [eclipses, setEclipses] = useState([]);
  const from = timeline?.t0;
  const lat = details?.lat;
  const lon = details?.lon;
  useEffect(() => {
    let live = true;
    setEclipses([]);
    if (!timeline || !Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
    loadEngine()
      .then((engine) => {
        if (!live) return;
        const found = findEclipses(
          engine,
          timeline.t0 * 1000,
          (timeline.t0 + timeline.length * 60) * 1000,
          lat,
          lon,
        );
        setEclipses(withEclipses(timeline, { stars: [] }, found).eclipses);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [from, lat, lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(null); // null: following now
  useEffect(() => setAt(null), [city.id]);
  const moment = timeline && at !== null && !slideshow ? sampleAt(timeline, at) : null;
  const momentKey = moment ? `${moment.localTime}|${moment.code}|${moment.temp.toFixed(1)}` : '';
  useEffect(() => {
    skyScrub.full(moment ? {
      code: moment.code,
      isDay: moment.isDay,
      localTime: moment.localTime,
      temperature: moment.temp,
    } : null);
  }, [momentKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => skyScrub.full(null), []);

  const clock = moment ? moment.clock : liveClock;
  const date = longDate(moment ? moment.localTime.slice(0, 10) : details?.daily?.[0]?.date);
  // while an eclipse is on, it's named: by its own name once the sun or
  // moon is wholly covered (or ringed), else as partial
  const happening = moment && eclipses.find((e) => at >= (e.from ?? e.at) && at <= (e.to ?? e.at));
  let eclipseText = null;
  if (happening) {
    const central = happening.centralFrom !== null && happening.centralFrom !== undefined
      && at >= happening.centralFrom && at <= happening.centralTo;
    if (central || happening.kind === 'partial') eclipseText = eclipseName(happening);
    else eclipseText = happening.body === 'moon' ? 'Partial lunar eclipse' : 'Partial solar eclipse';
  }
  const shownWeather = moment && weather ? {
    ...weather,
    temperature: Math.round(moment.temp),
    conditions: eclipseText || conditionText(moment.code, moment.isDay) || weather.conditions,
  } : weather;
  const feels = moment ? null : details?.heatindex;
  // the hour panels start at the hour the ruler points to
  const first = moment ? Math.floor(at / 60) : 0;
  const hoursFrom = (count) => ahead.slice(first, first + count);
  const hoursLabel = (count) => (first > 0
    ? `${count} hours from ${ahead[first]?.time}`
    : `Next ${count} hours`);

  // hourly, daily and the detail tiles come with the city's details (often
  // already here from the panel: no refetch, nothing re-rendering mid-grow)
  const haveDetails = Boolean(details);
  useEffect(() => {
    if (!haveDetails) dispatch(getWeatherDetails(city.id));
  }, [dispatch, city.id, haveDetails]);

  // the rest of the app steps aside while this is up (once it has arrived)
  useEffect(() => {
    if (arrived) document.documentElement.dataset.fullView = '';
  }, [arrived]);
  // (on the way out only: StrictMode's trial unmount comes straight back,
  // so wait a tick before leaving the browser's full screen)
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (mounted.current) return;
        delete document.documentElement.dataset.fullView;
        exitFullscreen();
      }, 0);
    };
  }, []);

  // The sky becomes the glass's backdrop, so glisse bends it
  // under panels of any size (over the live page it only bends glass up to
  // about 280 px square). It copies the sky every frame, which slow machines
  // feel; with bend off, the glass only frosts (refraction off on the root).
  useEffect(() => {
    if (!bendSky) return undefined;
    const sky = document.querySelector('.sky');
    sky?.setAttribute('data-glisse-backdrop', '');
    return () => sky?.removeAttribute('data-glisse-backdrop');
  }, [bendSky]);

  // the sky's lenses follow the same levels
  useEffect(() => {
    setLensLook({
      bend, frost, dispersion, zoom,
    });
  }, [bend, frost, dispersion, zoom]);

  // leaving the browser's full screen (Esc) leaves this view too, once it
  // was in it (Expand never is)
  const exitRef = useRef(onExit);
  exitRef.current = onExit;
  useEffect(() => {
    let was = Boolean(document.fullscreenElement);
    const change = () => {
      if (document.fullscreenElement) was = true;
      else if (was) exitRef.current();
    };
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  // slideshow: a countdown to the next city, which pauses
  const index = Math.max(0, cities.findIndex((c) => c.id === city.id));
  const next = cities[(index + 1) % cities.length];
  const prev = cities[(index - 1 + cities.length) % cities.length];
  const [paused, setPaused] = useState(false);
  const [left, setLeft] = useState(every);
  useEffect(() => setLeft(every), [city.id, every]);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  useEffect(() => {
    if (!slideshow || paused || cities.length < 2) return undefined;
    const tick = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(tick);
  }, [slideshow, paused, cities.length]);
  useEffect(() => {
    if (slideshow && left === 0 && cities.length > 1) pickRef.current(next);
  }, [slideshow, left, next, cities.length]);

  // keys: Esc or F leave; in the slideshow, Space pauses and arrows step
  useEffect(() => {
    const key = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' || (e.code === 'KeyF' && !e.shiftKey)) {
        e.preventDefault();
        exitRef.current();
      } else if (slideshow && e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (slideshow && e.key === 'ArrowRight') {
        pickRef.current(next);
      } else if (slideshow && e.key === 'ArrowLeft') {
        pickRef.current(prev);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [slideshow, next, prev]);

  let night = weather ? weather.isDay === false || weather.isDay === 0 : false;
  if (moment) night = !moment.isDay;
  const view = slideshow ? 'show' : style;
  const countdown = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  const controls = (
    <div className="fs-controls">
      {!slideshow && timeline && (
        <FsRuler
          timeline={timeline}
          at={at}
          onAt={setAt}
          clock={liveClock}
          eclipses={eclipses}
        />
      )}
      {!slideshow && cities.length > 1 && (
        <Menu
          aria-label="Choose a city"
          icon={<ChevronsUpDown aria-hidden="true" />}
          items={cities.map((c) => ({
            label: c.name,
            icon: c.id === city.id ? <Check aria-hidden="true" /> : undefined,
            onSelect: () => onPick(c),
          }))}
        />
      )}
      <Button
        size="lg"
        icon={<Minimize aria-hidden="true" />}
        aria-label={windowed ? 'Close expanded view' : 'Exit full screen'}
        title={windowed ? 'Close (Esc)' : 'Exit full screen (Esc)'}
        onClick={onExit}
      />
    </div>
  );

  return createPortal(
    <div
      className={`fs is-${view}`}
      data-theme={glass && tint === 'glass' ? 'dark' : scheme}
      data-glisse-refraction={bendSky ? 'on' : 'off'}
      data-surface={glass ? 'glass' : 'frosted'}
      data-engine={skyGlass ? 'sky' : 'browser'}
      data-tint={glass ? tint : 'theme'}
      data-scheme={scheme}
      data-bend={bend}
      data-frost={frost}
      data-dispersion={dispersion}
      data-zoom={zoom}
      role="dialog"
      aria-modal="true"
      aria-label={slideshow ? 'Slideshow of my locations' : `${city.name} full screen`}
      data-idle={idle || undefined}
      data-arrived={arrived || undefined}
      data-dim={(dimAtNight && night) || undefined}
      style={{ '--drift-x': `${drift[0]}px`, '--drift-y': `${drift[1]}px` }}
    >
      <div className="fs-stage">
        <header className="fs-top">
          <Place city={city} clock={clock} date={date} scrubbed={Boolean(moment)} />
          {controls}
        </header>

        {view === 'ambient' && (
          <>
            <Reading weather={shownWeather} feels={feels} ready={arrived} />
            {ahead.length > 0 && (
              <Surface className="fs-glass fs-next" role="region" labelledBy="fs-next-label">
                <h2 className="fs-label" id="fs-next-label">{hoursLabel(6)}</h2>
                <HourColumns hours={hoursFrom(6)} />
              </Surface>
            )}
          </>
        )}

        {view === 'studio' && (
          <div className="fs-studio">
            <Reading weather={shownWeather} feels={feels} ready={arrived} compact />
            {details && (
              <div className="fs-tiles">
                <Surface className="fs-tile">
                  <WindSpeedCard
                    speed={details.wind}
                    gusts={details.gusts}
                    degree={details.wind_deg}
                    direction={details.wind_dir}
                    reading
                  />
                </Surface>
                <Surface className="fs-tile">
                  <SunCard
                    sunrise={details.sunrise}
                    sunset={details.sunset}
                    localTime={details.localTime}
                    sunUp={details.is_sun_up === 1}
                  />
                </Surface>
                <Surface className="fs-tile">
                  <HumidityCard
                    humidity={details.humidity}
                    temperature={details.temperature}
                    dewPoint={details.dewpoint}
                  />
                </Surface>
                {Number.isFinite(details.uv) && (
                  <Surface className="fs-tile">
                    <UvCard uv={details.uv} peak={details.uvPeak} />
                  </Surface>
                )}
              </div>
            )}
            {details && (
              <Surface className="fs-glass fs-band" role="region" label="Forecast">
                <div>
                  <h2 className="fs-label">{hoursLabel(12)}</h2>
                  <HourColumns hours={hoursFrom(12)} />
                </div>
                <div>
                  <h2 className="fs-label">7 days</h2>
                  <DayColumns days={(details.daily || []).slice(0, 7)} />
                </div>
              </Surface>
            )}
          </div>
        )}

        {view === 'show' && (
          <>
            <Reading weather={shownWeather} feels={feels} ready={arrived} />
            <Surface className="fs-glass fs-list" role="navigation" label="My Locations">
              <h2 className="fs-label">My Locations</h2>
              <ul>
                {cities.map((c) => {
                  const w = allWeather[c.id];
                  const on = c.id === city.id;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        className={`fs-list-city${on ? ' is-active' : ''}`}
                        aria-current={on || undefined}
                        onClick={() => onPick(c)}
                      >
                        <span className="fs-list-name">{c.name}</span>
                        {w && <WeatherIcon code={w.code} isDay={w.isDay !== false} moonPhase={w.moonPhase} size={24} className="fs-icon" />}
                        <span className="fs-list-temp">{deg(w?.temperature)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Surface>
            {cities.length > 1 && (
              <div className="fs-footer">
                <Glass className="fs-glass fs-progress">
                  <span className="fs-label">
                    {paused ? `Paused · next ${next.name}` : `Next · ${next.name} in ${countdown}`}
                  </span>
                  <Progress
                    className="fs-bar"
                    aria-label={`Time until ${next.name}`}
                    value={(every - left) / every}
                  />
                </Glass>
                <Button
                  className="fs-pause"
                  icon={paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                  aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}
                  onClick={() => setPaused((p) => !p)}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
};

FullScreen.propTypes = {
  slideshow: PropTypes.bool,
  windowed: PropTypes.bool,
  city: cityShape.isRequired,
  cities: PropTypes.arrayOf(cityShape).isRequired,
  onPick: PropTypes.func.isRequired,
  onExit: PropTypes.func.isRequired,
};

export default FullScreen;
