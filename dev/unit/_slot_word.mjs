// Loads window.hestaraSecSlotWord (hestara-core.js, block hestara-slotword) for unit tests that run the security badge
// templates: their sub-line comes from that rule (#369). Returns false when the block is missing.
import fs from 'node:fs';

export function loadSlotWord() {
  const src = fs.readFileSync(new URL('../../custom_components/hestara/scripts/hestara-core.js', import.meta.url), 'utf8');
  const a = src.indexOf('// hestara-slotword:begin');
  const b = src.indexOf('// hestara-slotword:end');
  if (a < 0 || b < a) return false;
  globalThis.window = globalThis.window || globalThis;
  new Function(src.slice(a, b))();
  return typeof window.hestaraSecSlotWord === 'function';
}
