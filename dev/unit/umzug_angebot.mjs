// Umzug Hemma → Hestara: nach einem erfolgreichen Umzug kein erneutes Angebot.
//   node dev/unit/umzug_angebot.mjs
// Entscheidung 03.10.2026: Nach dem ersten Umzug bot das Studio beim nächsten Öffnen sofort die
// übrigen Hemma-Dashboards an. Jetzt Ruhe, solange ein umgezogenes Hestara-Dashboard existiert
// (erreichbar bleibt alles über ⋯ → Einrichtungsassistent).
import fs from 'node:fs';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.customElements = { whenDefined: () => new Promise(() => {}), get: () => null };
const src = fs.readFileSync(new URL('../../custom_components/hestara/panel/hestara-panel-umzug.js', import.meta.url), 'utf8')
  .replace('new URL("./hemma-originals.json", import.meta.url).href', '"x"');
new Function(src)();
const { movedAny } = window.hestaraUmzug;
const hass = (paths) => ({ callWS: async () => paths.map((url_path) => ({ url_path })) });

assert.equal(await movedAny(hass(['hemma-zuhause']), []), false, 'nichts umgezogen → anbieten');
assert.equal(await movedAny(hass(['hemma-zuhause', 'hestara-mein-zuhause']), [{ src: 'hemma-zuhause', target: 'hestara-mein-zuhause' }]), true,
  'umgezogen, Ziel da → kein Angebot');
assert.equal(await movedAny(hass(['hemma-zuhause']), [{ src: 'hemma-zuhause', target: 'hestara-mein-zuhause' }]), false,
  'Ziel gelöscht → wieder anbieten');
assert.equal(await movedAny({ callWS: async () => { throw new Error('x'); } }, [{ src: 'a', target: 'b' }]), false, 'Fehler → wie bisher');
console.log('ok umzug_angebot');

// V17 (newcomer round, 14.11.2026): "Start from Scratch" in the setup over a found Hemma dashboard counts like
// "Later" – a week without the full-screen move offer on the next visit.
assert.equal(typeof window.hestaraUmzugSnooze, 'function', 'snooze reachable for the setup');
window.hestaraUmzugSnooze();
assert.ok(Date.now() - Number(store.get('hestara.umzug.snooze')) < 5000, 'snooze stored');
{
  const panel = fs.readFileSync(new URL('../../custom_components/hestara/panel/hestara-panel.js', import.meta.url), 'utf8');
  const i = panel.indexOf('_setupFoundStep(f, pickIn, back) {');
  const body = panel.slice(i, panel.indexOf('\n  }\n', i));
  const go = body.slice(body.indexOf('this._flowButton(s.acts, "Continue"'));
  assert.ok(/if \(moves\.length && window\.hestaraUmzugSnooze\) window\.hestaraUmzugSnooze\(\);\s*this\._createForm\(/.test(go),
    'Start from Scratch snoozes the move offer before the room form');
}
console.log('ok umzug_angebot: Start from Scratch = Later');

// A Casora dashboard looks like a renamed Hemma copy ("casora_room"). It is not moved by the Hemma importer but copied
// by "Move from Casora" (casora_move.py), which also brings settings, photos and the untouched templates along.
{
  const room = (p) => ({ views: [{ cards: [{ type: 'custom:button-card', template: [p + '_room'] }] }], button_card_templates: { [p + '_room']: {} } });
  const boards = { 'casora-home': room('casora'), 'zuhaus-home': room('zuhaus'), 'hemma-home': room('hemma') };
  window.hestaraPrefixOf = (cfg) => Object.keys(cfg.button_card_templates)[0].split('_')[0];
  const h = { callWS: async (m) => (m.type === 'lovelace/dashboards/list' ? Object.keys(boards).map((url_path) => ({ url_path, mode: 'storage' }))
    : m.type === 'lovelace/config' ? boards[m.url_path] : { settings: {} }) };
  const found = (await window.hestaraUmzug.candidates({ _hass: h }, { includeDone: true })).map((c) => c.url_path);
  assert.deepEqual(new Set(found), new Set(['hemma-home', 'zuhaus-home']), 'Casora dashboards are left to their own move');
}
console.log('ok umzug_angebot: Casora is not offered as Hemma');
