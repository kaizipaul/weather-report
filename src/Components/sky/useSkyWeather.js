import { useRef } from 'react';
import { useSelector } from 'react-redux';
import { matchPath, useLocation } from 'react-router-dom';

// Which weather the sky shows: the city open in the details page, else the
// city open on My Cities (?city=id), else the first saved city with a
// reading. While the next one loads, the sky keeps the last.
export default function useSkyWeather() {
  const { pathname, search } = useLocation();
  const details = useSelector((state) => state.details);
  const items = useSelector((state) => state.cities.items);
  const weather = useSelector((state) => state.cities.weather);
  const last = useRef(null);

  let pick = null;
  const onDetails = matchPath('/details/:id', pathname);
  if (onDetails) {
    const { data } = details;
    if (data && details.id === onDetails.params.id) pick = data;
  } else {
    const id = new URLSearchParams(search).get('city');
    const open = id ? items.filter((c) => String(c.id) === id) : [];
    pick = [...open, ...items].map((c) => weather[c.id])
      .find((w) => w && w.code !== undefined) || null;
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
