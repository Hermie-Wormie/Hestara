// Errors of the server in the Studio: "AI didn't work: <message>" is translated as a whole in every Studio language
// (prefix and message), and the dashboard translates the messages of the AI features and of the fuel prices.
//   node dev/unit/studio_server_errors.mjs
// @deckt: custom_components/hestara/panel/hestara-panel-i18n.js
import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { phrases } from './lib/i18n_phrases.mjs';

const CC = '../../custom_components/hestara/';
const read = (p) => fs.readFileSync(new URL(CC + p, import.meta.url), 'utf8');

// The Studio's own translator, with one language table at a time.
const MESSAGES = ["The AI didn't return valid changes.", "The AI didn't return a valid card.", "The AI didn't return a valid plan.",
  "The AI's changes don't fit the template.", 'No AI that is capable enough is set up.', 'Hestara is not set up'];
for (const lang of ['de', 'es', 'fr', 'it', 'nb', 'nl', 'pl', 'pt', 'sk']) {
  const table = JSON.parse(read(`panel/i18n/${lang}.json`));
  const lookup = (key) => {
    if (table.exact[key]) return table.exact[key];
    for (const [re, rep] of table.patterns) {
      const m = key.match(new RegExp(re));
      if (m) return rep.replace(/\{(\d+)\}/g, (_, i) => table.exact[m[+i]] || m[+i] || '');
    }
    return null;
  };
  for (const msg of MESSAGES) {
    const out = lookup("AI didn't work: " + msg);
    assert.ok(out && !out.includes(msg), `${lang}: "${msg}" translated after the prefix (${out})`);
  }
}

// The Studio hands prefix and message to the translator together; on its own the message would stay English.
for (const f of ['basis', 'kachelart', 'popups']) {
  const src = read(`panel/hestara-panel-${f}.js`);
  assert.ok(!/\bt[r]?\("AI didn't work: "\)/.test(src), `${f}: message is translated with its prefix`);
  assert.ok(/\bt[r]?\("AI didn't work: " \+/.test(src), `${f}: shows why the AI didn't work`);
}

// Dashboard: whole sentences as the tiles and popups build them.
const win = { __hestaraI18nPhrases: phrases() };
const doc = { querySelector: (q) => (q === 'home-assistant' ? { hass: { locale: { language: 'en' } } } : null), addEventListener() {} };
try {
  vm.runInNewContext(read('scripts/hestara-i18n.js'), { window: win, document: doc, console, setTimeout, clearTimeout,
    customElements: { whenDefined: () => new Promise(() => {}), get: () => null }, MutationObserver: class { observe() {} } });
} catch (e) { /* no DOM here */ }
const EXPECT = [
  ['Keine Antwort der KI', 'No answer from the AI'],
  ['Keine Einkaufsliste gefunden', 'No shopping list found'],
  ['Tankerkönig antwortet gerade nicht: Schlüssel abgelehnt', "Tankerkönig isn't answering right now: Key rejected"],
  ['Tankerkönig antwortet gerade nicht: Unerwartete Antwort', "Tankerkönig isn't answering right now: Unexpected answer"],
  ['Tankerkönig antwortet gerade nicht: Verbindung fehlgeschlagen (ClientError)', "Tankerkönig isn't answering right now: Connection failed (ClientError)"],
];
for (const [de, en] of EXPECT) assert.equal(win.hestaraTr(de), en);
// The recipe popup joins its own words and the server's message: the message is translated too.
assert.match(read('scripts/local/22-halten.js'), /T\('Hat nicht geklappt'\) \+ \(e && e\.message \? ': ' \+ T\(e\.message\)/);
console.log('ok studio_server_errors');
