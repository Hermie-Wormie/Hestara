// @deckt: custom_components/hestara/scripts/local/06-abfall-fetch.js
// The waste fetch lives in 06-abfall-fetch.js, not in the hestara_trash template; the module is in MODULES.
//   node dev/unit/waste_fetch_module.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const T = JSON.parse(read('dashboards/hestara/button_card_templates.json'));
const tile = T.hestara_trash.state_display;
assert.ok(!/_hestaraTrashFetch\s*=/.test(tile) && !tile.includes('callApi'), 'template holds no fetch');
assert.ok(tile.includes('_hestaraTrashFetch?.('), 'template only calls it');
assert.ok(/'06-abfall-fetch'/.test(read('custom_components/hestara/scripts/hestara-local.js')), 'module in MODULES');

globalThis.window = globalThis;
new Function(read('custom_components/hestara/scripts/local/06-abfall-fetch.js'))();
assert.equal(typeof window._hestaraTrashFetch, 'function');
let url = null;
await new Promise((res) => {
  window._hestaraTrashFetch({ callApi: (m, u) => { url = u; res(); return Promise.resolve([{ summary: 'x' }]); } }, 'calendar.a');
});
await new Promise((r) => setImmediate(r));
assert.ok(url.startsWith('calendars/calendar.a?start='), 'fetches the calendar');
assert.equal(window._hestaraTrashCal.id, 'calendar.a');
assert.equal(window._hestaraTrashBusy, false);
console.log('waste_fetch_module: ok');
