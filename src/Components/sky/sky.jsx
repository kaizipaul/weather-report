import React, { useEffect, useRef, useState } from 'react';
import useSkyWeather from './useSkyWeather';
import { skyFor } from './skyParams';
import { moonPhase, moonUp } from './celestial/moonPhase';
import { minutes, sunCycle } from './sunCycle';
import { sunPosition } from './celestial/sunPosition';
import { applyTone } from './textTone';
import './sky.css';

// Debug overrides for reproducible screenshots, read once from the URL:
//   ?time=HH:MM   the city's local time        ?lat=-6.8   its latitude
//   ?weather=1183 a WeatherAPI condition code  ?moon=0.5   phase (0 new, 0.5 full)
//   ?freeze=1     a still frame, fixed seed     ?sky=low   force the painted sky
//   ?grade=0|fn   no colour grade, or the grade as maths instead of its LUTs
//   ?flash=1      (with freeze) a lightning flash inside the clouds
const debug = (() => {
  const q = new URLSearchParams(window.location.search);
  const num = (k) => (q.get(k) !== null && q.get(k) !== '' && !Number.isNaN(+q.get(k)) ? +q.get(k) : null);
  return {
    time: /^\d{1,2}:\d{2}$/.test(q.get('time') || '') ? q.get('time') : null,
    lat: num('lat'),
    weather: num('weather'),
    moon: num('moon'),
    freeze: q.get('freeze') === '1',
    tier: q.get('sky') || 'auto',
    grade: { 0: 'none', fn: 'fn' }[q.get('grade')] || 'lut',
    flash: q.get('flash') === '1',
  };
})();

const withDebug = (w) => {
  if (!w) return w;
  const out = { ...w };
  if (debug.time) {
    const date = /\d{4}-\d{2}-\d{2}/.exec(w.localTime || '');
    out.localTime = date ? `${date[0]} ${debug.time}` : debug.time;
  }
  if (debug.lat !== null) out.lat = debug.lat;
  if (debug.weather !== null) out.code = debug.weather;
  return out;
};

// the page background, as [r, g, b], and whether it is dark
const pageTone = () => {
  const m = /(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(getComputedStyle(document.body).backgroundColor);
  const rgb = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
  const light = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return { rgb, dark: light < 0.5 };
};

// One animated three.js sky behind the whole app, showing the weather of
// the city in view. three.js loads on its own after the page, and without
// WebGL the plain page background stays.
const Sky = () => {
  const canvasRef = useRef(null);
  const skyRef = useRef(null);
  const [ready, setReady] = useState(false);
  const weather = withDebug(useSkyWeather());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window.WebGLRenderingContext === 'undefined') return undefined;
    let alive = true;
    let stop = () => {};

    import('./skyScene').then(({ default: createSky }) => {
      if (!alive) return;
      const still = debug.freeze
        || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      let sky;
      try {
        sky = createSky(canvas, {
          still,
          seed: debug.freeze ? 42 : null,
          tier: debug.tier,
          gradeMode: debug.grade,
          flash: debug.flash,
          onTone: (lum) => applyTone(lum),
        });
      } catch {
        return; // no WebGL after all
      }
      skyRef.current = sky;

      const theme = () => {
        const { rgb, dark } = pageTone();
        sky.setTheme(dark, rgb);
      };
      const play = () => (document.hidden ? sky.stop() : sky.start());
      theme();
      sky.resize();
      play();

      const resize = new ResizeObserver(() => sky.resize());
      resize.observe(canvas);
      // the theme is set on <html>, or follows the system
      const scheme = new MutationObserver(theme);
      scheme.observe(document.documentElement, { attributes: true });
      const media = window.matchMedia?.('(prefers-color-scheme: dark)');
      media?.addEventListener?.('change', theme);
      document.addEventListener('visibilitychange', play);
      document.documentElement.classList.add('has-sky');
      setReady(true);

      stop = () => {
        resize.disconnect();
        scheme.disconnect();
        media?.removeEventListener?.('change', theme);
        document.removeEventListener('visibilitychange', play);
        document.documentElement.classList.remove('has-sky');
        delete document.documentElement.dataset.skyTone;
        sky.dispose();
        skyRef.current = null;
      };
    }).catch(() => {});

    return () => {
      alive = false;
      stop();
    };
  }, []);

  // ease toward the weather in view; the first reading shows straight away
  const shown = useRef(false);
  const code = weather?.code;
  const isDay = weather?.isDay ?? true;
  // dawn, day, dusk and night from the city's own clock and sun times
  const sun = sunCycle(weather?.localTime, weather?.sunrise, weather?.sunset);
  // and the sun's true elevation, for the physical sky
  const pos = sunPosition(weather?.localTime, weather?.sunrise, weather?.sunset, weather?.lat ?? 0);
  const sunKey = sun && pos
    ? [sun.day, sun.glow, sun.height, sun.rising, pos.elevation, pos.morning ? 1 : 0]
      .map((v) => v.toFixed(4)).join()
    : '';
  useEffect(() => {
    if (!ready || code === undefined) return;
    const [day, glow, height, rising, elev, morning] = sunKey ? sunKey.split(',').map(Number) : [];
    const timed = sunKey ? {
      day, glow, height, rising, elev, morning,
    } : {};
    skyRef.current?.set({ ...skyFor(code, isDay), ...timed }, !shown.current);
    shown.current = true;
  }, [ready, code, isDay, sunKey]);

  // the stars for the city's latitude and solar time
  const starKey = pos ? [pos.hour, pos.day, weather?.lat ?? 0].map((v) => v.toFixed(3)).join() : '';
  useEffect(() => {
    if (!ready || !starKey) return;
    const [hour, day, lat] = starKey.split(',').map(Number);
    skyRef.current?.setStars({ hour, day, lat });
  }, [ready, starKey]);

  // tonight's moon, mirrored for cities south of the equator, and only
  // while it is above the city's horizon; checked again each hour
  const south = (weather?.lat ?? 0) < 0;
  const clock = minutes(weather?.localTime);
  useEffect(() => {
    if (!ready) return undefined;
    const update = () => {
      const phase = debug.moon ?? moonPhase();
      skyRef.current?.setMoon(phase, south, moonUp(phase, clock));
    };
    update();
    const hourly = setInterval(update, 3600000);
    return () => clearInterval(hourly);
  }, [ready, south, clock]);

  return (
    <canvas
      ref={canvasRef}
      className={`sky${ready ? ' is-ready' : ''}`}
      aria-hidden="true"
    />
  );
};

export default Sky;
