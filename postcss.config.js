// Vendor prefixes (e.g. -webkit-backdrop-filter for older Safari), as CRA added,
// for the browsers in package.json "browserslist".
import autoprefixer from 'autoprefixer';

export default { plugins: [autoprefixer()] };
