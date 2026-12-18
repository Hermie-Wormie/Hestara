// Templates that cut an attribute out of HTML by a fixed length: the length must fit the attribute's name.
// The rename from Casora made 'data-hestara-…="' one letter longer; the energy popup still cut 16 characters, so every
// entity ID in it began with a quotation mark.
//   node dev/unit/template_fixed_lengths.mjs
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const bundle = JSON.parse(fs.readFileSync(new URL('custom_components/hestara/panel/hestara-templates.json', root), 'utf8')).templates;
const RE = /\.match\(\/(data-hestara-[a-z]+=")\[\^"\]\+"\/g\)[^]{0,120}?\.slice\((\d+), -1\)/g;
let seen = 0, bad = 0;
const walk = (name, x) => {
  if (typeof x === 'string') {
    for (const m of x.matchAll(RE)) {
      seen++;
      if (+m[2] !== m[1].length) { bad++; console.log(`FAIL ${name}: ${m[1]} has ${m[1].length} characters, cut are ${m[2]}`); }
    }
  } else if (x && typeof x === 'object') Object.values(x).forEach((v) => walk(name, v));
};
Object.entries(bundle).forEach(([k, v]) => walk(k, v));
if (seen < 2) { bad++; console.log(`FAIL expected at least 2 places, found ${seen}`); }
console.log(bad ? `${bad} FAILED` : `ok template_fixed_lengths (${seen} places)`);
process.exit(bad ? 1 : 0);
