import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import { FiSearch, FiX, FiChevronRight } from 'react-icons/fi';
import { FaLocationArrow } from 'react-icons/fa6';
import { getCityName, clearResults } from '../../Redux/search/searchBar';
import CityDrawer, { CityPanel } from '../citydrawer/cityDrawer';
import useMediaQuery, { DESKTOP } from '../../hooks/useMediaQuery';
import './searchBar.css';

function Search() {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCity, setSelectedCity] = useState(null);
  const isDesktop = useMediaQuery(DESKTOP);
  const dispatch = useDispatch();
  const savedIds = useSelector((state) => state.cities.items.map((c) => c.id));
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
            <button
              type="button"
              className={`result${selectedCity && selectedCity.id === city.id ? ' is-selected' : ''}`}
              aria-current={selectedCity && selectedCity.id === city.id ? 'true' : undefined}
              onClick={() => setSelectedCity(city)}
            >
              <FaLocationArrow aria-hidden="true" className="result-icon" />
              <span className="result-text">
                <span className="result-name">{city.name}</span>
                <span className="muted">
                  {[city.region, city.country].filter(Boolean).join(', ')}
                </span>
              </span>
              {savedIds.includes(city.id) && <span className="saved-tag">Saved</span>}
              <FiChevronRight aria-hidden="true" className="result-chevron" />
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="search-page">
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

      <div className="split search-split">
        <div className="results" aria-live="polite">{body}</div>
        {isDesktop && (
          <div className="split-detail">
            {selectedCity
              ? <CityPanel key={selectedCity.id} city={selectedCity} />
              : <div className="panel-empty">Choose a result to preview its weather here.</div>}
          </div>
        )}
      </div>

      {!isDesktop && (
        <CityDrawer city={selectedCity} onClose={() => setSelectedCity(null)} />
      )}
    </section>
  );
}

export default Search;
