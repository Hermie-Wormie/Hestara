// Studio → Settings → Updates & setup → "Move from Casora": what the question and the result say for an answer of
// hestara/casora/status and /copy, and that every sentence exists in all Studio languages.
//   node dev/unit/casora_move_studio.mjs
// @deckt: custom_components/hestara/panel/hestara-panel-settings.js#casoraRows,casoraSteps
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../custom_components/hestara/' + p, import.meta.url), 'utf8');
const src = read('panel/hestara-panel-settings.js');
const used = new Set();

// The two Studio files as the browser loads them, with just enough around them.
let Panel = null;
globalThis.window = globalThis;
globalThis.HTMLElement = class {};
globalThis.document = { querySelector: () => null, addEventListener: () => null };
globalThis.customElements = { define: (name, c) => { if (name === 'hestara-panel') Panel = c; }, get: () => null, whenDefined: () => new Promise(() => {}) };
globalThis.hestaraI18n = { t: (s) => { used.add(s); return s; } };
for (const f of ['hestara-panel-settings.js', 'hestara-panel.js']) await import(new URL('../../custom_components/hestara/panel/' + f, import.meta.url));
const { rows: casoraRows, steps: casoraSteps } = window.hestaraCasora;

const full = {
  present: true, version: '26.12.35', running: true,
  dashboards: [
    { url_path: 'casora-home', title: 'Casora', target: 'hestara-home', new_title: 'Hestara', mobile: 'casora-home-mobile', copied_to: null },
    { url_path: 'wall', title: 'Wall', target: 'hestara-wall-2', new_title: 'Wall (Hestara)', mobile: null, copied_to: 'hestara-wall' }],
  yaml: ['Old one'],
  settings: { taken: ['ai', 'fuel', 'home', 'push'], kept: ['home'] }, theme: { name: 'Hestara Glas', taken: true },
  files: { photos: 3, fonts: 1, icons: 2, other: 0, stays: ['cam/door.jpg'] },
  mentions: [{ kind: 'automation', name: 'Door still' }, { kind: 'file', name: 'packages/heat.yaml' }], twice: ['ai', 'push'],
};
const rows = casoraRows(full);
const by = (id) => rows.filter((r) => r.id === id);
assert.deepEqual(by('dashboard').map((r) => [r.url, r.on]), [['casora-home', true], ['wall', false]], 'already copied ones are not ticked again');
assert.equal(by('dashboard')[0].sub, 'New dashboard: Hestara (/hestara-home) · with phone layout');
assert.match(by('dashboard')[1].sub, /Already copied: \/hestara-wall$/m);
assert.ok(by('settings')[0].on, 'settings ticked');
assert.match(by('settings')[0].sub, /Design: Hestara Glas/);
assert.match(by('settings')[0].sub, /Already set in Hestara and kept: Home and devices/);
assert.equal(by('files')[0].sub, 'Photos: 3 · Icons: 2 · Fonts: 1\nNothing is overwritten.');
assert.ok(by('twice').length && by('yaml').length && by('stays').length, 'hints');
assert.match(by('mentions')[0].sub, /Door still\npackages\/heat\.yaml/);

assert.match(casoraRows({ ...full, theme: { name: 'Hestara Glas', taken: false } }).find((r) => r.id === 'settings').sub,
  /Already set in Hestara and kept: Home and devices, Design$/, 'a design chosen in Hestara stays, and the question says so');

// Nothing but one dashboard: no empty lines, nothing to tick for settings.
const bare = casoraRows({ present: true, dashboards: [{ ...full.dashboards[0], mobile: null }], yaml: [], settings: { taken: [], kept: [] }, theme: null,
  files: { photos: 0, fonts: 0, icons: 0, other: 0, stays: [] }, mentions: [], twice: [] });
assert.deepEqual(bare.map((r) => r.id), ['dashboard']);

// Result: every step in words, errors with their reason.
const ok = casoraSteps({ ok: true, backup: 'hestara_sicherungen/casora_x.zip', steps: [
  { step: 'backup', ok: true, path: 'hestara_sicherungen/casora_x.zip' },
  { step: 'files', ok: true, photos: 3, fonts: 0, icons: 0, other: 1, stays: [], failed: [], renamed: ['kueche-casora'] },
  { step: 'settings', ok: true, areas: ['home'], helpers: 1 }, { step: 'theme', ok: true, name: 'Hestara Glas' },
  { step: 'dashboards', ok: true, made: [{ url_path: 'hestara-home', title: 'Hestara' }], failed: [] }] });
assert.deepEqual(ok.map((r) => r.tone), ['ok', 'ok', 'ok', 'ok', 'ok']);
assert.match(ok[1].sub, /Saved under a new name, the old one was taken: kueche-casora/);
assert.equal(ok[4].sub, 'Hestara (/hestara-home)');
const bad = casoraSteps({ ok: false, steps: [{ step: 'backup', ok: false, error: 'disk full' }] });
assert.equal(bad[0].title, 'Backup failed – nothing was changed');
assert.equal(bad[0].sub, 'disk full');
const some = casoraSteps({ ok: false, steps: [{ step: 'files', ok: false, photos: 0, fonts: 0, icons: 0, other: 0, stays: [], renamed: [], failed: [{ file: 'a.png', error: 'x' }] },
  { step: 'settings', ok: false, error: 'E' }, { step: 'theme', ok: false, name: 'N' }, { step: 'dashboards', ok: false, made: [], failed: [{ title: 'Wall', error: 'F' }] }] });
assert.deepEqual(some.map((r) => r.title), ['Some files were not copied', 'Settings not copied', 'Design not copied', 'Some dashboards were not copied']);
assert.match(some[3].sub, /Wall: F/);

// Unsaved settings in the Studio would overwrite the copied ones: first saved or discarded, afterwards the page loads anew.
const run = src.match(/P\._hestaraCasoraCopy = [\s\S]*?\n    };\n/)[0];
assert.ok(run.indexOf('_csOwnDirty()') > 0 && run.indexOf('_csOwnDirty()') < run.indexOf('hestara/casora/copy'), 'asks about unsaved settings first');
assert.match(run, /location\.reload\(\)/);

// A new installation meets Casora in the setup assistant: found there, offered as the first card, and copied the same way.
const panel = read('panel/hestara-panel.js');
const method = (head) => { const i = panel.indexOf('\n  ' + head); assert.ok(i > 0, head); return panel.slice(i, panel.indexOf('\n  }\n', i) + 4); };
{
  const p = Object.assign(Object.create(Panel.prototype), { _loadStoragePaths: async () => {}, _yamlHestara: async () => [], _homes: () => [], _hestaraMoveCandidates: async () => [] });
  p._csCasoraLoad = async () => full;
  assert.equal((await p._setupExisting()).casora, full, 'found');
  p._csCasoraLoad = async () => ({ present: true, dashboards: [] });
  assert.equal((await p._setupExisting()).casora, null, 'without dashboards there is nothing to start with');
  p._csCasoraLoad = async () => ({ present: false });
  assert.equal((await p._setupExisting()).casora, null);
  p._csCasoraLoad = undefined;
  assert.equal((await p._setupExisting()).casora, null, 'older or missing settings page');
}
// Right after the welcome, before a look is chosen: otherwise the look would count as Hestara's own design and
// Casora's would stay behind. Everything but Casora goes on as before, with the pick kept.
{
  const calls = [];
  const start = (f) => Object.assign(Object.create(Panel.prototype), { _setupExisting: async () => f, _flowMode: 'x', _flowTok: 1, _firstRun: async (x) => calls.push(['assistant', await x]),
    _setupFoundStep: (x, pick) => calls.push(['found', x]), _createForm: () => calls.push(['rooms']) });
  const none = { moves: [], yaml: [], broken: [], casora: null };
  await start({ ...none, casora: full })._afterWelcome();
  await start({ ...none, yaml: [{}] })._afterWelcome();
  await start(none)._afterWelcome();
  assert.deepEqual(calls.map((c) => c[0]), ['found', 'assistant', 'rooms']);
  assert.ok(calls[0][1].early, 'the step knows that no look was chosen yet');
}
const step = method('_setupFoundStep(f, pickIn, back) {');
assert.match(step, /card\("casora", "Move from Casora"/);
assert.match(step, /pick === "casora"\) return this\._hestaraCasoraCopy\(\)/);
assert.match(step, /if \(f\.early\) return this\._firstRun\(Promise\.resolve\(\{ \.\.\.f, casora: null, early: false, pick \}\)\)/, 'not Casora: look, font, effects first');

for (const m of (run + src.match(/P\._csCasoraGroup = [\s\S]*?\n    };\n/)[0]).matchAll(/\bt\("((?:[^"\\]|\\.)*)"\)/g)) used.add(JSON.parse(`"${m[1]}"`));
for (const m of src.matchAll(/\{ k: "casora"[^}]*?title: "([^"]+)"[^}]*?plain: "([^"]+)"/g)) { used.add(m[1]); used.add(m[2]); }
assert.ok(used.size > 30, 'texts collected: ' + used.size);
for (const lang of ['de', 'es', 'fr', 'it', 'nb', 'nl', 'pl', 'pt', 'sk']) {
  const exact = JSON.parse(read(`translations/panel/${lang}.json`)).exact;
  const missing = [...used].filter((s) => !exact[s]);
  assert.deepEqual(missing, [], lang + ': texts without a translation');
}
console.log('ok casora_move_studio');
