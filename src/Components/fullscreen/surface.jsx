import React, {
  forwardRef, useCallback, useEffect, useRef, useSyncExternalStore,
} from 'react';
import PropTypes from 'prop-types';
import { Glass } from 'glisse';
import settings, { useSetting } from '../../lib/settings';
import { addLens, lensEngine, subscribeLensEngine } from '../sky/lenses';

// Whether the sky draws the glass: glass chosen, the sky engine chosen,
// and a sky running that can (lenses.js); otherwise glisse does
export const useSkyGlass = () => {
  const glass = useSetting(settings.fsSurface) === 'glass';
  const engine = useSetting(settings.glassEngine);
  const running = useSyncExternalStore(subscribeLensEngine, lensEngine, () => false);
  return glass && engine === 'sky' && running;
};

// A panel: Liquid Glass, or the app's frosted card with full screen corners.
// Glass the sky draws is a plain tinted box with a lens under it.
const Surface = forwardRef(({
  className, children, role, label, labelledBy, ...rest
}, outer) => {
  const glass = useSetting(settings.fsSurface) === 'glass';
  const skyGlass = useSkyGlass();
  const ref = useRef(null);
  const setRef = useCallback((el) => {
    ref.current = el;
    if (typeof outer === 'function') outer(el);
    else if (outer) outer.current = el; // eslint-disable-line no-param-reassign
  }, [outer]);
  useEffect(() => (skyGlass && ref.current ? addLens(ref.current) : undefined), [skyGlass]);
  const Tag = glass && !skyGlass ? Glass : 'div';
  return (
    <Tag
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...rest}
      ref={setRef}
      className={`${className} fs-surface${skyGlass ? ' fs-lens' : ''}`}
      role={role}
      aria-label={label}
      aria-labelledby={labelledBy}
    >
      {children}
    </Tag>
  );
});

Surface.displayName = 'Surface';

Surface.propTypes = {
  className: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
  role: PropTypes.string,
  label: PropTypes.string,
  labelledBy: PropTypes.string,
};

Surface.defaultProps = {
  role: undefined,
  label: undefined,
  labelledBy: undefined,
};

export default Surface;
