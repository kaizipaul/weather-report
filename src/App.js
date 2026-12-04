import React, { useCallback, useEffect } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { Route, Routes, useParams } from 'react-router-dom';
import NavBar from './Components/navbar/navBar';
import Sidebar from './Components/sidebar/sidebar';
import MyCities from './Components/mycities/myCities';
import Search from './Components/searchbar/searchBar';
import WeatherDetails from './Components/detailspage/detailsPage';
import About from './Components/about/about';
import Sky from './Components/sky/sky';
import SkyLab from './Components/sky/lab/skyLab';
import useAutoRefresh, { REFRESH_MS } from './hooks/useAutoRefresh';
import { getCityWeather, selectCity } from './Redux/cities/cities';
import { getWeatherDetails } from './Redux/weatherdetails/detailsPage';
import { getHereWeather } from './Redux/here/here';

function DetailsRoute() {
  const { id } = useParams();
  const dispatch = useDispatch();
  // opening a city's details makes the sky follow it from then on
  useEffect(() => { dispatch(selectCity(id)); }, [dispatch, id]);
  return <WeatherDetails id={id} />;
}

function App() {
  const dispatch = useDispatch();
  const store = useStore();

  // every few minutes, refresh every saved city and the open details
  const refreshAll = useCallback(() => {
    const { cities, details, here } = store.getState();
    cities.items.forEach((city) => dispatch(getCityWeather(city.id)));
    if (details.id) dispatch(getWeatherDetails(details.id));
    if (here.coords) dispatch(getHereWeather(here.coords));
  }, [dispatch, store]);
  useAutoRefresh(refreshAll);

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

  // the viewer's own location (once they've asked): its weather when it is
  // set, and again after a while
  const hereCoords = useSelector((state) => state.here.coords);
  useEffect(() => {
    const { here } = store.getState();
    const stale = Date.now() - here.updatedAt > REFRESH_MS;
    if (hereCoords && stale) dispatch(getHereWeather(hereCoords));
  }, [hereCoords, dispatch, store]);

  return (
    <div className="app-shell">
      <Sky />
      <SkyLab />
      <Sidebar />
      <div className="app-body">
        <NavBar />
        <main className="app-main">
          <Routes>
            <Route path="/" element={<MyCities />} />
            <Route path="/details/:id" element={<DetailsRoute />} />
            <Route path="/search" element={<Search />} />
            <Route path="/about" element={<About />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default App;
