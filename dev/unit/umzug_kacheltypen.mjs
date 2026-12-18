// Umzug Hemma 1 (und ältere Fassungen) → Hestara: Schalter, Aquarien und Türklingel als Studio-Kacheltypen.
//   node dev/unit/umzug_kacheltypen.mjs
// Entscheidung 03.10.2026: …_switch, …_aquarium und …_doorbell landeten als „eigene Karte“ ohne
// Studio-Felder. Jetzt: Schalter → Schalter-Kachel, Aquarien → Aquarien-Kachel, Türklingel →
// Kamera-Kachel (mit der Kamera der Klingel). Fußball (…_match) bleibt eine eigene Karte.
import fs from 'node:fs';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
globalThis.customElements = { whenDefined: () => new Promise(() => {}), get: () => null };
const read = (f) => fs.readFileSync(new URL('../../custom_components/hestara/panel/' + f, import.meta.url), 'utf8');
new Function(read('hestara-panel-import.js'))();
// hestara-panel-types.js: nur die Kacheltypen (die übrigen Teile brauchen den Browser).
const typesSrc = read('hestara-panel-types.js');
new Function(typesSrc.slice(0, typesSrc.indexOf('// Symbole, die Hestara mitliefert')))();
const types = window.HESTARA_TILE_TYPES;
const tpl = (id) => (types.find((t) => t.id === id) || {}).template;
assert.equal(tpl('hestara_switch'), 'hestara_switch', 'Schalter ist ein Kacheltyp');
assert.equal(tpl('hestara_aquariums'), 'hestara_aquarium', 'Aquarien-Übersicht ist ein Kacheltyp');
assert.ok(!types.some((t) => /match/.test(String(t.template))), 'Fußball bleibt eigene Karte');
assert.deepEqual(types.find((t) => t.id === 'hestara_aquariums').fields.map((f) => f.key).filter((k) => /^entity_/.test(k)),
  ['entity_freshwater', 'entity_saltwater', 'entity_turtle']);

const { upgrade } = window.hestaraLegacy;
const tile = (template, entity, name) => ({ card: {}, template, entity, name: name || '', variables: { icon: 'doorbell' } });
const hass = {
  states: { 'camera.klingel_test_live': {}, 'camera.flur': {}, 'binary_sensor.klingel_test': {}, 'binary_sensor.garten_ding': {} },
  entities: { 'binary_sensor.garten_ding': { device_id: 'd1' }, 'camera.flur': { device_id: 'd1' } },
};
// Kamera als Entität: bleibt, nur die Vorlage wechselt; ohne Namen „Doorbell“ (wird übersetzt).
let t = upgrade(tile('hestara_doorbell', 'camera.front', ''), hass);
assert.equal(t.template, 'hestara_camera'); assert.equal(t.entity, 'camera.front'); assert.equal(t.name, 'Doorbell');
assert.deepEqual(t.variables, { icon: 'doorbell' }, 'Variablen bleiben');
// Klingel-Sensor: Kamera am selben Gerät …
t = upgrade(tile('hestara_doorbell', 'binary_sensor.garten_ding', 'Garten'), hass);
assert.equal(t.template, 'hestara_camera'); assert.equal(t.entity, 'camera.flur'); assert.equal(t.name, 'Garten');
// … sonst eine mit demselben Namen.
t = upgrade(tile('hestara_doorbell', 'binary_sensor.klingel_test', 'Haustür'), hass);
assert.equal(t.entity, 'camera.klingel_test_live');
// Keine Kamera zu finden: bleibt, wie sie ist (eigene Karte, funktioniert weiter).
t = upgrade(tile('hestara_doorbell', 'binary_sensor.keller_ding', 'Keller'), hass);
assert.equal(t.template, 'hestara_doorbell');
// Andere Kacheln unverändert.
const sw = tile('hestara_switch', 'switch.skimmer', 'Skimmer');
assert.equal(upgrade(sw, hass), sw);
const m = tile('hestara_match', 'sensor.italien', '');
assert.equal(upgrade(m, hass), m);

// Vorschläge für unbekannte Kacheln: nur, was „Kachel hinzufügen“ anbietet – eine nicht hinzugefügte
// Community-Karte (onlyIf) nicht; erkannt (typeOf) wird sie trotzdem.
const comT = { id: 'hestara_qa_com', label: 'QA', template: 'hestara_qa_com', domains: ['vacuum'], onlyIf: (h) => !!(h && h.on) };
const plainT = { id: 'hestara_qa_plain', label: 'Plain', template: 'hestara_qa_plain', domains: ['vacuum'] };
window.__hestaraPanelInternals = { TILE_TYPES: [comT, plainT], USER_TILE_TYPES: [],
  findType: (list, tp) => list.find((x) => x.template === tp) || null };
const L2 = window.hestaraLegacy;
const sug = (h) => L2.suggest({ entity: 'vacuum.x', template: 'irgendwas' }, h).map((x) => x.type.id);
assert.deepEqual(sug({}), ['hestara_qa_plain'], 'nicht hinzugefügte Community-Karte nicht vorschlagen');
assert.deepEqual(sug({ on: true }), ['hestara_qa_com', 'hestara_qa_plain']);
assert.equal((L2.typeOf('hestara_qa_com') || {}).id, 'hestara_qa_com', 'erkannt wird sie weiter');
console.log('ok umzug_kacheltypen');
