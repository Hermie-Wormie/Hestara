// Callers of the former scripts use Hestara's services (actions.py).  node dev/unit/actions_callers.mjs
// HACS review (hacs/default#12143): the scripts in scripts.yaml are gone. No template, dashboard script or
// Studio file may call script.hestara_* any more; every hestara.* service a caller names is registered and
// described (services.yaml, translations), and the data matches the service's fields.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const cc = new URL('../../custom_components/hestara/', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, cc), 'utf8');
const OLD = /script\.hestara_(light_smart_toggle|thermostat_overlay_toggle|actions_overlay_toggle|restart_toggle)|'hestara_light_smart_toggle'/;

const files = ['panel/hestara-templates.json', '../../dashboards/hestara/button_card_templates.json', 'scripts/hestara-core.js',
  ...fs.readdirSync(new URL('scripts/local/', cc)).filter((f) => f.endsWith('.js')).map((f) => 'scripts/local/' + f),
  ...fs.readdirSync(new URL('panel/', cc)).filter((f) => f.endsWith('.js')).map((f) => 'panel/' + f)];
for (const f of files) assert.ok(!OLD.test(read(f)), f + ' still calls a former Hestara script');

const FIELDS = {
  light_smart_toggle: ['light_entity'],
  thermostat_overlay_toggle: ['thermostat_entity_id'],
  actions_overlay_toggle: ['actions_entity_id'],
  restart_toggle: ['button_entity', 'helper_entity', 'done_entity'],
};
const services = read('services.yaml');
const en = JSON.parse(read('translations/en.json')).services;
const py = read('actions.py');
for (const [svc, fields] of Object.entries(FIELDS)) {
  assert.ok(new RegExp('^' + svc + ':', 'm').test(services), 'services.yaml: ' + svc);
  assert.ok(en[svc] && fields.every((f) => en[svc].fields[f]), 'translations: ' + svc);
  for (const f of fields) assert.ok(py.includes('"' + f + '"'), 'actions.py schema: ' + f);
}
for (const l of ['de', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'nb']) {
  const t = JSON.parse(read('translations/' + l + '.json'));
  for (const svc of Object.keys(FIELDS)) assert.ok(t.services[svc] && t.services[svc].name, l + ': ' + svc);
  assert.ok(t.issues.kept_scripts && t.issues.kept_scripts.description.includes('{scripts}'), l + ': kept_scripts');
}

// Templates: every call-service to hestara.* carries exactly the service's fields.
const bundle = JSON.parse(read('panel/hestara-templates.json')).templates;
const found = {};
(function walk(x, where) {
  if (Array.isArray(x)) return x.forEach((v, i) => walk(v, where + '[' + i + ']'));
  if (x && typeof x === 'object') {
    const s = typeof x.service === 'string' && /^hestara\.(\w+)$/.exec(x.service);
    // A templated service that falls back to a Hestara one (hestara_entity_actions, #86: tap runs a script or opens
    // the actions overlay): its templated data names the service's fields.
    const t = !s && typeof x.service === 'string' && /^\s*\[\[\[/.test(x.service) && /'hestara\.(\w+)'/.exec(x.service);
    if (t && FIELDS[t[1]]) {
      found[t[1]] = (found[t[1]] || 0) + 1;
      assert.ok(typeof x.service_data === 'string' && FIELDS[t[1]].every((f) => x.service_data.includes(f + ':')), where + ': templated data without ' + FIELDS[t[1]]);
    }
    if (s && FIELDS[s[1]]) {
      found[s[1]] = (found[s[1]] || 0) + 1;
      const keys = Object.keys(x.service_data || {});
      assert.deepEqual(keys.filter((k) => !FIELDS[s[1]].includes(k)), [], where + ': unknown data ' + keys);
    }
    return Object.entries(x).forEach(([k, v]) => walk(v, where + '.' + k));
  }
  if (typeof x === 'string') {
    for (const m of x.matchAll(/service: 'hestara\.(\w+)', service_data: \{ ([^}]*) \}/g)) {
      found[m[1]] = (found[m[1]] || 0) + 1;
      const keys = m[2].split(',').map((p) => p.split(':')[0].trim()).filter(Boolean);
      assert.deepEqual(keys.filter((k) => !FIELDS[m[1]].includes(k)), [], where + ': ' + m[0]);
    }
  }
})(bundle, 'templates');
// hestara.restart_toggle: only the network popup's renderer without window._hestaraUI called it (gone with HACS review
// 5; the rows confirm in the popup and press the button). The service stays for dashboards of their own.
for (const svc of Object.keys(FIELDS)) {
  if (svc === 'restart_toggle') assert.ok(!found[svc], 'no template calls hestara.restart_toggle any more');
  else assert.ok(found[svc], 'a template calls hestara.' + svc);
}

// Dashboard scripts: the inline actions and the light badges call the services the same way.
const core = read('scripts/hestara-core.js');
assert.ok(/callService\('hestara', 'actions_overlay_toggle', \{ actions_entity_id: key \}\)/.test(core), 'core: actions toggle');
const pop = read('scripts/local/03-popups.js');
assert.equal((pop.match(/callService\('hestara', 'light_smart_toggle', \{ light_entity: /g) || []).length, 2, 'popups: light toggle');
assert.ok(/hh?\.services && hh?\.services\.hestara && hh?\.services\.hestara\.light_smart_toggle/.test(pop), 'popups: checks the service exists');

// Run the inline-actions click in core against a fake hass: one hestara service call with the key.
const calls = [];
const at = core.indexOf('if (key) {', core.indexOf("var key = el.getAttribute('data-more-key');"));
assert.ok(at > 0);
const snippet = core.slice(at, core.indexOf('return;', at) + 7) + ' }';
vm.runInNewContext('(function(){ var key = "climate.a"; var card = { _hass: FAKE }; var hass = null; ' + snippet + ' })()',
  { FAKE: { callService: (...a) => calls.push(a) } });
assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['hestara', 'actions_overlay_toggle', { actions_entity_id: 'climate.a' }]]);

// The Studio no longer waits for the scripts as setup entities.
const panel = read('panel/hestara-panel.js');
const setup = panel.slice(panel.indexOf('const SETUP_ENTITIES = ['), panel.indexOf('];', panel.indexOf('const SETUP_ENTITIES = [')));
assert.ok(!/script\./.test(setup), 'no scripts in SETUP_ENTITIES');
console.log('ok actions_callers');
