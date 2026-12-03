import React, { useEffect, useRef, useState } from 'react';
import useSkyWeather from './useSkyWeather';
import { skyFor } from './skyParams';
import { moonPhase, moonUp } from './moonPhase';
import { minutes, sunCycle } from './sunCycle';
import './sky.css';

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
  const weather = useSkyWeather();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window.WebGLRenderingContext === 'undefined') return undefined;
    let alive = true;
    let stop = () => {};

    import('./skyScene').then(({ default: createSky }) => {
      if (!alive) return;
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      let sky;
      try {
        sky = createSky(canvas, { still });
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
  const sunKey = sun ? [sun.day, sun.glow, sun.height, sun.rising].map((v) => v.toFixed(3)).join()
    : '';
  useEffect(() => {
    if (!ready || code === undefined) return;
    const [day, glow, height, rising] = sunKey ? sunKey.split(',').map(Number) : [];
    const timed = sunKey ? {
      day, glow, height, rising,
    } : {};
    skyRef.current?.set({ ...skyFor(code, isDay), ...timed }, !shown.current);
    shown.current = true;
  }, [ready, code, isDay, sunKey]);

  // tonight's moon, mirrored for cities south of the equator, and only
  // while it is above the city's horizon; checked again each hour
  const south = (weather?.lat ?? 0) < 0;
  const clock = minutes(weather?.localTime);
  useEffect(() => {
    if (!ready) return undefined;
    const update = () => {
      const phase = moonPhase();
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
