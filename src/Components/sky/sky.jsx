import React, { useEffect, useRef, useState } from 'react';
import useSkyWeather from './useSkyWeather';
import { skyFor } from './skyParams';
import { moonPhase, moonUp } from './celestial/moonPhase';
import { moonOrientation } from './celestial/moonTilt';
import { moonEphemeris, moonSky } from './celestial/moonPosition';
import { minutes, sunCycle } from './sunCycle';
import { dayOfYear, declination, sunPosition } from './celestial/sunPosition';
import grassSeason from './land/season';
import floraFor from './land/flora';
import { snowLook } from './land/snowCover';
import {
  applyFrost, applyTint, applyTone, clearTint,
} from './textTone';
import { applyEdges, clearEdges } from './skyEdges';
import { windOnScreen } from './windOnScreen';
import { glassFog } from './glassFog';
import glassFrost, { frostPace, frostStyle } from './glassFrost';
import { useSkyLab, withLab, lookOverrides } from './weatherState';
import { autoTier, useAutoTier } from './quality';
import { useSkyScrub } from './skyScrub';
import { LAND_KINDS } from './land/landKind';
import { GENERA, genusLook } from './clouds/genus';
import { SKY_STYLES, useSkyStyle } from './skyStyle';
import { skyPerf } from './perf/perfStore';
import { rectsKey, textRects } from './uiRects';
import {
  applyFlash, applyLight, clearLight, rimAngle,
} from './skyLight';
import './sky.css';
import './skyRim.css';
import './skyWeather.css';
import { lakeIce } from './land/lakeIce';
import { landmarkById, snowLine } from './land/landmarks';
import { applyWeatherUi, clearWeatherUi, weatherUiFor } from './skyWeatherUi';
import settings, { useSetting } from '../../lib/settings';
import { GLOW_LAMPS, GLOW_LEVELS, skyGlow } from './celestial/skyGlow';
import { sharedThunder } from './sound/thunder';

// Debug overrides for reproducible screenshots, read once from the URL:
//   ?time=HH:MM   the city's local time        ?lat=-6.8   its latitude
//   ?date=YYYY-MM-DD  its date (the sun's declination, the stars)
//   ?weather=1183 a WeatherAPI condition code  ?moon=0.5   phase (0 new, 0.5 full)
//   ?freeze=1     a still frame, fixed seed     ?sky=low   force the painted sky
//   ?grade=0|fn   no colour grade, or the grade as maths instead of its LUTs
//   ?flash=1      (with freeze) a lightning flash inside the clouds
//   ?wind=30&gust=50&winddir=270   wind and gusts (km/h), from (degrees)
//   ?temp=8&humidity=95&dew=7      air for the fog on the glass (°C, %, °C)
//   ?land=sea|hills|plain          the land under the sky (land/landKind.js)
//   ?sun=4        the sun's height in degrees, in the evening (negative in
//                 twilight): sunrise and sunset are set to 06:00 and 18:00 and
//                 the clock to match, for the date and latitude (an equinox
//                 date keeps the glow's clock and the sun's height agreed)
//   ?rays=0       no screen-space crepuscular stripes (to compare)
//   ?glow=dark|rural|suburb|city&lamps=sodium|mixed|led   light pollution
//                 (Settings' choice otherwise: celestial/skyGlow.js)
//   ?scene=sky|land  the sky alone, or over the land and water (Settings'
//                 choice otherwise; a ?land= shows the land)
//   ?perf=1       time each pass on the GPU (logged each 2 s; also in the lab)
//   ?style=film|halftone|clean   a print style (skyStyle.js), whatever is chosen
//   ?snowdepth=0.1&snowfresh=4   snow on the ground (m) and fallen in the
//                 last day (cm), with ?temp= for a thaw (land/snowCover.js)
//   ?moonsnow=silver   moonlit snow silver-grey, not the faint cold blue
//   ?flora=boreal|temperate|med|savanna   the plants, whatever the latitude;
//                 ?turn=0.8&bare=0.3 the broadleaves' leaves (land/flora.js);
//                 ?wet=0.15 a dry climate (0 arid, 0.5 as drawn, 1 wet)
//   ?aurora=0.8   tonight's aurora, 0 quiet to 1 a great storm
//   ?clouds=ci    one kind of cloud (cu sc st ns cb ac as ci cc cs: clouds/genus.js)
//   ?landmark=kilimanjaro  a landmark's view, wherever the city (or
//                 dar-es-salaam: its beach)
//                 (land/landmarks.js; with ?lat= for its sun)
// Read again on popstate, so a script can step one loaded page through
// many scenes (history.pushState, then a popstate event) without the
// shaders compiling again; the tier, freeze, grade and flash stay as loaded
const readDebug = () => {
  const q = new URLSearchParams(window.location.search);
  const num = (k) => (q.get(k) !== null && q.get(k) !== '' && !Number.isNaN(+q.get(k)) ? +q.get(k) : null);
  return {
    time: /^\d{1,2}:\d{2}$/.test(q.get('time') || '') ? q.get('time') : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') ? q.get('date') : null,
    lat: num('lat'),
    weather: num('weather'),
    moon: num('moon'),
    freeze: q.get('freeze') === '1',
    tier: q.get('sky') || 'auto',
    grade: { 0: 'none', fn: 'fn' }[q.get('grade')] || 'lut',
    flash: q.get('flash') === '1',
    // ?sunmap=0: no shadow map for the light shafts (clouds/createClouds.js)
    sunMap: q.get('sunmap') !== '0',
    // ?columnmap=0: the clouds' weather worked out at every step
    columnMap: q.get('columnmap') !== '0',
    // ?interleave=0: every cloud pixel marched every frame
    interleave: q.get('interleave') !== '0',
    // ?farkeep=1: that share of the far rain's drops (fewer, each the
    // denser for it) rather than the tier's own, for comparing
    farKeep: q.has('farkeep')
      ? Math.min(1, Math.max(0.01, Number(q.get('farkeep')) || 1)) : undefined,
    wind: num('wind'),
    gust: num('gust'),
    windDir: num('winddir'),
    temp: num('temp'),
    humidity: num('humidity'),
    dew: num('dew'),
    snowDepth: num('snowdepth'),
    snowFresh: num('snowfresh'),
    moonSnowSilver: q.get('moonsnow') === 'silver',
    flora: q.get('flora'),
    turn: num('turn'),
    bare: num('bare'),
    wet: num('wet'),
    aurora: num('aurora'),
    land: LAND_KINDS.includes(q.get('land')) ? q.get('land') : null,
    scene: ['sky', 'land'].includes(q.get('scene')) ? q.get('scene') : null,
    sun: num('sun'),
    rays: q.get('rays') !== '0',
    glow: GLOW_LEVELS.includes(q.get('glow')) ? q.get('glow') : null,
    lamps: GLOW_LAMPS.includes(q.get('lamps')) ? q.get('lamps') : null,
    perf: q.get('perf') === '1',
    clouds: GENERA[q.get('clouds')] ? q.get('clouds') : null,
    style: SKY_STYLES.includes(q.get('style')) ? q.get('style') : null,
    landmark: landmarkById(q.get('landmark'))?.id ?? null,
  };
};
let debug = readDebug();

const withDebug = (w) => {
  if (!w) return w;
  const out = { ...w };
  if (debug.time || debug.date) {
    const date = debug.date ?? /\d{4}-\d{2}-\d{2}/.exec(w.localTime || '')?.[0];
    const time = debug.time ?? /\d{1,2}:\d{2}/.exec(w.localTime || '')?.[0] ?? '12:00';
    out.localTime = date ? `${date} ${time}` : time;
  }
  if (debug.lat !== null) out.lat = debug.lat;
  if (debug.sun !== null) {
    // the evening clock at which the sun stands at that height (the hour
    // angle from solar noon at 12:00, for the date's declination)
    const RAD = Math.PI / 180;
    const date = debug.date ?? /\d{4}-\d{2}-\d{2}/.exec(w.localTime || '')?.[0] ?? '2026-03-20';
    const phi = (out.lat ?? 0) * RAD;
    const dec = declination(dayOfYear(date));
    const c = (Math.sin(debug.sun * RAD) - Math.sin(phi) * Math.sin(dec))
      / Math.max(1e-6, Math.cos(phi) * Math.cos(dec));
    const mins = Math.round(720 + (Math.acos(Math.max(-1, Math.min(1, c))) / RAD) * 4);
    const hh = String(Math.floor(mins / 60) % 24).padStart(2, '0');
    out.localTime = `${date} ${hh}:${String(mins % 60).padStart(2, '0')}`;
    out.sunrise = '06:00 AM';
    out.sunset = '06:00 PM';
  }
  if (debug.weather !== null) out.code = debug.weather;
  if (debug.wind !== null) out.wind = debug.wind;
  if (debug.gust !== null) out.gusts = debug.gust;
  if (debug.windDir !== null) out.windDeg = debug.windDir;
  if (debug.temp !== null) out.temperature = debug.temp;
  if (debug.humidity !== null) out.humidity = debug.humidity;
  if (debug.dew !== null) out.dewpoint = debug.dew;
  if (debug.snowDepth !== null) {
    out.snowGround = {
      depth: debug.snowDepth, fresh: debug.snowFresh ?? 0, tempC: out.temperature ?? -2,
    };
  }
  // (a debug temperature or humidity without a dew point: work it out)
  const airSet = debug.temp !== null || debug.humidity !== null;
  if (airSet && debug.dew === null) out.dewpoint = undefined;
  return out;
};

// the page background, as [r, g, b], and whether it is dark
const pageTone = () => {
  const m = /(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(getComputedStyle(document.body).backgroundColor);
  const rgb = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [255, 255, 255];
  const light = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return { rgb, dark: light < 0.5 };
};

// The sky's latest light (skyLight.js). Each glass card's rim brightens on
// the side facing it (sky.css): its angle to the light, set on the card
// when that changes by a couple of degrees.
const lightRef = { current: null };
const RIMMED = '.card, .city-panel';
const aimRims = () => {
  const light = lightRef.current;
  if (!light) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  document.querySelectorAll(RIMMED).forEach((el) => {
    const a = rimAngle(el.getBoundingClientRect(), light, vw, vh);
    const was = Number(el.dataset.rim);
    if (Number.isFinite(was) && Math.abs(((a - was + 540) % 360) - 180) < 2) return;
    // eslint-disable-next-line no-param-reassign
    el.dataset.rim = String(a);
    el.style.setProperty('--rim-angle', `${a}deg`);
  });
};

// One animated three.js sky behind the whole app, showing the weather of
// the city in view. three.js loads on its own after the page, and without
// WebGL the plain page background stays.
// The golden hour painted from the first paint (index.html) goes once the
// sky has faded in over it (sky.css: 1.6 s), or at once if there is no sky.
const endDawn = (after) => {
  const dawn = document.getElementById('sky-dawn');
  if (!dawn) return;
  setTimeout(() => {
    dawn.classList.add('is-gone');
    setTimeout(() => dawn.remove(), 700);
  }, after);
};

const Sky = () => {
  const canvasRef = useRef(null);
  // thunder after each flash, if chosen (read by the sky's callback)
  const sound = useSetting(settings.skySound);
  const soundOn = useRef(false);
  soundOn.current = sound === 'on';
  useEffect(() => {
    const thunder = sharedThunder();
    if (sound !== 'on') {
      thunder.stop();
      return undefined;
    }
    // (a browser lets a page make sound only after a click or a key: start
    // now if this came from one, else at the next)
    thunder.start();
    const wake = () => thunder.start();
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [sound]);
  const skyRef = useRef(null);
  const shown = useRef(false);
  // (a count, not a flag: each new scene re-sends everything to it)
  const [ready, setReady] = useState(0);
  const [, setDebugRead] = useState(0);
  useEffect(() => {
    const reread = () => {
      debug = readDebug();
      setDebugRead((n) => n + 1);
    };
    window.addEventListener('popstate', reread);
    return () => window.removeEventListener('popstate', reread);
  }, []);
  const lab = useSkyLab();
  // the city's weather, at the moment the time scrubber points to (if any)
  const city = useSkyWeather();
  const scrub = useSkyScrub();
  const weather = withLab(withDebug(city && scrub ? { ...city, ...scrub } : city), lab.set);
  const following = Boolean(city && scrub);
  // the quality tier: the lab's choice, or the URL's, else the device's
  // (guessed, then lowered while the frames come too slow); changing it
  // builds the scene again
  const chosen = lab.set.tier ?? debug.tier;
  const auto = useAutoTier();
  const tier = chosen === 'auto' ? auto : chosen;
  const onAuto = useRef(chosen === 'auto');
  onAuto.current = chosen === 'auto';
  // and a lost WebGL context (the GPU reset, or the browser reclaimed it
  // from a background tab) gets a fresh canvas and scene once it is back
  const [generation, setGeneration] = useState(0);

  // what the scene shows: the sky alone (the default, while the land
  // scenes are worked on), or the sky over the land and water (Sky lab)
  const chosenScene = useSetting(settings.skyScene);
  const scene = debug.scene ?? (debug.land ? 'land' : chosenScene);
  // (read when the sky is built: it compiles the land's shading only
  // for the land scene)
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window.WebGLRenderingContext === 'undefined') {
      endDawn(0);
      return undefined;
    }
    let alive = true;
    let stop = () => {};

    // (the sky starts once the page has painted and the browser is idle:
    // its first frame compiles every shader, which holds the page, and in
    // Firefox that can't happen in the background; the cards and the
    // weather come first, the sky fades in behind them)
    const idle = window.requestIdleCallback
      ? (fn) => window.requestIdleCallback(fn, { timeout: 1500 })
      : (fn) => setTimeout(fn, 200);
    const whenIdle = () => new Promise((r) => { requestAnimationFrame(() => idle(r)); });
    Promise.all([import('./skyScene'), whenIdle()]).then(([{ default: createSky }]) => {
      if (!alive) return;
      const still = debug.freeze
        || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      let sky;
      try {
        sky = createSky(canvas, {
          still,
          seed: debug.freeze ? 42 : null,
          tier,
          scene: sceneRef.current,
          gradeMode: debug.grade,
          flash: debug.flash,
          sunMap: debug.sunMap,
          columnMap: debug.columnMap,
          interleave: debug.interleave,
          farKeep: debug.farKeep,
          onTone: (lum, rgb, edges) => {
            applyTone(lum);
            applyFrost(lum);
            if (rgb) applyTint(rgb);
            if (edges) applyEdges(edges);
          },
          // only a tier left on auto steps itself down
          onSlow: () => { if (onAuto.current) autoTier.stepDown(); },
          // the light and the lightning the page's glass catches
          onLight: (l) => {
            lightRef.current = l;
            applyLight(l);
            aimRims();
          },
          onFlash: (f) => applyFlash(f),
          onStrike: (e) => {
            if (soundOn.current) sharedThunder().play(e.km, e.seed, e.inCloud);
          },
        });
      } catch {
        endDawn(0);
        return; // no WebGL after all
      }
      skyRef.current = sky;
      // (a frozen sky can be stepped through time from the console, to
      // record its motion frame by frame: window.skyStep(seconds))
      if (debug.freeze) window.skyStep = (t, passes) => sky.stepTo(t, passes);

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
      // the theme is set on <html>, or follows the system. (Only that
      // attribute: the sky itself writes its light onto <html>'s style
      // every frame, and reading the page's colour back each time forces
      // a style pass, milliseconds a frame on a phone)
      const scheme = new MutationObserver(theme);
      scheme.observe(document.documentElement, {
        attributes: true, attributeFilter: ['data-color-scheme'],
      });
      const media = window.matchMedia?.('(prefers-color-scheme: dark)');
      media?.addEventListener?.('change', theme);
      document.addEventListener('visibilitychange', play);
      document.documentElement.classList.add('has-sky');
      // (the glass's weather goes still on a low-power tier: skyWeather.css)
      document.documentElement.dataset.skyTier = tier;
      // a lost context: stop drawing (preventDefault asks the browser to
      // restore it), then start over on a new canvas when it comes back
      const lost = (e) => { e.preventDefault(); sky.stop(); };
      const restored = () => setGeneration((g) => g + 1);
      canvas.addEventListener('webglcontextlost', lost);
      canvas.addEventListener('webglcontextrestored', restored);
      setReady((n) => n + 1);
      endDawn(1700);

      stop = () => {
        resize.disconnect();
        scheme.disconnect();
        media?.removeEventListener?.('change', theme);
        document.removeEventListener('visibilitychange', play);
        canvas.removeEventListener('webglcontextlost', lost);
        canvas.removeEventListener('webglcontextrestored', restored);
        document.documentElement.classList.remove('has-sky');
        delete document.documentElement.dataset.skyTone;
        delete document.documentElement.dataset.skyTier;
        clearWeatherUi();
        clearTint();
        clearLight();
        clearEdges();
        sky.dispose();
        skyRef.current = null;
      };
    }).catch(() => endDawn(0));

    return () => {
      alive = false;
      stop();
      shown.current = false;
    };
  }, [tier, generation]);

  // ease toward the weather in view; the first reading shows straight away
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
  const wind = pos ? windOnScreen({
    kph: weather?.wind,
    gustKph: weather?.gusts,
    fromDeg: weather?.windDeg,
    // (pos.hour is the sun's hour angle, radians from solar noon)
    hour: 12 + (pos.hour * 12) / Math.PI,
    lat: weather?.lat ?? 0,
  }) : null;
  const windKey = wind
    ? [wind.mean, wind.gust, wind.side, wind.along, wind.cloud].map((v) => v.toFixed(2)).join()
    : '';
  // the lab's own look (cover, rain, ...) over the condition's
  // (a chosen kind of cloud comes with its own cover, below any slider)
  const genus = lab.set.genus ?? debug.clouds;
  const look = { ...genusLook(genus), ...lookOverrides(lab.set) };
  const lookKey = JSON.stringify(look);
  const hour = minutes(weather?.localTime);
  const hourKey = hour === null ? '' : String(Math.floor(hour / 30) / 2);
  useEffect(() => {
    if (!ready || code === undefined) return;
    const [day, glow, height, rising, elev, morning] = sunKey ? sunKey.split(',').map(Number) : [];
    const timed = sunKey ? {
      day, glow, height, rising, elev, morning,
    } : {};
    // the clouds drift at the city's own wind, where it is known
    const drift = windKey ? { wind: Number(windKey.split(',')[4]) } : {};
    // a scrubbed or played moment is followed closely; back to now (or to
    // another city) eases gently
    skyRef.current?.follow(following);
    skyRef.current?.set({
      ...skyFor(code, isDay, hourKey === '' ? undefined : Number(hourKey)),
      ...timed,
      ...drift,
      ...JSON.parse(lookKey),
    }, !shown.current);
    shown.current = true;
  }, [ready, code, isDay, sunKey, windKey, lookKey, hourKey, following]);

  // the lakes frozen, from the cold and the season (land/lakeIce.js)
  const iceKey = lakeIce({
    tempC: weather?.temperature, lat: weather?.lat ?? 0, day: pos?.day ?? 0,
  }).toFixed(2);
  useEffect(() => {
    if (!ready) return;
    skyRef.current?.setLakeIce(Number(iceKey));
  }, [ready, iceKey]);

  // the fog on the glass, from the air's humidity and temperature
  const fog = glassFog({
    tempC: weather?.temperature, humidity: weather?.humidity, dewC: weather?.dewpoint,
  });
  const fogKey = fog === null ? '' : fog.toFixed(2);
  useEffect(() => {
    if (!ready) return;
    skyRef.current?.setGlassFog(fogKey === '' ? null : Number(fogKey));
  }, [ready, fogKey]);

  // frost on the glass, from the cold, the damp, and a clear, still sky
  // (and how fast it creeps in, faster the colder and damper; and how:
  // lace in a mild frost, starbursts in extreme cold)
  const air = {
    tempC: weather?.temperature,
    humidity: weather?.humidity,
    dewC: weather?.dewpoint,
    windKph: weather?.wind,
    cover: code === undefined ? 0.5 : skyFor(code, isDay).cover,
    isDay,
  };
  const frost = glassFrost(air);
  const frostKey = frost === null ? '' : `${frost.toFixed(2)},${frostPace(air)},${frostStyle(air)}`;
  useEffect(() => {
    if (!ready) return;
    const [amount, pace, style] = frostKey === '' ? [0, 30, 0.5] : frostKey.split(',').map(Number);
    skyRef.current?.setGlassFrost(amount, pace, style);
  }, [ready, frostKey]);

  // the weather on the page's glass: the sheen on the wind, condensation
  // on a humid day (skyWeatherUi.js, skyWeather.css)
  useEffect(() => {
    if (!ready) return;
    const [mean, , side] = windKey ? windKey.split(',').map(Number) : [];
    applyWeatherUi(weatherUiFor({
      windMean: windKey ? mean : undefined,
      windSide: side,
      fog: fogKey === '' ? null : Number(fogKey),
    }));
  }, [ready, windKey, fogKey]);

  // and the rain blows with it, gusting
  useEffect(() => {
    if (!ready) return;
    const [mean, gust, side, along] = windKey ? windKey.split(',').map(Number) : [];
    skyRef.current?.setWind(windKey ? {
      mean, gust, side, along,
    } : null);
  }, [ready, windKey]);

  // the print style, if one is chosen
  const chosenStyle = useSkyStyle();
  const style = debug.style ?? chosenStyle;
  useEffect(() => {
    if (!ready) return;
    skyRef.current?.setStyle(style);
  }, [ready, style]);

  useEffect(() => {
    if (!ready) return;
    skyRef.current?.setScene(scene);
  }, [ready, scene]);
  // light pollution at night: the lab's choice (or the URL's)
  const chosenGlow = useSetting(settings.skyGlow);
  const chosenLamps = useSetting(settings.skyLamps);
  const glowLevel = debug.glow ?? chosenGlow;
  const glowLamps = debug.lamps ?? chosenLamps;
  useEffect(() => {
    if (ready) skyRef.current?.setSkyGlow?.(skyGlow(glowLevel, glowLamps));
  }, [ready, glowLevel, glowLamps]);
  // (debug: ?rays=0 turns the screen-space crepuscular stripes off)
  const { rays } = debug;
  useEffect(() => {
    if (ready) skyRef.current?.setRays?.(rays);
  }, [ready, rays]);

  // the land under the sky: the lab's, the URL's, or the city's own (the
  // sea until it is known)
  // (a landmark, Kilimanjaro over Moshi, with the land in front it stands on)
  const landmark = debug.landmark ?? weather?.land?.landmark ?? null;
  const landKind = lab.set.land ?? debug.land
    ?? (debug.landmark ? landmarkById(debug.landmark).land : null) ?? weather?.land?.kind ?? 'sea';
  const landSeed = weather?.land?.seed ?? 0;
  useEffect(() => {
    if (!ready) return;
    skyRef.current?.setLand({ kind: landKind, seed: landSeed, landmark });
  }, [ready, landKind, landSeed, landmark]);
  // (its snow, down to about where the air freezes today)
  const skyline = landmark ? landmarkById(landmark)?.skyline : null;
  const markSnow = skyline ? snowLine(weather?.temperature, skyline.eye) : null;
  useEffect(() => {
    if (ready && markSnow !== null) skyRef.current?.setMarkSnow?.(markSnow);
  }, [ready, markSnow]);

  // the grass's season: from the city's latitude, its date and the air's
  // humidity (land/season.js)
  const season = grassSeason({
    lat: weather?.lat ?? 0,
    day: dayOfYear(weather?.localTime),
    humidity: weather?.humidity,
  });
  const seasonKey = `${season.green},${season.bloom}`;
  useEffect(() => {
    if (!ready) return;
    const [green, bloom] = seasonKey.split(',').map(Number);
    skyRef.current?.setSeason({ green, bloom });
  }, [ready, seasonKey]);

  // the plants: which kinds grow and the broadleaves' year (land/flora.js)
  const flora = floraFor({
    lat: weather?.lat ?? 0,
    day: dayOfYear(weather?.localTime),
    look: debug.flora,
  });
  if (debug.turn !== null) flora.turn = debug.turn;
  if (debug.bare !== null) flora.bare = debug.bare;
  if (debug.turn !== null) flora.larchTurn = debug.turn;
  if (debug.bare !== null) flora.larchBare = debug.bare;
  if (debug.wet !== null) flora.wet = debug.wet;
  const floraKey = ['conifer', 'med', 'savanna', 'turn', 'bare', 'wet', 'larchTurn', 'larchBare'].map((k) => flora[k]).join();
  useEffect(() => {
    if (!ready) return;
    const [conifer, med, savanna, turn, bare, wet, larchTurn, larchBare] = floraKey
      .split(',').map(Number);
    skyRef.current?.setFlora({
      conifer, med, savanna, turn, bare, wet, larchTurn, larchBare,
    });
  }, [ready, floraKey]);

  useEffect(() => {
    if (ready && debug.moonSnowSilver) skyRef.current?.setMoonSnow(false);
  }, [ready]);

  // the snow lying on the land, built up from the weather of the past days
  // (land/snowCover.js); unknown, the land takes today's snowfall alone
  const snowGround = weather?.snowGround ?? null;
  const snowKey = snowGround
    ? (({
      cover, trees, thaw, deep, most, cold,
    }) => `${cover},${trees},${thaw},${deep},${most},${cold}`)(snowLook(snowGround))
    : '';
  useEffect(() => {
    if (!ready) return;
    const [cover, trees, thaw, deep, most, cold] = snowKey ? snowKey.split(',').map(Number) : [];
    skyRef.current?.setSnowGround(snowKey ? {
      cover, trees, thaw, deep, most, cold,
    } : null);
  }, [ready, snowKey]);

  // where the page's text is, for the drops on the glass to keep clear:
  // looked at twice a second (cheap: a few rectangles), sent on change
  useEffect(() => {
    if (!ready) return undefined;
    let last = '';
    const look = () => {
      if (document.hidden) return;
      aimRims();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rects = textRects(document, vw, vh);
      const key = rectsKey(rects, vw, vh);
      if (key === last) return;
      last = key;
      skyRef.current?.setUi(rects, vw, vh);
    };
    look();
    const every = setInterval(look, 500);
    // (inner scroll areas too: scroll doesn't bubble, so listen in capture)
    document.addEventListener('scroll', look, { passive: true, capture: true });
    return () => {
      clearInterval(every);
      document.removeEventListener('scroll', look, { capture: true });
    };
  }, [ready]);

  // GPU timings while the lab is open (or with ?perf=1)
  const profiling = lab.open || debug.perf;
  useEffect(() => {
    if (!ready || !profiling) return undefined;
    skyRef.current?.setProfile(true);
    const read = setInterval(() => {
      const times = skyRef.current?.getPerf() ?? null;
      skyPerf.set({ times, tier });
      // eslint-disable-next-line no-console
      if (debug.perf) console.info('sky perf', tier, times);
    }, 2000);
    return () => {
      clearInterval(read);
      skyRef.current?.setProfile(false);
    };
  }, [ready, profiling, tier]);

  // the stars for the city's latitude and solar time
  const starKey = pos
    ? [pos.hour, pos.day, weather?.lat ?? 0, debug.aurora ?? -1].map((v) => v.toFixed(3)).join()
    : '';
  useEffect(() => {
    if (!ready || !starKey) return;
    const [hour, day, lat, aur] = starKey.split(',').map(Number);
    skyRef.current?.setStars({
      hour, day, lat, aurora: aur < 0 ? null : aur,
    });
  }, [ready, starKey]);

  // tonight's moon, where it truly is in the city's sky (its place from
  // the date: celestial/moonPosition.js), hung the way the city sees it
  // (its face and lit edge turned by the latitude and the hour:
  // celestial/moonTilt.js); moved as the sky's hour moves, and every few
  // minutes as the moon itself goes round
  const clock = minutes(weather?.localTime);
  const labMoon = lab.set.moon ?? null;
  // (?moon= too: a scene swapped in by popstate may change only the moon)
  const debugMoon = debug.moon;
  useEffect(() => {
    if (!ready) return undefined;
    const update = () => {
      // (a phase set by hand sits on the sun's path; else the moon's true
      // phase and its swing off the path, for now)
      const set = debugMoon ?? labMoon;
      const eph = moonEphemeris();
      const phase = set ?? eph.phase;
      const beta = set === null || set === undefined ? eph.beta : 0;
      const [hour, day, lat] = starKey ? starKey.split(',').map(Number) : [];
      const where = {
        phase, beta, hour, day, lat,
      };
      const at = moonSky(where);
      // (up as its disk clears the horizon; with no city yet, the old
      // reckoning by its phase and the clock)
      const up = at
        ? Math.min(1, Math.max(0, (at.alt + 0.03) / 0.05)) : moonUp(phase, clock);
      skyRef.current?.setMoon(phase, up, moonOrientation(where), at);
    };
    update();
    const every = setInterval(update, 300000);
    return () => clearInterval(every);
  }, [ready, starKey, clock, labMoon, debugMoon]);

  return (
    <>
      <canvas
        key={generation}
        ref={canvasRef}
        className={`sky${ready ? ' is-ready' : ''}`}
        aria-hidden="true"
      />
      {/* hairlines in the sky's edge colours, for Safari to tint its bars */}
      <div className="sky-edge is-top" aria-hidden="true" />
      <div className="sky-edge is-bottom" aria-hidden="true" />
    </>
  );
};

export default Sky;
