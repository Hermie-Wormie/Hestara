// Prüfrunde d03-14 (part): the air purifier tile wrote the raw preset „auto“ while its popup said „Auto“ (HA has no
// translation for the integration's preset). One answer for both: window.hestaraPresetLabel (hestara-core.js).
//   node dev/unit/luftreiniger_modus_wort.mjs
// @deckt: dashboards/hestara/button_card_templates.json#hestara_air_purifier,hestara_fan custom_components/hestara/scripts/hestara-core.js#hestaraPresetLabel
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { loadPresetLabel } from './lib/preset_label.mjs';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const T = JSON.parse(read('dashboards/hestara/button_card_templates.json'));
const window = {};
loadPresetLabel(window);
const body = (s) => String(s).trim().replace(/^\[\[\[/, '').replace(/\]\]\]$/, '');
// HA without a translation hands the raw value back.
const hass = { formatEntityAttributeValue: (e, k, v) => String(v) };
const ent = { entity_id: 'fan.qa_luftreiniger', state: 'on', attributes: { preset_mode: 'auto', percentage: 40 } };
const tile = new Function('window', 'states', 'hass', 'variables', 'entity', body(T.hestara_air_purifier.state_display));
assert.equal(tile(window, {}, hass, {}, ent), 'Auto', 'tile says the popup\'s word');
assert.equal(window.hestaraPresetLabel(hass, ent, 'sleep'), 'Schlafen');
assert.equal(window.hestaraPresetLabel({ formatEntityAttributeValue: () => 'Automatisch' }, ent, 'auto'), 'Automatisch', 'HA\'s translation first');
// The popups use the same helper.
for (const k of ['hestara_air_purifier', 'hestara_fan']) {
  assert.ok(T[k].tap_action.hestara_popup.content.includes('window.hestaraPresetLabel(hass, entity, p)'), k + ': popup uses the helper');
}
console.log('luftreiniger_modus_wort: ok');
