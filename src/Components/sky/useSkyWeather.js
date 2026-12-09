import { useRef } from 'react';
import { useSelector } from 'react-redux';
import { matchPath, useLocation } from 'react-router-dom';
import useNow from '../../hooks/useNow';
import { ambientWeather, sceneCity } from './sceneCity';
import { useLand } from './land/landKind';
import { useSnowCover } from './land/snowCover';

// Which weather the sky shows: the city open in the details page, else the
// city in full screen (?full, with ?city), else the
// saved city the sky follows (sceneCity.js), else, with nothing saved, the
// viewer's own location (if shared) or a clear sky at their own time. While
// the next one loads, the sky keeps the last.
export default function useSkyWeather() {
  const { pathname, search } = useLocation();
  const details = useSelector((state) => state.details);
  const items = useSelector((state) => state.cities.items);
  const weather = useSelector((state) => state.cities.weather);
  const selectedId = useSelector((state) => state.cities.selectedId);
  const here = useSelector((state) => state.here.weather);
  // (the ambient sky's clock; a minute is fine for a sun that barely moves)
  const now = useNow(60000);
  const last = useRef(null);

  let pick = null;
  // (the land is looked up for a city only: the viewer's own location
  // goes to the weather API and nowhere else)
  let place = null;
  const onDetails = matchPath('/details/:id', pathname);
  if (onDetails) {
    const { data } = details;
    if (data && details.id === onDetails.params.id) {
      pick = data;
      place = data;
    }
  } else if (!items.length) {
    // the viewer's own sky once they've shared where they are, else a clear
    // sky at their own time
    pick = here && here.code !== undefined ? here : ambientWeather(new Date(now));
  } else {
    const params = new URLSearchParams(search);
    const full = params.get('full') && items.find((c) => String(c.id) === params.get('city'));
    const w = weather[(full || sceneCity(items, selectedId)).id];
    if (w && w.code !== undefined) {
      pick = w;
      place = w;
    }
  }
  const land = useLand(place?.lat, place?.lon);
  // (the snow lying round it, built up over the past days: land/snowCover.js)
  const snowGround = useSnowCover(place?.lat, place?.lon);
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
      // the land around the city (land/landKind.js); null until known
      land: place ? land : null,
      // the snow on the ground ({ depth, fresh, tempC }); null if unknown
      snowGround: place ? snowGround : null,
    };
  }
  return last.current;
}
