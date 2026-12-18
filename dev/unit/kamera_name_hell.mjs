// Kamera-/Türklingel-Kachel: Name auf dem abgedunkelten Standbild lesbar.
//   node dev/unit/kamera_name_hell.mjs
// Gemeldet (Umzugstest, Design „Hestara“ hell): Name dunkel auf fast schwarzem Standbild.
// Gelöst über --hestara-entity-name in hestara_camera (Weich: mit Bild hell, ohne Bild/offline Theme-Farbe).
// Eine zusätzliche feste Namensfarbe darf es nicht geben – sie überschrieb den Offline-Fall (Name weiß auf hellem Grund).
import fs from 'node:fs';
import assert from 'node:assert/strict';

for (const f of ['../../dashboards/hestara/button_card_templates.json', '../../custom_components/hestara/panel/hestara-templates.json']) {
  const raw = JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
  const T = raw.templates || raw;
  const cam = T.hestara_camera;
  assert.ok(!(cam.styles.name || []).some((d) => d && d.color), f + ': keine feste Namensfarbe');
  assert.ok(JSON.stringify(cam.styles.card || []).includes('--hestara-entity-name'), f + ': Namensfarbe über --hestara-entity-name');
  assert.deepEqual(T.hestara_doorbell.template, ['hestara_camera'], f + ': Türklingel erbt die Kamera');
}
console.log('ok kamera_name_hell');
