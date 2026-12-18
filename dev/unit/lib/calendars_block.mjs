// Loads window.hestaraCalendars (00-finder.js, block hestara-calendars) into a test window: the one rule for which
// calendars count, shared by the calendar tile, the line under the greeting and the screensaver (V26).
import fs from 'node:fs';

export const finderSrc = fs.readFileSync(new URL('../../../custom_components/hestara/scripts/local/00-finder.js', import.meta.url), 'utf8');

export function calendarsBlock() {
  const a = finderSrc.indexOf('// hestara-calendars:start'), b = finderSrc.indexOf('// hestara-calendars:end');
  if (!(a > 0 && b > a)) throw new Error('hestara-calendars block not found in 00-finder.js');
  return finderSrc.slice(a, b);
}

export function loadCalendars(win) {
  new Function('window', calendarsBlock())(win);
  return win.hestaraCalendars;
}
