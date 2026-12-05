import React, { lazy, Suspense } from 'react';

// Full screen is a desktop extra: its code loads the first time it opens.
const FullScreenView = lazy(() => import('./fullScreen'));

const FullScreen = (props) => (
  <Suspense fallback={null}>
    {/* eslint-disable-next-line react/jsx-props-no-spreading */}
    <FullScreenView {...props} />
  </Suspense>
);

export default FullScreen;
