import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import {
  ChevronRight, CloudSun, History, MapPin, Search as SearchIcon, X,
} from 'lucide-react';
import { getCityName, clearResults } from '../../Redux/search/searchBar';
import CityDrawer from '../citydrawer/lazyCityDrawer';
import CityPanel from '../citydrawer/cityPanel';
import useMediaQuery, { DESKTOP } from '../../hooks/useMediaQuery';
import {
  clearRecents, pushRecent, readRecents, splitMatch,
} from './recents';
import './searchBar.css';

const EXAMPLES = ['Tokyo', 'Nairobi', 'Reykjavík', 'Buenos Aires', 'JFK'];

const Highlight = ({ text, query = '' }) => {
  const [before, match, after] = splitMatch(text, query);
  return (
    <span className="result-name">
      {before}
      {match && <mark>{match}</mark>}
      {after}
    </span>
  );
};

Highlight.propTypes = { text: PropTypes.string.isRequired, query: PropTypes.string };

const cityPropType = PropTypes.shape({
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  name: PropTypes.string.isRequired,
  region: PropTypes.string,
  country: PropTypes.string,
});

const ResultList = ({
  label, cities, query = '', selectedId = null, savedIds, onPick, icon: Icon,
}) => (
  <ul className="card result-list" aria-label={label}>
    {cities.map((city) => {
      const selected = selectedId === city.id;
      return (
        <li key={city.id}>
          <button
            type="button"
            className={`result${selected ? ' is-selected' : ''}`}
            aria-current={selected ? 'true' : undefined}
            onClick={() => onPick(city)}
          >
            <Icon aria-hidden="true" className="result-icon" />
            <span className="result-text">
              <Highlight text={city.name} query={query} />
              <span className="muted">
                {[city.region, city.country].filter(Boolean).join(', ')}
              </span>
            </span>
            {savedIds.includes(city.id) && <span className="saved-tag">Saved</span>}
            <ChevronRight aria-hidden="true" className="result-chevron" />
          </button>
        </li>
      );
    })}
  </ul>
);

ResultList.propTypes = {
  label: PropTypes.string.isRequired,
  cities: PropTypes.arrayOf(cityPropType).isRequired,
  query: PropTypes.string,
  selectedId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  savedIds: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.number])).isRequired,
  onPick: PropTypes.func.isRequired,
  icon: PropTypes.elementType.isRequired,
};

function Search() {
  const [params] = useSearchParams();
  // ?q= prefills the field (the My Cities starter chips link here)
  const [searchTerm, setSearchTerm] = useState(() => params.get('q') || '');
  const [selectedCity, setSelectedCity] = useState(null);
  const [recents, setRecents] = useState(readRecents);
  const isDesktop = useMediaQuery(DESKTOP);
  const dispatch = useDispatch();
  const inputRef = useRef(null);
  const listRef = useRef(null);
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

  const pick = (city) => {
    setSelectedCity(city);
    setRecents(pushRecent(city));
  };

  const fill = (text) => {
    setSearchTerm(text);
    if (inputRef.current) inputRef.current.focus();
  };

  // ↑/↓ walk from the field into the list and back; Enter opens.
  const onKeyDown = (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...(listRef.current?.querySelectorAll('.result') || [])];
    if (!items.length) return;
    const at = items.indexOf(document.activeElement);
    let next;
    if (event.key === 'ArrowDown') next = at < 0 ? 0 : Math.min(items.length - 1, at + 1);
    else next = at <= 0 ? -1 : at - 1;
    if (at < 0 && next < 0) return;
    event.preventDefault();
    if (next < 0) inputRef.current?.focus();
    else items[next].focus();
  };

  let body;
  if (query.length < 2) {
    body = (
      <div className="search-start">
        {recents.length > 0 && (
          <>
            <div className="search-section-head">
              <h2 className="eyebrow search-label">Recent</h2>
              <button type="button" className="text-button" onClick={() => setRecents(clearRecents())}>
                Clear
              </button>
            </div>
            <ResultList label="Recent places" cities={recents} icon={History} selectedId={selectedCity?.id} savedIds={savedIds} onPick={pick} />
          </>
        )}
        <h2 className="eyebrow search-label">Try</h2>
        <div className="example-chips">
          {EXAMPLES.map((text) => (
            <button key={text} type="button" className="example-chip" onClick={() => fill(text)}>
              {text}
            </button>
          ))}
        </div>
      </div>
    );
  } else if (status === 'loading' && results.length === 0) {
    body = (
      <ul className="card result-list is-loading" aria-label="Searching">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="result-skeleton" style={{ '--i': i }}>
            <span className="skeleton result-skeleton-pin" />
            <span className="result-text">
              <span className="skeleton result-skeleton-line" />
              <span className="skeleton result-skeleton-line is-short" />
            </span>
          </li>
        ))}
      </ul>
    );
  } else if (results.length === 0 && status !== 'loading') {
    body = (
      <div className="search-none">
        <p className="empty-title">{`No places match “${query}”`}</p>
        <p className="muted">Check the spelling, or try a nearby city or an airport code.</p>
      </div>
    );
  } else {
    body = (
      <ResultList label="Search results" cities={results} query={query} icon={MapPin} selectedId={selectedCity?.id} savedIds={savedIds} onPick={pick} />
    );
  }

  return (
    <section className="search-page">
      <h1 className="page-title">Search</h1>

      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div className="search-body" onKeyDown={onKeyDown}>
        <InputGroup className="search-field">
          <SearchIcon aria-hidden="true" className="search-icon" />
          <Input
            ref={inputRef}
            type="search"
            aria-label="Search for a city or airport"
            placeholder="Search for a city or airport"
            autoComplete="off"
            value={searchTerm}
            onValueChange={(value) => setSearchTerm(value)}
          />
          <InputClear aria-label="Clear search" className="search-clear">
            <X aria-hidden="true" />
          </InputClear>
        </InputGroup>

        <div className="split search-split">
          <div className="results" aria-live="polite" aria-busy={status === 'loading'} ref={listRef}>
            {body}
          </div>
          {isDesktop && (
            <div className="split-detail">
              {selectedCity
                ? <CityPanel key={selectedCity.id} city={selectedCity} />
                : (
                  <div className="panel-empty search-empty-panel">
                    <CloudSun aria-hidden="true" className="panel-empty-icon" size={32} strokeWidth={1.5} />
                    <p className="empty-title">Preview a place</p>
                    <p className="muted">Pick a result to see its weather here before you add it.</p>
                    <p className="kbd-hint">
                      <kbd>↑</kbd>
                      <kbd>↓</kbd>
                      to move,
                      <kbd>Enter</kbd>
                      to open
                    </p>
                  </div>
                )}
            </div>
          )}
        </div>
      </div>

      {!isDesktop && (
        <CityDrawer city={selectedCity} onClose={() => setSelectedCity(null)} />
      )}
    </section>
  );
}

export default Search;
