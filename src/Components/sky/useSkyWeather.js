import { useRef } from 'react';
import { useSelector } from 'react-redux';
import { matchPath, useLocation } from 'react-router-dom';
import useNow from '../../hooks/useNow';
import { ambientWeather, sceneCity } from './sceneCity';

// Which weather the sky shows: the city open in the details page, else the
// saved city the sky follows (sceneCity.js), else, with nothing saved, a
// clear sky at the viewer's own time. While the next one loads, the sky
// keeps the last.
export default function useSkyWeather() {
  const { pathname } = useLocation();
  const details = useSelector((state) => state.details);
  const items = useSelector((state) => state.cities.items);
  const weather = useSelector((state) => state.cities.weather);
  const selectedId = useSelector((state) => state.cities.selectedId);
  // (the ambient sky's clock; a minute is fine for a sun that barely moves)
  const now = useNow(60000);
  const last = useRef(null);

  let pick = null;
  const onDetails = matchPath('/details/:id', pathname);
  if (onDetails) {
    const { data } = details;
    if (data && details.id === onDetails.params.id) pick = data;
  } else if (!items.length) {
    pick = ambientWeather(new Date(now));
  } else {
    const w = weather[sceneCity(items, selectedId).id];
    if (w && w.code !== undefined) pick = w;
  }
  if (pick) {
    const {
      code, isDay, lat, localTime, sunrise, sunset, wind, gusts, temperature, humidity, dewpoint,
    } = pick;
    last.current = {
      code,
      isDay,
      lat,
      localTime,
      sunrise,
      sunset,
      // wind in km/h, and the compass bearing it blows from
      wind,
      gusts,
      windDeg: pick.windDeg ?? pick.wind_deg,
      // for the condensation on the glass: °C, %, °C
      temperature,
      humidity,
      dewpoint,
    };
  }
  return last.current;
}
