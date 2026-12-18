// @zustand: arbeit
// @parallel: allein   (rewrites the themes folder, HA's default theme, the user's profile theme and the installation design; all restored at the end)
// @deckt: custom_components/hestara/scripts/hestara-theme.js custom_components/hestara/theme.py custom_components/hestara/legacy_cleanup.py custom_components/hestara/panel/hestara-panel.js custom_components/hestara/panel/hestara-panel-addons.js
// Owner report on 26.10.60b2 (update from 26.10.59): "I can't select or activate the theme, not even in the
// Studio". Since the HACS review (hacs/default#12143, point 3) Hestara serves its designs itself and b2 deletes
// the old themes/hestara-themes.yaml, so HA's theme list no longer has them. The profile still named a Hestara
// design (the Studio of the theme-file era wrote it there) and won over every Studio choice; a Studio choice
// set the profile to HA's "default", which then showed no Hestara design at all; HA's profile picker offered no
// Hestara design. Seeds what 26.10.59 leaves behind (theme file with Hestara's marker, HA default theme and
// profile theme "Hestara", one real theme of the user's own), lets the cleanup run, then: the profile follows
// the installation, Studio › Design applies at once and after a reload, HA's profile picker lists the
// designs, picking one there applies it, a real other theme wins, "default" shows the installation design,
// HA's own "Home Assistant" theme picked there is HA's look, an old name (Hemma 2) and the "default" the Studio of
// 26.10.60b1 wrote are migrated, phone too. Needs the throwaway HA's config folder on this machine.
// Pictures: HESTARA_OUT.
import fs from 'node:fs';
import path from 'node:path';
import { open, hestaraDashboards, dashboard, ready, check, need, finish, atFinish, shot, usePage, BASE } from './lib.mjs';
import { ws, tokens } from '../ws.mjs';

const MARKER = '# Von der Hestara-Integration geschrieben und bei jedem Start aktualisiert – nicht bearbeiten.';
const OWN = 'QA r333 Moonbeam';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Config folder of the test HA on this machine. In Docker HA reports its own path (/config); the container
// carries the host folder as label ha-docker.config (tools/ha-docker.sh), found by the port of BASE.
async function hostConfigDir(c) {
  const dir = (await c.cmd({ type: 'get_config' })).config_dir;
  if (dir && fs.existsSync(path.join(dir, 'configuration.yaml'))) return dir;
  try {
    const { execFileSync } = await import('node:child_process');
    const os = await import('node:os');
    const port = new URL(BASE).port || '80';
    const docker = ['docker', path.join(os.homedir(), '.docker/bin/docker')].find((d) => {
      try { execFileSync(d, ['version', '--format', '{{.Client.Version}}'], { stdio: 'ignore' }); return true; } catch (e) { return false; }
    });
    if (!docker) return dir;
    const id = execFileSync(docker, ['ps', '-q', '--filter', 'publish=' + port, '--filter', 'label=ha-docker.config'], { encoding: 'utf8' }).trim().split('\n')[0];
    if (!id) return dir;
    return execFileSync(docker, ['inspect', '-f', '{{index .Config.Labels "ha-docker.config"}}', id], { encoding: 'utf8' }).trim() || dir;
  } catch (e) { return dir; }
}

const c = await ws();
const CFG = await hostConfigDir(c);
await need('config folder of the test HA on this machine (throwaway HA)', !!CFG && fs.existsSync(path.join(CFG, 'configuration.yaml')), CFG);
await need('themes folder included by configuration.yaml', /themes:\s*!include_dir_merge_named\s+themes/.test(fs.readFileSync(path.join(CFG, 'configuration.yaml'), 'utf8')));
const P = (f) => path.join(CFG, f);
const read = (f) => { try { return fs.readFileSync(P(f), 'utf8'); } catch (e) { return null; } };
const put = (f, text) => { if (text === null) fs.rmSync(P(f), { force: true }); else { fs.mkdirSync(path.dirname(P(f)), { recursive: true }); fs.writeFileSync(P(f), text); } };
const api = async (method, p) => {
  const { access_token } = await tokens();
  const r = await fetch(BASE + '/api/' + p, { method, headers: { Authorization: 'Bearer ' + access_token } });
  return r.status;
};
const svc = (domain, service, data = {}) => c.cmd({ type: 'call_service', domain, service, service_data: data });
const userData = async (key) => (await c.cmd({ type: 'frontend/get_user_data', key })).value;
const setUserData = (key, value) => c.cmd({ type: 'frontend/set_user_data', key, value });
const entry = (await c.cmd({ type: 'config_entries/get', domain: 'hestara' }))[0];
await need('Hestara set up', !!entry);
const reloadHestara = async () => { await api('POST', `config/config_entries/entry/${entry.entry_id}/reload`); await sleep(4000); };

// Everything changed here, restored at the end
const FILES = ['themes/hestara-themes.yaml', 'themes/qa-r333.yaml', '.storage/hestara.legacy_cleanup'];
const before = Object.fromEntries(FILES.map((f) => [f, read(f)]));
const haBefore = await c.cmd({ type: 'frontend/get_themes' });
const profileBefore = await userData('theme');
const flagBefore = await userData('hestara_theme_profile');
// Installation design as saved (read only; set back over Hestara's own WebSocket command)
const designBefore = (() => { try { return JSON.parse(read('.storage/hestara.theme')).data.design; } catch (e) { return undefined; } })();
atFinish(async () => {
  for (const f of FILES) put(f, before[f]);
  const c2 = await ws();
  await c2.cmd({ type: 'call_service', domain: 'frontend', service: 'reload_themes', service_data: {} }).catch(() => null);
  const def = haBefore.default_theme || 'default';
  await c2.cmd({ type: 'call_service', domain: 'frontend', service: 'set_theme', service_data: { name: def } }).catch(() => null);
  await c2.cmd({ type: 'call_service', domain: 'frontend', service: 'set_theme', service_data: { name: haBefore.default_dark_theme || 'none', mode: 'dark' } }).catch(() => null);
  await c2.cmd({ type: 'frontend/set_user_data', key: 'theme', value: profileBefore ?? null }).catch(() => null);
  await c2.cmd({ type: 'frontend/set_user_data', key: 'hestara_theme_profile', value: flagBefore ?? null }).catch(() => null);
  if (designBefore !== undefined) await c2.cmd({ type: 'hestara/theme/set', design: designBefore }).catch(() => null);
  await c2.cmd({ type: 'persistent_notification/dismiss', notification_id: 'hestara_legacy_cleanup' }).catch(() => null);
  c2.close();
});

// 1. What 26.10.59 leaves behind
const names = ['Hestara', 'Hestara Glas', 'Hestara Nebel'];
const designs = {};
for (const n of names) designs[n] = (await c.cmd({ type: 'hestara/theme/get', name: n })).theme;
// JSON is YAML: the theme file as the old version wrote it (marker line first).
put('themes/hestara-themes.yaml', MARKER + '\n' + JSON.stringify(designs, null, 1) + '\n');
put('themes/qa-r333.yaml', `"${OWN}":\n  primary-color: "#123456"\n  primary-background-color: "#0a1b2c"\n`);
await svc('frontend', 'reload_themes');
await svc('frontend', 'set_theme', { name: 'Hestara' });
await svc('frontend', 'set_theme', { name: 'Hestara', mode: 'dark' });
await c.cmd({ type: 'hestara/theme/set', design: 'Hestara' });
await setUserData('theme', { theme: 'Hestara' });
await setUserData('hestara_theme_profile', null);
let ha = await c.cmd({ type: 'frontend/get_themes' });
await need('old theme file loaded by HA', names.every((n) => ha.themes[n]) && !!ha.themes[OWN], Object.keys(ha.themes));
put('.storage/hestara.legacy_cleanup', null);
await reloadHestara();
ha = await c.cmd({ type: 'frontend/get_themes' });
await check('cleanup removed the old theme file', read('themes/hestara-themes.yaml') === null);
await check('HA no longer has the Hestara designs as themes, the own theme stays', names.every((n) => !ha.themes[n]) && !!ha.themes[OWN], Object.keys(ha.themes));

// 2. Dashboard: the profile follows the installation, all designs are in the browser's theme list
const dashes = await hestaraDashboards();
const dash = dashes.find((d) => !d.mobile);
await need('Hestara dashboard', !!dash);
const { page } = await open({ themeSync: true, theme: 'Hestara' });
const look = () => page.evaluate(() => {
  const h = document.querySelector('home-assistant').hass;
  const CT = window.hestaraTheme;
  const cs = getComputedStyle(document.documentElement);
  const a = CT.active(h);
  const want = a ? CT.vars(CT.theme(a), h.themes.darkMode)['--primary-background-color'] : null;
  return { profile: h.selectedTheme && h.selectedTheme.theme, design: CT.design(), active: a, haTheme: h.themes.theme,
    list: Object.keys(h.themes.themes || {}), attr: document.documentElement.hasAttribute('data-hestara-design'),
    bg: cs.getPropertyValue('--primary-background-color').trim(), want, uix: cs.getPropertyValue('--uix-theme').trim() };
});
const until = async (fn, ms = 15000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await look(); if (fn(v)) return v; await sleep(400); } return v; };
await dashboard(page, dash.url + '/0');
let v = await until((x) => x.profile === '' && x.list.includes('Hestara Nebel'));
await check('profile "Hestara" of the theme-file era = installation design: stays named in the profile', v.profile === 'Hestara', v.profile);
await check('dashboard shows the installation design Hestara', v.active === 'Hestara' && v.attr && v.bg === v.want && v.uix === 'Hestara', v);
await check('all designs in the browser\'s theme list, own theme kept', names.every((n) => v.list.includes(n)) && v.list.includes(OWN), v.list);
await shot('1_dashboard_hestara');

// 3. Studio › Design: Hestara Nebel applies at once and after a reload
await ready(page, '/hestara-studio', () => { const p = window.__panel && window.__panel(); return !!(p && p._hass && p._built); });
await page.waitForTimeout(2000);
await page.evaluate(() => window.__panel()._hestaraShowDesign());
await page.waitForTimeout(1200);
const clicked = await page.evaluate(() => {
  const card = window.__panel().shadowRoot.querySelector('.hestara-lookcard[data-theme="Hestara Nebel"]');
  if (card) card.click();
  return !!card;
});
await check('Studio offers Hestara Nebel', clicked);
v = await until((x) => x.active === 'Hestara Nebel' && x.bg === x.want);
await check('Studio pick applies at once (Studio)', v.design === 'Hestara Nebel' && v.active === 'Hestara Nebel' && v.bg === v.want && v.uix === 'Hestara', v);
await shot('2_studio_nebel');
await dashboard(page, dash.url + '/0');
v = await until((x) => x.active === 'Hestara Nebel' && x.bg === x.want);
await check('Studio pick shown on the dashboard after a reload, and named in the profile', v.active === 'Hestara Nebel' && v.bg === v.want && v.profile === 'Hestara Nebel', v);
await shot('3_dashboard_nebel');

// 4. HA's profile picker lists the designs; picking one there applies it
await ready(page, '/profile', () => window.__pierce('ha-theme-picker').length > 0);
await page.waitForTimeout(1500);
const items = await page.evaluate(() => window.__pierce('ha-theme-picker')[0]._getItems().map((x) => x.id));
await check('profile picker lists the Hestara designs and the own theme', names.every((n) => items.includes(n)) && items.includes(OWN), items);
const pickProfile = (name) => page.evaluate((n) => {
  window.__pierce('ha-theme-picker')[0].dispatchEvent(new CustomEvent('value-changed', { detail: { value: n }, bubbles: true, composed: true }));
}, name);
await pickProfile('Hestara Glas');
v = await until((x) => x.active === 'Hestara Glas' && x.bg === x.want);
await check('profile pick Hestara Glas applies (HA applies it too)', v.profile === 'Hestara Glas' && v.active === 'Hestara Glas' && v.haTheme === 'Hestara Glas' && v.bg === v.want, v);
await shot('4_profile_glas');
await dashboard(page, dash.url + '/0');
v = await until((x) => x.active === 'Hestara Glas');
await check('profile pick kept after a reload', v.active === 'Hestara Glas' && (await userData('theme') || {}).theme === 'Hestara Glas', v);

// 5. A real theme of the user's own wins, also HA's own "Home Assistant" picked deliberately
await ready(page, '/profile', () => window.__pierce('ha-theme-picker').length > 0);
await pickProfile(OWN);
v = await until((x) => x.profile === OWN && !x.attr);
await check('own HA theme wins (no Hestara design over it)', v.active === '' && !v.attr && v.bg === '#0a1b2c', v);
await shot('5_profile_own_theme');
await pickProfile('default');
v = await until((x) => x.profile === 'default' && !x.attr);
await check('"Home Assistant" picked in the profile: HA\'s look, no Hestara design', v.active === '' && !v.attr, v);

// 5b. "default" written by the Studio of 26.10.60b1 (owner's beta path): migrated once per user
await setUserData('hestara_theme_profile', null);
await dashboard(page, dash.url + '/0');
v = await until((x) => x.profile === '' && x.active === 'Hestara Nebel');
await check('"default" of 26.10.60b1 → Backend-selected once, installation design shown', v.profile === '' && v.active === 'Hestara Nebel' && v.attr, v);

// 6. An old name in the profile (Hemma 2) is migrated and does not hide the Studio's design
await setUserData('theme', { theme: 'Hemma 2' });
v = await until((x) => x.profile === '' && x.active === 'Hestara Nebel');
await check('old profile name Hemma 2 → Backend-selected, installation design shown', v.profile === '' && v.active === 'Hestara Nebel', v);

// 7. Studio pick also when the profile names another design: the profile follows the installation
await setUserData('theme', { theme: 'Hestara Glas' });
await until((x) => x.active === 'Hestara Glas');
await page.evaluate(() => window.hestaraTheme.set('Hestara'));
v = await until((x) => x.active === 'Hestara' && x.profile === '');
await check('Studio pick over a profile design: the profile takes the pick, Hestara shown', v.active === 'Hestara' && v.profile === 'Hestara' && v.bg === v.want, v);

// 8. Phone
const phone = dashes.find((d) => d.mobile) || dash;
const m = await open({ themeSync: true, theme: '', mobile: true, width: 390, height: 844, scale: 3 });
usePage(m.page);
await dashboard(m.page, phone.url + '/0', 3);
const pv = await m.page.evaluate(() => {
  const h = document.querySelector('home-assistant').hass;
  const CT = window.hestaraTheme;
  return { active: CT.active(h), attr: document.documentElement.hasAttribute('data-hestara-design'),
    list: Object.keys(h.themes.themes || {}) };
});
await check('phone shows the installation design', pv.active === 'Hestara' && pv.attr && names.every((n) => pv.list.includes(n)), pv);
await shot('6_phone');
c.close();
await finish();
