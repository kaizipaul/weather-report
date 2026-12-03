import React from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { Button } from '@ui-sdk/react/button';
import { FiPlus, FiCheck } from 'react-icons/fi';
import { addCity, removeCity } from '../../Redux/cities/cities';

export const cityShape = PropTypes.shape({
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  name: PropTypes.string.isRequired,
  region: PropTypes.string,
  country: PropTypes.string,
});

// Adds the city to My Cities, or removes it once saved.
const SaveCityButton = ({ city }) => {
  const dispatch = useDispatch();
  const saved = useSelector((state) => state.cities.items.some((c) => c.id === city.id));

  return (
    <Button
      className={`pill-button${saved ? '' : ' is-primary'}`}
      aria-pressed={saved}
      onClick={() => dispatch(saved ? removeCity(city.id) : addCity(city))}
    >
      {saved ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
      {saved ? 'Saved' : 'Add to My Cities'}
    </Button>
  );
};

SaveCityButton.propTypes = { city: cityShape.isRequired };

export default SaveCityButton;
