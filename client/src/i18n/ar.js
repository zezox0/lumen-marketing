/* Arabic dictionary. Keys are the English source strings used in the UI. */
import common from './ar/common.js';
import pages from './ar/pages.js';
import data from './ar/data.js';
import recovery from './ar/recovery.js';
import ux from './ar/ux.js';
import labels from './ar/labels.js';
import companies from './ar/companies.js';

export default { ...data, ...pages, ...common, ...recovery, ...labels, ...ux, ...companies };
