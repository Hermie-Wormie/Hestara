// Loads window.hestaraPresetLabel (hestara-core.js) into a window-like object, for tests that run the fan popups'
// template code on its own.
import fs from 'node:fs';

const core = fs.readFileSync(new URL('../../../custom_components/hestara/scripts/hestara-core.js', import.meta.url), 'utf8');
export function loadPresetLabel(win) {
  const a = core.indexOf('  var PRESET = {'), b = core.indexOf('  // A raw value HA had no words for', a);
  if (a < 0 || b < a) throw new Error('hestaraPresetLabel not found in hestara-core.js');
  new Function('window', core.slice(a, b))(win);
  return win.hestaraPresetLabel;
}
