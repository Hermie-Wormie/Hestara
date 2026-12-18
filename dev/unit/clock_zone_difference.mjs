// Difference test for the Display zone helper: hestaraClockText and hestaraClockDate must give exactly what they gave
// before the zone rule moved into hestara-time.js. REF_* below are the old functions, copied as they were (each with
// its own copy of the rule line). Hourly instants of 2026 around every clock change, every 6th hour elsewhere (sampleInstants), profile "server" and "local", 12-hour and
// 24-hour, in three zones where the browser zone equals Home Assistant's zone. The test starts itself once per zone,
// because the zone must be set before any Date is made.   node dev/unit/clock_zone_difference.mjs
// @deckt: custom_components/hestara/scripts/hestara-core.js#hestaraClockText,hestaraClockDate custom_components/hestara/scripts/hestara-time.js#hestaraTimeZone
import assert from 'node:assert/strict';
import { runPerZone, sampleInstants } from './lib/zone_runner.mjs';

const ZONES = ['Europe/Amsterdam', 'America/New_York', 'Australia/Sydney'];
if (await runPerZone(import.meta.url, ZONES, 'clock_zone_difference')) process.exit(0);
const tz = process.env.HESTARA_ZONE_CHILD;
assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, tz, 'the browser zone is ' + tz);
const { loadCoreClock } = await import('./lib/core_clock.mjs');

const refWin = { hestaraLocale: () => 'de-DE' };
// ---- the old functions, verbatim ----
const REF_TEXT = function (hass, use12, now) {
  const d = now || new Date();
  const tz = hass && hass.locale && hass.locale.time_zone === 'server' && hass.config && hass.config.time_zone;
  let h = d.getHours(), m = d.getMinutes();
  if (tz) {
    try {
      const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
      h = Number((p.find((x) => x.type === 'hour') || {}).value); m = Number((p.find((x) => x.type === 'minute') || {}).value);
    } catch (e) { /* the device's zone */ }
  }
  const mm = String(m).padStart(2, '0');
  if (!use12) return String(h).padStart(2, '0') + ':' + mm;
  return ((h % 12) || 12) + ':' + mm + ' ' + (h >= 12 ? 'PM' : 'AM');
};
const REF_DATE = function (hass, now) {
  const d = now || new Date();
  const tz = hass && hass.locale && hass.locale.time_zone === 'server' && hass.config && hass.config.time_zone;
  const loc = refWin.hestaraLocale ? refWin.hestaraLocale() : 'de-DE';
  const o = { weekday: 'long', day: 'numeric', month: 'long' };
  try { return new Intl.DateTimeFormat(loc, tz ? Object.assign({ timeZone: tz }, o) : o).format(d); } catch (e) {
    return new Intl.DateTimeFormat(loc, o).format(d);
  }
};
// ---- the code under test ----
const win = { hestaraLocale: () => 'de-DE' };
loadCoreClock(win, { querySelector: () => null });

const profiles = {
  server: { locale: { time_zone: 'server' }, config: { time_zone: tz } },
  local: { locale: { time_zone: 'local' }, config: { time_zone: tz } },
  none: null,
};
let n = 0;
for (const t of sampleInstants()) {
  const d = new Date(t);
  for (const [name, hass] of Object.entries(profiles)) {
    for (const loc of ['de-DE', 'en-US']) {
      refWin.hestaraLocale = () => loc; win.hestaraLocale = () => loc;
      for (const use12 of [false, true]) {
        assert.equal(win.hestaraClockText(hass, use12, d), REF_TEXT(hass, use12, d), `text ${d.toISOString()} ${name} ${use12}`);
      }
      assert.equal(win.hestaraClockDate(hass, d), REF_DATE(hass, d), `date ${d.toISOString()} ${name} ${loc}`);
      n++;
    }
  }
}
console.log(`clock_zone_difference ${tz}: ${n} instants x profiles, ok`);
