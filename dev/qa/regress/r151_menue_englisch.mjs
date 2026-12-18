// @zustand: arbeit
// @parallel: ui
// @deckt: dashboards/hestara/button_card_templates.json
// Gemeldet (Personas 10.10.2026, per-05): ⋯-Menü in englischer Oberfläche deutsch – „Aktualisieren“,
// „Dashboard bearbeiten“. Das Menü hängt an document.body, außerhalb der Seiten-Übersetzung.
// Erwartet (englisch): keine deutschen Einträge, „Edit dashboard“ steht drin.
// HESTARA_LOCAL=1: hestara_settings_button aus diesem Checkout nur im Browser unterschieben.
import fs from 'node:fs';
import { open, usePage, hestaraDashboard, dashboard, check, need, finish } from './lib.mjs';

const dash = await hestaraDashboard((d) => !d.mobile && JSON.stringify(d.config).includes('hestara_settings_button'));
await need('Hestara-Dashboard mit ⋯-Knopf', dash);
const LOCAL_TPL = process.env.HESTARA_LOCAL
  ? JSON.parse(fs.readFileSync(new URL('../../../dashboards/hestara/button_card_templates.json', import.meta.url), 'utf8'))
  : null;

const { page } = await open({ width: 1440, height: 900, lang: 'en' });
usePage(page);
await dashboard(page, dash.url);
if (LOCAL_TPL) {
  await page.evaluate((T) => {
    const pl = window.__pierce('ha-panel-lovelace')[0];
    const L = pl.lovelace;
    pl._setLovelaceConfig({ ...L.config, button_card_templates: { ...(L.config.button_card_templates || {}), hestara_settings_button: T.hestara_settings_button } }, L.rawConfig, L.mode);
  }, LOCAL_TPL);
  await page.waitForTimeout(2500);
}
const p = await page.evaluate(() => {
  const c = window.__pierce('button-card').find((b) => [].concat(b._config?.template || []).includes('hestara_settings_button')
    && b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().top < 220);
  if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
await need('⋯-Knopf sichtbar', p);
await page.mouse.click(p.x, p.y);
await page.waitForTimeout(1200);
const texts = await page.evaluate(() => {
  const m = document.querySelector('.hestara-settings-menu');
  return m ? [...m.querySelectorAll('span')].map((s) => s.textContent.trim()).filter(Boolean) : null;
});
await need('⋯-Menü offen', texts && texts.length, texts);
await check('keine deutschen Einträge (' + texts.join(', ') + ')', !texts.some((t) => /Aktualisieren|Neu laden|bearbeiten/.test(t)), texts);
await check('„Reload“ im Menü (u09-13)', texts.includes('Reload'), texts);
await check('„Edit dashboard“ im Menü', texts.includes('Edit dashboard'), texts);
await finish();
