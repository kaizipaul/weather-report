// CRA's Jest 27 ignores package.json "exports"/"imports", which ui-sdk relies on.
// For @ui-sdk/* (and its internal "#..." imports) use Node's own resolver.
const path = require('path');
const { createRequire } = require('module');

module.exports = (request, options) => {
  const isUiSdk = request.startsWith('@ui-sdk/')
    || (request.startsWith('#') && options.basedir.includes(`${path.sep}@ui-sdk${path.sep}`));
  if (isUiSdk) {
    return createRequire(path.join(options.basedir, 'noop.js')).resolve(request);
  }
  return options.defaultResolver(request, options);
};
