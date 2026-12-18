// Hestara-KI: Knöpfe im Dashboard rufen hestara.* (ohne eigene Skripte), Optionen-Dialog öffnet, Sensoren vorhanden.
import { open, ready } from './harness.mjs';
const { browser, page, errors } = await open();
await ready(page, '/dashboard-hemma/home', () => !!window.hestaraSvc, 60000); // Adresse des Test-Dashboards
const r = await page.evaluate(async () => {
  const h = document.querySelector('home-assistant').hass;
  const svc = ['hestara_energie_coach', 'hestara_heizungs_coach', 'hestara_lueftungs_coach', 'hestara_rezept_neu', 'hestara_kamera_beschreiben', 'hestara_pflanzen_doktor', 'hestara_update_ki_pruefen']
    .map((s) => { const x = window.hestaraSvc(s); return s + ' → ' + x.domain + '.' + x.service; });
  const sensoren = ['hestara_energie_coach', 'hestara_heizungs_coach', 'hestara_lueftungs_coach', 'hestara_rezept_der_woche', 'hestara_kamera_ki', 'hestara_pflanzen_ki', 'hestara_update_ki_analyse']
    .map((s) => s + ': ' + (h.states['sensor.' + s] ? 'da' : 'FEHLT'));
  const entries = await h.callWS({ type: 'config_entries/get', domain: 'hestara' });
  const flow = await h.callApi('POST', 'config/config_entries/options/flow', { handler: entries[0].entry_id });
  await h.callApi('DELETE', 'config/config_entries/options/flow/' + flow.flow_id).catch(() => {});
  return { svc, sensoren, optionen: flow.type + ' · Felder: ' + (flow.data_schema || []).map((f) => f.name).join(', ') };
});
console.log('KI:', JSON.stringify(r, null, 1));
console.log('Browser-Fehler:', errors.filter((e) => !/addEventListener|404/.test(e)).slice(0, 6));
await browser.close();
