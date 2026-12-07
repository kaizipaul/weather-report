import { lazy } from 'react';
import { loadDetails } from './Components/detailspage/lazyDetails';

// Pages other than My Cities load on demand, so the first screen downloads
// and starts sooner. Each loader is kept so it can also be called ahead of
// time (see preloadPages).
const loaders = {
  search: () => import('./Components/searchbar/searchBar'),
  about: () => import('./Components/about/about'),
  settings: () => import('./Components/settings/settings'),
  details: loadDetails,
};

// The code for the page at `path`, so a transition can wait for it.
export const loadPage = (path) => {
  const name = path.split('/')[1];
  return (loaders[name] ? loaders[name]() : Promise.resolve()).catch(() => {});
};

export const Search = lazy(loaders.search);
export const About = lazy(loaders.about);
export const Settings = lazy(loaders.settings);

// Once the first screen is up and the browser is idle, fetch the rest, so
// opening a city or a page later doesn't wait on the network.
export const preloadPages = () => {
  const load = () => Object.values(loaders).forEach((loader) => loader().catch(() => {}));
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(load, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const timer = setTimeout(load, 1500);
  return () => clearTimeout(timer);
};
