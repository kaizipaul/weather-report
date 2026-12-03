import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import {
  Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { FiSearch, FiX, FiChevronRight } from 'react-icons/fi';
import { FaLocationArrow } from 'react-icons/fa6';
import { getCityName, clearResults } from '../../Redux/search/searchBar';
import WeatherDetails from '../detailspage/detailsPage';
import './searchBar.css';

function Search() {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCity, setSelectedCity] = useState(null);
  const dispatch = useDispatch();
  const { results, status } = useSelector((state) => state.search);
  const query = searchTerm.trim();

  // Debounce: query the API once typing pauses, using the latest value.
  useEffect(() => {
    if (query.length < 2) {
      dispatch(clearResults());
      return undefined;
    }
    const timer = setTimeout(() => dispatch(getCityName(query)), 300);
    return () => clearTimeout(timer);
  }, [dispatch, query]);

  let body;
  if (query.length < 2) {
    body = <p className="muted search-hint">Type at least 2 letters to search.</p>;
  } else if (status === 'loading') {
    body = <p className="muted search-hint">Searching…</p>;
  } else if (results.length === 0) {
    body = <p className="muted search-hint">{`No places match “${query}”.`}</p>;
  } else {
    body = (
      <ul className="card result-list" aria-label="Search results">
        {results.map((city) => (
          <li key={city.id}>
            <button type="button" className="result" onClick={() => setSelectedCity(city)}>
              <FaLocationArrow aria-hidden="true" className="result-icon" />
              <span className="result-text">
                <span className="result-name">{city.name}</span>
                <span className="muted">
                  {[city.region, city.country].filter(Boolean).join(', ')}
                </span>
              </span>
              <FiChevronRight aria-hidden="true" className="muted" />
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section>
      <h1 className="page-title">Search</h1>

      <InputGroup className="search-field">
        <FiSearch aria-hidden="true" className="search-icon" />
        <Input
          type="search"
          aria-label="Search for a city or airport"
          placeholder="Search for a city or airport"
          autoComplete="off"
          value={searchTerm}
          onValueChange={(value) => setSearchTerm(value)}
        />
        <InputClear aria-label="Clear search" className="search-clear">
          <FiX aria-hidden="true" />
        </InputClear>
      </InputGroup>

      <div className="results" aria-live="polite">{body}</div>

      <Drawer
        open={selectedCity !== null}
        onOpenChange={(open) => { if (!open) setSelectedCity(null); }}
      >
        <DrawerBackdrop className="sheet-backdrop" />
        <DrawerContent className="sheet" initialFocus="content">
          <div className="sheet-grip" aria-hidden="true" />
          <div className="sheet-header">
            <DrawerTitle className="sheet-title">
              {selectedCity ? `${selectedCity.name}, ${selectedCity.country}` : ''}
            </DrawerTitle>
            <DrawerClose className="icon-button" aria-label="Close">
              <FiX aria-hidden="true" />
            </DrawerClose>
          </div>
          <div className="sheet-scroll">
            {selectedCity && <WeatherDetails id={selectedCity.id} />}
          </div>
        </DrawerContent>
      </Drawer>
    </section>
  );
}

export default Search;
