import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { LocateFixed, MapPin } from 'lucide-react';
import WeatherIcon from '../weathericon/weatherIcon';
import { forgetHere, locate } from '../../Redux/here/here';

// On the empty page: offer to show the viewer's own sky. Nothing is asked of
// the browser until they press it; once on, it says whose sky it is and
// offers to stop (which forgets the location).
const HereControl = () => {
  const dispatch = useDispatch();
  const { status, weather } = useSelector((state) => state.here);

  if (status === 'on') {
    return (
      <div className="here-control is-on">
        <p className="here-status">
          <MapPin aria-hidden="true" />
          {weather ? (
            <>
              <span>{`The sky shows ${weather.name}`}</span>
              <WeatherIcon code={weather.code} isDay={weather.isDay} size={15} />
              <span>{`${Math.round(weather.temperature)}° · ${weather.conditions}`}</span>
            </>
          ) : (
            <span>Getting your weather…</span>
          )}
        </p>
        <button type="button" className="here-stop" onClick={() => dispatch(forgetHere())}>
          Stop using my location
        </button>
      </div>
    );
  }

  return (
    <div className="here-control">
      <button
        type="button"
        className="pill-button here-use"
        onClick={() => dispatch(locate())}
        disabled={status === 'locating'}
      >
        <LocateFixed aria-hidden="true" />
        {status === 'locating' ? 'Finding you…' : 'Show my own sky'}
      </button>
      <p className="here-note muted" role="status">
        {status === 'denied' && 'Location is blocked for this site. Allow it in your browser’s settings to use it.'}
        {status === 'unavailable' && 'Couldn’t find your location just now. Try again in a moment.'}
        {(status === 'off' || status === 'locating')
          && 'Uses your rough location (about a kilometre), kept on this device.'}
      </p>
    </div>
  );
};

export default HereControl;
