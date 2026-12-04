import React from 'react';
import PropTypes from 'prop-types';
import './weatherIcon.css';

// The app's own icon set (see ICONS.md), one file per drawing.
const ICONS = Object.fromEntries(
  Object.entries(import.meta.glob('./icons/*.svg', { query: '?react', import: 'default', eager: true }))
    .map(([file, Icon]) => [file.slice('./icons/'.length, -'.svg'.length), Icon]),
);

// WeatherAPI condition codes, grouped by what they look like.
// https://www.weatherapi.com/docs/weather_conditions.json
const GROUPS = {
  clear: [1000],
  partly: [1003],
  cloudy: [1006, 1009],
  fog: [1030, 1135, 1147],
  drizzle: [1072, 1150, 1153, 1168, 1171],
  showers: [1063, 1180, 1240, 1243, 1246],
  rain: [1183, 1186, 1189, 1192, 1195, 1198, 1201],
  sleet: [1069, 1204, 1207, 1237, 1249, 1252, 1261, 1264],
  snow: [1066, 1114, 1210, 1213, 1216, 1219, 1255, 1258],
  blizzard: [1117, 1222, 1225],
  thunder: [1087, 1273, 1276, 1279, 1282],
};

const BY_CODE = Object.fromEntries(
  Object.entries(GROUPS).flatMap(([group, codes]) => codes.map((code) => [code, group])),
);

// [day icon, night icon, tone]. MOON stands for the night's phase:
// a moon drawn in that phase, or sparkles (✨) on a new-moon night.
const MOON = 'MOON';
const LOOK = {
  clear: ['sun', MOON, 'sun'],
  partly: ['cloud-sun', `cloud-${MOON}`, 'sun'],
  cloudy: ['clouds', 'clouds', 'cloud'],
  fog: ['fog', 'fog', 'cloud'],
  drizzle: ['drizzle', 'drizzle', 'rain'],
  showers: ['cloud-sun-rain', `cloud-${MOON}-rain`, 'rain'],
  rain: ['rain', 'rain', 'rain'],
  sleet: ['sleet', 'sleet', 'snow'],
  snow: ['snow', 'snow', 'snow'],
  blizzard: ['snowflake', 'snowflake', 'snow'],
  thunder: ['cloud-bolt', 'cloud-bolt', 'storm'],
};

const PHASES = [
  'new', 'waxing-crescent', 'first-quarter', 'waxing-gibbous',
  'full', 'waning-gibbous', 'last-quarter', 'waning-crescent',
];

// WeatherAPI's astro.moon_phase ("Waxing Crescent", "New Moon", "Full Moon"…)
// → a phase key. Unknown or missing: a full moon, the plain "night" look.
export const moonPhaseKey = (text) => {
  const key = String(text || '').trim().toLowerCase()
    .replace(/\s+moon$/, '')
    .replace(/\s+/g, '-');
  return PHASES.includes(key) ? key : 'full';
};

const moonName = (moonPhase) => {
  const phase = moonPhaseKey(moonPhase);
  return phase === 'new' ? 'sparkles' : `moon-${phase}`;
};

export const weatherLook = (code, isDay = true, moonPhase = null) => {
  const [day, night, tone] = LOOK[BY_CODE[code]] || ['cloud', 'cloud', 'cloud'];
  const name = isDay ? day : night.replace(MOON, moonName(moonPhase));
  return { name, tone: isDay || tone !== 'sun' ? tone : 'moon' };
};

// One icon set for every condition, tinted by kind (sun, moon, rain, snow, storm).
const WeatherIcon = ({
  code = 0, isDay = true, moonPhase = null, size = 20, label = '', className = '',
}) => {
  const { name, tone } = weatherLook(code, isDay, moonPhase);
  const Icon = ICONS[name];
  return (
    <Icon
      width={size}
      height={size}
      className={`wx-icon ${className}`}
      data-tone={tone}
      data-icon={name}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    />
  );
};

WeatherIcon.propTypes = {
  code: PropTypes.number,
  isDay: PropTypes.bool,
  // WeatherAPI's astro.moon_phase for that night
  moonPhase: PropTypes.string,
  size: PropTypes.number,
  label: PropTypes.string,
  className: PropTypes.string,
};

export default WeatherIcon;
