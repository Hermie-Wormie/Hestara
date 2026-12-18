// Seit 1.6.1 nur noch Hestara-Designs: „Hestara“, „Hestara Nebel“ und „Hestara Glas“ (Hemma 1/2 entfernt, ihre Nutzer → Hestara Glas).  node dev/unit/designs_nur_hestara.mjs
// Auswahl im Assistenten und im Studio, Umstellung alter Namen im Browser, keine verwaisten Vorschaubilder.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const cc = new URL('../../custom_components/hestara/', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, cc), 'utf8');
const src = read('panel/hestara-panel.js');
const from = src.indexOf('const HESTARA_THEME = ');
const to = src.indexOf('const isHestaraTheme = ', from);
assert.ok(from > 0 && to > from);
const { HESTARA_THEMES, THEME_RENAMED } = new Function(src.slice(from, to) + '\nreturn { HESTARA_THEMES, THEME_RENAMED };')();

assert.deepEqual(HESTARA_THEMES.map((x) => x.name), ['Hestara', 'Hestara Nebel', 'Hestara Glas', 'Hestara Salbei', 'Hestara Marine', 'Hestara Dämmerung', 'Hestara Farbe'],
  'Hestara, Nebel, Glas and the four colour designs on offer');
// Hinweis nach der Umstellung: hestara-core.js liest die Benutzerdaten von theme.py, ein Text je Hemma-Look
const coreTxt = fs.readFileSync(new URL('scripts/hestara-core.js', cc), 'utf8');
assert.ok(/hestara_theme_notice/.test(coreTxt) && /THEME_NOTICE_KEY = "hestara_theme_notice"/.test(read('theme.py')), 'Hinweis-Schlüssel in theme.py und hestara-core.js gleich');
for (const k of ["'Hemma 2':", "'Hemma 1':", "'Hemma':"]) assert.ok(coreTxt.includes(k), 'Hinweistext für ' + k);
// Hemma 1/2 (auch Altnamen und Hemmas „Hemma“) waren Glas-Looks → Hestara Glas; „Hestara Weich“ → Hestara
for (const old of ['Hemma 2', 'Hemma 1', 'Hestara Standard', 'Hestara Glass', 'Hemma']) {
  assert.equal(THEME_RENAMED[old], 'Hestara Glas', old + ' → Hestara Glas');
}
assert.equal(THEME_RENAMED['Hestara Weich'], 'Hestara', 'Hestara Weich → Hestara');
// Bilder der Auswahl gibt es, die der alten Designs nicht mehr
for (const x of HESTARA_THEMES) for (const u of Object.values(x.shot)) {
  assert.ok(fs.existsSync(new URL('assets/themes/' + u.split('/').pop(), cc)), 'Vorschau fehlt: ' + u);
}
const imgs = fs.readdirSync(new URL('assets/themes/', cc));
assert.ok(!imgs.some((f) => /^(hemma|glass|perf-glass)-/.test(f)), 'keine Hemma-Vorschaubilder mehr');
assert.ok(!/perf-glass|"glass"|look-glass|Hemma 1 \(Legacy\)|Hemma 2 \(Legacy\)/.test(src + read('panel/hestara-panel-addons.js')),
  'kein Glas-/Legacy-Zweig in der Design-Wahl');
// Browser (scripts/hestara-theme.js): alte Namen zeigen das heutige Design, Hemmas „Hemma“ nur, solange HA es nicht mehr hat;
// die Zuordnung ist dieselbe wie in theme.py und im Studio.
const ctTxt = read('scripts/hestara-theme.js');
const ctRen = new Function('return ' + ctTxt.slice(ctTxt.indexOf('var RENAMED = ') + 14, ctTxt.indexOf('};', ctTxt.indexOf('var RENAMED = ')) + 1))();
assert.deepEqual(ctRen, THEME_RENAMED, 'hestara-theme.js kennt dieselben alten Namen wie das Studio');
assert.ok(/n === 'Hemma' && realTheme\(h, n\)/.test(ctTxt), 'Hemmas eigenes Theme bleibt, solange HA es hat');
const pyRen = read('theme.py');
for (const [o, n] of Object.entries(THEME_RENAMED)) {
  if (o === 'Hemma') assert.ok(/THEME_RENAMED_IF_GONE = \{"Hemma": THEME_GLAS\}/.test(pyRen), 'theme.py: Hemma nur ohne Hemma');
  else assert.ok(new RegExp('"' + o + '": (THEME_GLAS|"' + n + '")').test(pyRen), 'theme.py kennt ' + o);
}
// Integration meldet nur theme_*.yaml an, kein Glas-Theme mehr
assert.ok(!fs.existsSync(new URL('theme_glass.yaml', cc)), 'theme_glass.yaml entfernt');
assert.ok(/^Hestara Basis:/m.test(read('theme.yaml')), 'theme.yaml = Grundwerte, kein Design');
// Hestara Glas: Hestara mit Milchglas – baut auf Hestara auf (soft-Zweig geerbt), schaltet ihn nicht ab
const glas = read('theme_glas.yaml');
const glasCode = glas.replace(/#.*$/gm, '');
assert.ok(/^Hestara Glas:/m.test(glas), 'theme_glas.yaml meldet „Hestara Glas“ an');
assert.ok(/^\s+hestara-theme-base:\s*Hestara\s*$/m.test(glasCode), 'Hestara Glas baut auf Hestara auf');
assert.ok(!/hestara-popup-layout/.test(glasCode), 'Hestara Glas behält hestara-popup-layout: soft von Hestara');
assert.ok(/ha-card-backdrop-filter:\s*blur\(/.test(glasCode), 'Hestara Glas setzt Milchglas (backdrop-filter)');
// Leistungsmodus: hestara-core.js ersetzt halbtransparente Glas-Flächen nur über Ersatzwerte des Themes
// (MORE). Hestara Glas bringt jeden davon hell und dunkel mit; Hestara/Nebel setzen keinen (bleiben gleich).
const core = fs.readFileSync(new URL('scripts/hestara-core.js', cc), 'utf8');
const more = [...core.slice(core.indexOf('var MORE = ['), core.indexOf('function css()')).matchAll(/'(--hestara-perf-[a-z-]+)'/g)].map((m) => m[1].slice(2));
assert.ok(more.length >= 5, 'Perf-Ersatzliste MORE gefunden');
const modeOf = (txt, m) => { const i = txt.indexOf('\n    ' + m + ':'); const j = txt.indexOf('\n    ' + (m === 'light' ? 'dark' : 'zzz') + ':', i + 1); return txt.slice(i, j > i ? j : undefined); };
for (const v of new Set(more)) for (const m of ['light', 'dark']) {
  assert.ok(new RegExp('^\\s+' + v + ':', 'm').test(modeOf(glasCode, m)), 'Hestara Glas ' + m + ': ' + v + ' fehlt');
}
for (const f of ['theme_weich.yaml', 'theme_nebel.yaml']) for (const v of new Set(more)) {
  assert.ok(!new RegExp('^\\s+' + v + ':', 'm').test(read(f)), f + ' darf ' + v + ' nicht setzen (Hestara/Nebel unverändert)');
}
// Studio-Vorschau: Milchglas nur über --hestara-studio-*; Hestara/Nebel setzen keinen davon (Vorschau unverändert),
// jeder Blur dort hat Rückfall none, und der Leistungsmodus (.perf) schaltet ihn ab.
const panelSrc = src;
assert.ok(/backdrop-filter:var\(--hestara-studio-glass-backdrop, none\)/.test(panelSrc), 'Vorschau-Blur mit Rückfall none');
assert.ok(/\.card\.map\.soft\.perf/.test(panelSrc) && /classList\.toggle\("perf", perfLook\(\)\)/.test(panelSrc), 'Vorschau kennt den Leistungsmodus');
for (const f of ['theme_weich.yaml', 'theme_nebel.yaml']) assert.ok(!/^\s+hestara-studio-(glass|perf)-/m.test(read(f)), f + ' setzt keine Glas-Vorschau-Werte');
assert.ok(/^\s+hestara-studio-glass-backdrop:\s*blur\(/m.test(glasCode), 'Hestara Glas setzt den Vorschau-Blur');
console.log('ok designs_nur_hestara');
