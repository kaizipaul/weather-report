import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { MapPin, X } from 'lucide-react';
import WeatherIcon from '../weathericon/weatherIcon';
import { clearSelectedCity } from '../../Redux/cities/cities';
import { sceneCity, showSceneChip } from './sceneCity';
import './sceneChip.css';

// "📍 Tokyo ☀" on My Cities, while the sky shows an opened city rather than
// the first in the list: the city opens its details, the cross goes back to
// following the first city.
const SceneChip = () => {
  const dispatch = useDispatch();
  const items = useSelector((state) => state.cities.items);
  const selectedId = useSelector((state) => state.cities.selectedId);
  const w = useSelector((state) => {
    const city = sceneCity(state.cities.items, state.cities.selectedId);
    return city ? state.cities.weather[city.id] : null;
  });
  if (!showSceneChip(items, selectedId)) return null;
  const city = sceneCity(items, selectedId);

  return (
    <div className="scene-chip" role="group" aria-label="The sky shows">
      <Link
        to={`/details/${city.id}`}
        className="pill-link scene-chip-city"
        aria-label={`Sky: ${city.name}${w?.conditions ? `, ${w.conditions}` : ''}. Open details`}
      >
        <MapPin aria-hidden="true" />
        <span className="scene-chip-name">{city.name}</span>
        {w?.code !== undefined && <WeatherIcon code={w.code} isDay={w.isDay} size={15} />}
      </Link>
      <button
        type="button"
        className="pill-button is-round scene-chip-clear"
        aria-label={`Stop following ${city.name}; follow the first city`}
        onClick={() => dispatch(clearSelectedCity())}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
};

export default SceneChip;
