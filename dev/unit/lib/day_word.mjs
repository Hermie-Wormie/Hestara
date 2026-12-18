// Loads window.hestaraDayWord (00-finder.js, block hestara-day-word) into a window-like object, for tests that run
// one module on its own.
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../../../custom_components/hestara/scripts/local/00-finder.js', import.meta.url), 'utf8');
const block = () => {
  const a = src.indexOf('// hestara-day-word:start'), b = src.indexOf('// hestara-day-word:end');
  if (a < 0 || b < a) throw new Error('hestara-day-word block not found in 00-finder.js');
  return src.slice(a, b);
};
export function loadDayWord(win) {
  new Function('window', block())(win);
  return win.hestaraDayWord;
}
// Same, inside a vm context (its own Date, e.g. a test clock): for tests that run 06-kalender.js in vm.createContext.
export function loadDayWordIn(ctx) {
  vm.runInContext(block(), ctx);
  return ctx.window.hestaraDayWord;
}
