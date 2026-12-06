import React from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { Button } from '@ui-sdk/react/button';
import { Check, Plus } from 'lucide-react';
import { addCity, removeCity } from '../../Redux/cities/cities';
import { sinkCard } from '../mycities/cardMotion';

export const cityShape = PropTypes.shape({
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  name: PropTypes.string.isRequired,
  region: PropTypes.string,
  country: PropTypes.string,
});

// Adds the city to My Locations, or removes it once saved.
// `compact` uses a smaller pill and a shorter label, for the phone sheet header.
const SaveCityButton = ({ city, compact = false }) => {
  const dispatch = useDispatch();
  const saved = useSelector((state) => state.cities.items.some((c) => c.id === city.id));

  return (
    <Button
      className={`pill-button${saved ? '' : ' is-primary'}${compact ? ' is-compact' : ''}`}
      aria-pressed={saved}
      aria-label={saved ? `Saved to My Locations, remove ${city.name}` : `Add ${city.name} to My Locations`}
      onClick={() => {
        if (!saved) dispatch(addCity(city));
        else sinkCard(city.id).then(() => dispatch(removeCity(city.id)));
      }}
    >
      {saved ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
      <span>{saved ? 'Saved' : `Add${compact ? '' : ' to My Locations'}`}</span>
    </Button>
  );
};

SaveCityButton.propTypes = {
  city: cityShape.isRequired,
  compact: PropTypes.bool,
};

export default SaveCityButton;
