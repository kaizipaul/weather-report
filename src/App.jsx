import React, {
  Suspense, useCallback, useEffect, useRef,
} from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { Route, Routes, useParams } from 'react-router-dom';
import NavBar from './Components/navbar/navBar';
import Sidebar from './Components/sidebar/sidebar';
import MyCities from './Components/mycities/myCities';
import {
  About, Search, Settings, preloadPages,
} from './lazyPages';
import WeatherDetails from './Components/detailspage/lazyDetails';
import Sky from './Components/sky/sky';
import SkyLab from './Components/sky/lab/skyLab';
import usePageTransition from './hooks/usePageTransition';
import useAutoRefresh, { REFRESH_MS } from './hooks/useAutoRefresh';
import { getCityWeather } from './Redux/cities/cities';
import { getWeatherDetails } from './Redux/weatherdetails/detailsPage';

function DetailsRoute() {
  const { id } = useParams();
  return <WeatherDetails id={id} />;
}

function App() {
  const dispatch = useDispatch();
  const store = useStore();
  const pageRef = useRef(null);
  const shown = usePageTransition(pageRef);

  // every few minutes, refresh every saved city and the open details
  const refreshAll = useCallback(() => {
    const { cities, details } = store.getState();
    cities.items.forEach((city) => dispatch(getCityWeather(city.id)));
    if (details.id) dispatch(getWeatherDetails(details.id));
  }, [dispatch, store]);
  useAutoRefresh(refreshAll);

  useEffect(preloadPages, []);

  // load any saved city that has no recent reading (on start, and when one is added)
  const cityIds = useSelector((state) => state.cities.items.map((c) => c.id).join(','));
  useEffect(() => {
    const { cities } = store.getState();
    cities.items.forEach((city) => {
      const w = cities.weather[city.id];
      const stale = !w || (!w.updatedAt && w.status !== 'loading')
        || (w.updatedAt && Date.now() - w.updatedAt > REFRESH_MS);
      if (stale) dispatch(getCityWeather(city.id));
    });
  }, [cityIds, dispatch, store]);

  return (
    <div className="app-shell">
      <Sky />
      <SkyLab />
      <Sidebar />
      <div className="app-body">
        <NavBar />
        <main className="app-main" ref={pageRef}>
          {/* the pages are usually preloaded by the time they're opened */}
          <Suspense fallback={null}>
            <Routes location={shown}>
              <Route path="/" element={<MyCities />} />
              <Route path="/details/:id" element={<DetailsRoute />} />
              <Route path="/search" element={<Search />} />
              <Route path="/about" element={<About />} />
              <Route path="/settings" element={<Settings />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default App;
