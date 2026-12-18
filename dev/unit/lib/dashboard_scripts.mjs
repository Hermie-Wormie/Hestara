// Loads the dashboard scripts (core, chart, local/*) into the globals a test set up (window = globalThis), the
// way Lovelace runs them. Core is a module (top-level await, import.meta.url), so it runs as an async function with
// the import.meta.url token replaced (see CORE_URL in core_clock.mjs); hestara-time.js, which core imports itself,
// is run through core's own _hestaraTimeImport seam, so its code is loaded and checked like the rest.
// Returns the list of "file: message" failures (empty when everything loaded).
import fs from 'node:fs';
import { CORE_URL, timeSource } from './core_clock.mjs';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const SCRIPTS = 'custom_components/hestara/scripts/';

export async function loadDashboardScripts(read, root) {
  const files = [SCRIPTS + 'hestara-core.js', SCRIPTS + 'hestara-chart.js'];
  for (const f of fs.readdirSync(new URL(SCRIPTS + 'local/', root)).sort()) files.push(SCRIPTS + 'local/' + f);
  const failed = [];
  globalThis._hestaraTimeImport = () => { new Function('window', 'document', timeSource)(globalThis, globalThis.document); };
  for (const f of files) {
    try { await new AsyncFunction(read(f).replaceAll('import.meta.url', JSON.stringify(CORE_URL)))(); } catch (e) { failed.push(f + ': ' + e.message); }
  }
  delete globalThis._hestaraTimeImport;
  return failed;
}
