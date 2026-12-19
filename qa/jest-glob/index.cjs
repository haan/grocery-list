// Jest 29 expects glob 7's CommonJS .sync export and test-exclude promisifies
// the callback form. Delegate both to the patched glob used by Expo.
const { callbackify } = require('node:util');
const { glob, globSync } = require('glob-modern');

// Jest builds absolute patterns with path.resolve(), including Windows separators.
const optionsFor = options => ({ windowsPathsNoEscape: process.platform === 'win32', ...options });
module.exports = callbackify((pattern, options) => glob(pattern, optionsFor(options)));
module.exports.sync = (pattern, options) => globSync(pattern, optionsFor(options));
