// The browser's own full screen, for the full screen view and the slideshow.
// Browsers allow it only from a click or key press, so call enterFullscreen
// in that handler. Either may be refused (an iframe, a setting): the view
// still fills the window then.

// Resolves once the window has stopped changing size: entering or leaving
// full screen resizes it over several frames (an animation on a Mac).
const settled = () => new Promise((resolve) => {
  let quiet = 0;
  let limit = 0;
  const onResize = () => {
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      window.removeEventListener('resize', onResize);
      clearTimeout(limit);
      resolve();
    }, 150);
  };
  limit = setTimeout(() => {
    window.removeEventListener('resize', onResize);
    clearTimeout(quiet);
    resolve();
  }, 1200);
  window.addEventListener('resize', onResize);
  onResize();
});

// Resolves once the window fills the screen (or at once if it can't).
export const enterFullscreen = () => {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return Promise.resolve();
  return el.requestFullscreen().then(settled, () => {});
};

export const exitFullscreen = () => {
  if (!document.fullscreenElement || !document.exitFullscreen) return;
  document.exitFullscreen().catch(() => {});
};

// Whether the browser fills the screen: by the page's request, or the
// browser's own (F11, the green button), which only display-mode tells.
const FULL_QUERY = '(display-mode: fullscreen)';

export const isBrowserFullscreen = () => Boolean(document.fullscreenElement)
  || Boolean(window.matchMedia?.(FULL_QUERY).matches);

export const subscribeFullscreen = (fn) => {
  const query = window.matchMedia?.(FULL_QUERY);
  document.addEventListener('fullscreenchange', fn);
  query?.addEventListener?.('change', fn);
  window.addEventListener('resize', fn);
  return () => {
    document.removeEventListener('fullscreenchange', fn);
    query?.removeEventListener?.('change', fn);
    window.removeEventListener('resize', fn);
  };
};

// Leaves the browser's full screen, resolving once the window has its own
// size back and has settled (at once if it wasn't full screen).
export const leaveFullscreen = () => new Promise((resolve) => {
  if (!document.fullscreenElement || !document.exitFullscreen) {
    resolve();
    return;
  }
  const done = () => {
    document.removeEventListener('fullscreenchange', done);
    settled().then(resolve);
  };
  document.addEventListener('fullscreenchange', done);
  document.exitFullscreen().catch(done);
  setTimeout(done, 1000);
});
