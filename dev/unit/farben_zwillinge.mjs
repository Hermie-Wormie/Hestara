// Doppelte Farben im Hestara-Look (Vergleich 06.10., #f8).  node dev/unit/farben_zwillinge.mjs
// Unter „Hestara“ und „Hestara Nebel“ sehen Bernstein, Eis und Gold aus wie Orange, Blau und Gelb – dort
// nicht mehr zur Wahl. Ein schon gespeicherter Wert bleibt sichtbar und angehakt; unter eigenen Themes alles wie bisher.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../../custom_components/hestara/panel/hestara-panel.js', import.meta.url), 'utf8');
const from = src.indexOf('const HESTARA_ACCENTS = [');
const to = src.indexOf('const colorLabel = ', from);
assert.ok(from > 0 && to > from);
const mk = new Function('HESTARA_THEME', 'getComputedStyle', 'document', 'HESTARA_FAMILY',
  src.slice(from, to) + '\nreturn { HESTARA_ACCENTS, accentsShown, accentLabel, setTheme: (t) => { ACCENT_THEME = t; } };');
let purple = '';
const P = mk('Hestara', () => ({ getPropertyValue: (n) => (n === '--hestara-color-purple' ? purple : '') }), { documentElement: {} },
  // Designs built like Hestara (hestara-panel.js HESTARA_FAMILY): Hestara and its recoloured siblings.
  ['Hestara'].concat(src.match(/const HESTARA_FAMILY = \[HESTARA_THEME, ([^\]]+)\]/)[1].split(',').map((x) => x.trim().slice(1, -1))));
const keys = (l) => l.map((a) => a.key);
const ALL = keys(P.HESTARA_ACCENTS);

P.setTheme('Hestara');
let k = keys(P.accentsShown());
assert.ok(!k.includes('amber') && !k.includes('ice') && !k.includes('gold'), 'Hestara: Zwillinge weg');
assert.ok(k.includes('orange') && k.includes('blue') && k.includes('yellow') && k.includes('violet'));
assert.equal(k.length, ALL.length - 3);
P.setTheme('Hestara Nebel');
assert.equal(keys(P.accentsShown()).length, ALL.length - 3, 'Nebel ebenso');
// Gespeichert: bleibt in der Liste
const gold = P.HESTARA_ACCENTS.find((a) => a.key === 'gold').id;
k = keys(P.accentsShown(gold));
assert.ok(k.includes('gold') && !k.includes('amber'), 'gespeicherter Zwilling bleibt wählbar');
// Eigenes Theme (auch Hemmas „Hemma“): alles wie bisher (ohne Hestara-Lila)
for (const t of ['Eigenes', 'Hemma', '']) {
  P.setTheme(t);
  assert.deepEqual(keys(P.accentsShown()), ALL.filter((x) => x !== 'violet'), 'unter ' + (t || 'ohne Theme') + ' unverändert');
}
// Name passt zur gemalten Farbe (Nutzertest 7): „Dunkelrot“, wenn das Theme purple rot färbt –
// auch unter einem fremden Theme-Namen; sonst „Lila“ (Purple) wie bisher.
const pur = P.HESTARA_ACCENTS.find((a) => a.key === 'purple');
P.setTheme('Hestara'); purple = '#A9473D';
assert.equal(P.accentLabel(pur), 'Dark red');
P.setTheme('Mein Hestara'); purple = '#A9473D';
assert.equal(P.accentLabel(pur), 'Dark red', 'eigene Kopie des Hestara-Looks');
assert.ok(keys(P.accentsShown()).includes('violet'), 'dann auch Lila (violet) zur Wahl');
P.setTheme('Eigenes'); purple = '#9333ea';
assert.equal(P.accentLabel(pur), 'Purple');
P.setTheme('Eigenes'); purple = '';
assert.equal(P.accentLabel(pur), 'Purple', 'ohne Theme-Wert: Rückfallfarbe ist lila');
console.log('ok farben_zwillinge');
