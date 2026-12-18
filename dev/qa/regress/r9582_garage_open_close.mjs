// @zustand: arbeit
// @parallel: allein
// @deckt: dashboards/hestara/button_card_templates.json#hestara_cover,hestara_popup_cover
// #266 (#281): a garage door that only opens and closes (supported_features 3, no SET_POSITION) hosted as an HA card on a
// Hestara dashboard. Tapping it opens Hestara's cover popup (hestaraRoute → the hestara_cover popup); its moons sent
// cover.set_cover_position and HA answered „does not support action cover.set_cover_position“. Now the popup has no
// position dial for it and Auf / Zu send cover.open_cover / cover.close_cover. The door is a browser-only fake state;
// service calls are recorded, never sent.
import { open, dashboard, hestaraDashboard, fakeStates, check, need, shot, finish } from './lib.mjs';

const dash = await hestaraDashboard();
await need('Hestara dashboard', dash);
const { page } = await open({ width: 1440, height: 900 });
await dashboard(page, dash.url, 0);
await page.waitForTimeout(2500);
const H = (fn, arg) => page.evaluate(fn, arg);
const ID = 'cover.qa_garage_door_266';
await fakeStates(page, { [ID]: { state: 'closed', attributes: { friendly_name: 'QA Garage Door', device_class: 'garage', supported_features: 3 } } }, { sticky: true });

// Record every service call instead of sending it.
await H(() => {
  window.__qaCalls = [];
  const c = document.querySelector('home-assistant').hass.connection;
  const o = c.sendMessagePromise.bind(c);
  c.sendMessagePromise = (m) => (m && m.type === 'call_service'
    ? (window.__qaCalls.push({ service: m.domain + '.' + m.service, data: m.service_data || {}, target: m.target || {} }), Promise.resolve({ context: {} }))
    : o(m));
});

// The way a hosted card's more-info reaches Hestara (hestara-core: hass-more-info → hestaraRoute).
const routed = await H((id) => typeof window.hestaraRoute === 'function' && window.hestaraRoute(id), ID);
await need('the cover opens Hestara\'s popup', routed);
const until = (fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
await need('popup open', await until(() => window.__pierce('.hui-moon').some((e) => e.getClientRects().length)));
await page.waitForTimeout(800);
await shot('#266 garage door popup');

const specs = await H(() => window.__pierce('[data-hestara-svc], [data-hestara-slider]').filter((e) => e.getClientRects().length).map((e) => {
  try { return JSON.parse(e.getAttribute('data-hestara-svc') || e.getAttribute('data-hestara-slider')); } catch (x) { return null; }
}).filter(Boolean));
const forDoor = (s) => [].concat((s.target && s.target.entity_id) || (s.data && s.data.entity_id) || []).includes(ID);
await check('no set_cover_position offered for the door', !specs.some((s) => s.service === 'set_cover_position' && forDoor(s)), specs);

const tap = (service) => H(([id, service]) => {
  const m = window.__pierce('.hui-moon[data-hestara-svc]').filter((e) => e.getClientRects().length).find((e) => {
    const s = JSON.parse(e.getAttribute('data-hestara-svc'));
    return [].concat((s.target && s.target.entity_id) || []).includes(id) && /(open|close)_cover|set_cover_position/.test(s.service)
      && (service === 'up' ? (s.service === 'open_cover' || (s.data && s.data.position === 100)) : (s.service === 'close_cover' || (s.data && s.data.position === 0)));
  });
  if (!m) return false;
  window._hestaraUILastTap = 0;
  m.click();
  return true;
}, [ID, service]);
await check('Auf moon there', await tap('up'));
await page.waitForTimeout(600);
await check('Zu moon there', await tap('down'));
await page.waitForTimeout(600);
const calls = await H(() => window.__qaCalls);
await check('Auf sends cover.open_cover', calls.some((c) => c.service === 'cover.open_cover' && [].concat(c.target.entity_id || []).includes(ID)), calls);
await check('Zu sends cover.close_cover', calls.some((c) => c.service === 'cover.close_cover' && [].concat(c.target.entity_id || []).includes(ID)), calls);
await check('nothing sent as set_cover_position', !calls.some((c) => c.service === 'cover.set_cover_position'), calls);
await H(() => window.hestaraPopup && window.hestaraPopup.close());
await finish();
