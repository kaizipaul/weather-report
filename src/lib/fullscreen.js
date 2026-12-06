// The browser's own full screen, for the full screen view and the slideshow.
// Browsers allow it only from a click or key press, so call enterFullscreen
// in that handler. Either may be refused (an iframe, a setting): the view
// still fills the window then.
export const enterFullscreen = () => {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen().catch(() => {});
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
// size back (at once if it wasn't full screen).
export const leaveFullscreen = () => new Promise((resolve) => {
  if (!document.fullscreenElement || !document.exitFullscreen) {
    resolve();
    return;
  }
  const done = () => {
    document.removeEventListener('fullscreenchange', done);
    resolve();
  };
  document.addEventListener('fullscreenchange', done);
  document.exitFullscreen().catch(done);
  setTimeout(done, 1000);
});
