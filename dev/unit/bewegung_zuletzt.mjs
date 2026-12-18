// Hemma round #10: a motion sensor with nothing detected says since when („Zuletzt vor 11 Std.“), with the bell's
// relative time, on the tile, the security badges and the phone chip. Detected stays „Erkannt“.
//   node dev/unit/bewegung_zuletzt.mjs
// @deckt: custom_components/hestara/scripts/local/18-ziele.js custom_components/hestara/scripts/hestara-core.js#hestaraMotionLast,hestaraMotionWord,hestaraMotionHtml,hestaraAgo dashboards/hestara/button_card_templates.json#hestara_motion,hestara_badge_security,hestara_badge_contact_group,hestara_mobile_sensor_chips
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root = new URL('../../', import.meta.url);
const core = fs.readFileSync(new URL('custom_components/hestara/scripts/hestara-core.js', root), 'utf8');
const agoSrc = core.match(/\n  function ago\(ms\) \{[\s\S]*?\n  \}\n/);
assert.ok(agoSrc, 'the bell\'s ago() found');
const a = core.indexOf('  // Motion (Hemma round #10)');
const b = core.indexOf('  // <hestara-ago data-since');
assert.ok(a > 0 && b > a, 'motion helpers found');

const H = 3600e3;
const NOW = Date.parse('2026-11-13T15:00:00Z');
const realNow = Date.now;
Date.now = () => NOW;
const window = { hestaraEsc: (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) };
new Function('window', agoSrc[0] + 'window.hestaraAgo = ago;\n' + core.slice(a, b))(window);
// hestaraSinceMs filters HA's start; here every time is a real change.
window.hestaraSinceMs = (x) => Date.parse(x.last_changed);

const iso = (ms) => new Date(ms).toISOString();
const M = 'binary_sensor.flur_bewegung', M2 = 'binary_sensor.flur_bewegung_2';

// Relative time: the bell's words, nothing new.
assert.equal(window.hestaraAgo(NOW - 20e3), 'gerade eben');
assert.equal(window.hestaraAgo(NOW - 5 * 60e3), 'vor 5 Min.');
assert.equal(window.hestaraAgo(NOW - 11 * H), 'vor 11 Std.');

const last = (st, ids = [M]) => window.hestaraMotionLast(ids, st, null);
let st = { [M]: { state: 'off', last_changed: iso(NOW - 11 * H) } };
assert.equal(window.hestaraMotionWord(last(st)), 'Zuletzt vor 11 Std.', 'off: since when');
assert.equal(window.hestaraMotionWord(last({ [M]: { state: 'on', last_changed: iso(NOW - 60e3) } })), 'Erkannt', 'on: Erkannt');
assert.equal(window.hestaraMotionWord(last({ [M]: { state: 'unavailable', last_changed: iso(NOW) } })), 'Nicht verfügbar');
assert.equal(window.hestaraMotionWord(last({})), 'Nicht verfügbar', 'sensor gone');
// No real change known (HA's start): the caller's idle word.
window.hestaraSinceMs = () => null;
assert.equal(window.hestaraMotionWord(last(st), 'Frei'), 'Frei', 'only HA start: idle word');
window.hestaraSinceMs = (x) => Date.parse(x.last_changed);
// Several sensors: the newest end of a detection counts; any on = detected.
const two = { [M]: { state: 'off', last_changed: iso(NOW - 11 * H) }, [M2]: { state: 'off', last_changed: iso(NOW - 7 * 60e3) } };
assert.equal(window.hestaraMotionWord(last(two, [M, M2])), 'Zuletzt vor 7 Min.');
assert.equal(window.hestaraMotionWord(last({ ...two, [M2]: { state: 'on', last_changed: iso(NOW) } }, [M, M2])), 'Erkannt');
// HTML: a hestara-ago that ticks on its own, the text already inside.
const html = window.hestaraMotionHtml(last(st));
assert.match(html, /^<hestara-ago data-since="\d+" data-pre="Zuletzt">Zuletzt vor 11 Std\.<\/hestara-ago>$/);
assert.equal(window.hestaraMotionHtml(last({ [M]: { state: 'on' } })), 'Erkannt', 'detected: plain text');
// Phone (owner 13.11.2026): the chip only „vor 11 Std.“, a tile both forms – hestara-statefit shows the short one when narrow.
assert.match(window.hestaraMotionHtml(last(st), 'Frei', { short: true }), /^<hestara-ago data-since="\d+">vor 11 Std\.<\/hestara-ago>$/);
const fit = window.hestaraMotionHtml(last(st), 'Frei', { fit: true });
assert.match(fit, /^<hestara-statefit [^>]+><span class="sf-f"><hestara-ago [^>]*data-pre="Zuletzt">Zuletzt vor 11 Std\.<\/hestara-ago><\/span><span class="sf-s"[^>]*><span[^>]*><hestara-ago data-since="\d+">vor 11 Std\.<\/hestara-ago>/);

// Templates.
const tpl = JSON.parse(fs.readFileSync(new URL('dashboards/hestara/button_card_templates.json', root), 'utf8'));
const run = (t, ctx) => new Function(...Object.keys(ctx), t.trim().replace(/^\[\[\[/, '').replace(/\]\]\]$/, ''))(...Object.values(ctx));
const tile = tpl.hestara_motion.state_display;
const ctx = (states, variables, entity) => ({ states, variables, entity, hass: { states }, window });
assert.match(run(tile, ctx(st, { sensor_1: M }, st[M])), /hestara-statefit[\s\S]*Zuletzt vor 11 Std\.[\s\S]*>vor 11 Std\./, 'tile: since when, short form for narrow tiles');
assert.equal(run(tile, ctx({ [M]: { state: 'on' } }, { sensor_1: M }, null)), 'Erkannt', 'tile: detected');
assert.match(run(tile, ctx(st, {}, { entity_id: M, ...st[M] })), /Zuletzt vor 11 Std\./, 'tile without sensor list: its entity');
assert.ok(!/triggers_update/.test(JSON.stringify(tpl.hestara_motion)), 'no re-render storm: no triggers_update on the tile');
// Without the core helpers (Studio preview without modules): as before.
assert.equal(run(tile, { ...ctx(st, { sensor_1: M }, null), window: {} }), 'Frei');

for (const k of ['hestara_badge_security', 'hestara_badge_contact_group']) {
  const out = run(tpl[k].name, { ...ctx(st, {}, { entity_id: M, state: 'off', attributes: { device_class: 'motion', friendly_name: 'Flur' } }), hass: { states: st, formatEntityState: () => '' } });
  assert.match(out, /badge-sub"><hestara-ago [^>]+>Zuletzt vor 11 Std\./, k + ': since when');
  const on = run(tpl[k].name, { ...ctx({ [M]: { state: 'on' } }, {}, { entity_id: M, state: 'on', attributes: { device_class: 'motion' } }), hass: { states: {} } });
  assert.match(on, /badge-sub">Erkannt</, k + ': detected');
}

const chip = tpl.hestara_mobile_sensor_chips.custom_fields.rooms_row.card.cards.find((c) => c.icon === 'mdi:motion-sensor');
window.hestaraMotionOf = (o, S) => ({ ids: [M], entity: M, state: S[M].state });
const cst = { 'input_select.hestara_mobile_filter': { state: 'flur' }, ...st };
const chipOut = run(chip.name, ctx(cst, { room_chips: { flur: { motion_entity: M } } }, null));
assert.match(chipOut, /vor 11 Std\./, 'phone chip: since when');
assert.ok(!/Zuletzt/.test(chipOut), 'phone chip: short, without „Zuletzt“');

// Popup stage (owner 13.11.2026): the same words as the head, no entity name part („Occupancy“) and no „Seit“ beside it.
const ziele = fs.readFileSync(new URL('custom_components/hestara/scripts/local/18-ziele.js', root), 'utf8');
assert.ok(/text: moWord \|\| Z\.nowWord\(hass, id\)/.test(ziele) && /facts: moWord \? \[\] :/.test(ziele), 'motion stage speaks like the head');

Date.now = realNow;
console.log('ok – motion says since when');
