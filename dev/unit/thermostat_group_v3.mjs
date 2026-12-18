// Owner, 01.11.2026: the thermostat group (hestara_thermostat over a climate group) is the floor heating group of §4.4 –
// shared target, − / +, knob for every room that is on, rooms as rows with › – one logic (03-popups.js _hestaraFbhPopup);
// its rooms open as thermostats. Live: dev/qa/regress/r246_klimagruppe_einzeln.mjs.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const T = JSON.parse(fs.readFileSync(new URL('../../dashboards/hestara/button_card_templates.json', import.meta.url), 'utf8'));
const c = T.hestara_thermostat.tap_action.hestara_popup.content;
assert.match(c, /if \(members\.length && window\._hestaraFbhPopup && window\._hestaraFbh && window\._hestaraFbh\.v3 && window\._hestaraFbh\.v3\(\)\)/, 'group goes to the shared popup');
assert.match(c, /room_tpl: \['hestara_thermostat'\]/, 'rooms open as thermostats');
const pop = fs.readFileSync(new URL('../../custom_components/hestara/scripts/local/03-popups.js', import.meta.url), 'utf8');
assert.ok(pop.includes('roomTpl: Array.isArray(variables.room_tpl) ? variables.room_tpl : null'), 'room_tpl taken over');
assert.ok(pop.includes("template: Array.isArray(d.tpl) ? d.tpl : ['hestara_thermostat', 'hestara_popup_fbh']"), 'row opens with its template');
console.log('thermostat_group_v3: ok');
