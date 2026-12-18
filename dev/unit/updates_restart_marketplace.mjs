// HA 2026.11 Marketplace (HACS built into HA): an install that waits for a restart has no text in
// release_summary any more (HACS: "Restart of Home Assistant required"), only a repair issue
// restart_required_<GitHub id>_<ref>. Hestara's backend turns those into update entity ids
// (hestara/updates/restarts, updates.py); the one restart rule (hestaraNeedsRestart) reads them.
// Without a browser: the rule and the watcher from hestara-core.js, the popup rules from 03-popups.js
// and the popup template. HACS on HA 2026.10 (text in release_summary) must keep working.
//   node dev/unit/updates_restart_marketplace.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const core = fs.readFileSync(new URL('../../custom_components/hestara/scripts/hestara-core.js', import.meta.url), 'utf8');
const fn = core.match(/window\.hestaraNeedsRestart = function \(e\) \{[\s\S]*?\n {2}\};/);
assert.ok(fn, 'hestaraNeedsRestart found in hestara-core.js');
new Function(fn[0])();
const R = window.hestaraNeedsRestart;

const HACS_TEXT = "<ha-alert alert-type='error'>Restart of Home Assistant required</ha-alert>";
// What the Marketplace's update entity shows right after installing: off, installed == latest, no summary.
const mp = (id, a) => ({ entity_id: id, state: 'off',
  attributes: { friendly_name: id, installed_version: 'v1.1.0', latest_version: 'v1.1.0', release_summary: null,
    supported_features: 23, in_progress: false, ...a } });

// ── The rule ──
window._hestaraRestartIds = undefined;
assert.equal(R(mp('update.hestara_update')), false, 'no issue known: installed and done');
window._hestaraRestartIds = { 'update.hestara_update': true };
assert.equal(R(mp('update.hestara_update')), true, 'Marketplace: repair issue → restart owed');
assert.equal(R(mp('update.other')), false, 'only the entity the issue names');
assert.equal(R({ ...mp('update.hestara_update'), state: 'on' }), false, 'still pending is not a restart');
assert.equal(R(mp('update.hestara_update', { installed_version: 'v1.0.0' })), false, 'installed != latest');
assert.equal(R(mp('update.hestara_update', {})), true);
// HACS (HA 2026.10): the text alone still counts, with or without the list.
window._hestaraRestartIds = {};
assert.equal(R(mp('update.hacs_repo', { release_summary: HACS_TEXT })), true, 'HACS text still counts');
window._hestaraRestartIds = undefined;
assert.equal(R(mp('update.hacs_repo', { release_summary: HACS_TEXT })), true, 'HACS text without the watcher');

// ── The watcher (hestara/updates/restarts subscription) ──
const w = core.match(/ {2}var _restartSub = false[\s\S]*?window\.hestaraWatchRestarts = function \(hass, onChange, retry\) \{[\s\S]*?\n {2}\};/);
assert.ok(w, 'hestaraWatchRestarts found in hestara-core.js');
new Function(w[0])();
const subs = [];
const hass = { connection: { subscribeMessage: (cb, msg, opts) => { subs.push({ cb, msg, opts }); return Promise.resolve(() => {}); } } };
const seen = [];
window.hestaraWatchRestarts(hass, (ids) => seen.push(Object.keys(ids)));
window.hestaraWatchRestarts(hass, null);
assert.equal(subs.length, 1, 'one subscription per page');
assert.deepEqual(subs[0].msg, { type: 'hestara/updates/restarts' });
subs[0].cb({ entity_ids: ['update.hestara_update', 42] });
assert.deepEqual(window._hestaraRestartIds, { 'update.hestara_update': true }, 'ids from the event, strings only');
assert.deepEqual(seen, [['update.hestara_update']], 'listener told');
assert.equal(R(mp('update.hestara_update')), true);
subs[0].cb({ entity_ids: [] });
assert.equal(R(mp('update.hestara_update')), false, 'restart done (issue gone): no longer owed');
assert.equal(subs[0].opts && subs[0].opts.resubscribe, false, 'no silent resubscribe by the library');
// HA restarts: the list is dropped at once (a restart clears the issues), on "ready" Hestara subscribes anew; while
// Hestara's command is not registered yet (unknown_command) it tries again later.
{
  const timers = [];
  const realSet = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return 0; };
  const ev = {};
  let fail = 0;
  const subs2 = [];
  const conn = {
    addEventListener: (n, fn) => { (ev[n] = ev[n] || []).push(fn); },
    subscribeMessage: (cb, msg, opts) => { subs2.push({ cb, msg, opts }); return fail-- > 0 ? Promise.reject({ code: 'unknown_command' }) : Promise.resolve(() => {}); },
  };
  const w2 = {};
  new Function('window', w[0])(w2);
  w2.hestaraWatchRestarts({ connection: conn });
  await new Promise((r) => realSet(r, 0));
  subs2[0].cb({ entity_ids: ['update.hestara_update'] });
  assert.deepEqual(w2._hestaraRestartIds, { 'update.hestara_update': true });
  ev.disconnected.forEach((fn) => fn());
  assert.deepEqual(w2._hestaraRestartIds, {}, 'disconnected: stale list dropped');
  fail = 1;
  ev.ready.forEach((fn) => fn());
  await new Promise((r) => realSet(r, 0));
  assert.equal(subs2.length, 2, 'ready: subscribed anew');
  assert.equal(timers.length, 1, 'unknown_command right after the restart: try again later');
  w2.hestaraWatchRestarts({ connection: conn });
  w2.hestaraWatchRestarts({ connection: conn });
  assert.equal(subs2.length, 2, 'state changes in between do not subscribe again (only the timer does)');
  timers[0].fn();
  await new Promise((r) => realSet(r, 0));
  assert.equal(subs2.length, 3, 'second try');
  subs2[2].cb({ entity_ids: [] });
  assert.deepEqual(w2._hestaraRestartIds, {});
  // Offline (retry timer fires while the socket is down): no subscription that would never be answered.
  ev.disconnected.forEach((fn) => fn());
  conn.connected = false;
  w2.hestaraWatchRestarts({ connection: conn });
  assert.equal(subs2.length, 3, 'nothing sent while disconnected');
  conn.connected = true;
  ev.ready.forEach((fn) => fn());
  await new Promise((r) => realSet(r, 0));
  assert.equal(subs2.length, 4, 'ready after the outage subscribes');
  // A new connection object (old one closed on purpose, no "disconnected"): subscribe on the new one.
  const subs3 = [];
  const conn2 = { addEventListener: () => {}, subscribeMessage: (cb, msg) => { subs3.push(msg); return Promise.resolve(() => {}); } };
  w2.hestaraWatchRestarts({ connection: conn2 });
  await new Promise((r) => realSet(r, 0));
  assert.equal(subs3.length, 1, 'new connection: subscribed again');
  globalThis.setTimeout = realSet;
}

// ── Popup rows: the status rule asks the same rule (not release_summary) ──
const pop = fs.readFileSync(new URL('../../custom_components/hestara/scripts/local/03-popups.js', import.meta.url), 'utf8');
const T = fs.readFileSync(new URL('../../dashboards/hestara/button_card_templates.json', import.meta.url), 'utf8');
for (const [name, src] of [['03-popups.js', pop], ['button_card_templates.json', T]]) {
  assert.ok(!/attr: 'release_summary', has: 'restart'/.test(src), name + ': no restart rule on release_summary alone');
  assert.ok(/and: \[\{ restart: true \}\]/.test(src), name + ': restart rule via hestaraNeedsRestart');
}
// The live bridge evaluates { restart: true } with hestaraNeedsRestart (hestara-core.js, data-hestara-live="act").
const atest = core.match(/var atest = function \(c\) \{[\s\S]*?\n {8}\};/);
assert.ok(atest && /if \(c\.restart\) return !!\(window\.hestaraNeedsRestart && window\.hestaraNeedsRestart\(st\)\);/.test(atest[0]),
  'act rule { restart: true } → hestaraNeedsRestart');
{
  const pick = (st, rules) => {
    // eslint-disable-next-line no-new-func
    const at = new Function('st', atest[0] + '; return atest;')(st);
    return rules.find((r) => at(r) && (r.and || []).every(at)) || null;
  };
  const rules = [{ attr: 'in_progress', text: 'busy' }, { attr: 'state', eq: 'off', and: [{ restart: true }], text: 'restart' },
    { attr: 'state', eq: 'off', text: 'installed' }];
  window._hestaraRestartIds = { 'update.hestara_update': true };
  assert.equal(pick(mp('update.hestara_update'), rules).text, 'restart', 'Marketplace row says restart');
  assert.equal(pick(mp('update.other'), rules).text, 'installed');
  window._hestaraRestartIds = {};
  assert.equal(pick(mp('update.hacs_repo', { release_summary: HACS_TEXT }), rules).text, 'restart', 'HACS row says restart');
}
console.log('ok updates_restart_marketplace');
