// @zustand: arbeit
// @deckt: custom_components/hestara/assist_show.py custom_components/hestara/scripts/local/52-assist-show.js custom_components/hestara/scripts/local/01-basis.js#_hestaraAssist custom_components/hestara/panel/hestara-panel.js#markPhoneManaged
// New (wow/assist-popups): Assist shows the matching popup. In Hestara's Assist chat (HA's own agent, no LLM) on a
// desktop dashboard:
//   - "Zeig mir alle Lichter": the chat shows HA's answer from Hestara's sentence ("… Lichtern sind an." / "… lights are on."), then the
//     light popup of the house opens instead of the chat (its ‹ goes back to the chat)
//   - "Zeig mir das Wetter" (when the dashboard shows a weather entity): the answer names the temperature, the weather
//     popup opens
//   - a question HA answers by itself ("Wie spät ist es?"): the answer, the chat stays
//   - Studio switch off (Home's assist_popups: false): the answer only, the chat stays; the dashboard is restored
//   - review: switch off on every Hestara dashboard: Hestara's sentences leave HA's Assist (HA answers by itself,
//     not "… Lichtern sind an."); all dashboards are restored
import { open, usePage, hestaraDashboard, dashboard, check, need, finish, atFinish } from './lib.mjs';
import { ws } from '../ws.mjs';

const dash = await hestaraDashboard((d) => (d.config.views || []).length > 1);
await need('Hestara dashboard with rooms', dash);
const c = await ws();
const cfgHa = await c.cmd({ type: 'get_config' });
c.close();
await need('conversation and assist_pipeline loaded', (cfgHa.components || []).includes('assist_pipeline') && cfgHa.components.includes('conversation'), cfgHa.components);
const d0 = JSON.parse(JSON.stringify(dash.config));
const save = async (cfg) => { const c2 = await ws(); await c2.cmd({ type: 'lovelace/config/save', url_path: dash.url, config: cfg }); c2.close(); };
let changed = false;
atFinish(async () => { if (changed) await save(d0); });

const { page } = await open({ width: 1440, height: 900, dark: true });
usePage(page);
await dashboard(page, dash.url, 2);
await page.waitForFunction(() => !!(window._hestaraAssist && window._hestaraAssistShow && window._hestaraSearch), null, { timeout: 20000 });

// Ask in the chat; wait for the answer, then up to 4 s for another popup.
// Hestara's answer in the house's language (the test house speaks English, a German one German).
const LIGHTS = /(Lichtern sind an|lights are on)\.$/;
const ask = async (q) => page.evaluate(async (text) => {
  const A = window._hestaraAssist;
  if (!window.hestaraPopup.current || window.hestaraPopup.current.title !== 'Assist') { A.reset(); A.open(); }
  for (let i = 0; i < 40 && !A.el('.has-log'); i++) await new Promise((r) => setTimeout(r, 100));
  const n = A.msgs.length;
  A.send(text);
  for (let i = 0; i < 150 && (A.busy || A.msgs.length < n + 2); i++) await new Promise((r) => setTimeout(r, 100));
  const answer = (A.msgs[A.msgs.length - 1] || {}).t || '';
  let title = 'Assist';
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const cur = window.hestaraPopup.current;
    title = cur ? String(cur.title || '') : '';
    if (title !== 'Assist') break;
  }
  return { answer, title, back: !!window._hestaraBackNext || !!(window.hestaraPopup.current && window.hestaraPopup.current.back) };
}, q);

let r = await ask('Zeig mir alle Lichter');
await check('lights: Hestara\'s answer in the chat (' + r.answer + ')', LIGHTS.test(r.answer), r);
await check('lights: the light popup opens instead of the chat (' + r.title + ')', r.title && r.title !== 'Assist', r);

const hasWeather = await page.evaluate(() => {
  const S = window._hestaraSearch, h = document.querySelector('home-assistant').hass;
  const idx = S.index(S._configNow(), h, h.user, { url: location.pathname.split('/').filter(Boolean)[0] });
  return (idx.devices.find((d) => d.id.indexOf('weather.') === 0) || {}).id || null;
});
if (hasWeather) {
  // Hestara's answers only see what is exposed to Assist (as HA's own intents): expose the weather for this check.
  const c5 = await ws();
  const was = (((await c5.cmd({ type: 'homeassistant/expose_entity/list' })).exposed_entities || {})[hasWeather] || {}).conversation === true;
  await c5.cmd({ type: 'homeassistant/expose_entity', assistants: ['conversation'], entity_ids: [hasWeather], should_expose: true });
  c5.close();
  if (!was) atFinish(async () => { const c6 = await ws(); await c6.cmd({ type: 'homeassistant/expose_entity', assistants: ['conversation'], entity_ids: [hasWeather], should_expose: false }); c6.close(); });
  r = await ask('Zeig mir das Wetter');
  await check('weather: the answer names the temperature (' + r.answer + ')', /^(Draußen|It is .* outside)/.test(r.answer), r);
  await check('weather: the weather popup opens (' + r.title + ')', r.title && r.title !== 'Assist', r);
} else console.log('    no weather entity on this dashboard – weather skipped');

r = await ask('Wie spät ist es');
await check('HA\'s own answer: the chat stays (' + r.answer + ')', r.title === 'Assist' && r.answer.length > 0, r);

// Studio switch off: Home's room card carries assist_popups: false.
const d1 = JSON.parse(JSON.stringify(d0));
const home = (d1.views[0].cards || []).find((x) => [].concat(x.template || []).includes('hestara_room'));
await need('Home room card', home);
home.variables = { ...(home.variables || {}), assist_popups: false };
changed = true;
await save(d1);
await dashboard(page, dash.url, 2);
await page.waitForFunction(() => !!(window._hestaraAssist && window._hestaraAssistShow), null, { timeout: 20000 });
r = await ask('Zeig mir alle Lichter');
await check('switched off here: the chat stays (' + r.title + ')', r.title === 'Assist', r);

// Off on every Hestara dashboard: the sentences are removed (assist_show.py re-reads the dashboards on each save).
const c3 = await ws();
const kinds = (await c3.cmd({ type: 'hestara/dashboards/kinds' })).dashboards || {};
const saved = {};
const offAll = (o, d) => {
  if (!o || typeof o !== 'object' || d > 12) return;
  if (Array.isArray(o)) { o.forEach((x) => offAll(x, d + 1)); return; }
  const t = [].concat(o.template || []);
  if (t.includes('hestara_room') || t.includes('hestara_mobile_weather')) o.variables = { ...(o.variables || {}), assist_popups: false };
  ['views', 'cards', 'card', 'sections'].forEach((k) => { if (o[k]) offAll(o[k], d + 1); });
};
for (const [url, k] of Object.entries(kinds)) {
  if (!k || (k.kind !== 'wide' && k.kind !== 'mobile') || url === dash.url) continue;
  const cfg = await c3.cmd({ type: 'lovelace/config', url_path: url });
  saved[url] = JSON.parse(JSON.stringify(cfg));
  offAll(cfg, 0);
  await c3.cmd({ type: 'lovelace/config/save', url_path: url, config: cfg });
}
c3.close();
atFinish(async () => {
  const c4 = await ws();
  for (const [url, cfg] of Object.entries(saved)) await c4.cmd({ type: 'lovelace/config/save', url_path: url, config: cfg });
  c4.close();
});
console.log('    switched off on ' + (Object.keys(saved).length + 1) + ' Hestara dashboard(s)');
await new Promise((res) => setTimeout(res, 1500));
r = await ask('Zeig mir alle Lichter');
await check('off everywhere: HA answers by itself, not Hestara (' + r.answer + ')', !LIGHTS.test(r.answer) && r.answer.length > 0 && r.title === 'Assist', r);

await finish();
