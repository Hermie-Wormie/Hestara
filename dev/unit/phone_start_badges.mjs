// Phone start page: the badge row follows the desktop's "hidden" and "Who sees this?" switches.
//   node dev/unit/phone_start_badges.mjs
// Reported: the energy badge hidden in the Studio stayed visible on the phone (desktop hid it). The
// row (hestara_mobile_filter_badges) had enabled: true on every badge and the Studio's copy at save
// time reached no phone card. Now it reads the desktop's overview room at runtime
// (hestaraPhoneRoom.home, WS hestara/phone_room_badges → home). Also: "Who sees this?" of the energy
// badge was ignored everywhere, because _hestaraEnergyOn stood in for hestaraSeen.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const core = read('custom_components/hestara/scripts/hestara-core.js');
const T = JSON.parse(read('dashboards/hestara/button_card_templates.json'));

globalThis.window = globalThis;
globalThis.document = { addEventListener() {}, querySelector() { return null; } };
globalThis.location = { pathname: '/qa-haus-mobile/home' };
const block = (start, end) => {
  const at = core.indexOf(start);
  assert.ok(at >= 0, 'not found: ' + start);
  return core.slice(at, core.indexOf(end, at) + end.length);
};
new Function(block('// Hestara Studio „Wer sieht das?“', '\n})();\n'))();
new Function(block('window._hestaraEnergyOn = function (V, user) {', '\n  };'))();
new Function(block('// Raum-Badges am Handy wie im Raum-Kopf am Desktop/Tablet', '\n})();\n'))();
assert.equal(typeof window.hestaraSeen, 'function');
assert.equal(typeof window.hestaraPhoneRoom.home, 'function');

// Template JS with the real parameters, as button-card calls it.
const run = (expr, variables, user) => {
  const body = String(expr).trim().replace(/^\[\[\[/, '').replace(/\]\]\]$/, '');
  return new Function('states', 'entity', 'user', 'hass', 'variables', 'html', body)(
    { 'input_select.hestara_mobile_filter': { state: 'all' } }, undefined, user, {}, variables, undefined);
};

const tpl = T.hestara_mobile_filter_badges;
const BID = { hestara_badge_security_group: 'security', hestara_badge_climate_group: 'climate',
  hestara_badge_light_group: 'lights', hestara_badge_presence_group: 'people',
  hestara_badge_energy_group: 'energy', hestara_badge_media_group: 'media' };
const row = tpl.custom_fields.badges.card.cards;
const cards = row.filter((c) => BID[c.template]);
assert.deepEqual(cards.map((c) => BID[c.template]).sort(), Object.values(BID).sort(), 'six badges');
// Two people, so people stay one filter badge (single people: see below).
const two = { presence_entity_1: 'person.example_a', presence_entity_2: 'person.example_b' };
const shown = (hv, user) => Object.fromEntries(cards.map((c) => [BID[c.template], run(c.variables.enabled, { ...two, hestara_hv: hv }, user)]));
const all = (v) => Object.fromEntries(Object.values(BID).map((b) => [b, v]));

// No answer from the server (older server, no desktop dashboard): as before.
assert.deepEqual(shown(null, { id: 'u1' }), all(true), 'without overview room every badge stays');
assert.deepEqual(shown({}, { id: 'u1' }), all(true), 'nothing hidden');
// Hidden on the desktop → hidden on the phone, each badge on its own switch.
for (const b of Object.values(BID)) {
  assert.deepEqual(shown({ ['show_' + b]: false }, { id: 'u1' }), { ...all(true), [b]: false }, 'hidden: ' + b);
}
// "Who sees this?"
const users = { hestara_badge_users: { energy: ['u2'], media: ['u1'] } };
assert.deepEqual(shown(users, { id: 'u1' }), { ...all(true), energy: false }, 'u1 does not see energy');
assert.deepEqual(shown(users, { id: 'u2' }), { ...all(true), media: false }, 'u2 does not see media');

// People as on the desktop (hestara_room badges, issue #40): the filter badge only for two or more
// people without "Separate people badges"; otherwise one badge per person that opens the person popup.
{
  const persons = row.filter((c) => c.template === 'hestara_badge_presence');
  assert.equal(persons.length, 4, 'one badge per person (presence_entity_1..4)');
  persons.forEach((c, i) => {
    assert.equal(run(c.entity, { [`presence_entity_${i + 1}`]: 'person.x' }), 'person.x', 'badge ' + (i + 1) + ' entity');
    assert.ok(!c.tap_action, 'person badge keeps the popup of hestara_badge_presence, no filter');
  });
  const group = cards.find((c) => c.template === 'hestara_badge_presence_group');
  const people = (vars, hv, user = { id: 'u1' }) => ({
    group: run(group.variables.enabled, { ...vars, hestara_hv: hv }, user),
    persons: persons.map((c) => run(c.variables.enabled, { ...vars, hestara_hv: hv }, user)),
  });
  const one = { presence_entity_1: 'person.example_a' };
  const three = { ...two, presence_entity_3: 'person.example_c' };
  assert.deepEqual(people(one, {}), { group: false, persons: [true, false, false, false] }, 'one person: own badge');
  assert.deepEqual(people(one, null), { group: false, persons: [true, false, false, false] }, 'one person, older server');
  assert.deepEqual(people(one, { show_people_inline: true }), { group: false, persons: [true, false, false, false] }, 'one person, separate');
  assert.deepEqual(people(three, {}), { group: true, persons: [false, false, false, false] }, 'three people: filter badge');
  assert.deepEqual(people(three, { show_people_inline: true }), { group: false, persons: [true, true, true, false] }, 'three people, separate');
  assert.deepEqual(people(three, { show_people_inline: true, show_people: false }), { group: false, persons: [false, false, false, false] }, 'hidden');
  assert.deepEqual(people(one, { hestara_badge_users: { people: ['u2'] } }), { group: false, persons: [false, false, false, false] }, 'u1 does not see people');
  assert.deepEqual(people(one, { hestara_badge_users: { people: ['u2'] } }, { id: 'u2' }), { group: false, persons: [true, false, false, false] }, 'u2 does');
  assert.deepEqual(people({}, {}), { group: false, persons: [false, false, false, false] }, 'nobody set up');
}

// hestara_hv comes from hestaraPhoneRoom.home() and reads the filter helper (redraw on bump()).
assert.ok(/states\['input_select\.hestara_mobile_filter'\]/.test(tpl.variables.hestara_hv), 'hestara_hv reads the filter helper');
assert.equal(run(tpl.variables.hestara_hv, {}), null, 'nothing loaded yet');
window.hestaraPhoneRoom.prime({}, { show_energy: false });
assert.deepEqual(run(tpl.variables.hestara_hv, {}), { show_energy: false }, 'overview room after the answer');

// Energy gate: "Who sees this?" counts (desktop room header, phone room page, energy sub-rows).
const V = { energy_power_entity: 'sensor.example_power', hestara_badge_users: { energy: ['u2'] } };
assert.equal(window._hestaraEnergyOn(V, { id: 'u1' }), false, 'u1 does not see the energy badge');
assert.equal(window._hestaraEnergyOn(V, { id: 'u2' }), true, 'u2 does');
assert.equal(window._hestaraEnergyOn({ energy_power_entity: 'sensor.example_power' }, { id: 'u1' }), true, 'no list: everyone');
assert.equal(window._hestaraEnergyOn({ ...V, show_energy: false }, { id: 'u2' }), false, 'hidden stays hidden');
const json = JSON.stringify(T);
assert.ok(!/_hestaraEnergyOn\((variables|_rv)\)/.test(json), 'every template passes the user');

console.log('ok phone_start_badges');
