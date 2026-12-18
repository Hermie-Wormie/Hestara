// @zustand: frisch
// @parallel: allein   (sets the installation design and toggles Hestara's overlay helpers; both restored at the end)
// @deckt: custom_components/hestara/theme.py custom_components/hestara/actions.py custom_components/hestara/helfer.py custom_components/hestara/scripts/hestara-theme.js
// HACS review (hacs/default#12143, point 3): Hestara appended four scripts to scripts.yaml and wrote
// themes/hestara-themes.yaml on every start. Expected now: the cards' actions are services hestara.* (no
// script.hestara_* needed), the designs come from the integration and are applied in the browser without being
// an HA theme (HA's own default theme stays "default"), the dashboard shows the Hestara look (variables on
// <html>, UIX finds the design by name), and the former script actions still work. With HESTARA_CONFIG_DIR
// (config folder of the test HA) also: reloading Hestara and running hestara.einrichten leave scripts.yaml,
// configuration.yaml and the themes folder byte for byte as they were. Picture: HESTARA_OUT (Home, dark).
import fs from 'node:fs';
import path from 'node:path';
import { open, hestaraDashboards, dashboard, ready, check, need, finish, atFinish, shot } from './lib.mjs';
import { ws } from '../ws.mjs';

const c = await ws();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = async (id) => (await c.cmd({ type: 'get_states' })).find((s) => s.entity_id === id);
const svc = (service, data) => c.cmd({ type: 'call_service', domain: 'hestara', service, service_data: data });

// 1. Services instead of scripts
const services = await c.cmd({ type: 'get_services' });
for (const s of ['light_smart_toggle', 'thermostat_overlay_toggle', 'actions_overlay_toggle', 'restart_toggle']) {
  await check('service hestara.' + s, !!(services.hestara && services.hestara[s]));
}

// 2. No config writes (only with access to the test HA's config folder)
const CFG = process.env.HESTARA_CONFIG_DIR || '';
if (CFG) {
  const files = ['configuration.yaml', 'scripts.yaml'];
  const read = (f) => { try { return fs.readFileSync(path.join(CFG, f), 'utf8'); } catch (e) { return null; } };
  const themes = () => { try { return fs.readdirSync(path.join(CFG, 'themes')).sort().join(','); } catch (e) { return '-'; } };
  const before = Object.fromEntries(files.map((f) => [f, read(f)]));
  const tBefore = themes();
  const entry = (await c.cmd({ type: 'config_entries/get', domain: 'hestara' }))[0];
  await c.cmd({ type: 'call_service', domain: 'hestara', service: 'einrichten', service_data: {}, return_response: true }).catch(() => null);
  await c.cmd({ type: 'config_entries/reload', entry_id: entry.entry_id }).catch(() => null);
  await sleep(4000);
  for (const f of files) await check(f + ' unchanged after reload + hestara.einrichten', read(f) === before[f]);
  await check('themes folder unchanged (no hestara-themes.yaml written)', themes() === tBefore, { before: tBefore, after: themes() });
  await check('scripts.yaml has no Hestara script added', (read('scripts.yaml') || '').split('hestara_').length === (before['scripts.yaml'] || '').split('hestara_').length);
}

// 3. Designs are served, not registered as HA themes
const got = await c.cmd({ type: 'hestara/theme/get', name: 'Hestara' });
await check('design served by the integration', got && got.theme && got.theme.modes && got.theme['uix-theme'] === 'Hestara');
const haThemes = await c.cmd({ type: 'frontend/get_themes' });
// (An old theme file of an earlier version may still name one; the fresh state has none.)
await check('HA default theme not set to a Hestara design', !/^Hestara/.test(String(haThemes.default_theme || '')), haThemes.default_theme);

// 4. The former script actions work
const overlay = async (service, field, bool, text) => {
  const key = 'qa.r326_' + service;
  await svc(service, { [field]: key });
  await sleep(600);
  const on = (await state(bool)) || {};
  const txt = (await state(text)) || {};
  await check(service + ': opens', on.state === 'on' && txt.state === key, { on: on.state, text: txt.state });
  await svc(service, { [field]: key });
  await sleep(600);
  await check(service + ': same key closes', ((await state(bool)) || {}).state === 'off');
};
await overlay('thermostat_overlay_toggle', 'thermostat_entity_id', 'input_boolean.hestara_thermostat_overlay', 'input_text.hestara_thermostat_active_entity');
await overlay('actions_overlay_toggle', 'actions_entity_id', 'input_boolean.hestara_actions_overlay', 'input_text.hestara_actions_active_entity');

const all = await c.cmd({ type: 'get_states' });
const light = all.find((s) => s.entity_id.startsWith('light.') && s.state === 'on' && !Array.isArray(s.attributes.entity_id))
  || all.find((s) => s.entity_id.startsWith('light.') && s.state === 'off' && !Array.isArray(s.attributes.entity_id));
await need('a light in the test house', !!light);
const was = light.state;
atFinish(async () => {
  const c2 = await ws();
  await c2.cmd({ type: 'call_service', domain: 'light', service: was === 'on' ? 'turn_on' : 'turn_off', target: { entity_id: light.entity_id } }).catch(() => null);
  c2.close();
});
await svc('light_smart_toggle', { light_entity: light.entity_id });
await sleep(1500);
const mid = (await state(light.entity_id)).state;
await check('light toggle switches the lamp', mid !== was, { was, now: mid });
await svc('light_smart_toggle', { light_entity: light.entity_id });
await sleep(1500);
await check('light toggle switches it back', (await state(light.entity_id)).state === was);
if (was === 'on') await check('light toggle remembered the lamp (scene)', !!(await state('scene.hestara_restore_' + light.entity_id.replace('.', '_'))));

const helper = 'input_boolean.hestara_restart_confirm_1';
const button = all.find((s) => s.entity_id.startsWith('button.'));
if (button && (await state(helper))) {
  await svc('restart_toggle', { button_entity: button.entity_id, helper_entity: helper });
  await sleep(600);
  await check('restart toggle: first tap asks to confirm', (await state(helper)).state === 'on');
  await c.cmd({ type: 'call_service', domain: 'input_boolean', service: 'turn_off', target: { entity_id: helper } });
}

// 5. Dashboard look: the installation design on <html>, without an HA theme
const dash = (await hestaraDashboards()).find((d) => !d.mobile);
const { page } = await open({ dark: true, theme: '' });
const go = async () => {
  if (dash) await dashboard(page, dash.url + '/0');
  else await ready(page, '/hestara-studio', () => !!window.hestaraTheme);
  await page.evaluate(() => window.hestaraTheme && window.hestaraTheme.ready);
};
await go();
const prev = await page.evaluate(() => (window.hestaraTheme ? window.hestaraTheme.design() : undefined));
atFinish(async () => {
  const c2 = await ws();
  if (prev !== undefined) await c2.cmd({ type: 'hestara/theme/set', design: prev }).catch(() => null);
  c2.close();
});
await c.cmd({ type: 'hestara/theme/set', design: 'Hestara' });
await page.waitForFunction(() => window.hestaraTheme && window.hestaraTheme.active(document.querySelector('home-assistant').hass) === 'Hestara', null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);
const look = await page.evaluate(() => {
  const h = document.querySelector('home-assistant').hass;
  const cs = getComputedStyle(document.documentElement);
  return { active: window.hestaraTheme && window.hestaraTheme.active(h), uix: cs.getPropertyValue('--uix-theme').trim(),
    layout: cs.getPropertyValue('--hestara-popup-layout').trim(), bg: cs.getPropertyValue('--primary-background-color').trim(),
    registered: !!(h.themes.themes && h.themes.themes.Hestara) };
});
await check('Hestara design applied in the browser', look.active === 'Hestara' && look.uix === 'Hestara' && look.layout === 'soft', look);
await check('design known to UIX by name (browser copy of the theme list)', look.registered);
const want = got.theme.modes.dark['primary-background-color'] || got.theme['primary-background-color'];
await check('dark background from the design', !want || look.bg.replace(/\s/g, '') === String(want).replace(/\s/g, ''), { want, got: look.bg });
await shot('home_dunkel');
c.close();
await finish();
