// Runs the header clock out of hestara-core.js for tests: hestara-time.js first (core loads it itself before it
// defines anything, see the hestara-time block in hestara-core.js), then the clock helpers, cut out of core at their
// markers (each cut asserts its marker was found). Used by the clock tests so they need not know about the load seam.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (f) => fs.readFileSync(new URL('../../../' + f, import.meta.url), 'utf8');
export const timeSource = read('custom_components/hestara/scripts/hestara-time.js');
export const coreSource = read('custom_components/hestara/scripts/hestara-core.js');

// The URL core stands at in these tests: import.meta.url is a syntax error inside new Function, so a cut has the
// token replaced by this one.
export const CORE_URL = 'https://ha.example/hestara_scripts/hestara-core.js?v=22';

// Text of core from `from` up to `to` (both found, `from` kept).
export function coreCut(from, to) {
  const a = coreSource.indexOf(from);
  const b = coreSource.indexOf(to, a);
  assert.ok(a > 0 && b > a, `${from.trim()} … ${to.trim()} in hestara-core.js`);
  return coreSource.slice(a, b).replaceAll('import.meta.url', JSON.stringify(CORE_URL));
}

// The clock text and date live in hestara-time.js; what core keeps starts here (the lines, hestaraClockHtml, the element).
export const CLOCK_FROM = '    // Both parts already escaped.';
const CLOCK_TO = "    if (!customElements.get('hestara-clock'))";
const ELEMENT_TO = "    /* alt: the tile's own short form";

// Loads hestara-time.js and the clock helpers into `window`. withElement: also the hestara-clock element, defined
// through env.customElements; env.Intl stands in for Intl (a test that counts formatters). Returns window.
export function loadCoreClock(window, document, { withElement = false, env = {} } = {}) {
  new Function('window', 'document', 'Intl', timeSource)(window, document, env.Intl || Intl);
  const names = ['customElements', 'HTMLElement', 'setTimeout', 'clearTimeout', 'Intl'];
  new Function('window', 'document', ...names, coreCut(CLOCK_FROM, withElement ? ELEMENT_TO : CLOCK_TO))(
    window, document, ...names.map((n) => (n === 'Intl' ? env.Intl || Intl : env[n])));
  return window;
}

// Loads hestara-time.js, hestaraSinceMs and the tile's _sinceText into `window` / the returned function since(cur)
// ("Seit 14:42" and friends), cut out of core at their markers. document.querySelector gives the root hass.
// time: false when the test brings its own Display zone helpers (a failed hestara-time.js).
export function loadCoreSince(window, document, { time = true } = {}) {
  if (time) new Function('window', 'document', timeSource)(window, document);
  new Function('window', 'document', coreCut('  var startC = ', '  window.hestaraStateWord = '))(window, document);
  const head = '    _sinceText(cur) {';
  const body = coreCut(head, '\n    }\n').slice(head.length);
  return new Function('window', 'return function (cur) {' + body + '\n};')(window);
}

// For tests that run a local module (the screensaver, the popups, "Seit" builders) on its own: only the Display zone helpers
// (hestara-time.js: hestaraWall, hestaraDayStart, hestaraTimeZone, hestaraDayKey), no core; run it before the module.
// No root hass unless `document` answers one (callers pass theirs).
// intl: a stand-in for Intl (a test that counts formatter calls).
export const loadSaverClock = (window, { intl = Intl, document = { querySelector: () => null } } = {}) => {
  new Function('window', 'document', 'Intl', timeSource)(window, document, intl);
  return window;
};
