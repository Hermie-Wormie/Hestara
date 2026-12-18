// Übersetzer heißt window.hestaraTr (hestara-i18n.js) – ein window.hestaraT gibt es nicht. Module, die
// `window.hestaraT ? window.hestaraT(x) : x` schrieben, zeigten Rückfragen, Hinweise und Live-Texte
// (Person, Mäher, Updates, Ziele, Kaffee) auf Englisch weiter deutsch.  node dev/unit/hestarat_regel.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('../../custom_components/hestara/', import.meta.url).pathname;
const LATER = new Set();
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.js$/.test(e.name)) files.push(p);
  }
})(root);
assert.ok(files.length > 20, 'Skripte gefunden');
const bad = [];
for (const f of files) {
  const rel = path.relative(root, f);
  if (LATER.has(rel)) continue;
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    // window.hestaraT / hestaraT( – aber nicht hestaraTr, _hestaraT (Kern-Schlüssel), hestaraTextEm …
    if (/(^|[^\w$])hestaraT(?![\w$])/.test(line)) bad.push(rel + ':' + (i + 1) + ': ' + line.trim().slice(0, 120));
  });
}
assert.deepEqual(bad, [], 'window.hestaraT gibt es nicht – window.hestaraTr nehmen:\n' + bad.join('\n'));

// Gegenprobe: die Regel greift.
assert.ok(/(^|[^\w$])hestaraT(?![\w$])/.test('var T = function (x) { return window.hestaraT ? window.hestaraT(x) : x; };'));
assert.ok(!/(^|[^\w$])hestaraT(?![\w$])/.test('window.hestaraTr(x); window._hestaraT(k, en); hestaraTextEm(t)'));
console.log('hestarat_regel: ok (' + files.length + ' Skripte)');
