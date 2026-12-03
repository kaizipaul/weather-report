import React from 'react';
import PropTypes from 'prop-types';
import {
  Sun, Moon, CloudSun, CloudMoon, Cloud, Cloudy, CloudFog, CloudDrizzle,
  CloudRain, CloudSunRain, CloudMoonRain, CloudSnow, Snowflake, CloudHail,
  CloudLightning,
} from 'lucide-react';
import './weatherIcon.css';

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

// [day icon, night icon, tone]
const LOOK = {
  clear: [Sun, Moon, 'sun'],
  partly: [CloudSun, CloudMoon, 'sun'],
  cloudy: [Cloudy, Cloudy, 'cloud'],
  fog: [CloudFog, CloudFog, 'cloud'],
  drizzle: [CloudDrizzle, CloudDrizzle, 'rain'],
  showers: [CloudSunRain, CloudMoonRain, 'rain'],
  rain: [CloudRain, CloudRain, 'rain'],
  sleet: [CloudHail, CloudHail, 'snow'],
  snow: [CloudSnow, CloudSnow, 'snow'],
  blizzard: [Snowflake, Snowflake, 'snow'],
  thunder: [CloudLightning, CloudLightning, 'storm'],
};

export const weatherLook = (code, isDay = true) => {
  const [day, night, tone] = LOOK[BY_CODE[code]] || [Cloud, Cloud, 'cloud'];
  return { Icon: isDay ? day : night, tone: isDay || tone !== 'sun' ? tone : 'moon' };
};

// One icon set for every condition, tinted by kind (sun, rain, snow, storm).
const WeatherIcon = ({
  code = 0, isDay = true, size = 20, label = '', className = '',
}) => {
  const { Icon, tone } = weatherLook(code, isDay);
  return (
    <Icon
      size={size}
      strokeWidth={1.75}
      className={`wx-icon ${className}`}
      data-tone={tone}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    />
  );
};

WeatherIcon.propTypes = {
  code: PropTypes.number,
  isDay: PropTypes.bool,
  size: PropTypes.number,
  label: PropTypes.string,
  className: PropTypes.string,
};

WeatherIcon.defaultProps = undefined;

export default WeatherIcon;
