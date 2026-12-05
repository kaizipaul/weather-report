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
