// Hestara's designs in the browser (scripts/hestara-theme.js), without HA.  node dev/unit/hestara_theme_js.mjs
// HACS review (hacs/default#12143): no theme file, no HA theme registry. The integration serves the designs
// (theme.py) and this script applies them like HA applies a theme: --name for every value (base, then the
// light/dark mode), --rgb-name for hex colours, in one :root rule with !important. It also puts the design
// into the browser's copy of HA's theme list, where UIX looks up its theme styles by name and HA's profile
// theme picker lists them. Owner report on 26.10.60b2: a profile theme named after a Hestara design (theme-file
// era) or HA's "default" hid every Studio choice. Which design shows: profile design > real other HA theme >
// installation design (also for Backend-selected, unknown and old names); HA's "default" picked = HA's look, but a
// "default" written by the Studio of 26.10.60b1 is migrated to Backend-selected once per user.
import fs from 'node:fs';
import vm from 'node:vm';
import strict from 'node:assert/strict';

// Objects from the script's own realm (vm): compare plain copies.
const plain = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const assert = Object.assign((...a) => strict(...a), strict, { deepEqual: (a, b, m) => strict.deepEqual(plain(a), plain(b), m) });

const src = fs.readFileSync(new URL('../../custom_components/hestara/scripts/hestara-theme.js', import.meta.url), 'utf8');

const T = (bg, extra = {}) => ({
  'primary-color': '#03a9f4', 'rgb-own-color': '1,2,3', 'own-color': '#ffffff', 'uix-theme': 'X', 'hestara-u': 'var(--x)',
  modes: { light: { 'primary-background-color': bg + 'L' }, dark: { 'primary-background-color': bg + 'D' } }, ...extra,
});

function env({ cache, cache2, hass, updateHass = false, path = '/' }) {
  const store = new Map(Object.entries(cache ? { 'hestara.theme.v1': JSON.stringify(cache) } : {}));
  if (cache2) store.set('hestara.theme.v2', JSON.stringify(cache2));
  const events = [];
  const rules = [];
  const mkRule = () => {
    const props = new Map();
    return { style: {
      setProperty(k, v, p) { props.set(k, [v, p]); },
      get cssText() { return [...props].map(([k, [v, p]]) => `${k}:${v}${p ? ' !' + p : ''}`).join(';'); },
      set cssText(x) { if (!x) props.clear(); },
      get: (k) => props.get(k),
      get size() { return props.size; },
    } };
  };
  const head = { appendChild(el) { el.isConnected = true; el.sheet = { cssRules: [mkRule()] }; rules.push(el.sheet.cssRules[0]); } };
  const attrs = new Set();
  const pageWide = { 'hestara-body-font': { media: '' }, 'hestara-fo-body-scroll': { media: '' } };
  const settheme = [];
  const updates = [];
  const haEl = { hass, dispatchEvent: (e) => { if (e.type === 'settheme') { settheme.push(e.detail.theme);
    haEl.hass.selectedTheme = { ...(haEl.hass.selectedTheme || {}), ...e.detail }; } } };
  // HA's root element: _updateHass hands out a new hass (as HA does)
  if (updateHass) haEl._updateHass = (patch) => { updates.push(patch); haEl.hass = { ...haEl.hass, ...patch }; };
  const doc = {
    head, documentElement: { toggleAttribute: (a, on) => (on ? attrs.add(a) : attrs.delete(a)) },
    querySelector: (s) => (s === 'home-assistant' ? haEl : null),
    getElementById: (id) => pageWide[id] || null,
    createElement: () => ({ textContent: '', isConnected: false }),
    dispatchEvent: (e) => events.push(e),
  };
  const timers = [];
  const winEvents = {};
  const ctx = {
    location: { pathname: path }, addEventListener: (t, fn) => { winEvents[t] = fn; },
    document: doc, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    MutationObserver: class { observe() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn) => timers.push(fn), setInterval: () => 0, Promise, JSON, parseInt, isNaN, String, Object, Array,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const tick = async () => { for (let i = 0; i < 5; i++) { while (timers.length) timers.shift()(); await new Promise((r) => setImmediate(r)); } };
  const go = (p) => { ctx.location.pathname = p; if (winEvents['location-changed']) winEvents['location-changed'](); };
  return { api: ctx.hestaraTheme, rule: () => rules[rules.length - 1], events, store, haEl, attrs, tick, settheme, updates, go, pageWide };
}

// 1. Cached design applies at once, before HA is there (no flash on reload)
{
  const e = env({ cache: { name: 'Hestara', theme: T('c'), hash: 'h1', names: ['Hestara', 'Hestara Glas'], design: 'Hestara' } });
  const s = e.rule().style;
  assert.deepEqual(s.get('--primary-background-color'), ['cL', 'important'], 'light mode from the cache');
  assert.deepEqual(s.get('--primary-color'), ['#03a9f4', 'important']);
  assert.deepEqual(s.get('--rgb-primary-color'), ['3,169,244', 'important'], 'rgb from hex, like HA');
  assert.equal(s.get('--rgb-own-color')[0], '1,2,3', 'own rgb value kept, not derived');
  assert.equal(s.get('--rgb-hestara-u'), undefined, 'no rgb for non-hex');
  assert.equal(s.get('--modes'), undefined, 'modes are no variable');
  assert.ok(e.attrs.has('data-hestara-design'));
  assert.equal(e.api.design(), 'Hestara');
}

// 2. Subscription: the server's design wins, is registered for UIX and cached
{
  let cb, sentMsg;
  const sent = [];
  const conn = {
    sendMessagePromise: async (m) => { sent.push(m); return m.type === 'hestara/theme/get' ? { name: m.name, theme: T('n'), hash: 'h3' } : null; },
    subscribeMessage: async (fn, m) => { cb = fn; sentMsg = m; return () => {}; },
  };
  const hass = { connection: conn, themes: { darkMode: false, themes: { Moonbeam: {} } } };
  const e = env({ cache: { name: 'Hestara', theme: T('c'), hash: 'h1', names: ['Hestara', 'Hestara Glas', 'Hestara Nebel'], design: 'Hestara' }, hass });
  await e.tick();
  assert.deepEqual(sentMsg, { type: 'hestara/theme/subscribe', hash: 'h1' }, 'sends the cached version');
  cb({ design: 'Hestara Glas', names: ['Hestara', 'Hestara Glas', 'Hestara Nebel'], hash: 'h2', theme: T('g') });
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'gL', 'server design applied');
  assert.ok(hass.themes.themes['Hestara Glas'], 'design in the browser copy of HA theme list (UIX)');
  assert.ok(e.events.some((x) => x.type === 'uix-update' && x.detail.reason === 'theme'), 'UIX told to look again');
  const cached = JSON.parse(e.store.get('hestara.theme.v2'));
  assert.ok(cached.themes['Hestara Glas'] && cached.design === 'Hestara Glas', 'cached for the next load');
  await e.tick();
  assert.ok(sent.some((m) => m.type === 'hestara/theme/get' && m.name === 'Hestara Nebel'), 'the other designs are loaded too (HA picker)');
  assert.ok(['Hestara', 'Hestara Glas', 'Hestara Nebel'].every((n) => hass.themes.themes[n]), 'all designs in HA\'s list');
  assert.ok(hass.themes.themes.Moonbeam, 'HA\'s own themes stay');

  // Dark mode
  hass.themes = { ...hass.themes, darkMode: true };
  e.api.apply();
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'gD', 'dark mode values');
  assert.ok(hass.themes.themes['Hestara Glas'], 'HA replaced its list: registered again');

  // The profile's choice: a design wins; old name, "default", nothing, unknown → installation; own theme → none
  hass.selectedTheme = { theme: 'Hestara Nebel' };
  e.api.apply();
  await e.tick();
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'nD', 'profile design applied');
  assert.equal(sent.filter((m) => m.type === 'hestara/theme/get' && m.name === 'Hestara Nebel').length, 1, 'fetched once');
  assert.equal(e.api.active({ ...hass, selectedTheme: { theme: 'Hemma 2' } }), 'Hestara Glas', 'old name, installation design Hestara Glas');
  assert.equal(e.api.active({ ...hass, selectedTheme: { theme: 'Hestara Weich' } }), 'Hestara Glas', 'stale Hestara Weich does not hide the installation design');
  assert.equal(e.api.active({ ...hass, selectedTheme: { theme: 'Gone Theme' } }), 'Hestara Glas', 'a name HA no longer has → installation');
  assert.equal(e.api.active({ ...hass, selectedTheme: { theme: '' } }), 'Hestara Glas', 'Backend-selected → installation');
  hass.selectedTheme = { theme: 'Moonbeam' };
  e.api.apply();
  assert.equal(e.api.active(hass), '', 'own HA theme: no Hestara design');
  assert.equal(e.rule().style.size, 0, 'nothing applied over the own theme');
  assert.ok(!e.attrs.has('data-hestara-design'));
  hass.themes.themes.Hemma = {};
  hass.selectedTheme = { theme: 'Hemma' };
  assert.equal(e.api.active(hass), '', 'Hemma\'s theme stays while HA has it');
  hass.selectedTheme = { theme: 'default' };
  assert.equal(e.api.active(hass), '', 'HA\'s built-in theme ("Home Assistant") picked: no Hestara design');
  hass.selectedTheme = { dark: true };
  assert.equal(e.api.active(hass), 'Hestara Glas', 'no own choice → installation design');

  // Installation design "" (own theme): an old name maps to today's design
  cb({ design: '', names: ['Hestara', 'Hestara Glas', 'Hestara Nebel'], hash: '' });
  assert.equal(e.api.active(hass), '');
  assert.equal(e.api.active({ ...hass, selectedTheme: { theme: 'Hemma 2' } }), 'Hestara Glas', 'no installation design: Hemma 2 → Hestara Glas');
  assert.equal(e.api.active({ ...hass, selectedTheme: { theme: 'default' } }), '', '"default" without installation design: none');
  await e.api.set('Hestara');
  assert.deepEqual(sent[sent.length - 1], { type: 'hestara/theme/set', design: 'Hestara' }, 'saved over the WebSocket');
  assert.equal(e.api.design(), 'Hestara');
}

// 4. Owner's path: profile names a design (theme-file era), HA's picker, Studio pick, migration
{
  let cb;
  const sent = [];
  const userData = {};
  const conn = {
    sendMessagePromise: async (m) => {
      sent.push(m);
      if (m.type === 'hestara/theme/get') return { name: m.name, theme: T(m.name[8] || 'c'), hash: 'x' + m.name };
      if (m.type === 'frontend/get_user_data') return { value: userData[m.key] ?? null };
      if (m.type === 'frontend/set_user_data') { userData[m.key] = m.value; return null; }
      return null;
    },
    subscribeMessage: async (fn) => { cb = fn; return () => {}; },
  };
  const own = { 'primary-color': '#000' };
  const list = { Moonbeam: own };
  const hass = { connection: conn, user: { id: 'u' }, selectedTheme: { theme: 'Hestara' }, themes: { darkMode: false, themes: list } };
  const e = env({ hass, updateHass: true });
  await e.tick();
  const names = ['Hestara', 'Hestara Glas', 'Hestara Nebel'];
  cb({ design: 'Hestara', names, hash: 'h', hashes: { Hestara: 'h' }, theme: T('c') });
  await e.tick();
  const h = () => e.haEl.hass;
  assert.ok(e.updates.length > 0, 'designs handed to HA as a new theme list (picker is memoised on it)');
  assert.notEqual(h().themes.themes, list, 'new list object');
  assert.ok(names.every((n) => h().themes.themes[n]) && h().themes.themes.Moonbeam === own, 'designs + own theme in the list');
  assert.deepEqual(e.settheme, [], 'profile "Hestara" = installation design stays (the Studio writes it there)');
  assert.equal(userData.hestara_theme_profile, true, 'migration remembered per user');
  assert.equal(e.api.active(h()), 'Hestara');

  // Profile picks another design in HA's picker: it wins for this user
  h().selectedTheme = { theme: 'Hestara Nebel' };
  e.api.apply();
  assert.equal(e.api.active(h()), 'Hestara Nebel');
  // Studio pick: written into this user's profile too, so HA's picker names it
  await e.api.set('Hestara Glas');
  assert.deepEqual(e.settheme, ['Hestara Glas'], 'Studio pick → profile shows the design');
  assert.equal(e.api.active(h()), 'Hestara Glas');
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'GL', 'Studio pick applied at once');
  // A real theme of the user's own wins over everything
  h().selectedTheme = { theme: 'Moonbeam' };
  e.api.apply();
  assert.equal(e.api.active(h()), '');
  assert.equal(e.rule().style.size, 0, 'no Hestara design over the own theme');
  // Studio "own theme" ("") keeps an own profile theme
  await e.api.set('');
  assert.deepEqual(e.settheme, ['Hestara Glas'], 'own theme stays in the profile');
  // Old name of the theme-file era in the profile: rewritten (installation design set → Backend-selected)
  await e.api.set('Hestara');
  h().selectedTheme = { theme: 'Hemma 2' };
  e.api.apply();
  assert.equal(e.settheme[e.settheme.length - 1], '', 'Hemma 2 → Backend-selected');
  assert.equal(e.api.active(h()), 'Hestara');
  // HA replaces its list (themes_updated): designs put back
  e.haEl.hass = { ...h(), themes: { ...h().themes, themes: { Moonbeam: own } } };
  e.api.apply();
  assert.ok(names.every((n) => h().themes.themes[n]), 'designs back after HA reloaded its themes');
  // "default" written by the Studio of 26.10.60b1: migrated once per user
  delete userData.hestara_theme_profile;
  const e3 = env({ hass: { ...hass, selectedTheme: { theme: 'default' } }, updateHass: true });
  await e3.tick();
  cb({ design: 'Hestara', names, hash: 'h', hashes: {}, theme: T('c') });
  await e3.tick();
  assert.deepEqual(e3.settheme, [''], '"default" of 26.10.60b1 → Backend-selected');
  assert.equal(e3.api.active(e3.haEl.hass), 'Hestara');
  // Second page load: migration not again
  const e2 = env({ hass: { ...hass, selectedTheme: { theme: 'default' } }, updateHass: true });
  await e2.tick();
  cb({ design: 'Hestara', names, hash: 'h', hashes: {}, theme: T('c') });
  await e2.tick();
  assert.deepEqual(e2.settheme, [], 'per-user migration runs once');
  assert.equal(e2.api.active(e2.haEl.hass), '', 'afterwards "Home Assistant" picked in the profile is HA\'s look');
}

// 4b. Register guard (lag report after 26.10.60b2): _updateHass redraws the whole frontend, so the designs go to
// HA's theme list once per list, never from inside the own call, and at most 3 times in 10 s even when something
// copies the theme objects into a new list on every update (a loop register → _updateHass → apply → register).
{
  const names = ['Hestara', 'Hestara Glas'];
  const cache2 = { themes: { Hestara: T('c'), 'Hestara Glas': T('g') }, hashes: { Hestara: 'h', 'Hestara Glas': 'g' }, names, design: 'Hestara' };
  const fresh = () => ({ selectedTheme: { theme: 'Hestara' }, themes: { darkMode: false, themes: { Moonbeam: { 'primary-color': '#000' } } } });
  // a. Plain HA: one hand-over, then nothing however often apply() runs (interval, html style changes).
  {
    const e = env({ cache2, hass: fresh(), updateHass: true });
    e.api.apply();
    const n = e.updates.length;
    assert.ok(n >= 1 && names.every((x) => e.haEl.hass.themes.themes[x]), 'designs handed to HA');
    for (let i = 0; i < 20; i++) e.api.apply();
    assert.equal(e.updates.length, n, 'no further _updateHass for a completed list');
    assert.equal(e.api.registerStats().updates, n, 'counted');
    // HA reloads its themes (new list without the designs): handed over once more
    e.haEl.hass = { ...e.haEl.hass, themes: { ...e.haEl.hass.themes, themes: { Moonbeam: {} } } };
    e.api.apply(); e.api.apply();
    assert.equal(e.updates.length, n + 1, 'a new list from HA: once again');
  }
  // b. Something copies the theme objects on every update: at most 3 hand-overs, then filled in place.
  {
    const e = env({ cache2, hass: fresh(), updateHass: true });
    e.haEl._updateHass = (patch) => {
      e.updates.push(patch);
      const p = patch.themes ? { ...patch, themes: { ...patch.themes, themes: JSON.parse(JSON.stringify(patch.themes.themes)) } } : patch;
      e.haEl.hass = { ...e.haEl.hass, ...p };
    };
    // HA's list now holds copies of the designs (other objects than Hestara's)
    e.haEl.hass = { ...e.haEl.hass, themes: { ...e.haEl.hass.themes, themes: JSON.parse(JSON.stringify(e.haEl.hass.themes.themes)) } };
    for (let i = 0; i < 30; i++) e.api.apply();
    assert.ok(e.updates.length <= 3, 'copying list: at most 3 _updateHass in 10 s (' + e.updates.length + ')');
    assert.ok(e.api.registerStats().inPlace >= 1, 'then filled in place');
    const n = e.updates.length;
    for (let i = 0; i < 30; i++) e.api.apply();
    assert.equal(e.updates.length, n, 'and it stays quiet');
    assert.ok(names.every((x) => e.haEl.hass.themes.themes[x]), 'designs still in HA\'s list');
  }
  // c. _updateHass that applies again right away (synchronous observer): no nested hand-over.
  {
    const e = env({ cache2, hass: fresh(), updateHass: true });
    const orig = e.haEl._updateHass;
    let depth = 0, maxDepth = 0;
    e.haEl._updateHass = (patch) => {
      depth++; maxDepth = Math.max(maxDepth, depth);
      orig({ ...patch, themes: patch.themes && { ...patch.themes, themes: { ...patch.themes.themes, Other: {} } } });
      e.haEl.hass = { ...e.haEl.hass, themes: { ...e.haEl.hass.themes, themes: { Moonbeam: {} } } };
      e.api.apply();
      depth--;
    };
    e.haEl.hass = { ...e.haEl.hass, themes: { ...e.haEl.hass.themes, themes: { Moonbeam: {} } } };
    e.api.apply();
    assert.equal(maxDepth, 1, 'never from inside its own _updateHass');
  }
  // d. A newer version of a design (hash changed) in a completed list still reaches HA's list.
  {
    let cb;
    const conn = { sendMessagePromise: async () => null, subscribeMessage: async (fn) => { cb = fn; return () => {}; } };
    const e = env({ cache2, hass: { ...fresh(), connection: conn }, updateHass: true });
    await e.tick();
    cb({ design: 'Hestara', names, hash: 'h2', hashes: { Hestara: 'h2', 'Hestara Glas': 'g' }, theme: T('new') });
    await e.tick();
    assert.equal(e.haEl.hass.themes.themes.Hestara['primary-background-color'], undefined);
    assert.equal(e.haEl.hass.themes.themes.Hestara.modes.light['primary-background-color'], 'newL', 'new version in HA\'s list');
  }
}

// 5. Cache v2: all designs at once on the next load; outdated ones fetched again
{
  const e = env({ cache2: { themes: { Hestara: T('c'), 'Hestara Nebel': T('n') }, hashes: { Hestara: 'a', 'Hestara Nebel': 'old' },
    names: ['Hestara', 'Hestara Nebel'], design: 'Hestara Nebel' } });
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'nL', 'cached design applies before HA is there');
  assert.ok(e.api.theme('Hestara'), 'other designs cached too');
}

// 3. Nothing cached, nothing chosen: nothing applied
{
  const e = env({});
  assert.equal(e.rule().style.size, 0, 'no variables before anything is known');
  assert.equal(e.api.design(), undefined);
  assert.deepEqual(e.api.vars(null, true), {});
}
// 6. Issue 129: scope "hestara" – the design only on Hestara dashboards and the Studio, HA's look everywhere else.
//    The designs stay in HA's theme list (card-mod/UIX look their styles up there), but a Hestara design in the
//    profile becomes "Backend-selected", or HA would apply it on every page itself.
{
  const cache2 = { themes: { Hestara: T('c') }, hashes: { Hestara: 'a' }, names: ['Hestara'], design: 'Hestara',
    scope: 'hestara', dashboards: ['home-hestara', 'lovelace'] };
  let cb;
  const conn = { sendMessagePromise: async () => ({ value: true }), subscribeMessage: async (fn) => { cb = fn; return () => {}; } };
  const e = env({ cache2, path: '/my-dash/0', updateHass: true,
    hass: { themes: { darkMode: false, themes: {} }, selectedTheme: { theme: 'Hestara' }, user: { id: 'u' }, connection: conn } });
  assert.equal(e.api.scope(), 'hestara');
  assert.equal(e.rule().style.size, 0, 'another dashboard: no Hestara variables');
  assert.ok(!e.attrs.has('data-hestara-design') && e.attrs.has('data-hestara-scope-off'), 'page marked as outside the scope');
  assert.equal(e.pageWide['hestara-body-font'].media, 'not all', 'body font rule off outside the scope');
  assert.equal(e.pageWide['hestara-fo-body-scroll'].media, 'not all', 'scrollbar rule off outside the scope');
  await e.tick();
  cb({ design: 'Hestara', names: ['Hestara'], hash: 'a', hashes: { Hestara: 'a' }, scope: 'hestara', dashboards: ['home-hestara', 'lovelace'] });
  await e.tick();
  assert.deepEqual(e.settheme, [''], 'Hestara design in the profile → Backend-selected');
  assert.ok(e.haEl.hass.themes.themes.Hestara, 'still in HA\'s theme list (card-mod/UIX styles)');
  const uix = e.events.length;
  e.go('/home-hestara/wohnzimmer');
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'cL', 'Hestara dashboard: design applied');
  assert.ok(e.attrs.has('data-hestara-design') && !e.attrs.has('data-hestara-scope-off'));
  assert.equal(e.pageWide['hestara-body-font'].media, '', 'and on again on a Hestara dashboard');
  e.go('/config/integrations');
  assert.equal(e.rule().style.size, 0, 'HA settings: HA\'s look again');
  assert.ok(e.events.slice(uix).filter((x) => x.type === 'uix-update').length >= 2, 'card-mod told on the way in and out');
  e.go('/hestara-studio');
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'cL', 'Hestara Studio: design applied');
  e.go('/hestara-mine/0');
  assert.equal(e.rule().style.size, 0, 'a dashboard merely called hestara-… is not a Hestara dashboard');
  e.go('/');
  assert.equal(e.rule().style.get('--primary-background-color')[0], 'cL', 'default dashboard listed as lovelace');
  // Scope "all" (default): every page, as before, no scope mark.
  const a = env({ cache2: { ...cache2, scope: undefined }, path: '/my-dash/0' });
  assert.equal(a.api.scope(), 'all');
  assert.equal(a.rule().style.get('--primary-background-color')[0], 'cL', 'scope all: also on other dashboards');
  assert.ok(!a.attrs.has('data-hestara-scope-off'));
  assert.equal(a.pageWide['hestara-body-font'].media, '', 'scope all: rules untouched');
}
// 7. Issue 129, review: HA still starting (no list yet) keeps the cached list; the scope mark follows the page also
//    without a Hestara design; scope "all" without a design sends no uix-update.
{
  let cb;
  const conn = { sendMessagePromise: async () => ({ value: true }), subscribeMessage: async (fn) => { cb = fn; return () => {}; } };
  const e = env({ cache2: { themes: {}, hashes: {}, names: ['Hestara'], design: '', scope: 'hestara', dashboards: ['home-hestara'] },
    path: '/home-hestara/0', hass: { themes: { darkMode: false, themes: {} }, connection: conn } });
  await e.tick();
  cb({ design: '', names: ['Hestara'], hash: '', hashes: {}, scope: 'hestara' });
  await e.tick();
  e.go('/home-hestara/1');
  assert.ok(!e.attrs.has('data-hestara-scope-off'), 'cached list kept while the server has none yet');
  e.go('/my-dash/0');
  assert.ok(e.attrs.has('data-hestara-scope-off'), 'mark set without a Hestara design too');
  e.go('/home-hestara/0');
  assert.ok(!e.attrs.has('data-hestara-scope-off'), 'and taken off again');
  const a = env({ cache2: { themes: {}, hashes: {}, names: ['Hestara'], design: '' }, path: '/x' });
  a.go('/y');
  assert.equal(a.events.filter((x) => x.type === 'uix-update').length, 0, 'scope all without a design: no uix-update');
}
console.log('ok hestara_theme_js');
