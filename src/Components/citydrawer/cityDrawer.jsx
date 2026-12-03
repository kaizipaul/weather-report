import React from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import {
  Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { Button } from '@ui-sdk/react/button';
import { FiX, FiPlus, FiCheck } from 'react-icons/fi';
import WeatherDetails from '../detailspage/detailsPage';
import { addCity, removeCity } from '../../Redux/cities/cities';
import './cityDrawer.css';

// Bottom sheet with a city's full details, plus a button to
// save it to (or remove it from) My Cities.
const CityDrawer = ({ city = null, onClose }) => {
  const dispatch = useDispatch();
  const saved = useSelector((state) => (
    city ? state.cities.items.some((c) => c.id === city.id) : false
  ));

  const toggleSaved = () => {
    if (!city) return;
    dispatch(saved ? removeCity(city.id) : addCity(city));
  };

  return (
    <Drawer open={city !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DrawerBackdrop className="sheet-backdrop" />
      <DrawerContent className="sheet" initialFocus="content">
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-header">
          <DrawerTitle className="sheet-title">
            {city ? [city.name, city.country].filter(Boolean).join(', ') : ''}
          </DrawerTitle>
          <div className="sheet-actions">
            <Button
              className={`pill-button${saved ? ' is-saved' : ''}`}
              aria-pressed={saved}
              onClick={toggleSaved}
            >
              {saved ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
              {saved ? 'In My Cities' : 'Add to My Cities'}
            </Button>
            <DrawerClose className="icon-button" aria-label="Close">
              <FiX aria-hidden="true" />
            </DrawerClose>
          </div>
        </div>
        <div className="sheet-scroll">
          {city && <WeatherDetails id={city.id} />}
        </div>
      </DrawerContent>
    </Drawer>
  );
};

CityDrawer.propTypes = {
  city: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    name: PropTypes.string.isRequired,
    region: PropTypes.string,
    country: PropTypes.string,
  }),
  onClose: PropTypes.func.isRequired,
};

export default CityDrawer;
