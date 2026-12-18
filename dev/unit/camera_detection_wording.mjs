// @deckt: custom_components/hestara/scripts/hestara-core.js#hestaraCameraAlert
// A detection reads "{name} erkannt" in the helper and in every place that shows its text.
import assert from 'node:assert/strict';
import './_detection_rule.mjs';
import fs from 'node:fs';

const templates = JSON.parse(fs.readFileSync(new URL('../../dashboards/hestara/button_card_templates.json', import.meta.url)));
globalThis.window = globalThis;
const realNow = Date.now;
const now = Date.now();
Date.now = () => now;
const camera = 'camera.test_driveway';
const sensor = 'binary_sensor.test_driveway_person';
const states = {
  [camera]: { entity_id: camera, state: 'idle', attributes: {} },
  [sensor]: { state: 'off', attributes: { friendly_name: 'Person' } },
};
const hass = { states, entities: { [camera]: { device_id: 'cam' } } };
window.HESTARA_SETTINGS = { cameras: [{ entity_id: camera, detection_triggers: [sensor] }] };
const body = (source) => source.trim().slice(3, -3);
const armDetection = () => {
  delete window._hestaraListedCameraAlerts;
  states[sensor] = { state: 'off', attributes: { friendly_name: 'Person' } };
  window.hestaraCameraAlert(hass, states, [camera], 5);
  states[sensor] = { state: 'on', last_changed: new Date(now).toISOString(), attributes: { friendly_name: 'Person' } };
};
const run = (source) => new Function('hass', 'states', 'entity', 'variables', body(source))
  .call({}, hass, states, states[camera], { cameras: [camera], label: 'Camera' });

armDetection();
assert.equal(window.hestaraCameraAlert(hass, states, [camera], 5), 'Person erkannt', 'helper wording');
for (const [name, field] of [
  ['hestara_camera', 'state_display'], ['hestara_frigate', 'state_display'], ['hestara_reolink_doorbell', 'state_display'],
  ['hestara_cameras', 'state_display'], ['hestara_badge_camera_group', 'name'], ['hestara_badge_contact_group', 'name'],
  ['hestara_badge_security', 'name'],
]) {
  armDetection();
  assert.match(run(templates[name][field]), /Person erkannt/, name);
}
Date.now = realNow;
console.log('camera_detection_wording: ok');
