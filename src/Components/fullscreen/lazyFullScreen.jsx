import React, { lazy, Suspense } from 'react';

// Full screen is a desktop extra: its code loads once a desktop page is up
// and idle (loadFullScreen), or else the first time it opens.
export const loadFullScreen = () => import('./fullScreen');
const FullScreenView = lazy(loadFullScreen);

const FullScreen = (props) => (
  <Suspense fallback={null}>
    {/* eslint-disable-next-line react/jsx-props-no-spreading */}
    <FullScreenView {...props} />
  </Suspense>
);

export default FullScreen;
