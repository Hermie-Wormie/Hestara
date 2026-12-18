// #396: on the phone every room with a Cyrillic name got the bare filter key "room_": the room pages
// (hestara-filter-overlay) failed with "Configuration error" and no room opened. Expected: a key of its own per room in
// any script, the same in every place that builds it, unchanged keys for Latin names, and a bottom nav saved with the
// old key works without saving again.
//   node dev/unit/phone_room_keys.mjs
// @deckt: custom_components/hestara/scripts/filter-overlay.js#setConfig custom_components/hestara/scripts/hestara-core.js#hestaraRoomKey,hestaraNavRooms custom_components/hestara/scripts/local/04-navigation.js#hestaraRoomArea,hestaraRoomFloors
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, ROOT), 'utf8');
const cut = (src, from, to, what) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, what + ' found');
  return src.slice(a, b);
};

const core = read('custom_components/hestara/scripts/hestara-core.js');
const win = {};
new Function('window', cut(core, '  var plainKey = function', '  window.hestaraPhoneRoom = {', 'hestaraRoomKey'))(win);

const overlay = read('custom_components/hestara/scripts/filter-overlay.js');
const body = cut(overlay, '    setConfig(config) {\n', "      if (config.filter_category === 'room_scenes'", 'overlay setConfig').replace('    setConfig(config) {\n', '');
const overlayKey = (room) => new Function('config', body + '\nreturn config.filter_category;')({ room });

const panel = read('custom_components/hestara/panel/hestara-panel.js');
const roomKeyOf = new Function(cut(panel, 'const roomKeyOf = (name) =>', '\n\nconst dropPlaceholders', 'roomKeyOf') + '\nreturn roomKeyOf;')();

const header = JSON.parse(read('dashboards/hestara/button_card_templates.json')).hestara_mobile_header.tap_action;
const headerRun = (k, name) => new Function('variables', header[k].trim().replace(/^\[\[\[/, '').replace(/\]\]\]$/, '')).call({ _config: { name } }, {});

const OTHER = ['Кухня', 'Ванная комната', 'Спальня 1', 'Спальня 2', 'Κουζίνα', 'מטבח', 'مطبخ', '日本', '台所', '부엌', 'ห้องครัว'];
const LATIN = { 'Küche': 'room_kche', 'Living Room': 'room_livingroom', 'Büro – oben': 'room_brooben', 'Cuisine d’été': 'room_cuisinedt', 'Łazienka': 'room_azienka', 'Bad 2 🛁': 'room_bad2' };
const ALL = OTHER.concat(Object.keys(LATIN));

const py = JSON.parse(execFileSync('python3', ['-c', `
import importlib.util, json, sys
s = importlib.util.spec_from_file_location('pb', 'custom_components/hestara/phone_badges.py')
m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
print(json.dumps([m.room_key_of(n) for n in json.loads(sys.argv[1])]))`, JSON.stringify(ALL)], { cwd: ROOT, encoding: 'utf8' }));

ALL.forEach((n, i) => {
  const k = win.hestaraRoomKey(n);
  assert.equal(overlayKey(n), k, 'room page: ' + n);
  assert.equal(roomKeyOf(n), k, 'Studio: ' + n);
  assert.equal(py[i], k, 'server: ' + n);
});
assert.equal(new Set(OTHER.map((n) => win.hestaraRoomKey(n))).size, OTHER.length, 'one key per room');
OTHER.forEach((n) => {
  assert.match(win.hestaraRoomKey(n), /^room_[a-z0-9]+$/, n);
  assert.equal(headerRun('action', n), 'fire-dom-event', 'header can be tapped: ' + n);
  assert.equal(headerRun('hestara_filter', n), win.hestaraRoomKey(n), 'header opens its room: ' + n);
});
Object.entries(LATIN).forEach(([n, k]) => assert.equal(win.hestaraRoomKey(n), k, 'unchanged: ' + n));

// A nav saved by an older Studio: bare keys are repaired, own keys and Latin rooms stay as they are.
const nav = win.hestaraNavRooms([{ key: 'room_', name: 'Кухня', icon: 'a' }, { key: 'room_2', name: 'Спальня 2' }, { key: 'room_kueche', name: 'Кухня' }, { key: 'room_kche', name: 'Küche' }]);
assert.deepEqual(nav.map((r) => r.key), [win.hestaraRoomKey('Кухня'), win.hestaraRoomKey('Спальня 2'), 'room_kueche', 'room_kche']);
assert.equal(nav[0].icon, 'a');
assert.deepEqual(win.hestaraNavRooms(undefined), []);

// Floors: a Cyrillic room finds its HA area.
new Function('window', cut(read('custom_components/hestara/scripts/local/04-navigation.js'), '// hestara-room-floors:start', '// hestara-room-floors:end', 'room floors'))(win);
const hass = { areas: { a1: { name: 'Кухня' }, a2: { name: 'Ванная комната' } } };
assert.equal(win.hestaraRoomArea(hass, ['Ванная комната']), 'a2');
assert.equal(win.hestaraRoomArea(hass, ['Гараж']), null);
console.log('phone_room_keys: ok');
