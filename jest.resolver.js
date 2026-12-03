// CRA's Jest 27 ignores package.json "exports"/"imports", which ui-sdk and ascii.rest rely on.
// For @ui-sdk/* and ascii.rest/* (and ui-sdk's internal "#..." imports), use Node's resolver.
const path = require('path');
const { createRequire } = require('module');

module.exports = (request, options) => {
  const isUiSdk = request.startsWith('@ui-sdk/') || request.startsWith('ascii.rest/')
    || (request.startsWith('#') && options.basedir.includes(`${path.sep}@ui-sdk${path.sep}`));
  if (isUiSdk) {
    return createRequire(path.join(options.basedir, 'noop.js')).resolve(request);
  }
  return options.defaultResolver(request, options);
};
