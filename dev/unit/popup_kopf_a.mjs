// Popup-Kopfzeile A (Hestara 1.3 „Feinschliff“): Kopf in einer Zeile – Symbol-Kachel links, Raum klein
// darüber, Titel + Statuszeile, Hauptschalter + X rechts; Schalter in Gerätefarbe; Symbol weiß bzw. dunkel nach
// Kontrast (01.11.2026); Satz-Überschriften; Tokens im Theme.
//   node dev/unit/popup_kopf_a.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const rd = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const core = rd('custom_components/hestara/scripts/hestara-core.js');
const theme = rd('custom_components/hestara/theme_weich.yaml');

// ── Hilfsfunktionen aus dem Kern (Quelltext ausschneiden) ──
const fn = (name) => {
  const a = core.indexOf('  function ' + name + '(');
  assert.ok(a > 0, name + ' fehlt');
  const b = core.indexOf('\n  }\n', a);
  return core.slice(a, b + 4);
};
const lib = new Function(fn('inkContrast') + fn('inkOn') + fn('stripRoom') + ' return { inkOn: inkOn, inkContrast: inkContrast, stripRoom: stripRoom };')();

// Symbol on a device colour (owner, 06.12.2026, replaces the contrast rule of 01.11./26.11.2026): always white.
const LIGHT = ['var(--hestara-color-yellow, #E8B04A)', 'var(--hestara-color-orange, #DE8A4E)', 'rgb(232,176,74)', 'var(--hestara-color-green, #6AAE78)'];
for (const c of LIGHT.concat(['var(--hestara-color-red, #D35A4E)', 'var(--hestara-color-blue, #5B8FC9)', 'var(--hestara-color-teal, #4E9E95)']))
  assert.equal(lib.inkOn(c), 'var(--hestara-soft-glyph, #fff)', c + ' → white');
// A see-through fill shows the plate: the off glyph stays.
assert.equal(lib.inkOn('rgba(140,115,90,0.14)'), 'var(--hestara-soft-glyph-off, rgba(58,50,43,.7))', 'see-through fill → off glyph');
// Text on the fill (a min given) and the bell's question keep the contrast rule.
for (const c of LIGHT) {
  assert.equal(lib.inkOn(c, 4.5), 'var(--hestara-soft-glyph-dark, rgba(46,34,20,.88))', c + ' → dark text');
  assert.equal(lib.inkContrast(c), 'var(--hestara-soft-glyph-dark, rgba(46,34,20,.88))', c + ' → dark by contrast');
}
assert.equal(lib.inkOn('var(--hestara-popup-accent)'), 'var(--hestara-popup-accent-ink, var(--hestara-soft-glyph, #fff))', 'popup accent: the ink of the frame');
assert.equal(lib.inkOn('var(--hestara-popup-accent)', 4.5), 'var(--hestara-popup-accent-text, var(--hestara-soft-glyph, #fff))', 'popup accent: text keeps the contrast ink of the frame');
assert.match(core, /setProperty\('--hestara-popup-accent-text', tink\)/, 'the frame sets the text ink by contrast');
assert.equal(lib.inkOn(''), null, 'ohne Fläche nichts');

// Raum steht als Etikett über dem Titel – nicht noch einmal im Titel.
assert.equal(lib.stripRoom('Licht Badezimmer', 'Badezimmer'), 'Licht');
assert.equal(lib.stripRoom('Badezimmer', 'Badezimmer'), 'Badezimmer', 'nie leer');
assert.equal(lib.stripRoom('Thermostat', 'Flur'), 'Thermostat');
assert.equal(lib.stripRoom('Spots Küche Insel', 'Küche'), 'Spots Insel');
// Detail round #38: the label a module sets (single lamp: its room) strips the title too.
assert.equal(lib.stripRoom('G9 Spot Terrasse', 'Terrasse'), 'G9 Spot');
{
  const core0 = fs.readFileSync(new URL('../../custom_components/hestara/scripts/hestara-core.js', import.meta.url), 'utf8');
  assert.ok(core0.includes("stripRoom(this._cfgTitle, room || this._cfgEyebrow || '')"), 'title stripped by the module\'s label too');
}

// ── Kopf-Aufbau im Kern ──
for (const cls of ['header-ring', 'header-eyebrow', 'header-title', 'header-status hui-line', 'header-switch'])
  assert.ok(core.includes('class="' + cls + '"'), 'Kopf-Element ' + cls);
assert.ok(/:host\(\[soft\]\) \.header-bar \{[^}]*display: grid;/.test(core), 'Kopf als Raster in einer Zeile');
// Kopfmitte (11.10.2026): Etikett/Titel/Status als ein Block, Kachel mittig dazu – keine drei festen Rasterzeilen.
assert.ok(core.includes('<div class="header-text">'), 'Textblock-Hülle im Kopf');
assert.ok(/:host\(\[soft\]\) \.header-bar \{[^}]*grid-template-rows: auto;/.test(core), 'Kopf-Raster mit einer Zeile');
assert.ok(/:host\(\[soft\]\) \.header-text \{[^}]*display: flex;[^}]*flex-direction: column;/.test(core), 'Textblock als Spalte');
assert.ok(/\n    \.header-text \{ display: contents; \}/.test(core), 'Hemma 1/2: Hülle wirkungslos');
assert.ok(/:host\(\[soft\]\) \.header-title \{[^}]*white-space: normal !important;/.test(core), 'langer Titel bricht auch gegen alte nowrap-Regeln um');
assert.ok(!/span 3/.test(core) && !/span 3/.test(rd('custom_components/hestara/scripts/local/12-tanken.js')), 'nichts hängt mehr an drei Kopfzeilen');
assert.ok(/:host\(\[soft\]\) \.header-ring \{[^}]*border-radius: var\(--hestara-ic-head-radius, 16px\)/.test(core), 'Symbol als abgerundetes Quadrat');
assert.ok(/--hestara-sw-on: var\(--hestara-popup-accent,/.test(core), 'Schalter in Gerätefarbe');
assert.ok(/header-switch\[aria-checked="true"\] \{ background: var\(--hestara-popup-accent/.test(core), 'Hauptschalter in Gerätefarbe');
assert.ok(/--hestara-h15-tt: none;/.test(core) && /--hestara-h15-fs: var\(--hestara-fs-heading, 17px\)/.test(core), 'Satz-Überschrift 17 in Popups');
assert.ok(core.includes('_hestaraHeadSwitchHooks'), 'Haken für Module (Hauptschalter)');
assert.ok(/opacity:var\(--hestara-chev-opacity, \.6\)/.test(core), 'DP-30: Pfeil .6');

// ── Tokens im Theme ──
for (const k of ['hestara-r-window: 44px', 'hestara-r-surface: 32px', 'hestara-r-row: 24px', 'hestara-r-element: 18px', 'hestara-r-small: 12px',
  'hestara-r-pill: 999px', 'hestara-fs-label: 12px', 'hestara-fs-heading: 17px', 'hestara-fs-title: 28px', 'hestara-fs-page: 34px',
  'hestara-ic-head: 56px', 'hestara-ic-row: 36px', 'hestara-press-scale: .97', 'hestara-ease-enter: cubic-bezier(.2,.8,.3,1)',
  'hestara-ease-slide: cubic-bezier(.36,0,.16,1)'])
  assert.ok(theme.includes(k), 'Token ' + k);
for (const k of ['hestara-shadow-rest', 'hestara-shadow-raised', 'hestara-shadow-float', 'hestara-soft-row-active', 'hestara-on-accent-ink'])
  assert.equal((theme.match(new RegExp('\\n\\s+' + k + ':', 'g')) || []).length, 2, k + ' hell und dunkel');

// ── Licht-Popup: Stilblock ohne verwaiste Angaben (ein abgebrochener Rumpf schaltete das Raster ab) ──
const lp = rd('custom_components/hestara/scripts/local/03-popups.js');
const z = lp.indexOf('if (window._hestaraLightSoft) return;');
const a = lp.indexOf("var CSS = '<style>'", z);
const b = lp.indexOf("+ '</style>';", a) + "+ '</style>'".length;
const css = new Function('return ' + lp.slice(a + 'var CSS = '.length, b))().replace(/^<style>|<\/style>$/g, '');
let depth = 0, sel = '';
for (const ch of css) {
  if (ch === '{') { if (depth === 0) assert.ok(!/;/.test(sel), 'verwaiste Angabe vor „' + sel.slice(-60) + '“'); depth++; sel = ''; }
  else if (ch === '}') { depth--; assert.ok(depth >= 0, 'Klammer zu viel'); sel = ''; }
  else if (depth === 0) sel += ch;
}
assert.equal(depth, 0, 'Klammern ausgeglichen');
assert.ok(!/lps-off/.test(css), '„Alles aus“-Knopf entfernt');
console.log('ok popup_kopf_a');
