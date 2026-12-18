// Private room photos (HACS review, hacs/default#12143): hestaraPhotoUrl maps names and old
// addresses (/hestara_assets/rooms, /local/hestara/rooms, /local/hemma/rooms) to the signed URLs
// from hestara/photos; demo photos stay public; reload on reconnect and on an unknown name.
//   node dev/unit/photos_signed.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
// Own small fake clock: setTimeout only collects the callbacks; advance(ms) runs the due ones in time order, so the
// test does not sleep.
// Date.now moves with it, so the code's own time checks see the same time.
const realNow = Date.now;
const realClear = globalThis.clearTimeout;
const FAKE = Symbol('fake timer');
let fakeNow = 0;
const fakeQueue = [];
globalThis.setTimeout = (fn, ms = 0, ...args) => {
  const t = { fn, args, at: fakeNow + (Number(ms) || 0), dead: false, [FAKE]: true };
  fakeQueue.push(t);
  return t;
};
globalThis.clearTimeout = (t) => (t && t[FAKE] ? (t.dead = true) : realClear(t));
Date.now = () => realNow() + fakeNow;
const advance = async (ms) => {
  const end = fakeNow + ms;
  await new Promise((r) => setImmediate(r));
  for (let due; (due = fakeQueue.filter((t) => !t.dead && t.at <= end).sort((a, b) => a.at - b.at)[0]); ) {
    fakeQueue.splice(fakeQueue.indexOf(due), 1);
    fakeNow = Math.max(fakeNow, due.at);
    due.fn(...due.args);
    await new Promise((r) => setImmediate(r));
  }
  fakeNow = end;
};

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const core = read('custom_components/hestara/scripts/hestara-core.js');
const a = core.indexOf('// hestara-photos:start');
const b = core.indexOf('// hestara-photos:end');
assert.ok(a > 0 && b > a, 'block found');

globalThis.window = globalThis;
let kicks = 0;
window.hestaraWallpaperRefresh = () => { kicks++; };
const events = [];
window.dispatchEvent = (e) => events.push(e.type);
globalThis.CustomEvent = class { constructor(t) { this.type = t; } };
new Function(core.slice(a, b))();

const SIG = (f) => `/api/hestara/photo/${f}?v=1&authSig=abc`;
let calls = 0;
let photos = { 'kueche-3fa9c2d1e0b4': SIG('kueche-3fa9c2d1e0b4.jpg'), 'kueche-3fa9c2d1e0b4-night': SIG('kueche-3fa9c2d1e0b4-night.jpg'),
  kueche: SIG('kueche.jpg') };
const listeners = {};
const hass = {
  connection: { addEventListener: (t, fn) => { listeners[t] = fn; } },
  callWS: (msg) => { calls++; assert.equal(msg.type, 'hestara/photos'); return Promise.resolve({ photos: { ...photos }, shipped: ['default'], expires_in: 43200 }); },
};
const tick = () => advance(0);

const P = window.hestaraPhotoUrl;
const stem = window.hestaraPhotoStem;

// Stems from every kind of reference.
assert.equal(stem('kueche'), 'kueche');
assert.equal(stem('kueche-night.jpg'), 'kueche-night');
assert.equal(stem('/local/hestara/rooms/kueche.jpg?v=3'), 'kueche');
assert.equal(stem('/local/hemma/rooms/kueche-night.jpg'), 'kueche-night');
assert.equal(stem('/hestara_assets/rooms/livingroom-demo.jpg'), 'livingroom-demo');
assert.equal(stem('http://ha:8123/local/hestara/rooms/k%C3%BCche.png'), 'küche');
assert.equal(stem('/api/hestara/photo/kueche.jpg?v=1&authSig=x'), 'kueche');
assert.equal(stem('/local/other/photo.jpg'), '');
assert.equal(stem('https://example.com/x.jpg'), '');
assert.equal(stem(null), '');

// Demo photos: public, no request needed.
assert.equal(P('livingroom-demo'), '/hestara_assets/rooms/livingroom-demo.jpg');
assert.equal(P('livingroom-demo-night'), '/hestara_assets/rooms/livingroom-demo-night.jpg');
assert.equal(calls, 0);
// Foreign URLs untouched, nothing for nothing.
assert.equal(P('/local/other/photo.jpg'), '/local/other/photo.jpg');
assert.equal(P(''), '');

// Own photo before the list is there: '' (no broken image) and one request.
assert.equal(P('kueche-3fa9c2d1e0b4', hass), '');
assert.equal(window.hestaraPhotoCss('kueche-3fa9c2d1e0b4', hass), 'none');
await tick(); await tick();
assert.equal(calls, 1, 'one request while loading');
assert.ok(events.includes('hestara-photos-changed') && kicks === 1, 'repaint after the list arrived');

// Then signed URLs for names and old addresses.
assert.equal(P('kueche-3fa9c2d1e0b4', hass), SIG('kueche-3fa9c2d1e0b4.jpg'));
assert.equal(P('kueche-3fa9c2d1e0b4-night'), SIG('kueche-3fa9c2d1e0b4-night.jpg'));
assert.equal(P('/local/hestara/rooms/kueche.jpg?v=3'), SIG('kueche.jpg'));
assert.equal(P('/local/hemma/rooms/kueche.jpg'), SIG('kueche.jpg'));
assert.equal(P('/hestara_assets/rooms/kueche.jpg'), SIG('kueche.jpg'));
assert.equal(window.hestaraPhotoCss('kueche'), `url("${SIG('kueche.jpg')}")`);
// Shipped names from the server (no -demo) stay public, no extra request.
assert.equal(P('default'), '/hestara_assets/rooms/default.jpg');
assert.equal(calls, 1);

// Unknown name (just uploaded elsewhere): one more request, then it is there.
await advance(2100);
photos = { ...photos, neu: SIG('neu.jpg') };
assert.equal(P('neu', hass), '', 'unknown name: no guessed address (was a 404)');
await tick(); await tick();
assert.equal(calls, 2);
assert.equal(P('neu', hass), SIG('neu.jpg'));
// Still unknown: not asked again (no request storm on every redraw).
P('gibts-nicht', hass); await tick();
const after = calls;
P('gibts-nicht', hass); P('gibts-nicht', hass); await tick();
assert.equal(calls, after);

// Missing night photo: the day photo instead of a 404; shipped day photo likewise.
assert.equal(P('kueche-night', hass), SIG('kueche.jpg'));
assert.equal(P('default-night', hass), '/hestara_assets/rooms/default.jpg');
// No room name ever becomes a guessed /hestara_assets/rooms address (Prüfung 2 E27/T15).
for (const n of ['badezimmer', 'badezimmer-night', 'buro']) assert.equal(P(n, hass), '', n);

// Reconnect: asks again (HA restart, new login).
assert.equal(typeof listeners.ready, 'function', 'listens for reconnect');
listeners.ready(); await tick(); await tick();
assert.equal(calls, after + 1);

// Expired list: asks again on use.
window.__hestaraPhotos.refreshAt = Date.now() - 1;
P('kueche', hass); await tick(); await tick();
assert.equal(calls, after + 2);

// Server error: empty list, no endless retries, demo still fine.
window.__hestaraPhotos.map = null; window.__hestaraPhotos.refreshAt = 0;
hass.callWS = () => { calls++; return Promise.reject(new Error('unknown command')); };
P('kueche', hass); await tick(); await tick();
const errCalls = calls;
assert.equal(P('kueche', hass), '');
assert.equal(calls, errCalls);
assert.equal(P('home-demo'), '/hestara_assets/rooms/home-demo.jpg');

// Templates use the helpers.
const tpl = read('dashboards/hestara/button_card_templates.json');
const T = JSON.parse(tpl);
assert.ok(T.hestara_room.styles.card.some((x) => String(x['--hero-img'] || '').includes('hestaraPhotoCss')), 'hestara_room');
assert.ok(T.hestara_mobile_bg.styles.card.some((x) => String(x['--hestara-mobile-hero-src'] || '').includes('hestaraPhotoUrl')), 'hestara_mobile_bg');
assert.ok(String(T.hestara_shared.extra_styles).includes('hestaraPhotoUrl'), 'hestara_shared preload');
assert.ok(read('custom_components/hestara/scripts/filter-overlay.js').includes('hestaraPhotoCss'), 'filter-overlay');

console.log('photos_signed: ok');
